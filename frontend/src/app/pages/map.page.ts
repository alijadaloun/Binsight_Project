import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { EMPTY, catchError, switchMap } from 'rxjs';
import { BinService } from '../core/api.services';
import { RefreshService } from '../core/refresh.service';
import { Bin } from '../core/models';
import { ClusterMap } from '../shared/cluster-map';

@Component({
  imports: [CommonModule, RouterLink, ClusterMap],
  template: `
    <div class="page-heading"><div><p class="eyebrow">GEOGRAPHY</p><h1>Map</h1><p>Bin clusters in Amchit</p></div><span class="refresh-note">Next update in {{ refresh.remaining() }}s</span></div>
    @if (loading()) { <div class="message">Loading monitoring data...</div> }
    @else if (error()) { <div class="message error">BinSight cannot be reached right now.</div> }
    @else if (!bins().length) { <div class="message">No monitoring data available.</div> }
    @else {
      <div class="map-page-layout"><section class="panel map-full"><app-cluster-map [bins]="bins()" /></section>
        <section class="cluster-list"><div class="section-heading"><div><h2>Clusters</h2><p>{{ clusters().length }} monitored locations</p></div></div>
          @for (cluster of clusters(); track cluster.id) {
            <div class="cluster-row" [class.cluster-alert]="cluster.smoke || cluster.down">
              <button type="button" class="cluster-toggle" (click)="toggle(cluster.id)" [attr.aria-expanded]="expanded() === cluster.id">
                <span class="chevron" [class.open]="expanded() === cluster.id">▸</span>
                <strong>{{ cluster.name }}</strong><span>{{ cluster.id }}</span>
              </button>
              <small>{{ cluster.bins.length }} {{ cluster.bins.length === 1 ? 'bin' : 'bins' }} · Highest fill {{ cluster.highest | number:'1.0-1' }}%</small>
              <div class="cluster-flags">
                @if (cluster.smoke) {
                  <span class="flag danger">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l9 16H3z"/><path d="M12 10v4M12 17v.5"/></svg>
                    Smoke in {{ cluster.smoke }} {{ cluster.smoke === 1 ? 'bin' : 'bins' }}
                  </span>
                }
                @if (cluster.down) {
                  <span class="flag danger">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 20h18M7 17l-3-9 9-3 3 9z"/></svg>
                    {{ cluster.down }} {{ cluster.down === 1 ? 'bin' : 'bins' }} down
                  </span>
                }
                @if (!cluster.smoke && !cluster.down) {
                  <span class="flag good">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M7.5 12.5l3 3 6-6.5"/></svg>
                    All good
                  </span>
                }
              </div>
              @if (expanded() === cluster.id) {
                <table class="cluster-bins">
                  <thead><tr><th>Bin</th><th>Fill</th><th>Smoke</th><th>Tilt</th><th>Updated</th></tr></thead>
                  <tbody>
                    @for (bin of cluster.bins; track bin.binId) {
                      <tr [class.row-alert]="bin.smokeDetected === true || bin.fallen">
                        <td><a [routerLink]="['/bins', bin.binId]">{{ bin.binId }}</a></td>
                        <td>{{ bin.fillLevelPercentage === null ? '—' : (bin.fillLevelPercentage | number:'1.0-0') + '%' }}</td>
                        <td>{{ bin.smokeDetected === null ? '—' : (bin.smokeDetected ? 'Detected' : 'None') }}</td>
                        <td>{{ bin.tiltAngle === null ? '—' : (bin.tiltAngle | number:'1.0-0') + '°' }}@if (bin.fallen) { · down }</td>
                        <td>{{ bin.lastUpdated ? (bin.lastUpdated | date:'d MMM, HH:mm') : '—' }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              } @else {
                <div class="cluster-links">@for (bin of cluster.bins; track bin.binId) {
                  <a [routerLink]="['/bins', bin.binId]" [class.link-alert]="bin.smokeDetected === true || bin.fallen">{{ bin.binId }}</a>
                }</div>
              }
            </div>
          }
        </section>
      </div>
    }
  `,
  styles: [`
    .cluster-flags { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0; }
    .flag { display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: 12px; font-size: 12px; font-weight: 600; }
    .flag.good { color: #2e7d32; background: rgba(46, 125, 50, 0.12); }
    .flag.danger { color: #c62828; background: rgba(198, 40, 40, 0.12); }
    .cluster-alert { border-left: 3px solid #c62828; }
    .link-alert { color: #c62828; font-weight: 700; }
  `]
})
export class MapPage {
  private readonly service = inject(BinService);
  readonly refresh = inject(RefreshService);
  readonly bins = signal<Bin[]>([]);
  readonly loading = signal(true);
  readonly error = signal(false);
  readonly clusters = computed(() => {
    const groups = new Map<string, Bin[]>();
    for (const bin of this.bins()) groups.set(bin.clusterId, [...(groups.get(bin.clusterId) ?? []), bin]);
    return [...groups].map(([id, bins]) => ({
      id, name: bins[0].locationName ?? id, bins,
      highest: Math.max(...bins.map((bin) => bin.fillLevelPercentage ?? 0)),
      smoke: bins.filter((bin) => bin.smokeDetected === true).length,
      down: bins.filter((bin) => bin.fallen).length
    }));
  });
  readonly expanded = signal<string | null>(null);

  toggle(clusterId: string): void {
    this.expanded.set(this.expanded() === clusterId ? null : clusterId);
  }
  constructor() {
    this.refresh.ticks$.pipe(switchMap(() => this.service.list().pipe(catchError(() => {
      this.error.set(true); this.loading.set(false); return EMPTY;
    }))), takeUntilDestroyed()).subscribe((bins) => {
      this.bins.set(bins); this.error.set(false); this.loading.set(false);
    });
  }
}