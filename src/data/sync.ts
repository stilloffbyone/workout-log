import {
  coachUpdates,
  logValues,
  mergePulledCoach,
  mergePulledPlan,
  parseSnapshot,
  planStatusUpdates,
  sessionValues,
  sessionsToAppend,
  setsToAppend,
  type ValueRange,
} from '../domain/sheets.ts';
import type { CoachEntry, Draft, LoggedSet, PlanRow, ProgramBasis, WarmupTable } from '../domain/types.ts';

export interface SyncInput {
  spreadsheetId: string;
  token: string;
  drafts: Draft[];
  plan: PlanRow[];
  coach: CoachEntry[];
  finishedSessionIds: string[];
  knownSessionIds: string[];
}

export interface SyncResult {
  basis: ProgramBasis;
  warmups: WarmupTable;
  plan: PlanRow[];
  coach: CoachEntry[];
  remoteSets: LoggedSet[];
  knownSessionIds: string[];
  syncedDraftIds: string[];
  warning: string | null;
}

interface SheetsFailure extends Error {
  status?: number;
}

export function sheetsStatus(error: unknown): number | null {
  if (typeof error === 'object' && error !== null && 'status' in error && typeof error.status === 'number') {
    return error.status;
  }
  return null;
}

export async function syncSheets(input: SyncInput, fetchImpl: typeof fetch = fetch): Promise<SyncResult> {
  const spreadsheetId = input.spreadsheetId.trim();
  if (!spreadsheetId) throw failure('Add the Workouts v2 spreadsheet id in Settings.', 0);
  const pulled = parseSnapshot(await batchGet(spreadsheetId, input.token, fetchImpl));
  let plan = mergePulledPlan(pulled.plan, input.finishedSessionIds);
  let coach = mergePulledCoach(pulled.coach, input.coach);
  let warning: string | null = null;
  const appended = new Set<string>();
  const known = new Set([...pulled.sessionIds, ...input.knownSessionIds]);

  const logDrafts = setsToAppend(input.drafts, pulled.log);
  if (logDrafts.length) {
    try {
      await appendValues(spreadsheetId, input.token, 'Log!A:J', logDrafts.map(logValues), fetchImpl);
      for (const draft of logDrafts) appended.add(draft.id);
    } catch (error) {
      warning = message(error);
    }
  }

  if (!warning) {
    const sessionRows = sessionsToAppend(input.finishedSessionIds, logDrafts, [...known], plan, input.drafts);
    if (sessionRows.length) {
      try {
        await appendValues(spreadsheetId, input.token, 'Sessions!A:I', sessionRows.map(sessionValues), fetchImpl);
        for (const row of sessionRows) known.add(row.sessionId);
      } catch (error) {
        warning = message(error);
      }
    }
  }

  if (!warning) {
    const updates = [...planStatusUpdates(plan), ...coachUpdates(coach)];
    if (updates.length) {
      try {
        await batchUpdate(spreadsheetId, input.token, updates, fetchImpl);
        plan = plan.map((row) => (row.dirty ? { ...row, dirty: false } : row));
        coach = coach.map((entry) =>
          entry.pendingApproval ? { ...entry, approved: entry.pendingApproval, pendingApproval: null } : entry,
        );
      } catch (error) {
        warning = message(error);
      }
    }
  }

  const remoteIds = new Set(pulled.log.map((set) => set.id));
  const syncedDraftIds = [
    ...new Set(
      input.drafts.filter((draft) => draft.done && (remoteIds.has(draft.id) || appended.has(draft.id))).map((draft) => draft.id),
    ),
  ];

  return {
    basis: pulled.basis,
    warmups: pulled.warmups,
    plan,
    coach,
    remoteSets: pulled.log,
    knownSessionIds: [...known],
    syncedDraftIds,
    warning,
  };
}

const READ_RANGES = [
  'Plan!A1:F15',
  'Plan!A18:T80',
  'Warmups!A4:B6',
  'Warmups!A9:M13',
  "'Coach Log'!A3:G200",
  'Log!A:J',
  'Sessions!B:B',
];

async function batchGet(spreadsheetId: string, token: string, fetchImpl: typeof fetch): Promise<ValueRange[]> {
  const params = READ_RANGES.map((range) => `ranges=${encodeURIComponent(range)}`).join('&');
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchGet?${params}&valueRenderOption=UNFORMATTED_VALUE`;
  const body = (await request(url, token, { method: 'GET' }, fetchImpl)) as { valueRanges?: ValueRange[] };
  return body.valueRanges ?? [];
}

async function appendValues(
  spreadsheetId: string,
  token: string,
  range: string,
  values: (string | number)[][],
  fetchImpl: typeof fetch,
): Promise<void> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${encodeURIComponent(range)}:append?valueInputOption=USER_ENTERED&insertDataOption=OVERWRITE`;
  await request(url, token, { method: 'POST', body: JSON.stringify({ values }) }, fetchImpl);
}

async function batchUpdate(
  spreadsheetId: string,
  token: string,
  data: { range: string; values: string[][] }[],
  fetchImpl: typeof fetch,
): Promise<void> {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`;
  await request(
    url,
    token,
    { method: 'POST', body: JSON.stringify({ valueInputOption: 'USER_ENTERED', data }) },
    fetchImpl,
  );
}

async function request(url: string, token: string, init: RequestInit, fetchImpl: typeof fetch): Promise<unknown> {
  const response = await fetchImpl(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });
  const text = await response.text();
  let body: unknown = null;
  if (text) {
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      body = null;
    }
  }
  if (!response.ok) {
    const apiMessage =
      typeof body === 'object' && body && 'error' in body && typeof body.error === 'object' && body.error && 'message' in body.error
        ? String(body.error.message)
        : '';
    const message = response.status === 401 ? 'Sign in again. The Google session expired.' : apiMessage || `Sheets request failed (${response.status}).`;
    throw failure(message, response.status);
  }
  return body;
}

function failure(message: string, status: number): SheetsFailure {
  const error = new Error(message) as SheetsFailure;
  error.status = status;
  return error;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Sync failed.';
}
