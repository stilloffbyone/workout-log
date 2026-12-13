import { formatMonthDay, formatMonthDayLong, formatPlanDate } from './dates.ts';
import { epley, format1rm, formatWeight, targetMinReps } from './format.ts';
import { draftToLogged } from './sheets.ts';
import { rowIsLight, shortTemplate } from './session.ts';
import type { Draft, LoggedSet, PlanRow } from './types.ts';

export const TREND_LIFTS = [
  { id: 'Squat', label: 'Squat' },
  { id: 'Press', label: 'Press' },
  { id: 'Bench Press', label: 'Bench' },
  { id: 'Deadlift', label: 'Deadlift' },
  { id: 'Weighted Chin-Up', label: 'Chins' },
] as const;

export type TrendLiftId = (typeof TREND_LIFTS)[number]['id'];

export interface ChartPoint {
  label: string;
  value: number;
  detail: string;
  missed: boolean;
  weight: number | null;
  sessionId: string;
}

export interface LiftTrend {
  mode: 'weight' | 'reps';
  workWeight: string;
  est: string;
  last: string;
  lastDate: string;
  note: string;
  chartTitle: string;
  points: ChartPoint[];
}

export interface HistoryLine {
  label: string;
  value: string;
  bad: boolean;
}

export interface HistorySession {
  sessionId: string;
  date: string;
  title: string;
  subtitle: string;
  tag: 'Clean' | 'Missed reps' | 'Missed set';
  lines: HistoryLine[];
}

const EXERCISE_ORDER = ['Squat', 'Bench Press', 'Press', 'Deadlift', 'Weighted Chin-Up', 'Back Extension'];

export function setsForTrends(
  remote: readonly LoggedSet[],
  drafts: readonly Draft[],
  plan: readonly PlanRow[],
  finishedIds: readonly string[],
): LoggedSet[] {
  const visible = new Set(finishedIds);
  const planned = new Set<string>();
  for (const row of plan) {
    planned.add(row.sessionId);
    if (row.status === 'done') visible.add(row.sessionId);
  }
  const merged = new Map<string, LoggedSet>();
  for (const set of remote) merged.set(set.id, set);
  for (const draft of drafts) {
    if (!draft.done) continue;
    merged.set(draft.id, draftToLogged(draft));
  }
  return [...merged.values()].filter((set) => visible.has(set.sessionId) || !planned.has(set.sessionId));
}

export function buildLiftTrend(exercise: TrendLiftId, sets: readonly LoggedSet[], plan: readonly PlanRow[]): LiftTrend {
  const planByKey = planIndex(plan);
  const sessions = groupExercise(sets, exercise)
    .filter((session) => {
      if (exercise !== 'Squat') return true;
      return !rowIsLight(planByKey.get(`${session.sessionId}|${exercise}`));
    })
    .slice(-12);
  const chin = exercise === 'Weighted Chin-Up';
  const weights = new Set(sessions.map((session) => session.topWeight).filter((weight): weight is number => weight != null));
  const mode: 'weight' | 'reps' = chin && weights.size <= 1 ? 'reps' : 'weight';
  const points: ChartPoint[] = sessions.map((session) => {
    const planned = planByKey.get(`${session.sessionId}|${exercise}`);
    const missed = isMiss(session.reps, planned?.reps ?? null, planned?.sets ?? null);
    const value = mode === 'reps' ? Math.max(...session.reps, 0) : (session.topWeight ?? 0);
    return {
      label: session.date ? formatMonthDay(session.date) : session.sessionId,
      value,
      detail: performanceDetail(exercise, session.topWeight, session.reps),
      missed: missed.missedReps || missed.missedSet,
      weight: session.topWeight,
      sessionId: session.sessionId,
    };
  });
  const last = sessions.at(-1);
  const est = !last || mode === 'reps' || last.topWeight == null ? '—' : format1rm(bestEpley(last));
  const load = last?.topWeight;
  return {
    mode,
    workWeight: load == null ? '—' : chin ? `+${formatWeight(load)}` : formatWeight(load),
    est,
    last: last ? compactPerformance(exercise, last.topWeight, last.reps) : '—',
    lastDate: last?.date ? formatMonthDayLong(last.date) : '',
    note: mode === 'reps' ? `Chart shows reps per set at +${formatWeight(load ?? 0)} lb` : 'Est. 1RM = Epley on the top set',
    chartTitle:
      mode === 'reps'
        ? `Reps per set @ +${formatWeight(load ?? 0)} lb`
        : `${labelFor(exercise)} work weight`,
    points,
  };
}

