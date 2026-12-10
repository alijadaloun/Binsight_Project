import { AfterViewInit, Component, ElementRef, OnDestroy, effect, input, signal, viewChild } from '@angular/core';
import * as d3 from 'd3';

import { SensorReading } from '../core/models';
import { beirutParts, lastBeirutDays } from './beirut-time';

export interface ClusterInfo { id: string; name: string }
type Mode = 'day' | 'hour';
interface Point { index: number; value: number | null }
interface Series { cluster: ClusterInfo; color: string; points: Point[]; latest: number | null }

const palette = ['#087d77', '#2f80c9', '#df693b', '#8e5cc4', '#d89d2c', '#c4384b', '#4c9a2a', '#6b7a8f'];

/**
 * Garbage levels over time: one line per cluster with the average fill level per day
 * (or per hour of the day), and a dashed line where a bin counts as full.
 */
@Component({
  selector: 'app-fill-trend',
  template: `
    <div class="ft-head">
      <div class="ft-toggle" role="group" aria-label="Show levels by">
        <button type="button" [class.on]="mode() === 'day'" (click)="mode.set('day')">Last {{ days() }} days</button>
        <button type="button" [class.on]="mode() === 'hour'" (click)="mode.set('hour')">Time of day</button>
      </div>
      <div class="ft-legend">
        @for (item of legend(); track item.id) {
          <button type="button" [class.off]="hidden().has(item.id)" (click)="toggleSeries(item.id)" [attr.aria-pressed]="!hidden().has(item.id)">
            <i [style.background]="item.color"></i>{{ item.name }}
          </button>
        }
      </div>
    </div>
    <div class="ft-body" #host><div class="ft-tip" #tip></div></div>
  `,
  styles: [`
    :host { display: block; }
    .ft-head { display: flex; flex-wrap: wrap; gap: 12px; justify-content: space-between; align-items: center; margin-bottom: 8px; }
    .ft-toggle { display: inline-flex; padding: 3px; border-radius: 999px; background: #eef4f2; }
    .ft-toggle button { border: 0; background: none; padding: 6px 14px; border-radius: 999px; font: inherit; font-size: 14px; font-weight: 650; color: #536a69; cursor: pointer; transition: background .2s, color .2s, box-shadow .2s; }
    .ft-toggle button.on { background: #fff; color: #0b6e64; box-shadow: 0 1px 4px rgba(15, 42, 42, .14); }
    .ft-legend { display: flex; flex-wrap: wrap; gap: 6px; }
    .ft-legend button { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border: 1px solid var(--line); border-radius: 999px; background: #fff; font: inherit; font-size: 14px; font-weight: 600; color: #213b3a; cursor: pointer; transition: opacity .2s; }
    .ft-legend button.off { opacity: .4; }
    .ft-legend i { width: 12px; height: 12px; border-radius: 50%; }
    .ft-body { position: relative; width: 100%; }
    .ft-tip { position: absolute; z-index: 5; pointer-events: none; opacity: 0; min-width: 170px; padding: 9px 12px; border-radius: 8px; background: #0f2a2a; color: #fff; font-size: 14px; line-height: 1.6; box-shadow: 0 8px 20px rgba(15, 42, 42, .25); transition: opacity .12s; }
    .ft-tip strong { display: block; margin-bottom: 2px; }
    .ft-tip div { display: flex; align-items: center; gap: 8px; }
    .ft-tip i { width: 10px; height: 10px; border-radius: 50%; flex: none; }
    .ft-tip b { margin-left: auto; padding-left: 12px; }
  `]
})
export class FillTrend implements AfterViewInit, OnDestroy {
  readonly readings = input.required<SensorReading[]>();
  readonly clusters = input.required<ClusterInfo[]>();
  readonly days = input(14);
  readonly fullAt = input(80);
  readonly mode = signal<Mode>('day');
  readonly hidden = signal<ReadonlySet<string>>(new Set());
  readonly legend = signal<{ id: string; name: string; color: string }[]>([]);

  private readonly host = viewChild.required<ElementRef<HTMLDivElement>>('host');
  private readonly tip = viewChild.required<ElementRef<HTMLDivElement>>('tip');
  private resize?: ResizeObserver;
  private width = 0;
  private ready = false;

  constructor() {
    effect(() => {
      this.readings(); this.clusters(); this.mode(); this.hidden(); this.fullAt();
      if (this.ready) this.render(true);
    });
  }

  ngAfterViewInit(): void {
    this.ready = true;
    this.resize = new ResizeObserver(([entry]) => {
      const width = Math.round(entry.contentRect.width);
      if (width && width !== this.width) { this.width = width; this.render(false); }
    });
    this.resize.observe(this.host().nativeElement);
  }

