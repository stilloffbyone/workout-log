/** Google Sheets MROUND: nearest multiple, halfway away from zero. */
export function mround(value: number, multiple: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(multiple) || multiple === 0) return value;
  const rounded = Math.round(value / multiple) * multiple;
  const places = Math.min(6, (String(multiple).split('.')[1]?.length ?? 0) + 2);
  return Number(rounded.toFixed(places));
}

export function formatWeight(value: number): string {
  if (!Number.isFinite(value)) return '';
  const rounded = Math.round(value * 1000) / 1000;
  return String(rounded);
}

/** Epley: weight × (1 + reps / 30). A zero-rep set contributes the bar weight only. */
export function epley(weight: number, reps: number): number {
  if (!Number.isFinite(weight)) return 0;
  if (!Number.isFinite(reps) || reps <= 0) return weight;
  return weight * (1 + reps / 30);
}

export function format1rm(value: number): string {
  if (!Number.isFinite(value)) return '—';
  return String(Math.round(value));
}

export function targetMinReps(reps: string): number | null {
  const match = /^(\d+(?:\.\d+)?)/.exec(reps.trim());
  if (!match?.[1]) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

export function targetMaxReps(reps: string): number | null {
  const range = /^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)$/.exec(reps.trim());
  if (range?.[2]) {
    const value = Number(range[2]);
    return Number.isFinite(value) ? value : null;
  }
  return targetMinReps(reps);
}

export function formatReps(reps: string): string {
  const trimmed = reps.trim();
  const range = /^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)$/.exec(trimmed);
  if (range?.[1] && range[2]) return `${formatWeight(Number(range[1]))}–${formatWeight(Number(range[2]))}`;
  const min = targetMinReps(trimmed);
  return min == null ? trimmed : formatWeight(min);
}

export function formatScheme(sets: number, reps: string): string {
  return `${sets}×${formatReps(reps)}`;
}

export function platesPerSide(weight: number, barWeight: number): number {
  return (weight - barWeight) / 2;
}
