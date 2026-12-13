import { buildBackup, logCsv } from './domain/backup.ts';
import { effectiveClientId, normalizeSpreadsheetId, stepBar, stepRounding } from './domain/config.ts';
import { formatReps, targetMaxReps, targetMinReps } from './domain/format.ts';
import { upcomingSessions } from './domain/session.ts';
import { draftToLogged } from './domain/sheets.ts';
import { TREND_LIFTS, type TrendLiftId } from './domain/trends.ts';
import {
  logKey,
  type Approval,
  type Draft,
  type Meta,
  type PlanRow,
  type Settings,
  type TabName,
} from './domain/types.ts';
import { createDatabase, type LoadedData, type WorkoutDb } from './data/db.ts';
import { sheetsStatus, syncSheets } from './data/sync.ts';
import { requestAccessToken } from './google/gis.ts';
import { esc } from './ui/html.ts';
import { renderPlan } from './ui/plan.ts';
import { renderSettings } from './ui/settings.ts';
import { editorHtml, pickerHtml, type EditorModel } from './ui/sheet.ts';
import { resolvedDark, tabbarHtml, topbarHtml } from './ui/shell.ts';
import { renderToday } from './ui/today.ts';
import { renderTrends } from './ui/trends.ts';

interface UndoSlot {
  id: string;
  previous: Draft | null;
}

interface Runtime extends LoadedData {
  tab: TabName;
  syncing: boolean;
  editor: EditorModel | null;
  pickerOpen: boolean;
  warmOpen: Record<string, boolean>;
  historyOpen: Record<string, boolean>;
  trendLift: TrendLiftId;
  trendFocus: number | null;
  toast: string | null;
  toastUndo: boolean;
  undo: UndoSlot | null;
  focusCustom: boolean;
}

const TABS: readonly TabName[] = ['today', 'plan', 'trends', 'settings'];

