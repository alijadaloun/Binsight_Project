import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { EMPTY, catchError, switchMap } from 'rxjs';
import { BinService } from '../core/api.services';
import { RefreshService } from '../core/refresh.service';
import { Bin } from '../core/models';
import { ClusterMap } from '../shared/cluster-map';
import { DisplayNamePipe } from '../shared/display-name';

@Component({
  imports: [CommonModule, RouterLink, ClusterMap, DisplayNamePipe],
  template: `
    <div class="page-heading"><div><p class="eyebrow">GEOGRAPHY</p><h1>Map</h1><p>Bin clusters in Amchit</p></div><span class="refresh-note">Next update in {{ refresh.remaining() }}s</span></div>
    @if (loading()) { <div class="message">Loading monitoring data...</div> }
    @else if (error()) { <div class="message error">BinSight cannot be reached right now.</div> }
    @else if (!bins().length) { <div class="message">No monitoring data available.</div> }
    @else {
      <div class="map-page-layout"><section class="panel map-full"><app-cluster-map [bins]="bins()" [focusCluster]="focused()" /></section>
        <section class="cluster-list"><div class="section-heading"><div><h2>Clusters</h2><p>{{ clusters().length }} monitored locations</p></div></div>
          @for (cluster of clusters(); track cluster.id) {
            <div class="cluster-row" [class.cluster-alert]="cluster.smoke || cluster.down" [class.is-open]="expanded() === cluster.id">
              <button type="button" class="cluster-toggle" (click)="toggle(cluster.id)" [attr.aria-expanded]="expanded() === cluster.id">
                <span class="cluster-title"><strong>{{ cluster.name }}</strong><span>{{ cluster.id | displayName }} · {{ cluster.bins.length }} {{ cluster.bins.length === 1 ? 'bin' : 'bins' }}</span></span>
                <svg class="cluster-chevron" [class.open]="expanded() === cluster.id" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
              </button>
              <div class="fill-meter" [title]="'Highest fill ' + (cluster.highest | number:'1.0-0') + '%'">
                <span class="fill-track"><span class="fill-bar" [class.high]="cluster.highest >= 80" [class.mid]="cluster.highest >= 50 && cluster.highest < 80" [style.width.%]="cluster.highest"></span></span>
                <small>Highest fill {{ cluster.highest | number:'1.0-0' }}%</small>
              </div>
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
                <div class="cluster-bins-wrap"><table class="cluster-bins">
                  <thead><tr><th>Bin</th><th>Fill</th><th>Smoke</th><th>Tilt</th><th>Updated</th></tr></thead>
                  <tbody>
                    @for (bin of cluster.bins; track bin.binId) {
                      <tr [class.row-alert]="bin.smokeDetected === true || bin.fallen">
                        <td><a [routerLink]="['/bins', bin.binId]">{{ bin.binId | displayName }}</a></td>
                        <td>{{ bin.fillLevelPercentage === null ? '—' : (bin.fillLevelPercentage | number:'1.0-0') + '%' }}</td>
                        <td>{{ bin.smokeDetected === null ? '—' : (bin.smokeDetected ? 'Detected' : 'None') }}</td>
                        <td>{{ bin.tiltAngle === null ? '—' : (bin.tiltAngle | number:'1.0-0') + '°' }}@if (bin.fallen) { · down }</td>
                        <td class="nowrap">{{ bin.lastUpdated ? (bin.lastUpdated | date:'d MMM HH:mm') : '—' }}</td>
                      </tr>
                    }
                  </tbody>
                </table></div>
              } @else {
                <div class="cluster-links">@for (bin of cluster.bins; track bin.binId) {
                  <a [routerLink]="['/bins', bin.binId]" [class.link-alert]="bin.smokeDetected === true || bin.fallen">{{ bin.binId | displayName }}</a>
                }</div>
              }
            </div>
          }
        </section>
      </div>
    }
  `,
  styles: [`
    .cluster-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 10px; align-content: start; min-width: 0; }
    .cluster-row { display: block; min-width: 0; overflow: hidden; padding: 14px 16px; border: 1px solid var(--line); border-radius: 12px; background: #fff; box-shadow: 0 1px 3px rgba(20, 50, 45, 0.06); transition: box-shadow 0.15s, border-color 0.15s; }
    .cluster-row:hover { box-shadow: 0 4px 14px rgba(20, 50, 45, 0.1); }
    .cluster-row.is-open { border-color: #16846b; }
    .cluster-toggle { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; background: none; border: 0; padding: 0; color: inherit; font: inherit; text-align: left; cursor: pointer; }
    .cluster-title { display: grid; gap: 2px; min-width: 0; }
    .cluster-title strong { font-size: 15px; color: inherit; }
    .cluster-title span { font-size: 12px; color: #677d79; }
    .cluster-chevron { flex: none; width: 28px; height: 28px; padding: 5px; border-radius: 50%; background: #eef5f3; fill: none; stroke: #16846b; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; transition: transform 0.2s; }
    .cluster-chevron.open { transform: rotate(180deg); }
    .fill-meter { display: flex; align-items: center; gap: 10px; margin-top: 12px; }
    .fill-meter small { flex: none; font-size: 12px; color: #677d79; }
    .fill-track { flex: 1; height: 6px; border-radius: 3px; background: #e6eeec; overflow: hidden; }
    .fill-bar { display: block; height: 100%; border-radius: 3px; background: #16846b; }
    .fill-bar.mid { background: #d89d2c; }
    .fill-bar.high { background: #c4384b; }
    .cluster-flags { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0 0; }
    .cluster-links { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
    .cluster-links a { padding: 4px 10px; border-radius: 999px; background: #eef5f3; font-size: 12px; font-weight: 600; text-decoration: none; }
    .cluster-links a:hover { background: #dcf1ef; }
    .cluster-bins-wrap { margin-top: 12px; overflow-x: auto; }
    .cluster-bins { width: 100%; border-collapse: collapse; font-size: 12px; }
    .nowrap { white-space: nowrap; }
    .cluster-bins th { padding: 6px 4px; text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: #677d79; border-bottom: 1px solid var(--line); }
    .cluster-bins td { padding: 8px 4px; border-bottom: 1px solid rgba(127, 127, 127, 0.12); }
    .cluster-bins tr:last-child td { border-bottom: 0; }
    .row-alert td { background: rgba(198, 40, 40, 0.06); }
    .flag { display: inline-flex; align-items: center; gap: 5px; padding: 3px 9px; border-radius: 12px; font-size: 12px; font-weight: 600; }
    .flag.good { color: #2e7d32; background: rgba(46, 125, 50, 0.12); }
    .flag.danger { color: #c62828; background: rgba(198, 40, 40, 0.12); }
    .cluster-alert { border-left: 4px solid #c62828; }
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
  // Set from ?cluster=... (e.g. the Cameras page "Show on map" link): zoom the map to that cluster.
  readonly focused = signal<string | null>(null);

  toggle(clusterId: string): void {
    this.expanded.set(this.expanded() === clusterId ? null : clusterId);
    this.focused.set(this.expanded());
  }
  constructor() {
    inject(ActivatedRoute).queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      const cluster = params.get('cluster');
      this.focused.set(cluster);
      if (cluster) this.expanded.set(cluster);
    });
    this.refresh.ticks$.pipe(switchMap(() => this.service.list().pipe(catchError(() => {
      this.error.set(true); this.loading.set(false); return EMPTY;
    }))), takeUntilDestroyed()).subscribe((bins) => {
      this.bins.set(bins); this.error.set(false); this.loading.set(false);
    });
  }
}