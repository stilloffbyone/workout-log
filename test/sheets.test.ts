import { describe, expect, it } from 'vitest';
import { serialToIso } from '../src/domain/dates.ts';
import { normalizeSpreadsheetId } from '../src/domain/config.ts';
import {
  a1,
  coachUpdates,
  logValues,
  mergePulledCoach,
  mergePulledPlan,
  parseCoach,
  parseLog,
  parsePlan,
  parseSnapshot,
  pendingProposals,
  planStatusUpdates,
  setsToAppend,
  sessionsToAppend,
  type ValueRange,
} from '../src/domain/sheets.ts';
import { logKey, type Draft, type LoggedSet } from '../src/domain/types.ts';
import { csvHeader, logCsv } from '../src/domain/backup.ts';

describe('sheet dates and ids', () => {
  it('converts Sheets serials and spreadsheet URLs', () => {
    expect(serialToIso(46370)).toBe('2026-12-14');
    expect(serialToIso(46361)).toBe('2026-12-05');
    expect(normalizeSpreadsheetId('https://docs.google.com/spreadsheets/d/1N7dyYVjNC8HbYDOnJsZSpHtYcMTqmmmHniBFMp_fug8/edit')).toBe(
      '1N7dyYVjNC8HbYDOnJsZSpHtYcMTqmmmHniBFMp_fug8',
    );
  });
});

describe('Log rows', () => {
  it('maps one work set to columns A–J and skips warm-ups by never emitting them', () => {
    const row = logValues({
      id: '2026-12-14-B|Squat|1',
      date: '2026-12-14',
      sessionId: '2026-12-14-B',
      template: 'Workout B (Press)',
      exercise: 'Squat',
      setNumber: 1,
      weight: 165,
      reps: 0,
      duration: null,
      rpe: null,
      notes: 'belt on',
    });
    expect(row).toEqual(['2026-12-14', '2026-12-14-B', 'Workout B (Press)', 'Squat', 1, 165, 0, '', '', 'belt on']);
    expect(row).toHaveLength(10);
  });

  it('dedupes by session, exercise, and set number', () => {
    const remote = [logged('2026-12-14-B', 'Squat', 1)];
    const drafts = [draft('2026-12-14-B', 'Squat', 1, true), draft('2026-12-14-B', 'Squat', 2, true), draft('2026-12-14-B', 'Press', 1, false)];
    expect(setsToAppend(drafts, remote).map((item) => item.id)).toEqual(['2026-12-14-B|Squat|2']);
  });

  it('parses log rows, including a zero-rep miss, and keeps the first duplicate', () => {
    const sets = parseLog([
      ['Date', 'Session ID', 'Template', 'Exercise', 'Set #', 'Weight', 'Reps', 'Duration (sec)', 'RPE', 'Notes'],
      [46361, '2026-12-05-A', 'Workout A (Press)', 'Squat', 3, 202.5, 0, '', '', ''],
      [46361, '2026-12-05-A', 'Workout A (Press)', 'Squat', 3, 202.5, 5, '', '', 'ignore'],
    ]);
    expect(sets).toHaveLength(1);
    expect(sets[0]).toMatchObject({ date: '2026-12-05', reps: 0, weight: 202.5, setNumber: 3 });
  });

  it('writes a Log-compatible CSV', () => {
    const csv = logCsv([logged('2026-12-14-B', 'Squat', 1)]);
    expect(csv.split('\n')[0]).toBe(csvHeader());
    expect(csv).toContain('2026-12-14,2026-12-14-B,Workout B (Press),Squat,1,165,5,,,');
  });
});

