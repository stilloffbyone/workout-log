import { parseSheetDate } from './dates.ts';
import { formatWeight } from './format.ts';
import { DEFAULT_WARMUPS } from './warmup.ts';
import {
  logKey,
  type Approval,
  type CoachEntry,
  type Draft,
  type LoggedSet,
  type PlanRow,
  type ProgramBasis,
  type SheetSnapshot,
  type WarmupLift,
  type WarmupTable,
} from './types.ts';

export interface ValueRange {
  range?: string;
  values?: unknown[][];
}

const LOG_HEADERS = [
  'Date',
  'Session ID',
  'Template',
  'Exercise',
  'Set #',
  'Weight',
  'Reps',
  'Duration (sec)',
  'RPE',
  'Notes',
] as const;

export function parseSnapshot(ranges: readonly ValueRange[]): SheetSnapshot {
  return {
    basis: parseBasis(valuesMatching(ranges, 'Plan!A1:')),
    warmups: parseWarmups(valuesMatching(ranges, 'Warmups!A4:'), valuesMatching(ranges, 'Warmups!A9:')),
    plan: parsePlan(valuesMatching(ranges, 'Plan!A18:'), 18),
    coach: parseCoach(valuesMatching(ranges, 'Coach Log!'), 3),
    log: parseLog(valuesMatching(ranges, 'Log!')),
    sessionIds: parseSessionIds(valuesMatching(ranges, 'Sessions!')),
  };
}

export function parseBasis(values: unknown[][]): ProgramBasis {
  const summary = String(values[1]?.[0] ?? '').trim();
  const elements: ProgramBasis['elements'] = [];
  for (let index = 4; index < values.length; index += 1) {
    const row = values[index] ?? [];
    const element = String(row[0] ?? '').trim();
    const what = String(row[1] ?? '').trim();
    if (!element || !what) continue;
    elements.push({ element, what, source: String(row[2] ?? '').trim() });
  }
  return { summary, elements };
}

export function parseWarmups(scalars: unknown[][], table: unknown[][]): WarmupTable {
  let barWeight = DEFAULT_WARMUPS.barWeight;
  let rounding = DEFAULT_WARMUPS.rounding;
  let minJump = DEFAULT_WARMUPS.minJump;
  for (const row of scalars) {
    const label = String(row[0] ?? '').toLowerCase();
    const value = parseNumber(row[1]);
    if (value == null) continue;
    if (label.startsWith('bar')) barWeight = value;
    else if (label.startsWith('rounding')) rounding = value;
    else if (label.startsWith('minimum')) minJump = value;
  }
  const lifts = parseWarmupLifts(table);
  return { barWeight, rounding, minJump, lifts: lifts.length ? lifts : DEFAULT_WARMUPS.lifts };
}

export function parsePlan(values: unknown[][], startRow: number): PlanRow[] {
  if (values.length < 2) return [];
  const header = indexMap(values[0] ?? []);
  const rows: PlanRow[] = [];
  for (let index = 1; index < values.length; index += 1) {
    const cells = values[index] ?? [];
    const sessionId = text(pick(cells, header, 'Session ID'));
    const exercise = text(pick(cells, header, 'Exercise'));
    if (!sessionId || !exercise) continue;
    const sets = parseNumber(pick(cells, header, 'Sets'));
    rows.push({
      rowNumber: startRow + index,
      sessionId,
      date: parseSheetDate(pick(cells, header, 'Planned Date')),
      template: text(pick(cells, header, 'Template')),
      order: parseNumber(pick(cells, header, 'Order')) ?? index,
      exercise,
      targetWeight: parseNumber(pick(cells, header, 'Target Weight')),
      sets: sets ?? 0,
      reps: parseRepsCell(pick(cells, header, 'Reps')),
      warmupSummary: text(pick(cells, header, 'Warmup summary')),
      status: text(pick(cells, header, 'Status')).toLowerCase(),
      changedBy: text(pick(cells, header, 'Changed By')),
      changeReason: text(pick(cells, header, 'Change Reason')),
      changedOn: parseSheetDate(pick(cells, header, 'Changed On')) || text(pick(cells, header, 'Changed On')),
      tentative: isYes(pick(cells, header, 'Date tentative')),
      optional: isYes(pick(cells, header, 'Optional')),
      variant: text(pick(cells, header, 'Variant / notes')),
      outcome: text(pick(cells, header, 'Outcome')),
      dirty: false,
    });
  }
  return rows;
}

