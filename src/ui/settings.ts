import { DEFAULT_SPREADSHEET_ID } from '../domain/config.ts';
import { formatSyncTime } from '../domain/dates.ts';
import type { Settings, ThemePreference } from '../domain/types.ts';
import { esc } from './html.ts';

export function renderSettings(input: {
  settings: Settings;
  clientId: string;
  signedIn: boolean;
  pendingSets: number;
  pending: number;
  lastSyncAt: string | null;
  syncing: boolean;
}): string {
  const theme = input.settings.theme;
  const spreadsheet = input.settings.spreadsheetId || DEFAULT_SPREADSHEET_ID;
  const knownSheet = spreadsheet === DEFAULT_SPREADSHEET_ID;
  const queue = input.pending === 1 ? '1 pending' : `${input.pending} pending`;
  return `<div class="screen" data-testid="screen-settings">
    <div class="section-title" style="margin-top:8px">Google Sheets sync</div>
    <div class="card">
      <div class="sync-top"><span class="tag ok">Google sign-in</span><span class="pill${input.pending && !input.syncing ? ' pending' : ''}${input.syncing ? ' syncing' : ''}"><span class="dot"></span>${esc(input.syncing ? 'Syncing…' : input.pending ? queue : input.signedIn ? 'Synced' : 'Signed out')}</span></div>
      ${
        input.signedIn
          ? `<div class="acct"><div class="avatar">G</div><div><b>Signed in with Google</b><span>Sheets access stays on this phone until you sign out or it expires.</span></div></div>`
          : `<p class="fine" style="margin-top:12px">Sign in to read Plan and append work sets to Log. Logging a set never waits on the network.</p>`
      }
      <label class="stack-field">Google OAuth client ID<input id="client-id" name="client-id" autocomplete="off" spellcheck="false" placeholder="….apps.googleusercontent.com" value="${esc(input.settings.clientId || input.clientId)}"></label>
      <label class="stack-field">Spreadsheet ID<input id="spreadsheet-id" name="spreadsheet-id" autocomplete="off" spellcheck="false" value="${esc(spreadsheet)}"></label>
      <div class="field-row"><span>Spreadsheet</span><span class="v">${knownSheet ? 'Workouts v2' : 'Custom'}</span></div>
      <div class="field-row"><span>Writes to</span><span class="v m">Log · one row per set</span></div>
      <div class="field-row"><span>Reads from</span><span class="v m">Plan, Warmups, Coach Log</span></div>
      <div class="field-row"><span>Last synced</span><span class="v" data-testid="last-synced">${esc(formatSyncTime(input.lastSyncAt))}</span></div>
      <div class="field-row"><span>Offline queue</span><span class="v" data-testid="queue-count">${input.pendingSets} set${input.pendingSets === 1 ? '' : 's'}</span></div>
      <div class="btn-row">
        ${input.signedIn ? '<button class="primary" data-action="sync" data-testid="sync-now">Sync now</button><button class="danger-btn" data-action="sign-out" data-testid="sign-out">Sign out</button>' : '<button class="primary" data-action="sign-in" data-testid="sign-in">Sign in with Google</button>'}
      </div>
      <p class="fine" style="margin-top:10px;font-size:13px">Sets save on this phone first and sync when you have signal. Re-syncing a set does not add a second Log row.</p>
    </div>
    <div class="section-title">Bar &amp; rounding</div>
    <div class="card" style="padding-top:4px;padding-bottom:4px">
      <div class="field-row"><span>Bar weight</span><div class="step"><button data-action="bar" data-dir="-1" aria-label="Bar lighter">−</button><span>${input.settings.barWeight} lb</span><button data-action="bar" data-dir="1" aria-label="Bar heavier">+</button></div></div>
      <div class="field-row"><span>Rounding</span><div class="step"><button data-action="round" data-dir="-1" aria-label="Finer rounding">−</button><span>${input.settings.rounding} lb</span><button data-action="round" data-dir="1" aria-label="Coarser rounding">+</button></div></div>
    </div>
    <div class="section-title">Appearance</div>
    <div class="card"><div class="seg3" role="group" aria-label="Theme">
      ${themeButton('system', 'System', theme)}
      ${themeButton('dark', 'Dark', theme)}
      ${themeButton('light', 'Light', theme)}
    </div></div>
    <div class="section-title">Backup</div>
    <div class="card"><p class="fine" style="margin-bottom:12px">JSON is the full phone backup. CSV matches the Log tab, one row per work set.</p>
      <div class="btn-row" style="margin-top:0"><button class="secondary" data-action="export" data-format="json">Export JSON</button><button class="secondary" data-action="export" data-format="csv">Export CSV</button></div>
    </div>
    <div class="ver">Iron Log · sets stay on this phone</div>
  </div>`;
}

function themeButton(value: ThemePreference, label: string, current: ThemePreference): string {
  return `<button data-action="theme" data-theme="${value}" aria-pressed="${current === value}">${label}</button>`;
}