describe('Plan and Coach Log writes', () => {
  it('parses plan rows from serial dates and keeps 5-8 as text', () => {
    const rows = parsePlan(
      [
        ['Session ID', 'Planned Date', 'Template', 'Order', 'Exercise', 'Target Weight', 'Sets', 'Reps', 'Warmup summary', 'Status', 'Changed By', 'Change Reason', 'Changed On', 'Date tentative', 'Optional', 'Variant / notes', 'Logged sets', 'Logged top weight', 'Logged min reps', 'Outcome'],
        ['2026-12-14-B', 46370, 'Workout B (Press)', 3, 'Weighted Chin-Up', 25, 3, '5-8', '', 'planned', 'rule', '', 46368, 'Y', 'N', 'stay at +25', 0, '', '', 'not logged'],
        ['2026-12-14-B', 46370, 'Workout B (Press)', 1, 'Squat', 165, 3, 5, '', 'planned', '', '', '', 'Y', 'N', 'light (80% of 205)', '', '', '', ''],
      ],
      18,
    );
    expect(rows[0]).toMatchObject({ rowNumber: 19, date: '2026-12-14', reps: '5-8', tentative: true, exercise: 'Weighted Chin-Up' });
    expect(rows[1]).toMatchObject({ rowNumber: 20, targetWeight: 165, reps: '5', variant: 'light (80% of 205)' });
  });

  it('updates only Plan column J and Coach Log column G', () => {
    const plan = parsePlan(
      [
        ['Session ID', 'Planned Date', 'Template', 'Order', 'Exercise', 'Target Weight', 'Sets', 'Reps', 'Status'],
        ['2026-12-14-B', '2026-12-14', 'Workout B (Press)', 1, 'Squat', 165, 3, 5, 'planned'],
      ],
      18,
    );
    const dirty = mergePulledPlan(plan, ['2026-12-14-B']);
    expect(planStatusUpdates(dirty)).toEqual([{ range: 'Plan!J19', values: [['done']] }]);
    expect(planStatusUpdates(mergePulledPlan([{ ...plan[0]!, status: 'done' }], ['2026-12-14-B']))).toEqual([]);

    const coach = parseCoach(
      [
        ['Date', 'Type', 'Lift', 'Observation', 'Rule applied (book ref)', 'Action', 'Approved by user'],
        ['2026-12-07', 'note', 'Deadlift', 'Fifth rep was a grind.', 'PP ch.6', 'Switch to +2.5.', ''],
        ['2026-12-07', 'note', 'Deadlift', 'User wants +5.', 'PP ch.6', 'Keep +5.', 'Y'],
      ],
      3,
    );
    expect(coach.map((entry) => entry.rowNumber)).toEqual([4, 5]);
    expect(pendingProposals(coach)).toHaveLength(1);
    const merged = mergePulledCoach(coach, [{ ...coach[0]!, pendingApproval: 'N' }]);
    expect(coachUpdates(merged)).toEqual([{ range: a1('Coach Log', 'G4'), values: [['N']] }]);
    expect(coachUpdates(mergePulledCoach(coach, [{ ...coach[1]!, pendingApproval: 'Y' }]))).toEqual([]);
  });

  it('appends a Sessions row once per session id', () => {
    const plan = parsePlan(
      [
        ['Session ID', 'Planned Date', 'Template', 'Order', 'Exercise', 'Target Weight', 'Sets', 'Reps', 'Status'],
        ['2026-12-14-B', '2026-12-14', 'Workout B (Press)', 1, 'Squat', 165, 3, 5, 'done'],
      ],
      18,
    );
    const uploaded = [draft('2026-12-14-B', 'Squat', 1, true)];
    expect(sessionsToAppend(['2026-12-14-B'], uploaded, [], plan, uploaded)).toEqual([
      { sessionId: '2026-12-14-B', date: '2026-12-14', template: 'Workout B (Press)' },
    ]);
    expect(sessionsToAppend(['2026-12-14-B'], [], ['2026-12-14-B'], plan, uploaded)).toEqual([]);
  });

  it('finds ranges without treating Plan!A18 as Plan!A1', () => {
    const ranges: ValueRange[] = [
      { range: 'Plan!A1:F15', values: [['PROGRAM BASIS'], ['Late-novice linear progression.']] },
      { range: 'Plan!A18:T80', values: [['Session ID'], ['2026-12-14-B']] },
    ];
    const snapshot = parseSnapshot(ranges);
    expect(snapshot.basis.summary).toContain('Late-novice');
    expect(snapshot.plan).toEqual([]);
  });
});

function logged(sessionId: string, exercise: string, setNumber: number): LoggedSet {
  return {
    id: logKey(sessionId, exercise, setNumber),
    date: '2026-12-14',
    sessionId,
    template: 'Workout B (Press)',
    exercise,
    setNumber,
    weight: 165,
    reps: 5,
    duration: null,
    rpe: null,
    notes: '',
  };
}

function draft(sessionId: string, exercise: string, setNumber: number, done: boolean): Draft {
  return {
    id: logKey(sessionId, exercise, setNumber),
    sessionId,
    date: '2026-12-14',
    template: 'Workout B (Press)',
    exercise,
    setNumber,
    weight: 165,
    reps: 5,
    notes: '',
    done,
    synced: false,
  };
}
