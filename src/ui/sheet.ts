import { formatWeight } from '../domain/format.ts';
import { liftWeightLabel } from '../domain/session.ts';
import type { SessionGroup } from '../domain/session.ts';
import { esc } from './html.ts';

export interface EditorModel {
  sessionId: string;
  date: string;
  template: string;
  exercise: string;
  setNumber: number;
  targetWeight: number | null;
  targetReps: string;
  plannedReps: number | null;
  weight: number | null;
  reps: number | null;
  note: string;
  custom: boolean;
  rounding: number;
}

export function editorHtml(editor: EditorModel): string {
  const chips = [0, 1, 2, 3, 4, 5, 6, 7, 8]
    .map(
      (rep) =>
        `<button data-action="rep" data-rep="${rep}" aria-pressed="${!editor.custom && editor.reps === rep}">${rep}</button>`,
    )
    .join('');
  const customPressed = editor.custom || (editor.reps != null && (editor.reps > 8 || !Number.isInteger(editor.reps)));
  const weight = editor.weight == null ? '' : formatWeight(editor.weight);
  return `<div class="grab"></div>
    <div class="sheet-head"><div><h2>${esc(editor.exercise)} · Set ${editor.setNumber}</h2><div class="sheet-sub">Target ${esc(liftWeightLabel(editor.exercise, editor.targetWeight))} × ${esc(editor.targetReps)}</div></div><button class="icon-btn" data-action="close-sheet" aria-label="Close">✕</button></div>
    <div class="sheet-body">
      <div class="stack-label">Weight</div>
      <div class="wfield"><button data-action="weight-step" data-dir="-1" aria-label="Lighter">−</button><div class="box"><input id="w-in" type="number" inputmode="decimal" step="0.5" value="${esc(weight)}" aria-label="Weight"><span class="suffix">lb</span></div><button data-action="weight-step" data-dir="1" aria-label="Heavier">+</button></div>
      <div class="stack-label">Reps</div>
      <div class="presets">${chips}<button data-action="rep-custom" aria-pressed="${customPressed}" style="font-size:14px">Custom</button></div>
      ${customPressed ? `<div class="custom-in" style="margin-top:8px"><input id="r-in" type="number" inputmode="decimal" min="0" step="any" placeholder="Enter reps" value="${editor.reps ?? ''}" aria-label="Custom reps"><span class="suffix">reps</span></div>` : ''}
      <div class="stack-label">Set note <span class="fine" style="font-weight:500">(optional)</span></div>
      <input class="note-in" id="note-in" type="text" maxlength="200" placeholder="e.g. grindy, belt on" value="${esc(editor.note)}" aria-label="Set note">
      <button class="primary" data-action="save-set">Save set</button>
      <button class="secondary" data-action="reset-set">Reset to plan</button>
    </div>`;
}

export function pickerHtml(sessions: readonly SessionGroup[], activeId: string | null): string {
  const rows = sessions
    .map(
      (session) =>
        `<button class="picker-row${session.sessionId === activeId ? ' is-active' : ''}" data-action="pick-session" data-session="${esc(session.sessionId)}"><span><b>${esc(session.planDateLabel)}</b><small>${esc(session.template)}</small></span><span class="mono">${esc(session.sessionId)}</span></button>`,
    )
    .join('');
  return `<div class="grab"></div>
    <div class="sheet-head"><div><h2>Switch session</h2><div class="sheet-sub">Preview another planned workout. Targets stay on the sheet.</div></div><button class="icon-btn" data-action="close-sheet" aria-label="Close">✕</button></div>
    <div class="sheet-body">${rows || '<p class="fine">No other sessions.</p>'}</div>`;
}