export function startApp(): void {
  const nodes = readShell();
  if (!nodes) return;
  const { topbar, main, tabbar, backdrop, sheet, toast } = nodes;

  const db: WorkoutDb = createDatabase();
  let state: Runtime | null = null;
  let toastTimer = 0;
  let writing: Promise<void> = Promise.resolve();

  if (!location.hash) history.replaceState(null, '', '#/today');

  void db.load().then((loaded) => {
    state = {
      ...loaded,
      plan: reconcilePlan(loaded.plan, loaded.meta.finishedSessionIds),
      tab: routeFromHash(),
      syncing: false,
      editor: null,
      pickerOpen: false,
      warmOpen: {},
      historyOpen: {},
      trendLift: 'Squat',
      trendFocus: null,
      toast: null,
      toastUndo: false,
      undo: null,
      focusCustom: false,
    };
    applyTheme(state.settings.theme);
    render(false);
    window.addEventListener('hashchange', () => {
      if (!state) return;
      const next = routeFromHash();
      if (next === state.tab) return;
      state.tab = next;
      state.pickerOpen = false;
      clearToast();
      render(true);
    });
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (state?.settings.theme === 'system') render(false);
    });
  }).catch((error: unknown) => {
    main.textContent = error instanceof Error ? error.message : 'Could not open the log on this phone.';
  });

  document.addEventListener('toggle', (event) => {
    if (!state) return;
    const target = event.target;
    if (!(target instanceof HTMLDetailsElement)) return;
    if (target.dataset.warm) state.warmOpen[target.dataset.warm] = target.open;
    if (target.dataset.session) state.historyOpen[target.dataset.session] = target.open;
  }, true);

  document.addEventListener('change', (event) => {
    if (!state) return;
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    if (target.id === 'client-id') state.settings.clientId = target.value.trim();
    if (target.id === 'spreadsheet-id') state.settings.spreadsheetId = normalizeSpreadsheetId(target.value);
    if (target.id === 'client-id' || target.id === 'spreadsheet-id') void db.saveSettings(state.settings);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state && (state.editor || state.pickerOpen)) {
      state.editor = null;
      state.pickerOpen = false;
      render(false);
    }
  });

  document.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element) || !state) return;
    const el = target.closest<HTMLElement>('[data-action]');
    if (!el) return;
    captureSettings(state);
    const action = el.dataset.action ?? '';
    if (action === 'tab') {
      go(el.dataset.tab as TabName);
      return;
    }
    if (action === 'goto-sync') {
      go('settings');
      return;
    }
    if (action === 'toggle-theme') {
      const dark = resolvedDark(state.settings.theme);
      void saveTheme(state, db, dark ? 'light' : 'dark', () => render(false));
      return;
    }
    if (action === 'theme') {
      const theme = el.dataset.theme;
      if (theme === 'system' || theme === 'dark' || theme === 'light') {
        void saveTheme(state, db, theme, () => render(false));
      }
      return;
    }
    if (action === 'close-sheet') {
      state.editor = null;
      state.pickerOpen = false;
      render(false);
      return;
    }
    if (action === 'open-picker') {
      state.editor = null;
      state.pickerOpen = true;
      render(false);
      return;
    }
    if (action === 'clear-preview') {
      state.settings.previewSessionId = null;
      void db.saveSettings(state.settings);
      render(false);
      return;
    }
    if (action === 'pick-session') {
      state.settings.previewSessionId = el.dataset.session ?? null;
      state.pickerOpen = false;
      void db.saveSettings(state.settings);
      render(true);
      return;
    }
    if (action === 'toggle-set') {
      onToggle(state, db, el);
      return;
    }
    if (action === 'edit-set') {
      openEditor(state, el);
      render(false);
      return;
    }
    if (action === 'weight-step' || action === 'rep' || action === 'rep-custom' || action === 'save-set' || action === 'reset-set') {
      onEditorAction(state, db, action, el);
      return;
    }
    if (action === 'finish') {
      onFinish(state, db);
      return;
    }
    if (action === 'undo') {
      onUndo(state, db);
      return;
    }
    if (action === 'approve' || action === 'decline') {
      onApproval(state, db, Number(el.dataset.row), action === 'approve' ? 'Y' : 'N');
      return;
    }
    if (action === 'lift') {
      const lift = el.dataset.lift;
      if (TREND_LIFTS.some((item) => item.id === lift)) {
        state.trendLift = lift as TrendLiftId;
        state.trendFocus = null;
        render(false);
      }
      return;
    }
    if (action === 'focus-point') {
      state.trendFocus = Number(el.dataset.index);
      render(false);
      return;
    }
    if (action === 'bar') {
      state.settings.barWeight = stepBar(state.settings.barWeight, el.dataset.dir === '-1' ? -1 : 1);
      void db.saveSettings(state.settings);
      render(false);
      return;
    }
    if (action === 'round') {
      state.settings.rounding = stepRounding(state.settings.rounding, el.dataset.dir === '-1' ? -1 : 1);
      void db.saveSettings(state.settings);
      render(false);
      return;
    }
    if (action === 'sign-in') {
      void signIn(state, db);
      return;
    }
    if (action === 'sign-out') {
      state.meta.token = null;
      state.meta.tokenExpiresAt = null;
      void db.saveMeta(state.meta);
      showToast('Signed out of Google.', false);
      return;
    }
    if (action === 'sync') {
      void runSync(state, db, 'Synced with Workouts v2');
      return;
    }
    if (action === 'export') {
      exportBackup(state, el.dataset.format === 'csv' ? 'csv' : 'json');
    }
  });

  function render(resetScroll: boolean): void {
    if (!state) return;
    captureSettings(state);
    const dark = applyTheme(state.settings.theme);
    const scroll = resetScroll ? 0 : main.scrollTop;
    const pending = pendingCount(state);
    topbar.innerHTML = topbarHtml({ pending, syncing: state.syncing, signedIn: isSignedIn(state.meta), dark });
    main.innerHTML = screenHtml(state);
    tabbar.innerHTML = tabbarHtml(state.tab);
    const sheetOpen = Boolean(state.editor || state.pickerOpen);
    backdrop.classList.toggle('show', sheetOpen);
    sheet.classList.toggle('show', sheetOpen);
    sheet.setAttribute('aria-hidden', sheetOpen ? 'false' : 'true');
    sheet.setAttribute('aria-label', state.editor ? 'Edit set' : 'Switch session');
    if (state.editor) sheet.innerHTML = editorHtml(state.editor);
    else if (state.pickerOpen) {
      const upcoming = upcomingSessions(state.plan, state.meta.finishedSessionIds);
      sheet.innerHTML = pickerHtml(upcoming, state.settings.previewSessionId ?? upcoming[0]?.sessionId ?? null);
    } else sheet.innerHTML = '';
    toast.classList.toggle('show', Boolean(state.toast));
    toast.innerHTML = state.toast
      ? `<span>${esc(state.toast)}</span>${state.toastUndo ? '<button type="button" data-action="undo">Undo</button>' : ''}`
      : '';
    main.scrollTop = scroll;
    if (state.focusCustom) {
      state.focusCustom = false;
      document.querySelector<HTMLInputElement>('#r-in')?.focus();
    }
  }

  function showToast(message: string, undo: boolean): void {
    if (!state) return;
    state.toast = message;
    state.toastUndo = undo;
    if (!undo) state.undo = null;
    render(false);
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      if (!state) return;
      state.toast = null;
      state.toastUndo = false;
      state.undo = null;
      toast.classList.remove('show');
    }, undo ? 5000 : 3200);
  }

  function clearToast(): void {
    if (!state) return;
    window.clearTimeout(toastTimer);
    state.toast = null;
    state.toastUndo = false;
    state.undo = null;
  }

  function go(tab: TabName): void {
    if (!TABS.includes(tab)) return;
    clearToast();
    if (location.hash !== `#/${tab}`) location.hash = `#/${tab}`;
    else if (state && state.tab !== tab) {
      state.tab = tab;
      render(true);
    }
  }

  function onToggle(current: Runtime, database: WorkoutDb, el: HTMLElement): void {
    const located = locateSet(current, el);
    if (!located) return;
    const { row, setNumber, date, template } = located;
    const id = logKey(row.sessionId, row.exercise, setNumber);
    const existing = current.drafts.find((draft) => draft.id === id) ?? null;
    if (existing?.synced) {
      showToast('That set is already in the sheet.', false);
      return;
    }
    const min = targetMinReps(row.reps);
    const max = targetMaxReps(row.reps);
    const range = min != null && max != null && min !== max;
    if (!existing?.done && range) {
      openEditor(current, el);
      render(false);
      return;
    }
    const next: Draft = existing?.done
      ? { ...existing, done: false, weight: row.targetWeight, reps: min, synced: false }
      : {
          id,
          sessionId: row.sessionId,
          date,
          template,
          exercise: row.exercise,
          setNumber,
          weight: row.targetWeight,
          reps: min,
          notes: existing?.notes ?? '',
          done: true,
          synced: false,
        };
    current.undo = { id, previous: existing };
    replaceDraft(current, next);
    const verb = next.done ? 'done as planned' : 'cleared';
    enqueue(async () => {
      await database.putDraft(next);
      showToast(`${row.exercise} set ${setNumber} ${verb}`, true);
    });
  }

  function openEditor(current: Runtime, el: HTMLElement): void {
    const located = locateSet(current, el);
    if (!located) return;
    const { row, setNumber, date, template } = located;
    const id = logKey(row.sessionId, row.exercise, setNumber);
    const existing = current.drafts.find((draft) => draft.id === id);
    if (existing?.synced) {
      showToast('That set is already in the sheet.', false);
      current.editor = null;
      return;
    }
    const plannedReps = targetMinReps(row.reps);
    const reps = existing?.reps ?? plannedReps;
    current.pickerOpen = false;
    current.editor = {
      sessionId: row.sessionId,
      date,
      template,
      exercise: row.exercise,
      setNumber,
      targetWeight: row.targetWeight,
      targetReps: formatReps(row.reps),
      plannedReps,
      weight: existing?.weight ?? row.targetWeight,
      reps,
      note: existing?.notes ?? '',
      custom: reps != null && (reps > 8 || !Number.isInteger(reps)),
      rounding: current.settings.rounding,
    };
  }

  function onEditorAction(current: Runtime, database: WorkoutDb, action: string, el: HTMLElement): void {
    const editor = current.editor;
    if (!editor) return;
    if (action !== 'reset-set') readEditor(editor);
    if (action === 'weight-step') {
      const direction = el.dataset.dir === '-1' ? -1 : 1;
      editor.weight = Math.max(0, Math.round(((editor.weight ?? 0) + direction * editor.rounding) * 1000) / 1000);
      render(false);
      return;
    }
    if (action === 'rep') {
      editor.reps = Number(el.dataset.rep);
      editor.custom = false;
      render(false);
      return;
    }
    if (action === 'rep-custom') {
      editor.custom = true;
      current.focusCustom = true;
      render(false);
      return;
    }
    if (action === 'reset-set') {
      editor.weight = editor.targetWeight;
      editor.reps = editor.plannedReps;
      editor.note = '';
      editor.custom = editor.plannedReps != null && (editor.plannedReps > 8 || !Number.isInteger(editor.plannedReps));
      render(false);
      return;
    }
    if (editor.reps == null || !Number.isFinite(editor.reps)) {
      showToast('Enter the reps for this set.', false);
      return;
    }
    const id = logKey(editor.sessionId, editor.exercise, editor.setNumber);
    const previous = current.drafts.find((draft) => draft.id === id) ?? null;
    const next: Draft = {
      id,
      sessionId: editor.sessionId,
      date: editor.date,
      template: editor.template,
      exercise: editor.exercise,
      setNumber: editor.setNumber,
      weight: editor.weight,
      reps: editor.reps,
      notes: editor.note.trim(),
      done: true,
      synced: false,
    };
    current.undo = { id, previous };
    current.editor = null;
    replaceDraft(current, next);
    enqueue(async () => {
      await database.putDraft(next);
      showToast(`${editor.exercise} set ${editor.setNumber} saved`, true);
    });
  }

  function onFinish(current: Runtime, database: WorkoutDb): void {
    const upcoming = upcomingSessions(current.plan, current.meta.finishedSessionIds);
    const session = upcoming.find((item) => item.sessionId === current.settings.previewSessionId) ?? upcoming[0];
    if (!session) {
      showToast('No session to finish.', false);
      return;
    }
    const done = current.drafts.filter((draft) => draft.sessionId === session.sessionId && draft.done);
    if (!done.length) {
      showToast('Log at least one set first.', false);
      return;
    }
    current.meta.finishedSessionIds = [...new Set([...current.meta.finishedSessionIds, session.sessionId])];
    current.plan = current.plan.map((row) =>
      row.sessionId === session.sessionId && row.status !== 'done' ? { ...row, status: 'done', dirty: true } : row,
    );
    current.settings.previewSessionId = null;
    render(true);
    enqueue(async () => {
      await database.saveMeta(current.meta);
      await database.savePlan(current.plan);
      await database.saveSettings(current.settings);
      if (isSignedIn(current.meta) && navigator.onLine) {
        await runSync(current, database, `${done.length} sets written to Log · ${session.sessionId}`);
      } else {
        showToast(`Saved on this phone. ${done.length} sets will sync when you have signal.`, false);
      }
    });
  }

  function onUndo(current: Runtime, database: WorkoutDb): void {
    const undo = current.undo;
    current.undo = null;
    clearToast();
    if (!undo) {
      render(false);
      return;
    }
    if (undo.previous) replaceDraft(current, undo.previous);
    else current.drafts = current.drafts.filter((draft) => draft.id !== undo.id);
    render(false);
    enqueue(async () => {
      if (undo.previous) await database.putDraft(undo.previous);
      else await database.deleteDraft(undo.id);
    });
  }

  function onApproval(current: Runtime, database: WorkoutDb, rowNumber: number, value: Approval): void {
    current.coach = current.coach.map((entry) =>
      entry.rowNumber === rowNumber ? { ...entry, pendingApproval: value, approved: value } : entry,
    );
    render(false);
    enqueue(async () => {
      await database.saveCoach(current.coach);
      const label = value === 'Y' ? 'Approved' : 'Declined';
      if (isSignedIn(current.meta) && navigator.onLine) await runSync(current, database, `${label}. Coach Log updated.`);
      else showToast(`${label}. It will sync with the sheet when you are online.`, false);
    });
  }

  async function signIn(current: Runtime, database: WorkoutDb): Promise<void> {
    const clientId = clientIdFor(current.settings);
    if (!clientId) {
      showToast('Add a Google OAuth client ID first.', false);
      return;
    }
    try {
      const token = await requestAccessToken(clientId);
      current.meta.token = token.token;
      current.meta.tokenExpiresAt = token.expiresAt;
      current.settings.clientId = current.settings.clientId || clientId;
      await database.saveMeta(current.meta);
      await database.saveSettings(current.settings);
      showToast('Signed in with Google.', false);
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Sign-in failed.', false);
    }
  }

  async function runSync(current: Runtime, database: WorkoutDb, success: string): Promise<void> {
    if (!isSignedIn(current.meta) || !current.meta.token) {
      showToast('Sign in with Google first.', false);
      return;
    }
    if (current.syncing) return;
    current.syncing = true;
    clearToast();
    render(false);
    try {
      const result = await syncSheets({
        spreadsheetId: normalizeSpreadsheetId(current.settings.spreadsheetId),
        token: current.meta.token,
        drafts: current.drafts,
        plan: current.plan,
        coach: current.coach,
        finishedSessionIds: current.meta.finishedSessionIds,
        knownSessionIds: current.knownSessionIds,
      });
      const synced = new Set(result.syncedDraftIds);
      current.drafts = current.drafts.map((draft) => (synced.has(draft.id) ? { ...draft, synced: true } : draft));
      current.plan = result.plan;
      current.coach = result.coach;
      current.remoteSets = result.remoteSets;
      current.basis = result.basis;
      current.warmups = result.warmups;
      current.knownSessionIds = result.knownSessionIds;
      current.meta.finishedSessionIds = current.meta.finishedSessionIds.filter((id) => keepFinishedId(result.plan, id));
      if (!result.warning) current.meta.lastSyncAt = new Date().toISOString();
      await database.saveSnapshot({
        basis: current.basis,
        warmups: current.warmups,
        plan: current.plan,
        coach: current.coach,
        remoteSets: current.remoteSets,
        knownSessionIds: current.knownSessionIds,
      });
      await database.saveMeta(current.meta);
      for (const draft of current.drafts) {
        if (synced.has(draft.id)) await database.putDraft(draft);
      }
      showToast(result.warning ?? success, false);
    } catch (error) {
      if (sheetsStatus(error) === 401) {
        current.meta.token = null;
        current.meta.tokenExpiresAt = null;
        await database.saveMeta(current.meta);
      }
      showToast(error instanceof Error ? error.message : 'Sync failed.', false);
    } finally {
      current.syncing = false;
      render(false);
    }
  }

  function enqueue(work: () => Promise<void>): void {
    writing = writing.then(work).catch((error: unknown) => {
      showToast(error instanceof Error ? error.message : 'Could not save.', false);
    });
  }
}

