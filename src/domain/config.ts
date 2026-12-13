export const DEFAULT_SPREADSHEET_ID = '1N7dyYVjNC8HbYDOnJsZSpHtYcMTqmmmHniBFMp_fug8';
export const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
export const TIME_ZONE = 'America/Denver';

export const ROUNDING_OPTIONS = [1.25, 2.5, 5] as const;

export function stepRounding(current: number, direction: -1 | 1): number {
  const index = ROUNDING_OPTIONS.findIndex((value) => Math.abs(value - current) < 0.001);
  const start = index === -1 ? 1 : index;
  const next = Math.min(ROUNDING_OPTIONS.length - 1, Math.max(0, start + direction));
  return ROUNDING_OPTIONS[next] ?? 2.5;
}

export function stepBar(current: number, direction: -1 | 1): number {
  return Math.max(35, current + direction * 5);
}

export function normalizeSpreadsheetId(value: string): string {
  const match = value.trim().match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  return match?.[1] ?? value.trim();
}

export function effectiveClientId(stored: string, envValue: string | undefined): string {
  const fromSettings = stored.trim();
  if (fromSettings) return fromSettings;
  return (envValue ?? '').trim();
}
