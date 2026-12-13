export type ThemePreference = 'system' | 'dark' | 'light';
export type TabName = 'today' | 'plan' | 'trends' | 'settings';
export type Approval = 'Y' | 'N';

export interface Settings {
  id: 'settings';
  theme: ThemePreference;
  barWeight: number;
  rounding: number;
  spreadsheetId: string;
  clientId: string;
  previewSessionId: string | null;
}

export interface Meta {
  id: 'meta';
  installedAt: string;
  lastSyncAt: string | null;
  token: string | null;
  tokenExpiresAt: number | null;
  finishedSessionIds: string[];
}

export interface ProgramBasis {
  summary: string;
  elements: { element: string; what: string; source: string }[];
}

export interface WarmupStepSpec {
  pct: number;
  reps: number;
}

export interface WarmupLift {
  exercise: string;
  firstWeight: number;
  emptySets: number;
  emptyReps: number;
  extraEmpty: number;
  steps: WarmupStepSpec[];
}

export interface WarmupTable {
  barWeight: number;
  rounding: number;
  minJump: number;
  lifts: WarmupLift[];
}

export interface PlanRow {
  rowNumber: number;
  sessionId: string;
  date: string;
  template: string;
  order: number;
  exercise: string;
  targetWeight: number | null;
  sets: number;
  reps: string;
  warmupSummary: string;
  status: string;
  changedBy: string;
  changeReason: string;
  changedOn: string;
  tentative: boolean;
  optional: boolean;
  variant: string;
  outcome: string;
  dirty: boolean;
}

export interface CoachEntry {
  rowNumber: number;
  date: string;
  type: string;
  lift: string;
  observation: string;
  rule: string;
  action: string;
  approved: string;
  pendingApproval: Approval | null;
}

export interface LoggedSet {
  id: string;
  date: string;
  sessionId: string;
  template: string;
  exercise: string;
  setNumber: number;
  weight: number | null;
  reps: number | null;
  duration: number | null;
  rpe: number | null;
  notes: string;
}

export interface Draft {
  id: string;
  sessionId: string;
  date: string;
  template: string;
  exercise: string;
  setNumber: number;
  weight: number | null;
  reps: number | null;
  notes: string;
  done: boolean;
  synced: boolean;
}

export interface SheetSnapshot {
  basis: ProgramBasis;
  warmups: WarmupTable;
  plan: PlanRow[];
  coach: CoachEntry[];
  log: LoggedSet[];
  sessionIds: string[];
}

export const SETTINGS_ID = 'settings' as const;
export const META_ID = 'meta' as const;
export const BASIS_ID = 'basis' as const;
export const WARMUPS_ID = 'warmups' as const;
export const SESSIONS_ID = 'sessions' as const;

export function logKey(sessionId: string, exercise: string, setNumber: number): string {
  return `${sessionId}|${exercise}|${setNumber}`;
}