function screenHtml(state: Runtime): string {
  const hasSynced = Boolean(state.meta.lastSyncAt) || state.plan.length > 0 || state.remoteSets.length > 0;
  if (state.tab === 'today') {
    return renderToday({
      plan: state.plan,
      drafts: state.drafts,
      finishedIds: state.meta.finishedSessionIds,
      previewSessionId: state.settings.previewSessionId,
      warmups: state.warmups,
      barWeight: state.settings.barWeight,
      rounding: state.settings.rounding,
      warmOpen: state.warmOpen,
      hasSynced,
    });
  }
  if (state.tab === 'plan') {
    return renderPlan({
      basis: state.basis,
      plan: state.plan,
      coach: state.coach,
      finishedIds: state.meta.finishedSessionIds,
      hasSynced,
    });
  }
  if (state.tab === 'trends') {
    return renderTrends({
      remote: state.remoteSets,
      drafts: state.drafts,
      plan: state.plan,
      finishedIds: state.meta.finishedSessionIds,
      lift: state.trendLift,
      focus: state.trendFocus,
      historyOpen: state.historyOpen,
      hasSynced,
    });
  }
  const clientId = clientIdFor(state.settings);
  return renderSettings({
    settings: state.settings,
    clientId,
    signedIn: isSignedIn(state.meta),
    pendingSets: state.drafts.filter((draft) => draft.done && !draft.synced).length,
    pending: pendingCount(state),
    lastSyncAt: state.meta.lastSyncAt,
    syncing: state.syncing,
  });
}