export function recentSessions(sets: readonly LoggedSet[], plan: readonly PlanRow[]): HistorySession[] {
  const planByKey = planIndex(plan);
  const bySession = new Map<string, LoggedSet[]>();
  for (const set of sets) {
    const list = bySession.get(set.sessionId) ?? [];
    list.push(set);
    bySession.set(set.sessionId, list);
  }
  const sessions: HistorySession[] = [];
  for (const [sessionId, rows] of bySession) {
    const ordered = [...rows].sort((a, b) => exerciseRank(a.exercise) - exerciseRank(b.exercise) || a.setNumber - b.setNumber);
    const first = ordered[0];
    if (!first) continue;
    const byExercise = new Map<string, LoggedSet[]>();
    for (const row of ordered) {
      const list = byExercise.get(row.exercise) ?? [];
      list.push(row);
      byExercise.set(row.exercise, list);
    }
    const lines: HistoryLine[] = [];
    let missedReps = false;
    let missedSet = false;
    const exercises = [...byExercise.keys()].sort((a, b) => exerciseRank(a) - exerciseRank(b));
    for (const exercise of exercises) {
      const exerciseSets = (byExercise.get(exercise) ?? []).sort((a, b) => a.setNumber - b.setNumber);
      const planned = planByKey.get(`${sessionId}|${exercise}`);
      const reps = exerciseSets.map((set) => set.reps).filter((reps): reps is number => reps != null);
      const top = topWeight(exerciseSets);
      const miss = isMiss(reps, planned?.reps ?? null, planned && !planned.optional ? planned.sets : null);
      if (miss.missedReps) missedReps = true;
      if (miss.missedSet) missedSet = true;
      const light = rowIsLight(planned);
      lines.push({
        label: light ? `${exercise} (light)` : exercise,
        value: performanceDetail(exercise, top, reps),
        bad: miss.missedReps || miss.missedSet,
      });
    }
    const required = plan.filter((row) => row.sessionId === sessionId && !row.optional);
    for (const row of required) {
      if (byExercise.has(row.exercise)) continue;
      missedSet = true;
      lines.push({ label: row.exercise, value: 'not logged', bad: true });
    }
    lines.sort((a, b) => exerciseRank(a.label.replace(' (light)', '')) - exerciseRank(b.label.replace(' (light)', '')));
    const date = first.date;
    sessions.push({
      sessionId,
      date,
      title: `${date ? formatPlanDate(date) : sessionId} · ${shortTemplate(first.template)}`,
      subtitle: sessionId,
      tag: missedReps ? 'Missed reps' : missedSet ? 'Missed set' : 'Clean',
      lines,
    });
  }
  return sessions.sort((a, b) => b.date.localeCompare(a.date) || b.sessionId.localeCompare(a.sessionId)).slice(0, 12);
}

function groupExercise(sets: readonly LoggedSet[], exercise: string): ExerciseSession[] {
  const map = new Map<string, LoggedSet[]>();
  for (const set of sets) {
    if (set.exercise !== exercise) continue;
    const list = map.get(set.sessionId) ?? [];
    list.push(set);
    map.set(set.sessionId, list);
  }
  const sessions: ExerciseSession[] = [];
  for (const [sessionId, rows] of map) {
    const ordered = [...rows].sort((a, b) => a.setNumber - b.setNumber);
    const first = ordered[0];
    sessions.push({
      sessionId,
      date: first?.date ?? '',
      topWeight: topWeight(ordered),
      reps: ordered.map((set) => set.reps).filter((reps): reps is number => reps != null),
      sets: ordered,
    });
  }
  return sessions.sort((a, b) => a.date.localeCompare(b.date) || a.sessionId.localeCompare(b.sessionId));
}

interface ExerciseSession {
  sessionId: string;
  date: string;
  topWeight: number | null;
  reps: number[];
  sets: LoggedSet[];
}

function topWeight(sets: readonly LoggedSet[]): number | null {
  const weights = sets.map((set) => set.weight).filter((weight): weight is number => weight != null);
  if (!weights.length) return null;
  return Math.max(...weights);
}

function bestEpley(session: ExerciseSession): number {
  const atTop = session.sets.filter((set) => set.weight === session.topWeight && set.reps != null && set.reps > 0);
  const reps = atTop.length ? Math.max(...atTop.map((set) => set.reps ?? 0)) : 0;
  return epley(session.topWeight ?? 0, reps);
}

function isMiss(reps: readonly number[], targetReps: string | null, plannedSets: number | null): { missedReps: boolean; missedSet: boolean } {
  const min = targetReps ? targetMinReps(targetReps) : null;
  return {
    missedReps: min != null && reps.some((value) => value < min),
    missedSet: plannedSets != null && plannedSets > 0 && reps.length < plannedSets,
  };
}

function performanceDetail(exercise: string, weight: number | null, reps: readonly number[]): string {
  const load = weightLabel(exercise, weight);
  if (!reps.length) return load;
  return `${load} × ${reps.map((value) => formatWeight(value)).join(',')}`;
}

function compactPerformance(exercise: string, weight: number | null, reps: readonly number[]): string {
  const load = weightLabel(exercise, weight);
  if (!reps.length) return load;
  const uniform = reps.every((value) => value === reps[0]);
  if (exercise === 'Weighted Chin-Up') {
    return uniform ? `${load} × ${formatWeight(reps[0] ?? 0)}` : `${load} × ${reps.map((value) => formatWeight(value)).join(',')}`;
  }
  if (uniform && reps.length > 1) return `${load} × ${reps.length}×${formatWeight(reps[0] ?? 0)}`;
  if (uniform) return `${load} × ${formatWeight(reps[0] ?? 0)}`;
  return `${load} × ${reps.map((value) => formatWeight(value)).join(',')}`;
}

function weightLabel(exercise: string, weight: number | null): string {
  if (weight == null) return 'BW';
  if (exercise === 'Weighted Chin-Up') return `+${formatWeight(weight)}`;
  return formatWeight(weight);
}

function planIndex(plan: readonly PlanRow[]): Map<string, PlanRow> {
  const map = new Map<string, PlanRow>();
  for (const row of plan) map.set(`${row.sessionId}|${row.exercise}`, row);
  return map;
}

function exerciseRank(name: string): number {
  const index = EXERCISE_ORDER.indexOf(name);
  return index === -1 ? EXERCISE_ORDER.length : index;
}

function labelFor(exercise: string): string {
  return TREND_LIFTS.find((lift) => lift.id === exercise)?.label ?? exercise;
}
