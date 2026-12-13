import { describe, expect, it } from 'vitest';
import { epley, format1rm, mround } from '../src/domain/format.ts';
import { planWarmup, DEFAULT_WARMUPS } from '../src/domain/warmup.ts';

const table = DEFAULT_WARMUPS;

describe('warm-up ladder', () => {
  it('matches the sheet formula for the Dec 14 session', () => {
    expect(chips('Squat', 165)).toEqual(['45×5×2 bar', '70×5 12.5/s', '100×3 27.5/s', '135×2 45/s']);
    expect(chips('Press', 77.5)).toEqual(['45×5×2 bar', '55×3 5/s', '65×2 10/s']);
    expect(chips('Deadlift', 270)).toEqual(['135×5×2 45/s', '160×5 57.5/s', '192.5×3 73.75/s', '235×2 95/s']);
  });

  it('adds the extra empty-bar set for bench and skips steps that are too close', () => {
    expect(chips('Bench Press', 115)[0]).toBe('45×5×3 bar');
    const lightPress = planWarmup('Press', 65, table, 45, 2.5);
    expect(lightPress.steps.map((step) => step.chip)).toEqual(['45×5×2', '55×2']);
  });

  it('never builds a logged warm-up for chins or assistance', () => {
    expect(planWarmup('Weighted Chin-Up', 25, table, 45, 2.5)).toEqual({
      steps: [],
      note: '1–2 easy bodyweight sets. Not logged.',
    });
    expect(planWarmup('Back Extension', null, table, 45, 2.5).note).toBe('none');
    expect(planWarmup('Back Extension', null, table, 45, 2.5).steps).toEqual([]);
  });

  it('rounds like Sheets MROUND and uses Epley on the top set', () => {
    expect(mround(69.3, 2.5)).toBe(70);
    expect(mround(99, 2.5)).toBe(100);
    expect(mround(135.3, 2.5)).toBe(135);
    expect(mround(54.25, 2.5)).toBe(55);
    expect(mround(65.875, 2.5)).toBe(65);
    expect(mround(191.7, 2.5)).toBe(192.5);
    expect(format1rm(epley(205, 5))).toBe('239');
  });
});

function chips(exercise: string, weight: number): string[] {
  return planWarmup(exercise, weight, table, 45, 2.5).steps.map((step) => `${step.chip} ${step.label}`);
}
