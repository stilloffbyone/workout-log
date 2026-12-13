import { basisFacts, basisHeadline, pendingProposals } from '../domain/sheets.ts';
import { groupSessions, liftWeightLabel, schemeLabel, spacingNote, upcomingSessions } from '../domain/session.ts';
import type { CoachEntry, PlanRow, ProgramBasis } from '../domain/types.ts';
import { esc } from './html.ts';

export function renderPlan(input: {
  basis: ProgramBasis | null;
  plan: PlanRow[];
  coach: CoachEntry[];
  finishedIds: string[];
  hasSynced: boolean;
}): string {
  if (!input.hasSynced && input.plan.length === 0) {
    return `<div class="screen" data-testid="screen-plan"><div class="card empty-state"><h2>Plan is on the sheet</h2><p class="fine">Sync Workouts v2 to see the program basis, coach proposals, and upcoming sessions.</p><button class="primary" data-action="goto-sync">Set up sync</button></div></div>`;
  }
  const headline = basisHeadline(input.basis?.summary ?? '');
  const facts = basisFacts(input.basis?.elements ?? []);
  const proposals = pendingProposals(input.coach);
  const upcoming = upcomingSessions(input.plan, input.finishedIds);
  const dates = groupSessions(input.plan).map((session) => session.date);
  return `<div class="screen" data-testid="screen-plan">
    <div class="section-title" style="margin-top:8px">Program basis</div>
    <div class="card basis"><span class="tag">${esc(headline.tag)}</span><h2>${esc(headline.title)}</h2>
      <p class="fine">${esc(input.basis?.summary || 'Sync to load the program basis from Plan.')}</p>
      ${facts.length ? `<div class="facts">${facts.map((fact) => `<div class="fact"><span class="kicker">${esc(fact.kicker)}</span><b>${esc(fact.value)}</b></div>`).join('')}</div>` : ''}
    </div>
    <div class="section-title">Coach proposal</div>
    ${proposals.length ? proposals.map((entry) => proposalCard(entry)).join('') : '<div class="card"><p class="fine">No proposals waiting on you.</p></div>'}
    <div class="section-title">Upcoming sessions</div>
    ${
      upcoming.length
        ? upcoming.map((session) => sessionCard(session, dates)).join('')
        : '<div class="card"><p class="fine">Nothing upcoming. The next session shows up here when it is on the Plan tab.</p></div>'
    }
    <p class="fine" style="margin-top:6px">Dates marked tentative can move. This app reads Plan and does not change targets. Approving a proposal writes Y or N in Coach Log column G only.</p>
  </div>`;
}

function proposalCard(entry: CoachEntry): string {
  const kicker = `${entry.lift || 'Session'} · ${entry.type || 'note'}`;
  return `<div class="card proposal" data-testid="proposal" data-row="${entry.rowNumber}">
    <div class="hero-top"><span class="kicker">${esc(kicker)}</span></div>
    <h3>${esc(entry.action || 'Coach proposal')}</h3>
    ${entry.observation ? `<p>${esc(entry.observation)}</p>` : ''}
    ${entry.rule ? `<p class="fine" style="margin-top:8px">${esc(entry.rule)}</p>` : ''}
    <div class="btn-row"><button class="primary" data-action="approve" data-row="${entry.rowNumber}">Approve</button><button class="secondary" data-action="decline" data-row="${entry.rowNumber}">Decline</button></div>
  </div>`;
}

function sessionCard(session: ReturnType<typeof upcomingSessions>[number], dates: string[]): string {
  const note = session.date ? spacingNote(session.date, dates) : null;
  const rows = session.rows
    .map((row) => {
      const name = row.variant.toLowerCase().includes('light') ? `${row.exercise} (light)` : row.exercise;
      return `<li><span class="l">${esc(name)}${row.optional ? ' · optional' : ''}</span><span class="r"><b>${esc(liftWeightLabel(row.exercise, row.targetWeight))}</b> · ${esc(schemeLabel(row.sets, row.reps))}</span></li>`;
    })
    .join('');
  const tag =
    session.status === 'proposed change'
      ? '<span class="tag">Proposed</span>'
      : session.tentative
        ? '<span class="tag">Tentative</span>'
        : '<span class="tag ok">Planned</span>';
  return `<div class="card"><div class="sess-head"><div><div class="sess-title">${esc(session.planDateLabel)} · ${esc(session.template)}</div><div class="sess-id">${esc(session.sessionId)}</div></div>${tag}</div>
    <ul class="rows">${rows}</ul>
    ${note ? `<div class="${note.ok ? 'rule-ok' : 'rule-bad'}">${esc(note.text)}</div>` : ''}
  </div>`;
}
