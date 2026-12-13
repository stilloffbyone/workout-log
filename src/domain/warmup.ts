import { formatWeight, mround, platesPerSide } from './format.ts';
import type { WarmupLift, WarmupTable } from './types.ts';

export interface WarmupChip {
  chip: string;
  label: string;
}

export interface WarmupPlan {
  steps: WarmupChip[];
  /** Shown under the chips. "none" means there is no warm-up block. */
  note: string;
}

export const DEFAULT_WARMUPS: WarmupTable = {
  barWeight: 45,
  rounding: 2.5,
  minJump: 5,
  lifts: [
    lift('Squat', 45, 2, 5, 0, [0.42, 5], [0.6, 3], [0.82, 2]),
    lift('Bench Press', 45, 2, 5, 1, [0.49, 5], [0.71, 3], [0.89, 2]),
    lift('Press', 45, 2, 5, 0, [0.56, 5], [0.7, 3], [0.85, 2]),
    lift('Deadlift', 135, 2, 5, 0, [0.59, 5], [0.71, 3], [0.87, 2]),
  ],
};

/**
 * Starting Strength Table 8-1 ladder, matching the Warmups sheet:
 * empty-bar (or first weight) sets, then three percentage steps.
 * A step is kept only when it clears the minimum jump and still leaves
 * room under the work weight (a full minimum jump for 5-rep steps,
 * one rounding step for doubles and singles).
 */
export function planWarmup(
  exercise: string,
  workWeight: number | null,
  table: WarmupTable,
  barWeight: number,
  rounding: number,
): WarmupPlan {
  if (exercise === 'Weighted Chin-Up') {
    return { steps: [], note: '1–2 easy bodyweight sets. Not logged.' };
  }
  const spec = table.lifts.find((item) => item.exercise === exercise);
  if (!spec || workWeight == null || workWeight <= 0) return { steps: [], note: 'none' };

  const first = Math.abs(spec.firstWeight - table.barWeight) < 0.001 ? barWeight : spec.firstWeight;
  const steps: WarmupChip[] = [chip(first, spec.emptyReps, spec.emptySets + spec.extraEmpty, barWeight)];
  let previous = first;
  for (const step of spec.steps) {
    if (step.pct <= 0) continue;
    const weight = mround(workWeight * step.pct, rounding);
    const room = step.reps >= 5 ? table.minJump : rounding;
    const keep = weight >= previous + table.minJump && weight <= workWeight - room;
    if (!keep) continue;
    steps.push(chip(weight, step.reps, 1, barWeight));
    previous = weight;
  }
  return { steps, note: 'weight × reps · plates per side. Not logged.' };
}

function chip(weight: number, reps: number, sets: number, barWeight: number): WarmupChip {
  const amount = sets > 1 ? `${formatWeight(weight)}×${formatWeight(reps)}×${sets}` : `${formatWeight(weight)}×${formatWeight(reps)}`;
  const label = Math.abs(weight - barWeight) < 0.001 ? 'bar' : `${formatWeight(platesPerSide(weight, barWeight))}/s`;
  return { chip: amount, label };
}

function lift(
  exercise: string,
  firstWeight: number,
  emptySets: number,
  emptyReps: number,
  extraEmpty: number,
  ...steps: [number, number][]
): WarmupLift {
  return {
    exercise,
    firstWeight,
    emptySets,
    emptyReps,
    extraEmpty,
    steps: steps.map(([pct, reps]) => ({ pct, reps })),
  };
}
