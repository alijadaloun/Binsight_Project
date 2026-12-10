import { AfterViewInit, Component, ElementRef, OnDestroy, computed, effect, input, viewChild } from '@angular/core';
import * as d3 from 'd3';

import { ClusterInfo } from './fill-trend';
import { beirutParts } from './beirut-time';

export interface TruckSighting { clusterId: string; timestamp: string; stopped: boolean }
interface TruckRow { cluster: ClusterInfo; sightings: (TruckSighting & { hour: number; label: string })[] }

/**
 * Did the garbage truck come by today? One row per cluster: a 24-hour track (Beirut time) with a mark
 * for every truck the camera saw, and a clear yes / not yet badge.
 */
@Component({
  selector: 'app-truck-today',
  template: `
    <div class="tt-summary">
      <strong>{{ visited() }} of {{ clusters().length }}</strong> {{ clusters().length === 1 ? 'cluster' : 'clusters' }} visited today
      <span class="tt-key"><i class="pass"></i>Passed by <i class="stop"></i>Stopped</span>
    </div>
    <div class="tt-body" #host><div class="tt-tip" #tip></div></div>
  `,
  styles: [`
    :host { display: block; }
    .tt-summary { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; margin-bottom: 10px; font-size: 15px; color: #536a69; }
    .tt-summary strong { color: #0b6e64; font-size: 17px; }
    .tt-key { display: inline-flex; align-items: center; gap: 6px; margin-left: auto; font-size: 13px; }
    .tt-key i { width: 10px; height: 10px; border-radius: 50%; display: inline-block; }
    .tt-key i.pass { background: #2f80c9; }
    .tt-key i.stop { background: #16846b; margin-left: 8px; border-radius: 2px; transform: rotate(45deg); }
    .tt-body { position: relative; width: 100%; }
    .tt-tip { position: absolute; z-index: 5; pointer-events: none; opacity: 0; transform: translate(-50%, calc(-100% - 8px)); padding: 6px 9px; border-radius: 7px; background: #0f2a2a; color: #fff; font-size: 14px; white-space: nowrap; transition: opacity .12s; }
  `]
})
export class TruckToday implements AfterViewInit, OnDestroy {
  readonly clusters = input.required<ClusterInfo[]>();
  readonly sightings = input.required<TruckSighting[]>();

  private readonly host = viewChild.required<ElementRef<HTMLDivElement>>('host');
  private readonly tip = viewChild.required<ElementRef<HTMLDivElement>>('tip');
  private resize?: ResizeObserver;
  private width = 0;
  private ready = false;

  private readonly rows = computed<TruckRow[]>(() => {
    const today = beirutParts(new Date()).day;
    return this.clusters().map((cluster) => ({
      cluster,
      sightings: this.sightings()
        .filter((sighting) => sighting.clusterId === cluster.id)
        .map((sighting) => ({ ...sighting, parts: beirutParts(sighting.timestamp) }))
        .filter(({ parts }) => parts.day === today)
        .map(({ parts, ...sighting }) => ({
          ...sighting, hour: parts.hour + parts.minute / 60,
          label: `${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`
        }))
        .sort((a, b) => a.hour - b.hour)
    }));
  });
  readonly visited = computed(() => this.rows().filter((row) => row.sightings.length).length);

