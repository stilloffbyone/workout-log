import { buildLiftTrend, recentSessions, setsForTrends, TREND_LIFTS, type TrendLiftId } from '../domain/trends.ts';
import type { Draft, LoggedSet, PlanRow } from '../domain/types.ts';
import { chartSvg } from './chart.ts';
import { esc } from './html.ts';
import { ICON } from './icons.ts';

export function renderTrends(input: {
  remote: LoggedSet[];
  drafts: Draft[];
  plan: PlanRow[];
  finishedIds: string[];
  lift: TrendLiftId;
  focus: number | null;
  historyOpen: Record<string, boolean>;
  hasSynced: boolean;
}): string {
  const sets = setsForTrends(input.remote, input.drafts, input.plan, input.finishedIds);
  const trend = buildLiftTrend(input.lift, sets, input.plan);
  const history = recentSessions(sets, input.plan);
  const pills = TREND_LIFTS.map(
    (lift) =>
      `<button role="tab" data-action="lift" data-lift="${esc(lift.id)}" aria-selected="${lift.id === input.lift}" aria-label="${esc(lift.id)}">${esc(lift.label)}</button>`,
  ).join('');
  const focusIndex = input.focus == null ? trend.points.length - 1 : input.focus;
  const focused = trend.points[focusIndex] ?? trend.points.at(-1);
  const lastSize = trend.last.length > 10 ? 20 : trend.last.length > 8 ? 22 : 26;
  return `<div class="screen" data-testid="screen-trends">
    <div class="seg5" role="tablist" aria-label="Lift">${pills}</div>
    <div class="stats">
      <div><div class="num stat-value" data-testid="work-weight">${esc(trend.workWeight)}${trend.workWeight !== '—' ? '<small> lb</small>' : ''}</div><div class="stat-label">Work weight</div></div>
      <div><div class="num stat-value" data-testid="est-1rm">${esc(trend.est)}${trend.est !== '—' ? '<small> lb</small>' : ''}</div><div class="stat-label">Est. 1RM</div></div>
      <div><div class="num stat-value" data-testid="last-session" style="font-size:${lastSize}px">${esc(trend.last)}</div><div class="stat-label">${trend.lastDate ? `Last · ${esc(trend.lastDate)}` : 'Last session'}</div></div>
    </div>
    <div class="card chart-card"><div class="kicker" style="margin-bottom:6px">${esc(trend.chartTitle)}</div>
      ${trend.points.length ? chartSvg(trend.points, trend.mode, input.focus, trend.chartTitle) : '<p class="fine">No sessions for this lift yet.</p>'}
      ${focused ? `<div class="readout" data-testid="trend-readout">${esc(focused.label)} <span>·</span> ${esc(focused.detail)}${focused.missed ? ' <span class="miss-label">· missed</span>' : ''}</div>` : ''}
      ${trend.points.length ? `<div class="fine" style="font-size:13px;margin-top:2px">${esc(trend.note)}</div>` : ''}
    </div>
    <div class="section-title">Recent sessions</div>
    ${
      history.length
        ? `<div class="hist">${history
            .map((session) => {
              const tagClass = session.tag === 'Clean' ? 'ok' : 'miss';
              const open = input.historyOpen[session.sessionId] ? ' open' : '';
              return `<details data-session="${esc(session.sessionId)}"${open}><summary><div><div class="h-title">${esc(session.title)}</div><div class="h-sub">${esc(session.subtitle)}</div></div><span class="tag ${tagClass}">${esc(session.tag)}</span>${ICON.chev}</summary><ul>${session.lines
                .map((line) => `<li><span>${esc(line.label)}</span><b${line.bad ? ' class="bad"' : ''}>${esc(line.value)}</b></li>`)
                .join('')}</ul></details>`;
            })
            .join('')}</div>`
        : `<p class="fine">${input.hasSynced ? 'Logged sessions show up here.' : 'Sync to load Log, or finish a session on this phone.'}</p>`
    }
  </div>`;
}
