import { TIME_ZONE } from './config.ts';

/** Sheets serial 1 is 1899-12-31; the epoch used by the serial is 1899-12-30. */
const SHEETS_EPOCH_MS = Date.UTC(1899, 11, 30);

export function serialToIso(serial: number): string {
  const ms = SHEETS_EPOCH_MS + Math.round(serial) * 86_400_000;
  return isoFromUtc(new Date(ms));
}

export function parseSheetDate(value: unknown): string {
  if (typeof value === 'number' && Number.isFinite(value)) return serialToIso(value);
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (iso?.[1] && iso[2] && iso[3]) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(trimmed);
  if (us?.[1] && us[2] && us[3]) {
    return `${us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}`;
  }
  return '';
}

export function addDays(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number);
  const date = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1));
  date.setUTCDate(date.getUTCDate() + days);
  return isoFromUtc(date);
}

export function daysBetween(earlier: string, later: string): number {
  const [ay, am, ad] = earlier.split('-').map(Number);
  const [by, bm, bd] = later.split('-').map(Number);
  const a = Date.UTC(ay ?? 1970, (am ?? 1) - 1, ad ?? 1);
  const b = Date.UTC(by ?? 1970, (bm ?? 1) - 1, bd ?? 1);
  return Math.round((b - a) / 86_400_000);
}

export function formatSessionDate(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: TIME_ZONE,
  }).format(zonedNoon(iso));
}

export function formatPlanDate(iso: string): string {
  const date = zonedNoon(iso);
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: TIME_ZONE }).format(date);
  const md = new Intl.DateTimeFormat('en-US', { month: 'numeric', day: 'numeric', timeZone: TIME_ZONE }).format(date);
  return `${weekday} ${md}`;
}

export function formatMonthDay(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'numeric',
    day: 'numeric',
    timeZone: TIME_ZONE,
  }).format(zonedNoon(iso));
}

export function formatMonthDayLong(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: TIME_ZONE,
  }).format(zonedNoon(iso));
}

export function formatSyncTime(iso: string | null, now = new Date()): string {
  if (!iso) return 'Never';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Never';
  const sameDay =
    date.toLocaleDateString('en-CA', { timeZone: TIME_ZONE }) ===
    now.toLocaleDateString('en-CA', { timeZone: TIME_ZONE });
  const time = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: TIME_ZONE,
  }).format(date);
  if (sameDay) return `Today ${time}`;
  const day = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: TIME_ZONE,
  }).format(date);
  return `${day}, ${time}`;
}

export function denverToday(now = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: TIME_ZONE });
}

function zonedNoon(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1, 18, 0, 0));
}

function isoFromUtc(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
