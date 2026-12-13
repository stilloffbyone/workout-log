import { describe, expect, it } from 'vitest';
import { buildLiftTrend, recentSessions, setsForTrends } from '../src/domain/trends.ts';
import { logKey, type Draft, type LoggedSet, type PlanRow } from '../src/domain/types.ts';

describe('trends', () => {
  const plan: PlanRow[] = [
    row('2026-12-05-A', '2026-12-05', 'Squat', 202.5, 3, '5', 'done', 'heavy'),
    row('2026-12-07-B', '2026-12-07', 'Squat', 162.5, 3, '5', 'done', 'light (80% of 202.5)'),
    row('2026-12-12-A', '2026-12-12', 'Squat', 205, 3, '5', 'done', 'heavy'),
    row('2026-12-12-A', '2026-12-12', 'Weighted Chin-Up', 25, 3, '5-8', 'done', ''),
    row('2026-12-14-B', '2026-12-14', 'Squat', 165, 3, '5', 'planned', 'light'),
  ];

  const remote: LoggedSet[] = [
    ...sets('2026-12-05', '2026-12-05-A', 'Workout A (Press)', 'Squat', 202.5, [5, 3, 0]),
    ...sets('2026-12-07', '2026-12-07-B', 'Workout B (Bench)', 'Squat', 162.5, [5, 5, 5]),
    ...sets('2026-12-12', '2026-12-12-A', 'Workout A (Bench)', 'Squat', 205, [5, 5, 5]),
    ...sets('2026-12-12', '2026-12-12-A', 'Workout A (Bench)', 'Weighted Chin-Up', 25, [7, 7, 7]),
  ];

  it('plots heavy squat weight, marks the miss, and uses reps for flat chins', () => {
    const visible = setsForTrends(remote, [], plan, []);
    const squat = buildLiftTrend('Squat', visible, plan);
    expect(squat.workWeight).toBe('205');
    expect(squat.est).toBe('239');
    expect(squat.last).toBe('205 × 3×5');
    expect(squat.points.map((point) => point.weight)).toEqual([202.5, 205]);
    expect(squat.points[0]?.missed).toBe(true);
    expect(squat.points[1]?.missed).toBe(false);
    const chins = buildLiftTrend('Weighted Chin-Up', visible, plan);
    expect(chins.mode).toBe('reps');
    expect(chins.est).toBe('—');
    expect(chins.workWeight).toBe('+25');
    expect(chins.points[0]?.value).toBe(7);
    expect(chins.chartTitle).toContain('+25');
  });

  it('keeps an open session off the chart and tags a missed session', () => {
    const open: Draft = {
      id: logKey('2026-12-14-B', 'Squat', 1),
      sessionId: '2026-12-14-B',
      date: '2026-12-14',
      template: 'Workout B (Press)',
      exercise: 'Squat',
      setNumber: 1,
      weight: 165,
      reps: 5,
      notes: '',
      done: true,
      synced: false,
    };
    const visible = setsForTrends(remote, [open], plan, []);
    expect(visible.some((set) => set.sessionId === '2026-12-14-B')).toBe(false);
    const history = recentSessions(visible, plan);
    expect(history[0]?.tag).toBe('Clean');
    expect(history.find((session) => session.sessionId === '2026-12-05-A')?.tag).toBe('Missed reps');
    expect(history.find((session) => session.sessionId === '2026-12-07-B')?.lines[0]?.label).toBe('Squat (light)');
  });
});

function row(
  sessionId: string,
  date: string,
  exercise: string,
  weight: number,
  sets: number,
  reps: string,
  status: string,
  variant: string,
): PlanRow {
  return {
    rowNumber: 19,
    sessionId,
    date,
    template: sessionId.endsWith('B') ? 'Workout B (Bench)' : 'Workout A (Press)',
    order: 1,
    exercise,
    targetWeight: weight,
    sets,
    reps,
    warmupSummary: '',
    status,
    changedBy: '',
    changeReason: '',
    changedOn: '',
    tentative: false,
    optional: false,
    variant,
    outcome: '',
    dirty: false,
  };
}

function sets(date: string, sessionId: string, template: string, exercise: string, weight: number, reps: number[]): LoggedSet[] {
  return reps.map((rep, index) => ({
    id: logKey(sessionId, exercise, index + 1),
    date,
    sessionId,
    template,
    exercise,
    setNumber: index + 1,
    weight,
    reps: rep,
    duration: null,
    rpe: null,
    notes: '',
  }));
}
