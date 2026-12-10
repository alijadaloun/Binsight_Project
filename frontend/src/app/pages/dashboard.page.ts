import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { EMPTY, catchError, forkJoin, map, of, switchMap, timer } from 'rxjs';
import { BinService, CameraService, CollectionService, DashboardService, SensorService } from '../core/api.services';
import { RefreshService } from '../core/refresh.service';
import { Bin, CollectionAnalysis, DashboardSummary, SensorReading } from '../core/models';
import { displayName } from '../shared/display-name';
import { ClusterInfo, FillTrend } from '../shared/fill-trend';
import { TruckSighting, TruckToday } from '../shared/truck-today';

type BinBand = 'below' | 'full' | 'fallen' | 'stale';

@Component({
  imports: [CommonModule, RouterLink, FillTrend, TruckToday],
  template: `
    <header class="dash-heading">
      <div><h1>BinSight</h1><p>Smart waste monitoring across Amchit</p></div>
      <div class="live-pill" [class.offline]="error()">
        <span class="live-dot"></span>
        <span>{{ error() ? 'Offline' : 'Live' }} · next update in {{ refresh.remaining() }}s</span>
        @if (summary()?.lastUpdated) { <time>Updated {{ summary()!.lastUpdated | date:'HH:mm' }}</time> }
      </div>
    </header>

    @if (loading()) {
      <div class="kpi-grid">@for (i of [1, 2, 3, 4]; track i) { <div class="kpi skeleton"></div> }</div>
      <div class="panel-card skeleton chart-skeleton"></div>
    }
    @else if (error()) { <div class="message error">BinSight cannot be reached right now.</div> }
    @else if (!summary() || !bins().length) { <div class="message">No monitoring data available.</div> }
    @else {
      @if (fallen().length) {
        <section class="alert-banner" role="alert">
          <span class="alert-icon"><svg viewBox="0 0 24 24"><path d="M12 3l9 16H3z"/><path d="M12 10v4M12 17v.5"/></svg></span>
          <div>
            <strong>{{ fallen().length === 1 ? '1 bin has fallen over' : fallen().length + ' bins have fallen over' }}</strong>
            <p>Send a crew to set {{ fallen().length === 1 ? 'it' : 'them' }} upright. Fill readings from a fallen bin are unreliable until then.</p>
            <div class="alert-links">
              @for (bin of fallen(); track bin.binId) {
                <a [routerLink]="['/bins', bin.binId]">{{ placeName(bin) }}@if (bin.lastUpdated) { · {{ bin.lastUpdated | date:'d MMM, HH:mm' }} }</a>
              }
            </div>
          </div>
        </section>
      }
      <div class="kpi-grid">
        <a class="kpi total" routerLink="/bins">
          <span class="kpi-icon"><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></span>
          <span class="kpi-label">Total bins</span><span class="kpi-hint">See details →</span>
          <strong>{{ bins().length }}</strong>
          <small>{{ clusterCount() }} {{ clusterCount() === 1 ? 'location' : 'locations' }} monitored</small>
        </a>
        <a class="kpi good" routerLink="/bins" [queryParams]="{ status: 'NORMAL' }">
          <span class="kpi-icon"><svg viewBox="0 0 24 24"><path d="M5 12l4 4 10-10"/></svg></span>
          <span class="kpi-label">Below capacity</span><span class="kpi-hint">See details →</span>
          <strong>{{ counts().below }}</strong>
          <small>Under {{ fullAt() }}% full@if (primary()?.fillLevelPercentage !== null && primary()?.fillLevelPercentage !== undefined) { · now {{ primary()!.fillLevelPercentage | number:'1.0-1' }}% }</small>
          <span class="kpi-bar"><span [style.width.%]="share().below"></span></span>
        </a>
        <a class="kpi full" routerLink="/bins">
          <span class="kpi-icon"><svg viewBox="0 0 24 24"><path d="M12 4v10M12 18v2"/><circle cx="12" cy="12" r="10"/></svg></span>
          <span class="kpi-label">Full capacity</span><span class="kpi-hint">See details →</span>
          <strong>{{ counts().full }}</strong>
          <small>{{ fullAt() }}% full or more</small>
          <span class="kpi-bar"><span [style.width.%]="share().full"></span></span>
        </a>
        <a class="kpi down" [class.alerting]="fallen().length" routerLink="/bins" [queryParams]="{ status: 'FALLEN' }" title="Bins whose tilt sensor shows they have fallen over">
          <span class="kpi-icon"><svg viewBox="0 0 24 24"><path d="M3 20h18M7 17l-3-9 9-3 3 9z M5.5 10.5l9-3"/></svg></span>
          <span class="kpi-label">Fallen bins</span><span class="kpi-hint">See details →</span>
          <strong>{{ fallen().length }}</strong>
          <small>@if (fallen().length === 1) { {{ placeName(fallen()[0]) }} } @else if (fallen().length) { Need to be set upright } @else { All standing upright }</small>
        </a>
      </div>

      <section class="panel-card">
        <div class="section-heading"><div><h2>Garbage levels over time</h2><p>Average fill level of each cluster · above the dashed line means full</p></div><a routerLink="/map">Open map</a></div>
        @if (history() === null) { <div class="chart-skeleton skeleton"></div> }
        @else if (!history()!.length) { <div class="message">No readings in the last {{ historyDays }} days yet.</div> }
        @else { <app-fill-trend [readings]="history()!" [clusters]="clusterInfo()" [days]="historyDays" [fullAt]="fullAt()" /> }
      </section>

      <section class="panel-card">
        <div class="section-heading"><div><h2>Truck today</h2><p>Garbage truck sightings from the cluster cameras · Beirut time</p></div><a routerLink="/cameras">Cameras</a></div>
        @if (trucks() === null) { <div class="chart-skeleton skeleton"></div> }
        @else { <app-truck-today [clusters]="clusterInfo()" [sightings]="trucks()!" /> }
      </section>
    }
  `
})
export class DashboardPage {
  private readonly binService = inject(BinService);
  private readonly dashboardService = inject(DashboardService);
  private readonly collectionService = inject(CollectionService);
  private readonly sensorService = inject(SensorService);
  private readonly cameraService = inject(CameraService);
  readonly historyDays = 14;
  /** null while the first load is in flight. */
  readonly history = signal<SensorReading[] | null>(null);
  readonly trucks = signal<TruckSighting[] | null>(null);
  readonly cameraClusters = signal<string[]>([]);
  readonly clusterInfo = computed<ClusterInfo[]>(() => {
    const names = new Map<string, string>();
    for (const bin of this.bins()) if (!names.has(bin.clusterId) || bin.locationName) names.set(bin.clusterId, bin.locationName ?? displayName(bin.clusterId));
    for (const id of this.cameraClusters()) if (!names.has(id)) names.set(id, displayName(id));
    return [...names].map(([id, name]) => ({ id, name })).sort((a, b) => a.id.localeCompare(b.id));
  });
  readonly refresh = inject(RefreshService);
  readonly loading = signal(true);
  readonly error = signal(false);
  readonly summary = signal<DashboardSummary | null>(null);
  readonly bins = signal<Bin[]>([]);
  readonly collections = signal<CollectionAnalysis>({
    summary: { confirmed: 0, incomplete: 0, pending: 0, missed: 0, overdue: 0, averageResponseMinutes: null },
    records: []
  });
  readonly bands: { key: BinBand; label: string }[] = [
    { key: 'below', label: 'Below capacity' },
    { key: 'full', label: 'Full capacity' },
    { key: 'fallen', label: 'Tipped over' },
    { key: 'stale', label: 'No recent reading' }
  ];
  readonly fullAt = computed(() => this.summary()?.fullFillPercentage ?? 80);
  readonly primary = computed(() => this.bins().reduce<Bin | null>((latest, bin) => {
    if (!latest?.lastUpdated) return bin;
    if (!bin.lastUpdated) return latest;
    return bin.lastUpdated > latest.lastUpdated ? bin : latest;
  }, null));
  readonly clusterCount = computed(() => new Set(this.bins().map((bin) => bin.clusterId)).size);
  readonly fallen = computed(() => this.bins().filter((bin) => bin.fallen));
  readonly counts = computed(() => {
    const counts: Record<BinBand, number> = { below: 0, full: 0, fallen: 0, stale: 0 };
    for (const bin of this.bins()) counts[this.band(bin)]++;
    return counts;
  });
  readonly share = computed(() => {
    const total = this.bins().length || 1;
    const counts = this.counts();
    return Object.fromEntries(this.bands.map(({ key }) => [key, counts[key] / total * 100])) as Record<BinBand, number>;
  });