function exportBackup(state: Runtime, format: 'json' | 'csv'): void {
  const stamp = new Date().toISOString().slice(0, 10);
  if (format === 'json') {
    const file = buildBackup({
      settings: state.settings,
      meta: state.meta,
      basis: state.basis,
      warmups: state.warmups,
      plan: state.plan,
      coach: state.coach,
      log: state.remoteSets,
      drafts: state.drafts,
    });
    download(`iron-log-${stamp}.json`, 'application/json', JSON.stringify(file, null, 2));
    return;
  }
  const merged = new Map(state.remoteSets.map((set) => [set.id, set]));
  for (const draft of state.drafts) {
    if (draft.done) merged.set(draft.id, draftToLogged(draft));
  }
  download(`iron-log-${stamp}.csv`, 'text/csv', logCsv([...merged.values()]));
}

function download(filename: string, mime: string, text: string): void {
  const file = new File([text], filename, { type: mime });
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    void nav.share({ files: [file], title: filename }).catch(() => saveLink(file));
    return;
  }
  saveLink(file);
}

function saveLink(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  URL.revokeObjectURL(url);
}

function locateSet(state: Runtime, el: HTMLElement): { row: PlanRow; setNumber: number; date: string; template: string } | null {
  const sessionId = el.dataset.session ?? '';
  const exercise = el.dataset.exercise ?? '';
  const setNumber = Number(el.dataset.set);
  const row = state.plan.find((item) => item.sessionId === sessionId && item.exercise === exercise);
  if (!row || !Number.isFinite(setNumber)) return null;
  return { row, setNumber, date: el.dataset.date || row.date, template: el.dataset.template || row.template };
}

