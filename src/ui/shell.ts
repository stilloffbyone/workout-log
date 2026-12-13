import type { TabName, ThemePreference } from '../domain/types.ts';
import { esc } from './html.ts';
import { ICON } from './icons.ts';

const TABS: [TabName, string][] = [
  ['today', 'Today'],
  ['plan', 'Plan'],
  ['trends', 'Trends'],
  ['settings', 'Settings'],
];

export function topbarHtml(input: {
  pending: number;
  syncing: boolean;
  signedIn: boolean;
  dark: boolean;
}): string {
  const pendingClass = !input.syncing && input.pending > 0 ? ' pending' : '';
  const syncClass = input.syncing ? ' syncing' : '';
  const label = input.syncing ? 'Syncing…' : input.pending > 0 ? `${input.pending} pending` : input.signedIn ? 'Synced' : 'Sign in';
  return `<div class="brand"><span class="brand-mark"></span>Iron Log</div>
    <div class="top-right">
      <button class="pill${syncClass}${pendingClass}" data-action="goto-sync" data-testid="pending-count" aria-label="Sync status"><span class="dot"></span><span>${esc(label)}</span></button>
      <button class="theme-btn" data-action="toggle-theme" aria-label="${input.dark ? 'Switch to light theme' : 'Switch to dark theme'}">${input.dark ? ICON.sun : ICON.moon}</button>
    </div>`;
}

export function tabbarHtml(tab: TabName): string {
  return TABS.map(
    ([id, label]) =>
      `<button class="tab" data-action="tab" data-tab="${id}"${tab === id ? ' aria-current="page"' : ''}>${ICON[id]}${label}</button>`,
  ).join('');
}

export function resolvedDark(theme: ThemePreference): boolean {
  if (theme === 'dark') return true;
  if (theme === 'light') return false;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}