  constructor() {
    this.refresh.ticks$.pipe(
      switchMap(() => forkJoin({
        summary: this.dashboardService.summary(), bins: this.binService.list(), collections: this.collectionService.list()
      }).pipe(catchError(() => { this.error.set(true); this.loading.set(false); return EMPTY; }))),
      takeUntilDestroyed()
    ).subscribe(({ summary, bins, collections }) => {
      this.summary.set(summary); this.bins.set(bins); this.collections.set(collections);
      this.error.set(false); this.loading.set(false);
    });

    // History changes slowly: reload it every 5 minutes rather than on every 30 s tick.
    timer(0, 5 * 60_000).pipe(
      switchMap(() => this.sensorService.list({ from: new Date(Date.now() - this.historyDays * 86_400_000).toISOString() })
        .pipe(catchError(() => of(this.history() ?? [])))),
      takeUntilDestroyed()
    ).subscribe((readings) => this.history.set(readings));

    // Truck sightings: pass and stop events from every camera, refreshed with the page.
    this.refresh.ticks$.pipe(
      switchMap(() => this.cameraService.list().pipe(
        switchMap((cameras) => {
          this.cameraClusters.set(cameras.map((camera) => camera.cluster_id));
          if (!cameras.length) return of([] as TruckSighting[]);
          return forkJoin(cameras.flatMap((camera) => (['GARBAGE_TRUCK_PASS', 'GARBAGE_TRUCK_STOP'] as const).map((type) =>
            this.cameraService.events(camera.camera_id, { limit: 50, type }).pipe(
              map((events) => events.map((event) => ({ clusterId: camera.cluster_id, timestamp: event.timestamp, stopped: type === 'GARBAGE_TRUCK_STOP' }))),
              catchError(() => of([] as TruckSighting[]))
            )
          ))).pipe(map((lists) => lists.flat()));
        }),
        catchError(() => of(this.trucks() ?? []))
      )),
      takeUntilDestroyed()
    ).subscribe((sightings) => this.trucks.set(sightings));
  }

  band(bin: Bin): BinBand {
    if (bin.fallen) return 'fallen';
    if (bin.fillLevelPercentage === null) return 'stale';
    return bin.fillLevelPercentage < this.fullAt() ? 'below' : 'full';
  }

  placeName(bin: Bin): string {
    return bin.locationName ?? 'This bin';
  }

  fillCaption(bin: Bin): string {
    if (bin.fillLevelPercentage === null) return 'Waiting for a sensor reading';
    const state = bin.fillLevelPercentage < this.fullAt() ? 'Below capacity' : 'Full capacity';
    return bin.readingStale ? `${state} · reading is over a day old` : state;
  }
}