export function parseCoach(values: unknown[][], startRow: number): CoachEntry[] {
  if (values.length < 2) return [];
  const header = indexMap(values[0] ?? []);
  const entries: CoachEntry[] = [];
  for (let index = 1; index < values.length; index += 1) {
    const cells = values[index] ?? [];
    const observation = text(pick(cells, header, 'Observation'));
    const action = text(pick(cells, header, 'Action'));
    const dateRaw = pick(cells, header, 'Date');
    const date = parseSheetDate(dateRaw) || text(dateRaw);
    const type = text(pick(cells, header, 'Type'));
    if (!date && !type && !observation && !action) continue;
    entries.push({
      rowNumber: startRow + index,
      date,
      type,
      lift: text(pick(cells, header, 'Lift')),
      observation,
      rule: text(pick(cells, header, 'Rule applied (book ref)')),
      action,
      approved: text(pick(cells, header, 'Approved by user')),
      pendingApproval: null,
    });
  }
  return entries;
}

export function parseLog(values: unknown[][]): LoggedSet[] {
  if (values.length < 2) return [];
  const header = indexMap(values[0] ?? []);
  const sets: LoggedSet[] = [];
  const seen = new Set<string>();
  for (let index = 1; index < values.length; index += 1) {
    const cells = values[index] ?? [];
    const sessionId = text(pick(cells, header, 'Session ID'));
    const exercise = text(pick(cells, header, 'Exercise'));
    const setNumber = parseNumber(pick(cells, header, 'Set #'));
    if (!sessionId || !exercise || setNumber == null) continue;
    const id = logKey(sessionId, exercise, setNumber);
    if (seen.has(id)) continue;
    seen.add(id);
    const dateRaw = pick(cells, header, 'Date');
    sets.push({
      id,
      date: parseSheetDate(dateRaw) || text(dateRaw),
      sessionId,
      template: text(pick(cells, header, 'Template')),
      exercise,
      setNumber,
      weight: parseNumber(pick(cells, header, 'Weight')),
      reps: parseNumber(pick(cells, header, 'Reps')),
      duration: parseNumber(pick(cells, header, 'Duration (sec)')),
      rpe: parseNumber(pick(cells, header, 'RPE')),
      notes: text(pick(cells, header, 'Notes')),
    });
  }
  return sets;
}

export function parseSessionIds(values: unknown[][]): string[] {
  const ids: string[] = [];
  for (const row of values.slice(1)) {
    const id = text(row?.[0]).trim();
    if (!id || id.toLowerCase() === 'session id') continue;
    ids.push(id);
  }
  return ids;
}

/** Columns A–J only. Formula columns K onward (volume, e1RM, readiness lookups) are never sent. */
export function logValues(set: LoggedSet | Draft): (string | number)[] {
  const row: (string | number)[] = [
    'date' in set ? set.date : '',
    set.sessionId,
    set.template,
    set.exercise,
    set.setNumber,
    set.weight ?? '',
    set.reps ?? '',
    'duration' in set ? (set.duration ?? '') : '',
    'rpe' in set ? (set.rpe ?? '') : '',
    set.notes,
  ];
  if (row.length !== LOG_HEADERS.length) throw new Error('Log rows must be columns A through J.');
  return row;
}

export function draftToLogged(draft: Draft): LoggedSet {
  return {
    id: draft.id,
    date: draft.date,
    sessionId: draft.sessionId,
    template: draft.template,
    exercise: draft.exercise,
    setNumber: draft.setNumber,
    weight: draft.weight,
    reps: draft.reps,
    duration: null,
    rpe: null,
    notes: draft.notes,
  };
}

