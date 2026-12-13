import { addDays, daysBetween, formatMonthDay, formatPlanDate, formatSessionDate } from './dates.ts';
import { formatScheme, formatWeight } from './format.ts';
import { isLightVariant, variantLabel } from './sheets.ts';
import type { Draft, PlanRow } from './types.ts';

export interface SessionGroup {
  sessionId: string;
  date: string;
  dateLabel: string;
  planDateLabel: string;
  template: string;
  tentative: boolean;
  status: string;
  rows: PlanRow[];
}

export interface SpacingNote {
  ok: boolean;
  text: string;
}

export function groupSessions(rows: readonly PlanRow[]): SessionGroup[] {
  const map = new Map<string, PlanRow[]>();
  for (const row of rows) {
    const list = map.get(row.sessionId) ?? [];
    list.push(row);
    map.set(row.sessionId, list);
  }
  const groups: SessionGroup[] = [];
  for (const [sessionId, list] of map) {
    const ordered = [...list].sort((a, b) => a.order - b.order);
    const first = ordered[0];
    if (!first) continue;
    groups.push({
      sessionId,
      date: first.date,
      dateLabel: first.date ? formatSessionDate(first.date) : sessionId,
      planDateLabel: first.date ? formatPlanDate(first.date) : sessionId,
      template: first.template,
      tentative: ordered.some((row) => row.tentative),
      status: first.status,
      rows: ordered,
    });
  }
  return groups.sort((a, b) => a.date.localeCompare(b.date) || a.sessionId.localeCompare(b.sessionId));
}

export function upcomingSessions(plan: readonly PlanRow[], finishedIds: readonly string[]): SessionGroup[] {
  const finished = new Set(finishedIds);
  return groupSessions(plan.filter((row) => row.status !== 'done' && !finished.has(row.sessionId)));
}

export function activeSession(upcoming: readonly SessionGroup[], previewId: string | null): SessionGroup | null {
  if (previewId) {
    const preview = upcoming.find((session) => session.sessionId === previewId);
    if (preview) return preview;
  }
  return upcoming[0] ?? null;
}

export function spacingNote(date: string, allDates: readonly string[]): SpacingNote {
  const unique = [...new Set(allDates.filter(Boolean))].sort();
  const previous = unique.filter((item) => item < date).at(-1) ?? null;
  if (!previous) return { ok: true, text: 'First session on the plan' };
  const gap = daysBetween(previous, date);
  const windowStart = addDays(date, -6);
  const inWindow = unique.filter((item) => item >= windowStart && item <= date).length;
  if (gap < 2) return { ok: false, text: `${gap * 24} h after ${formatMonthDay(previous)}` };
  if (inWindow > 3) return { ok: false, text: `${inWindow} sessions in 7 days` };
  return { ok: true, text: `48 h after ${formatMonthDay(previous)} ✓` };
}

export function liftWeightLabel(exercise: string, weight: number | null): string {
  if (weight == null) return 'BW';
  if (exercise === 'Weighted Chin-Up') return `+${formatWeight(weight)} lb`;
  return `${formatWeight(weight)} lb`;
}

export function schemeLabel(sets: number, reps: string): string {
  return formatScheme(sets, reps);
}

export function displayVariant(row: PlanRow): string {
  return variantLabel(row.variant);
}

export function rowIsLight(row: PlanRow | undefined): boolean {
  return row ? isLightVariant(row.variant) : false;
}

export function draftFor(drafts: readonly Draft[], sessionId: string, exercise: string, setNumber: number): Draft | undefined {
  return drafts.find((draft) => draft.sessionId === sessionId && draft.exercise === exercise && draft.setNumber === setNumber);
}

export function shortTemplate(template: string): string {
  return template.replace(/^Workout\s+/i, '');
}
