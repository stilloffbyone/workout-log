import { describe, expect, it } from 'vitest';
import { syncSheets } from '../src/data/sync.ts';
import { logKey, type Draft } from '../src/domain/types.ts';

describe('Sheets sync', () => {
  it('appends new work sets once, writes Coach Log column G, and does not touch formula columns', async () => {
    const calls: { url: string; method: string; body: string | null }[] = [];
    let logRows: unknown[][] = [
      ['Date', 'Session ID', 'Template', 'Exercise', 'Set #', 'Weight', 'Reps', 'Duration (sec)', 'RPE', 'Notes'],
      ['2026-12-12', '2026-12-12-A', 'Workout A (Bench)', 'Squat', 1, 205, 5, '', '', ''],
    ];
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      const body = typeof init?.body === 'string' ? init.body : null;
      calls.push({ url, method, body });
      expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer test-token');
      if (url.includes(':batchGet')) {
        return json({
          valueRanges: [
            { range: 'Plan!A1:F15', values: [['PROGRAM BASIS'], ['Late-novice linear progression with Starting Strength.'], [''], ['Element', 'What the plan does'], ['Light squat on B (~80%)', 'B-day squat is about 80% of the last heavy squat.'], ['Chins added', 'Weighted chin-ups on A days.'], ['Older-lifter recovery and scheduling (48h, at most 3 in 7)', 'At least 48 hours between sessions; at most 3 sessions in any 7 days.']] },
            { range: 'Plan!A18:T80', values: [
              ['Session ID', 'Planned Date', 'Template', 'Order', 'Exercise', 'Target Weight', 'Sets', 'Reps', 'Warmup summary', 'Status', 'Changed By', 'Change Reason', 'Changed On', 'Date tentative', 'Optional', 'Variant / notes'],
              ['2026-12-14-B', '2026-12-14', 'Workout B (Press)', 1, 'Squat', 165, 3, 5, '', 'planned', '', '', '', 'Y', 'N', 'light (80%)'],
              ['2026-12-14-B', '2026-12-14', 'Workout B (Press)', 2, 'Press', 77.5, 3, 5, '', 'planned', '', '', '', 'Y', 'N', ''],
            ] },
            { range: 'Warmups!A4:B6', values: [['Bar weight (lb)', 45], ['Rounding step (lb)', 2.5], ['Minimum jump between warm-up sets (lb)', 5]] },
            { range: 'Warmups!A9:M13', values: [] },
            { range: "'Coach Log'!A3:G200", values: [
              ['Date', 'Type', 'Lift', 'Observation', 'Rule applied (book ref)', 'Action', 'Approved by user'],
              ['2026-12-07', 'note', 'Deadlift', 'Fifth rep was a grind.', 'PP ch.6', 'Switch to +2.5 lb steps after 270.', ''],
            ] },
            { range: 'Log!A1:J2', values: logRows },
            { range: 'Sessions!B1:B5', values: [['Session ID'], ['2026-12-12-A']] },
          ],
        });
      }
      if (url.includes('Log!A')) {
        expect(url).toContain('insertDataOption=OVERWRITE');
        const parsed = JSON.parse(body ?? '{}') as { values: unknown[][] };
        expect(parsed.values.every((row) => row.length === 10)).toBe(true);
        logRows = [...logRows, ...parsed.values];
        return json({ updates: { updatedRows: parsed.values.length } });
      }
      if (url.includes('Sessions!A')) {
        const parsed = JSON.parse(body ?? '{}') as { values: unknown[][] };
        expect(parsed.values[0]).toHaveLength(9);
        return json({ updates: { updatedRows: parsed.values.length } });
      }
      if (url.includes(':batchUpdate')) {
        const parsed = JSON.parse(body ?? '{}') as { data: { range: string; values: string[][] }[] };
        for (const update of parsed.data) {
          expect(update.range === 'Plan!J19' || update.range === 'Plan!J20' || update.range === "'Coach Log'!G4").toBe(true);
          expect(update.range.includes('K')).toBe(false);
        }
        return json({ totalUpdatedCells: parsed.data.length });
      }
      return json({ error: { message: 'unexpected' } }, 404);
    };

    const squat = workDraft('Squat', 1);
    const again = workDraft('Squat', 1);
    const press = workDraft('Press', 2);
    const first = await syncSheets(
      {
        spreadsheetId: 'sheet-id',
        token: 'test-token',
        drafts: [squat, again, press],
        plan: [],
        coach: [{ rowNumber: 4, date: '2026-12-07', type: 'note', lift: 'Deadlift', observation: '', rule: '', action: '', approved: '', pendingApproval: 'Y' }],
        finishedSessionIds: ['2026-12-14-B'],
        knownSessionIds: [],
      },
      fetchImpl,
    );
    expect(first.warning).toBeNull();
    expect(first.syncedDraftIds.sort()).toEqual([squat.id, press.id].sort());
    expect(first.plan.every((row) => row.status === 'done' && !row.dirty)).toBe(true);
    expect(first.coach[0]?.approved).toBe('Y');
    expect(first.knownSessionIds).toContain('2026-12-14-B');
    const appends = calls.filter((call) => call.url.includes('Log!A') && call.method === 'POST');
    expect(appends).toHaveLength(1);
    const appended = JSON.parse(appends[0]?.body ?? '{}') as { values: unknown[][] };
    expect(appended.values).toHaveLength(2);

    calls.length = 0;
    const second = await syncSheets(
      {
        spreadsheetId: 'sheet-id',
        token: 'test-token',
        drafts: [squat, press].map((draft) => ({ ...draft, synced: true })),
        plan: first.plan,
        coach: first.coach,
        finishedSessionIds: [],
        knownSessionIds: first.knownSessionIds,
      },
      fetchImpl,
    );
    expect(second.warning).toBeNull();
    expect(calls.some((call) => call.url.includes(':append'))).toBe(false);
    expect(calls.some((call) => call.url.includes(':batchUpdate'))).toBe(false);
  });
});

function workDraft(exercise: string, setNumber: number): Draft {
  return {
    id: logKey('2026-12-14-B', exercise, setNumber),
    sessionId: '2026-12-14-B',
    date: '2026-12-14',
    template: 'Workout B (Press)',
    exercise,
    setNumber,
    weight: exercise === 'Squat' ? 165 : 77.5,
    reps: 5,
    notes: '',
    done: true,
    synced: false,
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
