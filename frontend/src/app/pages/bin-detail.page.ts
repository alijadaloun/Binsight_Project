import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { EMPTY, catchError, combineLatest, forkJoin, switchMap } from 'rxjs';
import { BinService } from '../core/api.services';
import { RefreshService } from '../core/refresh.service';
import { Bin, SensorReading } from '../core/models';

type MetricKey = 'fillLevelPercentage' | 'smokeDetected' | 'tiltAngle';

@Component({
  imports: [CommonModule, RouterLink],
  template: `
    <div class="page-heading"><div><a routerLink="/bins" class="back-link">← All bins</a><h1>{{ bin()?.locationName ?? 'Bin details' }}</h1><p>Current readings and history</p></div></div>
    @if (loading()) { <div class="message">Loading monitoring data...</div> }
    @else if (error()) { <div class="message error">BinSight cannot be reached right now.</div> }
    @else if (!bin()) { <div class="message">No monitoring data available.</div> }
    @else {
      @if (bin()!.smokeDetected === true) {
        <section class="alert-banner" role="alert">
          <span class="alert-icon"><svg viewBox="0 0 24 24"><path d="M12 3l9 16H3z"/><path d="M12 10v4M12 17v.5"/></svg></span>
          <div>
            <strong>Smoke detected in this bin</strong>
            <p>Possible fire@if (bin()!.lastUpdated) {, reported {{ bin()!.lastUpdated | date:'d MMM, HH:mm' }} }. Check it immediately.</p>
          </div>
        </section>
      }
      @if (bin()!.fallen) {
        <section class="alert-banner" role="alert">
          <span class="alert-icon"><svg viewBox="0 0 24 24"><path d="M12 3l9 16H3z"/><path d="M12 10v4M12 17v.5"/></svg></span>
          <div>
            <strong>This bin has fallen over</strong>
            <p>It is leaning {{ bin()!.tiltAngle | number:'1.0-1' }}°@if (bin()!.lastUpdated) {, reported {{ bin()!.lastUpdated | date:'d MMM, HH:mm' }} }.
              Set it upright. Until then, the fill level does not show how full it really is.</p>
          </div>
        </section>
      }
      <div class="detail-head"><div><span class="eyebrow">CURRENT STATUS</span><h2>{{ bin()!.fallen ? 'Tipped over' : statusLabel(bin()!) }}</h2>@if (bin()!.readingStale) { <p>This reading is over a day old.</p> }</div></div>
      <div class="detail-grid">
        <div class="metric"><span>Fill level</span><strong>{{ bin()!.fillLevelPercentage === null ? '—' : (bin()!.fillLevelPercentage | number:'1.0-1') + '%' }}</strong></div>
        <div class="metric" [class.sensor-alert]="bin()!.smokeDetected === true"><span>Smoke</span><strong>{{ smokeText(bin()!.smokeDetected) }}</strong></div>
        <div class="metric"><span>Leaning</span><strong>{{ bin()!.tiltAngle === null ? '—' : (bin()!.tiltAngle | number:'1.0-1') + '°' }}</strong></div>
        <div class="metric"><span>Last update</span><strong class="metric-date">{{ bin()!.lastUpdated ? (bin()!.lastUpdated | date:'d MMM yyyy, HH:mm') : 'Unavailable' }}</strong></div>
      </div>
      <div class="history-grid">
        @for (metric of metrics; track metric.key) {
          <section class="panel"><div class="section-heading"><div><h2>{{ metric.label }} over time</h2><p>{{ readings().length }} readings</p></div></div>
            @if (readings().length) {
              <div class="history-chart">@for (reading of readings(); track reading.id) {
                <div class="history-bar" [title]="(reading.timestamp | date:'d MMM, HH:mm') + ': ' + label(reading, metric.key)">
                  <span [style.height.%]="height(reading, metric.key)"
                        [style.background]="metric.key === 'smokeDetected' && reading.smokeDetected ? '#c62828' : null"></span>
                  <small>{{ reading.timestamp | date:'d MMM' }}</small>
                </div>
              }</div>
            } @else { <div class="empty">No monitoring data available.</div> }
          </section>
        }
      </div>
    }
  `
})
export class BinDetailPage {
  private readonly route = inject(ActivatedRoute);
  private readonly service = inject(BinService);
  private readonly refresh = inject(RefreshService);
  readonly bin = signal<Bin | null>(null);
  readonly readings = signal<SensorReading[]>([]);
  readonly loading = signal(true);
  readonly error = signal(false);

  readonly metrics: readonly { key: MetricKey; label: string }[] = [
    { key: 'fillLevelPercentage', label: 'Fill level' },
    { key: 'smokeDetected', label: 'Smoke' },
    { key: 'tiltAngle', label: 'Leaning' }
  ];

  constructor() {
    combineLatest([this.route.paramMap, this.refresh.ticks$]).pipe(
      switchMap(([params]) => forkJoin({
        bin: this.service.get(params.get('id') ?? ''),
        readings: this.service.readings(params.get('id') ?? '')
      }).pipe(catchError(() => { this.error.set(true); this.loading.set(false); return EMPTY; }))),
      takeUntilDestroyed()
    ).subscribe(({ bin, readings }) => {
      this.bin.set(bin); this.readings.set(readings); this.error.set(false); this.loading.set(false);
    });
  }

  statusLabel(bin: Bin): string {
    if (bin.computedStatus === 'NORMAL') return 'Below capacity';
    if (bin.computedStatus === 'WARNING') return 'Getting full';
    if (bin.computedStatus === 'NEEDS_COLLECTION') return 'Needs collection';
    if (bin.computedStatus === 'CRITICAL') return 'Almost overflowing';
    return 'No reading yet';
  }

  smokeText(value: boolean | null): string {
    return value === null ? '—' : value ? 'Detected' : 'None';
  }

  // Text shown when hovering a bar.
  label(reading: SensorReading, key: MetricKey): string {
    if (key === 'smokeDetected') return reading.smokeDetected === null ? 'unavailable' : reading.smokeDetected ? 'smoke detected' : 'no smoke';
    const value = reading[key];
    if (value === null) return 'unavailable';
    return key === 'fillLevelPercentage' ? `${value}%` : `${value}°`;
  }

  // Bar height in %: smoke is all-or-nothing, fill is out of 100, tilt is relative to the largest tilt.
  height(reading: SensorReading, key: MetricKey): number {
    if (key === 'smokeDetected') return reading.smokeDetected ? 100 : 0;
    if (key === 'fillLevelPercentage') return reading.fillLevelPercentage ?? 0;
    const maximum = Math.max(1, ...this.readings().map((item) => Math.abs(item.tiltAngle ?? 0)));
    return Math.abs(reading.tiltAngle ?? 0) / maximum * 100;
  }
}