export function setsToAppend(drafts: readonly Draft[], remote: readonly LoggedSet[]): Draft[] {
  const have = new Set(remote.map((set) => set.id));
  const seen = new Set<string>();
  const rows: Draft[] = [];
  for (const draft of drafts) {
    if (!draft.done || draft.synced) continue;
    if (have.has(draft.id) || seen.has(draft.id)) continue;
    seen.add(draft.id);
    rows.push(draft);
  }
  return rows.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.sessionId.localeCompare(b.sessionId) ||
      a.exercise.localeCompare(b.exercise) ||
      a.setNumber - b.setNumber,
  );
}

export interface SessionAppend {
  sessionId: string;
  date: string;
  template: string;
}

export function sessionsToAppend(
  finishedIds: readonly string[],
  uploaded: readonly Draft[],
  knownIds: readonly string[],
  plan: readonly PlanRow[],
  drafts: readonly Draft[],
): SessionAppend[] {
  const known = new Set(knownIds);
  const ids = new Set<string>([...finishedIds, ...uploaded.map((draft) => draft.sessionId)]);
  const rows: SessionAppend[] = [];
  for (const sessionId of ids) {
    if (!sessionId || known.has(sessionId)) continue;
    const planned = plan.find((row) => row.sessionId === sessionId);
    const draft = drafts.find((item) => item.sessionId === sessionId);
    const date = planned?.date || draft?.date || '';
    const template = planned?.template || draft?.template || '';
    if (!date || !template) continue;
    rows.push({ sessionId, date, template });
  }
  return rows;
}

/** Sessions paste block is A–I. J and K on that tab are formulas. */
export function sessionValues(row: SessionAppend): string[] {
  return [row.date, row.sessionId, row.template, '', '', '', '', '', ''];
}

export function planStatusUpdates(plan: readonly PlanRow[]): { range: string; values: string[][] }[] {
  return plan
    .filter((row) => row.dirty)
    .map((row) => ({ range: `Plan!J${row.rowNumber}`, values: [['done']] }));
}

export function coachUpdates(coach: readonly CoachEntry[]): { range: string; values: string[][] }[] {
  return coach
    .filter((entry): entry is CoachEntry & { pendingApproval: Approval } => entry.pendingApproval != null)
    .map((entry) => ({ range: a1('Coach Log', `G${entry.rowNumber}`), values: [[entry.pendingApproval]] }));
}

export function mergePulledPlan(remote: readonly PlanRow[], finishedIds: readonly string[]): PlanRow[] {
  const finished = new Set(finishedIds);
  return remote.map((row) => {
    if (!finished.has(row.sessionId)) return { ...row, dirty: false };
    return { ...row, status: 'done', dirty: row.status !== 'done' };
  });
}

export function mergePulledCoach(remote: readonly CoachEntry[], local: readonly CoachEntry[]): CoachEntry[] {
  const pending = new Map(
    local.filter((entry) => entry.pendingApproval).map((entry) => [entry.rowNumber, entry.pendingApproval] as const),
  );
  return remote.map((entry) => {
    const choice = pending.get(entry.rowNumber);
    if (!choice) return { ...entry, pendingApproval: null };
    if (entry.approved.trim().toUpperCase() === choice) return { ...entry, pendingApproval: null, approved: choice };
    return { ...entry, pendingApproval: choice, approved: entry.approved || choice };
  });
}

export function pendingProposals(coach: readonly CoachEntry[]): CoachEntry[] {
  return coach.filter((entry) => !entry.approved.trim() && !entry.pendingApproval);
}

export function a1(sheet: string, cell: string): string {
  if (sheet.includes(' ') || sheet.includes("'")) return `'${sheet.replaceAll("'", "''")}'!${cell}`;
  return `${sheet}!${cell}`;
}