  constructor() {
    effect(() => { this.rows(); if (this.ready) this.render(true); });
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

  private render(animate: boolean): void {
    const element = this.host().nativeElement;
    const width = this.width || element.clientWidth;
    if (!width) return;
    const compact = width < 560;
    const rows = this.rows();
    const rowH = 50;
    const margin = { top: 32, right: compact ? 96 : 150, left: compact ? 92 : 168, bottom: 4 };
    const height = margin.top + rows.length * rowH + margin.bottom;
    const x = d3.scaleLinear().domain([0, 24]).range([margin.left, width - margin.right]);
    const now = beirutParts(new Date());
    const nowHour = now.hour + now.minute / 60;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const duration = animate && !reduce ? 500 : 0;

    const svg = d3.select(element).selectAll<SVGSVGElement, null>('svg').data([null]).join('svg')
      .attr('width', width).attr('height', height).attr('viewBox', `0 0 ${width} ${height}`)
      .attr('role', 'img').attr('aria-label', 'Garbage truck visits per cluster today');

    // Hour axis.
    svg.selectAll<SVGTextElement, number>('text.hour').data(compact ? [0, 6, 12, 18, 24] : d3.range(0, 25, 3))
      .join('text').attr('class', 'hour').attr('x', (d) => x(d)).attr('y', 12).attr('text-anchor', 'middle')
      .attr('font-size', 12).attr('fill', '#8a9a98').text((d) => `${String(d % 24).padStart(2, '0')}:00`);

    const rowGroups = svg.selectAll<SVGGElement, TruckRow>('g.row').data(rows, (d) => d.cluster.id)
      .join('g').attr('class', 'row').attr('transform', (_, index) => `translate(0, ${margin.top + index * rowH})`);

    rowGroups.selectAll<SVGTextElement, TruckRow>('text.name').data((d) => [d]).join('text').attr('class', 'name')
      .attr('x', margin.left - 14).attr('y', rowH / 2).attr('dy', '0.35em').attr('text-anchor', 'end')
      .attr('font-size', 14).attr('font-weight', 650).attr('fill', '#213b3a')
      .text((d) => d.cluster.name.length > (compact ? 12 : 22) ? `${d.cluster.name.slice(0, compact ? 11 : 21)}…` : d.cluster.name);

    // Track: the part of the day already gone is tinted, the rest is faint.
    rowGroups.selectAll<SVGRectElement, TruckRow>('rect.track').data((d) => [d]).join('rect').attr('class', 'track')
      .attr('x', x(0)).attr('y', rowH / 2 - 4).attr('width', x(24) - x(0)).attr('height', 8).attr('rx', 4).attr('fill', '#f1f5f4');
    rowGroups.selectAll<SVGRectElement, TruckRow>('rect.elapsed').data((d) => [d])
      .join((enter) => enter.append('rect').attr('class', 'elapsed').attr('width', 0))
      .attr('x', x(0)).attr('y', rowH / 2 - 4).attr('height', 8).attr('rx', 4)
      .attr('fill', (d) => d.sightings.length ? '#d6eee8' : '#f6e6cc')
      .transition().duration(duration ? 800 : 0).ease(d3.easeCubicOut).attr('width', x(nowHour) - x(0));

    const tip = this.tip().nativeElement;
    const marks = rowGroups.selectAll<SVGPathElement, TruckRow['sightings'][number]>('path.mark')
      .data((d) => d.sightings, (d) => d.timestamp)
      .join((enter) => enter.append('path').attr('class', 'mark').attr('opacity', 0)
        .attr('transform', (d) => `translate(${x(d.hour)}, ${rowH / 2}) scale(0)`))
      .attr('d', (d) => d3.symbol(d.stopped ? d3.symbolDiamond : d3.symbolCircle, d.stopped ? 130 : 110)())
      .attr('fill', (d) => d.stopped ? '#16846b' : '#2f80c9').attr('stroke', '#fff').attr('stroke-width', 2)
      .style('cursor', 'default')
      .on('mouseenter', (event: MouseEvent, d) => {
        tip.textContent = `${d.stopped ? 'Truck stopped' : 'Truck passed'} at ${d.label}`;
        const box = (event.currentTarget as SVGPathElement).getBoundingClientRect();
        const parent = element.getBoundingClientRect();
        tip.style.left = `${box.left - parent.left + box.width / 2}px`;
        tip.style.top = `${box.top - parent.top}px`;
        tip.style.opacity = '1';
      })
      .on('mouseleave', () => { tip.style.opacity = '0'; });
    marks.transition().duration(duration).delay((_, index) => duration ? 300 + index * 80 : 0).ease(d3.easeBackOut)
      .attr('opacity', 1).attr('transform', (d) => `translate(${x(d.hour)}, ${rowH / 2}) scale(1)`);

    // Status badge.
    const badges = rowGroups.selectAll<SVGGElement, TruckRow>('g.badge').data((d) => [d]).join((enter) => {
      const group = enter.append('g').attr('class', 'badge');
      group.append('rect').attr('rx', 13).attr('height', 26);
      group.append('text').attr('dy', '0.35em').attr('font-size', 14).attr('font-weight', 700);
      return group;
    }).attr('transform', `translate(${width - margin.right + 14}, ${rowH / 2 - 13})`);
    const badgeW = margin.right - 18;
    badges.select('rect').attr('width', badgeW)
      .attr('fill', (d) => d.sightings.length ? '#dcf1ef' : '#fbecd3');
    badges.select('text').attr('x', badgeW / 2).attr('y', 13).attr('text-anchor', 'middle')
      .attr('fill', (d) => d.sightings.length ? '#0b6e64' : '#9a5b00')
      .text((d) => {
        if (!d.sightings.length) return compact ? '✗ Not yet' : '✗ Not yet today';
        const last = d.sightings[d.sightings.length - 1];
        return compact ? `✓ ${last.label}` : `✓ Passed · ${last.label}`;
      });

    // "Now" line across all rows.
    const nowX = x(nowHour);
    const nowGroup = svg.selectAll<SVGGElement, null>('g.now').data([null]).join((enter) => {
      const group = enter.append('g').attr('class', 'now');
      group.append('line').attr('stroke', '#c4384b').attr('stroke-width', 1.5).attr('stroke-dasharray', '3 3');
      group.append('text').attr('font-size', 12).attr('font-weight', 700).attr('fill', '#c4384b').attr('text-anchor', 'middle').text('now');
      return group;
    }).raise();
    nowGroup.select('line').attr('x1', nowX).attr('x2', nowX).attr('y1', margin.top - 2).attr('y2', height - margin.bottom);
    nowGroup.select('text').attr('x', nowX).attr('y', margin.top - 6);
  }
}
