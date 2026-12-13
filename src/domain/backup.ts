import type { CoachEntry, Draft, LoggedSet, Meta, PlanRow, ProgramBasis, Settings, WarmupTable } from './types.ts';

export interface BackupFile {
  app: 'workout-log';
  version: 1;
  exportedAt: string;
  settings: Omit<Settings, 'id'>;
  lastSyncAt: string | null;
  finishedSessionIds: string[];
  basis: ProgramBasis | null;
  warmups: WarmupTable | null;
  plan: PlanRow[];
  coach: CoachEntry[];
  log: LoggedSet[];
  drafts: Draft[];
}

const CSV_HEADER = 'Date,Session ID,Template,Exercise,Set #,Weight,Reps,Duration (sec),RPE,Notes';

export function buildBackup(input: {
  settings: Settings;
  meta: Meta;
  basis: ProgramBasis | null;
  warmups: WarmupTable | null;
  plan: PlanRow[];
  coach: CoachEntry[];
  log: LoggedSet[];
  drafts: Draft[];
  exportedAt?: string;
}): BackupFile {
  const settings: Omit<Settings, 'id'> = {
    theme: input.settings.theme,
    barWeight: input.settings.barWeight,
    rounding: input.settings.rounding,
    spreadsheetId: input.settings.spreadsheetId,
    clientId: input.settings.clientId,
    previewSessionId: input.settings.previewSessionId,
  };
  return {
    app: 'workout-log',
    version: 1,
    exportedAt: input.exportedAt ?? new Date().toISOString(),
    settings,
    lastSyncAt: input.meta.lastSyncAt,
    finishedSessionIds: input.meta.finishedSessionIds,
    basis: input.basis,
    warmups: input.warmups,
    plan: input.plan,
    coach: input.coach,
    log: input.log,
    drafts: input.drafts,
  };
}

/** One row per work set, in the Log tab's column order. Warm-ups are not included. */
export function logCsv(sets: readonly LoggedSet[]): string {
  const ordered = [...sets].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.sessionId.localeCompare(b.sessionId) ||
      a.exercise.localeCompare(b.exercise) ||
      a.setNumber - b.setNumber,
  );
  const lines = ordered.map((set) =>
    [
      set.date,
      set.sessionId,
      set.template,
      set.exercise,
      String(set.setNumber),
      set.weight ?? '',
      set.reps ?? '',
      set.duration ?? '',
      set.rpe ?? '',
      set.notes,
    ]
      .map(csvCell)
      .join(','),
  );
  return [CSV_HEADER, ...lines].join('\n');
}

export function csvHeader(): string {
  return CSV_HEADER;
}

function csvCell(value: string | number): string {
  const text = String(value);
  if (/[",\n]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}