function readEditor(editor: EditorModel): void {
  const weight = document.querySelector<HTMLInputElement>('#w-in');
  const note = document.querySelector<HTMLInputElement>('#note-in');
  const reps = document.querySelector<HTMLInputElement>('#r-in');
  if (weight && weight.value !== '') {
    const parsed = Number(weight.value);
    if (Number.isFinite(parsed)) editor.weight = Math.max(0, parsed);
  }
  if (note) editor.note = note.value;
  if (reps && reps.value !== '') {
    const parsed = Number(reps.value);
    if (Number.isFinite(parsed)) editor.reps = Math.max(0, parsed);
  }
}

function replaceDraft(state: Runtime, draft: Draft): void {
  const rest = state.drafts.filter((item) => item.id !== draft.id);
  state.drafts = [...rest, draft];
}

function readShell(): {
  topbar: HTMLElement;
  main: HTMLElement;
  tabbar: HTMLElement;
  backdrop: HTMLElement;
  sheet: HTMLElement;
  toast: HTMLElement;
} | null {
  const topbar = document.querySelector<HTMLElement>('#topbar');
  const main = document.querySelector<HTMLElement>('#main');
  const tabbar = document.querySelector<HTMLElement>('#tabbar');
  const backdrop = document.querySelector<HTMLElement>('#backdrop');
  const sheet = document.querySelector<HTMLElement>('#sheet');
  const toast = document.querySelector<HTMLElement>('#toast');
  if (!topbar || !main || !tabbar || !backdrop || !sheet || !toast) return null;
  return { topbar, main, tabbar, backdrop, sheet, toast };
}

