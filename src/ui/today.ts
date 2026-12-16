import { formatReps, formatWeight, targetMaxReps, targetMinReps } from '../domain/format.ts';
import { planWarmup } from '../domain/warmup.ts';
import {
  activeSession,
  displayVariant,
  draftFor,
  liftWeightLabel,
  spacingNote,
  upcomingSessions,
} from '../domain/session.ts';
import type { Draft, PlanRow, WarmupTable } from '../domain/types.ts';
import { logKey } from '../domain/types.ts';
import { esc } from './html.ts';
import { ICON } from './icons.ts';

export interface TodayInput {
  plan: PlanRow[];
  drafts: Draft[];
  finishedIds: string[];
  previewSessionId: string | null;
  warmups: WarmupTable;
  barWeight: number;
  rounding: number;
  warmOpen: Record<string, boolean>;
  hasSynced: boolean;
}

export function renderToday(input: TodayInput): string {
  const upcoming = upcomingSessions(input.plan, input.finishedIds);
  const session = activeSession(upcoming, input.previewSessionId);
  if (!session) return emptyToday(input.hasSynced, upcoming.length === 0 && input.plan.length > 0);
  const allDates = [...new Set(input.plan.map((row) => row.date).filter(Boolean))];
  const doneSets = session.rows.reduce((count, row) => {
    let n = 0;
    for (let setNumber = 1; setNumber <= row.sets; setNumber += 1) {
      if (draftFor(input.drafts, session.sessionId, row.exercise, setNumber)?.done) n += 1;
    }
    return count + n;
  }, 0);
  const totalSets = session.rows.reduce((count, row) => count + row.sets, 0);
  const pct = totalSets === 0 ? 0 : Math.round((doneSets / totalSets) * 100);
  const preview = session.sessionId !== upcoming[0]?.sessionId;
  const tag = preview
    ? '<span class="tag">Preview</span>'
    : session.status === 'proposed change'
      ? '<span class="tag">Proposed change</span>'
      : session.tentative
        ? '<span class="tag">Tentative date</span>'
        : '';
  const cards = session.rows
    .map((row, index) => liftCard(input, session.sessionId, session.date, session.template, row, index))
    .join('');
  const spacing = session.date ? spacingNote(session.date, allDates) : null;
  return `<div class="screen${doneSets === totalSets && totalSets > 0 ? ' is-complete' : ''}" data-testid="screen-today">
    <section class="hero">
      <div class="hero-top"><span class="kicker">${preview ? 'Preview' : 'Next session'}</span><span class="hero-actions">${tag}${upcoming.length > 1 ? '<button class="text-btn" data-action="open-picker">Switch</button>' : ''}</span></div>
      <div class="hero-date">${esc(session.dateLabel)}</div>
      <div class="hero-sub"><span>${esc(session.template)}</span><span>·</span><span class="mono">${esc(session.sessionId)}</span></div>
      <div class="progress"><div class="num">${doneSets}<small>/ ${totalSets} work sets</small></div><div class="bar-track" role="progressbar" aria-valuemin="0" aria-valuemax="${totalSets}" aria-valuenow="${doneSets}" aria-label="Work sets logged"><div class="bar-fill" style="width:${pct}%"></div></div></div>
      ${preview ? '<button class="text-btn" data-action="clear-preview">Back to next session</button>' : ''}
      ${spacing ? `<div class="${spacing.ok ? 'rule-ok' : 'rule-bad'}">${esc(spacing.text)}</div>` : ''}
    </section>
    ${cards}
    <p class="fine" style="margin-top:14px">Tap a row when you hit it as planned. Use ± to change weight, reps, or add a note. Optional lifts can be left blank.</p>
    <div class="inline-action"><button class="primary" data-action="finish" data-testid="finish-sync">Finish &amp; Sync Session</button></div>
  </div>`;
}

function emptyToday(hasSynced: boolean, caughtUp: boolean): string {
  if (!hasSynced) {
    return `<div class="screen" data-testid="screen-today"><div class="card empty-state"><h2>No workout loaded</h2><p class="fine">Sets stay on this phone. Sign in and sync Workouts v2 to load the next session from Plan.</p><button class="primary" data-action="goto-sync">Set up sync</button></div></div>`;
  }
  if (caughtUp) {
    return `<div class="screen" data-testid="screen-today"><div class="card empty-state"><h2>No session waiting</h2><p class="fine">The next workout shows up here when the coach adds it on Plan. Finished sessions are on Trends.</p><button class="secondary" data-action="tab" data-tab="plan">Open Plan</button></div></div>`;
  }
  return `<div class="screen" data-testid="screen-today"><div class="card empty-state"><h2>No session waiting</h2><p class="fine">Sync again to pull the latest Plan.</p><button class="primary" data-action="goto-sync">Sync</button></div></div>`;
}