  ngOnDestroy(): void { this.resize?.disconnect(); }

  toggleSeries(id: string): void {
    this.hidden.update((set) => {
      const next = new Set(set);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  private columns(): { key: string; short: string; full: string }[] {
    if (this.mode() === 'hour') {
      return d3.range(24).map((hour) => {
        const label = `${String(hour).padStart(2, '0')}:00`;
        return { key: String(hour), short: label, full: `${label}–${String((hour + 1) % 24).padStart(2, '0')}:00` };
      });
    }
    return lastBeirutDays(this.days()).map((day) => {
      const date = new Date(`${day}T12:00:00`);
      return { key: day, short: d3.timeFormat('%-d %b')(date), full: d3.timeFormat('%A %-d %B')(date) };
    });
  }

  private series(columns: { key: string }[]): Series[] {
    const index = new Map(columns.map((column, position) => [column.key, position]));
    const sums = new Map<string, { total: number; count: number }[]>();
    for (const reading of this.readings()) {
      if (reading.fillLevelPercentage === null) continue;
      const parts = beirutParts(reading.timestamp);
      const position = index.get(this.mode() === 'hour' ? String(parts.hour) : parts.day);
      if (position === undefined) continue;
      if (!sums.has(reading.clusterId)) sums.set(reading.clusterId, columns.map(() => ({ total: 0, count: 0 })));
      const slot = sums.get(reading.clusterId)![position];
      slot.total += reading.fillLevelPercentage;
      slot.count++;
    }
    return this.clusters().map((cluster, position) => {
      const slots = sums.get(cluster.id) ?? columns.map(() => ({ total: 0, count: 0 }));
      const points = slots.map((slot, i) => ({ index: i, value: slot.count ? slot.total / slot.count : null }));
      return { cluster, color: palette[position % palette.length], points, latest: [...points].reverse().find((p) => p.value !== null)?.value ?? null };
    });
  }

  private render(animate: boolean): void {
    const element = this.host().nativeElement;
    const width = this.width || element.clientWidth;
    if (!width) return;
    const compact = width < 560;
    const columns = this.columns();
    const all = this.series(columns);
    this.legend.set(all.map((item) => ({ id: item.cluster.id, name: item.cluster.name, color: item.color })));
    const series = all.filter((item) => !this.hidden().has(item.cluster.id));
    const height = compact ? 260 : 320;
    const margin = { top: 16, right: 20, bottom: 34, left: 48 };
    const x = d3.scalePoint<number>().domain(d3.range(columns.length)).range([margin.left, width - margin.right]);
    const y = d3.scaleLinear().domain([0, 100]).range([height - margin.bottom, margin.top]);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const duration = animate && !reduce ? 700 : 0;

    const svg = d3.select(element).selectAll<SVGSVGElement, null>('svg').data([null]).join('svg')
      .attr('width', width).attr('height', height).attr('viewBox', `0 0 ${width} ${height}`)
      .attr('role', 'img').attr('aria-label', 'Average fill level per cluster over time');

    // Grid and y axis.
    svg.selectAll<SVGGElement, null>('g.y').data([null]).join('g').attr('class', 'y')
      .attr('transform', `translate(${margin.left},0)`)
      .call(d3.axisLeft(y).tickValues([0, 25, 50, 75, 100]).tickFormat((d) => `${d}%`).tickSize(-(width - margin.left - margin.right)))
      .call((g) => g.select('.domain').remove())
      .call((g) => g.selectAll('line').attr('stroke', '#e6eeec'))
      .call((g) => g.selectAll('text').attr('fill', '#677d79').attr('font-size', 13).attr('dx', -4));

    // X axis: thin the labels so they never overlap.
    const every = Math.max(1, Math.ceil(columns.length / Math.floor((width - margin.left - margin.right) / (compact ? 56 : 70))));
    svg.selectAll<SVGGElement, null>('g.x').data([null]).join('g').attr('class', 'x')
      .attr('transform', `translate(0,${height - margin.bottom})`)
      .call(d3.axisBottom(x).tickValues(x.domain().filter((i) => (columns.length - 1 - i) % every === 0)).tickFormat((i) => columns[i].short).tickSize(0).tickPadding(12))
      .call((g) => g.select('.domain').attr('stroke', '#cbd9d6'))
      .call((g) => g.selectAll('text').attr('fill', '#677d79').attr('font-size', 13));

    // "Full" threshold.
    const full = svg.selectAll<SVGGElement, null>('g.full').data([null]).join((enter) => {
      const group = enter.append('g').attr('class', 'full');
      group.append('line').attr('stroke', '#c4384b').attr('stroke-width', 1.5).attr('stroke-dasharray', '6 5');
      group.append('text').attr('fill', '#c4384b').attr('font-size', 13).attr('font-weight', 700).attr('text-anchor', 'end').text('Full');
      return group;
    });
    full.select('line').attr('x1', margin.left).attr('x2', width - margin.right).attr('y1', y(this.fullAt())).attr('y2', y(this.fullAt()));
    full.select('text').attr('x', width - margin.right - 4).attr('y', y(this.fullAt()) - 6);

    // One soft area + line per cluster. Gaps (no readings) stay gaps.
    const line = d3.line<Point>().defined((d) => d.value !== null).x((d) => x(d.index)!).y((d) => y(d.value!)).curve(d3.curveMonotoneX);
    const area = d3.area<Point>().defined((d) => d.value !== null).x((d) => x(d.index)!).y0(y(0)).y1((d) => y(d.value!)).curve(d3.curveMonotoneX);
    const groups = svg.selectAll<SVGGElement, Series>('g.series').data(series, (d) => d.cluster.id)
      .join((enter) => {
        const group = enter.append('g').attr('class', 'series');
        group.append('path').attr('class', 'area');
        group.append('path').attr('class', 'line').attr('fill', 'none').attr('stroke-width', 3).attr('stroke-linecap', 'round');
        return group;
      });
    groups.select<SVGPathElement>('path.area').attr('fill', (d) => d.color).attr('fill-opacity', series.length > 2 ? 0.05 : 0.1).attr('d', (d) => area(d.points));
    const paths = groups.select<SVGPathElement>('path.line').attr('stroke', (d) => d.color).attr('d', (d) => line(d.points));
    if (duration) {
      paths.each(function () {
        const length = this.getTotalLength();
        d3.select(this).attr('stroke-dasharray', `${length} ${length}`).attr('stroke-dashoffset', length)
          .transition().duration(duration).ease(d3.easeCubicOut).attr('stroke-dashoffset', 0)
          .on('end', function () { d3.select(this).attr('stroke-dasharray', null); });
      });
    }
    // Dots where there is data (also shows single isolated points).
    groups.selectAll<SVGCircleElement, Point & { color: string }>('circle.dot')
      .data((d) => d.points.filter((p) => p.value !== null).map((p) => ({ ...p, color: d.color })), (d) => d.index)
      .join('circle').attr('class', 'dot').attr('r', 3.5).attr('fill', '#fff').attr('stroke-width', 2)
      .attr('stroke', (d) => d.color).attr('cx', (d) => x(d.index)!).attr('cy', (d) => y(d.value!));

    // Hover: a vertical guide and a tooltip listing every cluster at that point.
    const guide = svg.selectAll<SVGLineElement, null>('line.guide').data([null]).join('line').attr('class', 'guide')
      .attr('y1', margin.top).attr('y2', height - margin.bottom).attr('stroke', '#9fb3b0').attr('stroke-dasharray', '3 3').attr('opacity', 0);
    const tip = this.tip().nativeElement;
    svg.selectAll<SVGRectElement, null>('rect.hover').data([null]).join('rect').attr('class', 'hover')
      .attr('x', margin.left).attr('y', margin.top).attr('width', width - margin.left - margin.right).attr('height', height - margin.top - margin.bottom)
      .attr('fill', 'transparent')
      .on('mousemove', (event: MouseEvent) => {
        const [mx] = d3.pointer(event);
        const index = d3.minIndex(x.domain(), (i) => Math.abs(x(i)! - mx));
        const px = x(index)!;
        guide.attr('x1', px).attr('x2', px).attr('opacity', 1);
        tip.innerHTML = '';
        const title = document.createElement('strong');
        title.textContent = columns[index].full;
        tip.append(title);
        for (const item of series) {
          const row = document.createElement('div');
          const dot = document.createElement('i');
          dot.style.background = item.color;
          const name = document.createElement('span');
          name.textContent = item.cluster.name;
          const value = document.createElement('b');
          const v = item.points[index].value;
          value.textContent = v === null ? 'No data' : `${v.toFixed(0)}%`;
          row.append(dot, name, value);
          tip.append(row);
        }
        const left = px + 14 + 200 > width ? px - 14 - tip.offsetWidth : px + 14;
        tip.style.left = `${Math.max(0, left)}px`;
        tip.style.top = `${margin.top}px`;
        tip.style.opacity = '1';
      })
      .on('mouseleave', () => { guide.attr('opacity', 0); tip.style.opacity = '0'; });
  }
}