function keepFinishedId(plan: readonly PlanRow[], sessionId: string): boolean {
  const rows = plan.filter((row) => row.sessionId === sessionId);
  if (!rows.length) return true;
  return rows.some((row) => row.dirty || row.status !== 'done');
}

function reconcilePlan(plan: PlanRow[], finishedIds: string[]): PlanRow[] {
  const finished = new Set(finishedIds);
  return plan.map((row) => {
    if (!finished.has(row.sessionId) || row.status === 'done') return row;
    return { ...row, status: 'done', dirty: true };
  });
}

function pendingCount(state: Runtime): number {
  const sets = state.drafts.filter((draft) => draft.done && !draft.synced).length;
  const approvals = state.coach.filter((entry) => entry.pendingApproval).length;
  const planDirty = state.plan.some((row) => row.dirty) ? 1 : 0;
  return sets + approvals + planDirty;
}

function isSignedIn(meta: Meta): boolean {
  return Boolean(meta.token && meta.tokenExpiresAt && meta.tokenExpiresAt > Date.now());
}

function clientIdFor(settings: Settings): string {
  return effectiveClientId(settings.clientId, import.meta.env.VITE_GOOGLE_CLIENT_ID);
}

function captureSettings(state: Runtime): void {
  const client = document.querySelector<HTMLInputElement>('#client-id');
  const sheet = document.querySelector<HTMLInputElement>('#spreadsheet-id');
  if (client) state.settings.clientId = client.value.trim();
  if (sheet) state.settings.spreadsheetId = normalizeSpreadsheetId(sheet.value);
}

function applyTheme(theme: Settings['theme']): boolean {
  const root = document.documentElement;
  if (theme === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
  try {
    localStorage.setItem('iron-log-theme', theme);
  } catch {
    /* private mode */
  }
  const dark = resolvedDark(theme);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#11140f' : '#efece3');
  return dark;
}

async function saveTheme(state: Runtime, db: WorkoutDb, theme: Settings['theme'], done: () => void): Promise<void> {
  state.settings.theme = theme;
  applyTheme(theme);
  await db.saveSettings(state.settings);
  done();
}

function routeFromHash(): TabName {
  const name = location.hash.replace(/^#\/?/, '').split(/[?#]/)[0] ?? '';
  return (TABS as readonly string[]).includes(name) ? (name as TabName) : 'today';
}