function liftCard(
  input: TodayInput,
  sessionId: string,
  date: string,
  template: string,
  row: import('../domain/types.ts').PlanRow,
  index: number,
): string {
  const warm = planWarmup(row.exercise, row.targetWeight, input.warmups, input.barWeight, input.rounding);
  const open = input.warmOpen[row.exercise] ?? index === 0;
  const warmBody = warm.steps.length
    ? `<ol class="warm-steps">${warm.steps
        .map(
          (step) =>
            `<li class="warm-step"><span class="warm-load">${esc(step.chip)}</span><span class="warm-plates">${esc(plateText(step.label))}</span></li>`,
        )
        .join('')}</ol><p class="warm-note">${esc(warm.note)}</p>`
    : `<p class="warm-note${warm.note === 'none' ? '' : ' is-instruction'}">${esc(warm.note === 'none' ? 'No warm-up for this lift. Not logged.' : warm.note)}</p>`;
  const summary =
    warm.note === 'none' ? 'No warm-up' : warm.steps.length ? `Warm-up · ${warm.steps.length} steps` : 'Warm-up';
  const sets = Array.from({ length: row.sets }, (_, setIndex) => setRow(input.drafts, sessionId, date, template, row, setIndex + 1)).join('');
  const target = `${liftWeightLabel(row.exercise, row.targetWeight)}<small> · ${row.sets}×${esc(formatReps(row.reps))}</small>`;
  return `<article class="lift" data-testid="lift-card" data-exercise="${esc(row.exercise)}">
    <div class="lift-head"><div><h2 class="lift-name">${esc(row.exercise)}${row.optional ? ' <span class="tag">Optional</span>' : ''}</h2><div class="lift-var">${esc(displayVariant(row))}</div></div>
    <div class="lift-target"><div class="kicker">Target</div><div class="num">${target}</div></div></div>
    <details class="warm" data-warm="${esc(row.exercise)}"${open && warm.note !== 'none' ? ' open' : ''}><summary><span>${esc(summary)}</span>${ICON.chev}</summary>${warmBody}</details>
    <ul class="sets">${sets}</ul>
  </article>`;
}

function setRow(drafts: readonly Draft[], sessionId: string, date: string, template: string, row: import('../domain/types.ts').PlanRow, setNumber: number): string {
  const draft = draftFor(drafts, sessionId, row.exercise, setNumber);
  const min = targetMinReps(row.reps);
  const max = targetMaxReps(row.reps);
  const done = Boolean(draft?.done);
  const weight = done ? draft?.weight ?? row.targetWeight : row.targetWeight;
  const reps = done ? draft?.reps ?? min : null;
  const short = done && reps != null && min != null && reps < min;
  const adjusted = done && !short && isAdjusted(weight, reps, row.targetWeight, min, max);
  const planned = `${liftWeightLabel(row.exercise, row.targetWeight)} × ${formatReps(row.reps)}`;
  const actual = `${liftWeightLabel(row.exercise, weight)} × ${reps == null ? formatReps(row.reps) : formatWeight(reps)}`;
  const value = done && (short || adjusted) ? `<s>${esc(planned)}</s>${esc(actual)}` : esc(done ? actual : planned);
  const state = !done ? 'Tap when done' : short ? `Short · ${formatWeight(reps ?? 0)} of ${formatReps(row.reps)} reps` : adjusted ? 'Done · adjusted' : 'Done as planned';
  const id = logKey(sessionId, row.exercise, setNumber);
  const note = draft?.notes ? `<span class="set-note">“${esc(draft.notes)}”</span>` : '';
  const range = min != null && max != null && min !== max;
  return `<li class="set${done ? ' done' : ''}${short ? ' short' : ''}" data-testid="set-row">
    <button class="set-main" data-action="toggle-set" data-id="${esc(id)}" data-session="${esc(sessionId)}" data-date="${esc(date)}" data-template="${esc(template)}" data-exercise="${esc(row.exercise)}" data-set="${setNumber}" data-range="${range ? 'yes' : 'no'}" aria-pressed="${done}" aria-label="${esc(row.exercise)} set ${setNumber}">
      <span class="check">${ICON.check}</span>
      <span class="set-copy"><span class="set-name">Set ${setNumber} · <span class="set-state">${esc(state)}</span></span><span class="set-val">${value}</span>${note}</span>
    </button>
    <button class="set-edit" data-action="edit-set" data-id="${esc(id)}" data-session="${esc(sessionId)}" data-date="${esc(date)}" data-template="${esc(template)}" data-exercise="${esc(row.exercise)}" data-set="${setNumber}" aria-label="Adjust ${esc(row.exercise)} set ${setNumber}">±</button>
  </li>`;
}

function plateText(label: string): string {
  if (label === 'bar') return 'bar';
  return label.endsWith('/s') ? `${label.slice(0, -2)} / side` : label;
}

function isAdjusted(
  weight: number | null | undefined,
  reps: number | null | undefined,
  targetWeight: number | null,
  min: number | null,
  max: number | null,
): boolean {
  const weightChanged = targetWeight != null && weight != null && Math.abs(weight - targetWeight) > 0.001;
  const repsChanged =
    reps != null && min != null && (max != null && max !== min ? reps > max : reps !== min);
  return weightChanged || repsChanged;
}