export function basisHeadline(summary: string): { tag: string; title: string } {
  const late = /late-novice/i.test(summary);
  const starting = /starting strength/i.test(summary);
  const sentence = summary.split(/(?<=\.)\s/)[0]?.trim() ?? '';
  return {
    tag: late ? 'Late-novice linear progression' : 'Program basis',
    title: starting ? 'Starting Strength-style, coach-adjusted' : sentence || 'Training plan',
  };
}

export function basisFacts(elements: ProgramBasis['elements']): { kicker: string; value: string }[] {
  const facts = [
    fact(elements, /light squat/i, 'Squat', (what) => (/80%/.test(what) ? 'Light on B (80%)' : clip(what))),
    fact(elements, /chin/i, 'Chins', (what) => (/A day/i.test(what) ? 'On A days' : clip(what))),
    fact(elements, /48 h|48h|scheduling/i, 'Spacing', (what) => (/48/.test(what) ? '≥ 48 h apart' : clip(what))),
    fact(elements, /at most 3|3 in 7/i, 'Frequency', () => 'Max 3 in 7 days'),
  ];
  return facts.filter((item): item is { kicker: string; value: string } => item != null);
}

export function variantLabel(variant: string): string {
  const textValue = variant.toLowerCase();
  if (textValue.includes('light')) return 'Light · 80%';
  if (textValue.includes('rebuild')) return 'Rebuild';
  return 'Work sets';
}

export function isLightVariant(variant: string): boolean {
  return variant.toLowerCase().includes('light');
}

function parseWarmupLifts(values: unknown[][]): WarmupLift[] {
  if (values.length < 2) return [];
  const header = indexMap(values[0] ?? []);
  const lifts: WarmupLift[] = [];
  for (const cells of values.slice(1)) {
    const exercise = text(pick(cells ?? [], header, 'Lift'));
    if (!exercise) continue;
    lifts.push({
      exercise,
      firstWeight: parseNumber(pick(cells ?? [], header, 'First weight (lb)')) ?? 45,
      emptySets: parseNumber(pick(cells ?? [], header, 'Empty-bar sets')) ?? 2,
      emptyReps: parseNumber(pick(cells ?? [], header, 'Empty-bar reps')) ?? 5,
      extraEmpty: parseNumber(pick(cells ?? [], header, 'Extra empty sets (shoulder or injury)')) ?? 0,
      steps: [1, 2, 3].map((step) => ({
        pct: parseNumber(pick(cells ?? [], header, `Step ${step} %`)) ?? 0,
        reps: parseNumber(pick(cells ?? [], header, `Step ${step} reps`)) ?? 0,
      })),
    });
  }
  return lifts;
}

function fact(
  elements: ProgramBasis['elements'],
  pattern: RegExp,
  kicker: string,
  value: (what: string) => string,
): { kicker: string; value: string } | null {
  const match = elements.find((element) => pattern.test(element.element) || pattern.test(element.what));
  if (!match) return null;
  return { kicker, value: value(match.what) };
}

function clip(textValue: string): string {
  const sentence = textValue.split(/(?<=\.)\s/)[0] ?? textValue;
  return sentence.length > 42 ? `${sentence.slice(0, 41)}…` : sentence;
}

function valuesMatching(ranges: readonly ValueRange[], prefix: string): unknown[][] {
  const found = ranges.find((range) => (range.range ?? '').replaceAll("'", '').startsWith(prefix));
  return found?.values ?? [];
}

function indexMap(header: unknown[]): Map<string, number> {
  const map = new Map<string, number>();
  header.forEach((cell, index) => {
    const name = text(cell).toLowerCase();
    if (name && !map.has(name)) map.set(name, index);
  });
  return map;
}

function pick(row: unknown[], header: Map<string, number>, name: string): unknown {
  const index = header.get(name.toLowerCase());
  if (index == null) return '';
  return row[index] ?? '';
}

function text(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return formatWeight(value);
  return String(value).trim();
}

export function parseNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function parseRepsCell(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) return formatWeight(value);
  if (typeof value === 'string') return value.trim();
  return '';
}

function isYes(value: unknown): boolean {
  return text(value).toUpperCase() === 'Y';
}
