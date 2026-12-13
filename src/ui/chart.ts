import { formatWeight } from '../domain/format.ts';
import type { ChartPoint } from '../domain/trends.ts';
import { esc } from './html.ts';

export function chartSvg(
  points: readonly ChartPoint[],
  mode: 'weight' | 'reps',
  focus: number | null,
  title: string,
): string {
  if (points.length === 0) return '';
  const width = 360;
  const height = 200;
  const padL = 44;
  const padR = 14;
  const padT = 16;
  const padB = 28;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const values = points.map((point) => point.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const step = mode === 'reps' ? 1 : 5;
  const pad = Math.max((high - low) * 0.35, mode === 'reps' ? 1 : 5);
  let min = Math.floor((low - pad) / step) * step;
  let max = Math.ceil((high + pad) / step) * step;
  if (min === max) max = min + step;
  const count = points.length;
  const xOf = (index: number) => (count === 1 ? padL + innerW / 2 : padL + 14 + ((innerW - 28) * index) / (count - 1));
  const yOf = (value: number) => padT + innerH - ((value - min) / (max - min)) * innerH;
  const ticks = [min, (min + max) / 2, max];
  const grid = ticks
    .map((tick) => {
      const y = yOf(tick);
      return `<line class="chart-grid" x1="${padL}" x2="${width - padR}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"></line><text class="chart-label" x="${padL - 6}" y="${(y + 3.5).toFixed(1)}" text-anchor="end">${esc(formatWeight(tick))}</text>`;
    })
    .join('');
  const line = points
    .map((point, index) => `${index ? 'L' : 'M'}${xOf(index).toFixed(1)} ${yOf(point.value).toFixed(1)}`)
    .join(' ');
  const area = `${line} L${xOf(count - 1).toFixed(1)} ${yOf(min).toFixed(1)} L${xOf(0).toFixed(1)} ${yOf(min).toFixed(1)} Z`;
  const focusIndex = focus == null ? count - 1 : focus;
  const marks = points
    .map((point, index) => {
      const x = xOf(index);
      const focused = index === focusIndex;
      const miss = point.missed ? ' miss' : '';
      const weight = point.weight == null ? '' : ` data-weight="${point.weight}"`;
      return `<circle class="pt${miss}${focused ? ' focus' : ''}" cx="${x.toFixed(1)}" cy="${yOf(point.value).toFixed(1)}" r="${focused ? 6 : 5}"${weight}></circle><text class="chart-label" x="${x.toFixed(1)}" y="${height - 8}" text-anchor="middle">${esc(point.label)}</text><rect class="hit" x="${(x - 22).toFixed(1)}" y="${padT}" width="44" height="${innerH}" data-action="focus-point" data-index="${index}"></rect>`;
    })
    .join('');
  return `<svg class="chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}">${grid}<path class="chart-area" d="${area}"></path><path class="chart-line" d="${line}"></path>${marks}</svg>`;
}
