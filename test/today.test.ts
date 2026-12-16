import { describe, expect, it } from 'vitest';
import { renderToday } from '../src/ui/today.ts';
import { DEFAULT_WARMUPS } from '../src/domain/warmup.ts';
import type { PlanRow } from '../src/domain/types.ts';

describe('today screen', () => {
  it('places Finish & Sync inline after the last exercise', () => {
    const html = renderToday({
      plan: [lift('Squat', 1, 165), lift('Press', 2, 77.5), lift('Deadlift', 3, 270, 1)],
      drafts: [],
      finishedIds: [],
      previewSessionId: null,
      warmups: DEFAULT_WARMUPS,
      barWeight: 45,
      rounding: 2.5,
      warmOpen: {},
      hasSynced: true,
    });
    const lastLift = html.lastIndexOf('data-testid="lift-card"');
    const finish = html.indexOf('data-testid="finish-sync"');
    expect(lastLift).toBeGreaterThan(0);
    expect(finish).toBeGreaterThan(lastLift);
    expect(html).toContain('class="inline-action"');
    expect(html).not.toContain('sticky');
    expect(html).toContain('class="warm-load"');
    expect(html).toContain('70×5');
    expect(html).toContain('12.5 / side');
    expect(html).toContain('73.75 / side');
    expect(html).toContain('Light · 80%');
    expect(html).toContain('Mon, Dec 14');
  });

  it('shows onboarding before the first sync', () => {
    const html = renderToday({
      plan: [],
      drafts: [],
      finishedIds: [],
      previewSessionId: null,
      warmups: DEFAULT_WARMUPS,
      barWeight: 45,
      rounding: 2.5,
      warmOpen: {},
      hasSynced: false,
    });
    expect(html).toContain('No workout loaded');
    expect(html).not.toContain('finish-sync');
  });
});

function lift(exercise: string, order: number, weight: number, sets = 3): PlanRow {
  return {
    rowNumber: 18 + order,
    sessionId: '2026-12-14-B',
    date: '2026-12-14',
    template: 'Workout B (Press)',
    order,
    exercise,
    targetWeight: weight,
    sets,
    reps: '5',
    warmupSummary: '',
    status: 'planned',
    changedBy: '',
    changeReason: '',
    changedOn: '',
    tentative: true,
    optional: false,
    variant: exercise === 'Squat' ? 'light (80% of 205)' : '',
    outcome: '',
    dirty: false,
  };
}
