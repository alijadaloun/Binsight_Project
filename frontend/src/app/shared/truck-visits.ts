import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, map, of, switchMap, timer } from 'rxjs';

import { BinService, CameraService } from '../core/api.services';
import { RefreshService } from '../core/refresh.service';
import { beirutParts } from './beirut-time';
import { displayName } from './display-name';

interface Sighting { clusterId: string; timestamp: string; stopped: boolean }
type VisitState = 'stopped' | 'passed' | 'waiting';

/** One card per cluster: did the garbage truck stop or pass today, at what time, and how long since its last visit. */
@Component({
  selector: 'app-truck-visits',
  imports: [RouterLink],
  template: `
    @if (sightings() === null) { <div class="visit-grid">@for (i of [1, 2, 3]; track i) { <div class="visit-card skeleton"></div> }</div> }
    @else if (!visits().length) { <div class="message">No clusters registered yet.</div> }
    @else {
      <p class="visit-summary"><strong>{{ visitedToday() }} of {{ visits().length }}</strong> {{ visits().length === 1 ? 'cluster' : 'clusters' }} visited by the truck today</p>
      <div class="visit-grid">
        @for (visit of visits(); track visit.id) {
          <a [class]="'visit-card ' + visit.state" routerLink="/map" [queryParams]="{ cluster: visit.id }" [title]="'Show ' + visit.name + ' on the map'">
            <span class="visit-ring" [style.--progress]="visit.ring" aria-hidden="true">
              <span class="visit-icon">
                @if (visit.state === 'waiting') { <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg> }
                @else { <svg viewBox="0 0 24 24"><path d="M2 7h12v9H2zM14 10h4l3 3v3h-7z"/><circle cx="6" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/></svg> }
              </span>
            </span>
            <span class="visit-text">
              <strong>{{ visit.name }}</strong>
              <span class="visit-status">{{ visit.headline }}</span>
              <small>{{ visit.since }}</small>
            </span>
          </a>
        }
      </div>
    }
  `,
  styles: [`
    :host { display: block; margin-bottom: 20px; }
    .visit-summary { margin: 0 0 10px; font-size: 13px; color: #536a69; }
    .visit-summary strong { color: #0b6e64; font-size: 15px; }
    .visit-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 12px; }
    .visit-card { --tone: #b7791f; --tone-bg: #fbecd3; display: flex; align-items: center; gap: 14px; min-height: 86px; padding: 14px; border: 1px solid var(--line); border-radius: 14px; background: #fff; color: inherit; text-decoration: none; transition: transform .18s ease, box-shadow .18s ease; }
    .visit-card:hover { transform: translateY(-2px); box-shadow: 0 10px 22px #0f2a2a1a; }
    .visit-card.stopped { --tone: #16846b; --tone-bg: #dcf1ef; }
    .visit-card.passed { --tone: #2f80c9; --tone-bg: #e1eefa; }
    .visit-ring { --progress: 0; flex: none; width: 58px; height: 58px; border-radius: 50%; display: grid; place-items: center;
      background: conic-gradient(var(--tone) calc(var(--progress) * 360deg), #edf2f0 0); }
    .visit-icon { width: 46px; height: 46px; border-radius: 50%; display: grid; place-items: center; background: var(--tone-bg); color: var(--tone); }
    .visit-icon svg { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
    .visit-card.passed .visit-icon svg { animation: drive 2.4s ease-in-out infinite; }
    .visit-card.waiting .visit-icon svg { animation: tick 2s ease-in-out infinite; }
    .visit-text { display: grid; gap: 3px; min-width: 0; }
    .visit-text strong { font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .visit-status { font-size: 13px; font-weight: 700; color: var(--tone); }
    .visit-text small { font-size: 12px; color: #758684; }
    @keyframes drive { 0%, 100% { transform: translateX(-2px); } 50% { transform: translateX(2px); } }
    @keyframes tick { 0%, 100% { transform: rotate(0); } 50% { transform: rotate(-8deg); } }
    @media (prefers-reduced-motion: reduce) { .visit-icon svg { animation: none !important; } }
  `]
})
export class TruckVisits {
  private readonly cameraService = inject(CameraService);
  private readonly binService = inject(BinService);
  private readonly refresh = inject(RefreshService);

  readonly sightings = signal<Sighting[] | null>(null);
  private readonly clusters = signal<{ id: string; name: string }[]>([]);
  /** Ticks every 30 s so "time since last visit" keeps counting. */
  private readonly now = signal(Date.now());

  readonly visits = computed(() => {
    const now = this.now();
    const today = beirutParts(new Date(now)).day;
    return this.clusters().map((cluster) => {
      const mine = (this.sightings() ?? []).filter((item) => item.clusterId === cluster.id)
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      const todays = mine.filter((item) => beirutParts(item.timestamp).day === today);
      const stop = todays.find((item) => item.stopped);
      const state: VisitState = stop ? 'stopped' : todays.length ? 'passed' : 'waiting';
      const headline = stop ? `Truck stopped at ${clock(stop.timestamp)}`
        : todays.length ? `Truck passed at ${clock(todays[0].timestamp)}` : 'No truck yet today';
      const minutes = mine.length ? Math.max(0, Math.round((now - new Date(mine[0].timestamp).getTime()) / 60_000)) : null;
      return {
        ...cluster, state, headline,
        // The ring empties over 24 h: full right after a visit, empty a day later.
        ring: minutes === null ? 0 : Math.max(0, 1 - minutes / 1440),
        since: minutes === null ? 'Never seen by the camera' : `Last visit ${ago(minutes)}`
      };
    });
  });
  readonly visitedToday = computed(() => this.visits().filter((visit) => visit.state !== 'waiting').length);

  constructor() {
    timer(30_000, 30_000).pipe(takeUntilDestroyed()).subscribe(() => this.now.set(Date.now()));
    this.refresh.ticks$.pipe(
      switchMap(() => forkJoin({ cameras: this.cameraService.list(), bins: this.binService.list().pipe(catchError(() => of([]))) }).pipe(
        switchMap(({ cameras, bins }) => {
          const names = new Map<string, string>();
          for (const bin of bins) if (!names.has(bin.clusterId) || bin.locationName) names.set(bin.clusterId, bin.locationName ?? displayName(bin.clusterId));
          for (const camera of cameras) if (!names.has(camera.cluster_id)) names.set(camera.cluster_id, camera.location ?? displayName(camera.cluster_id));
          this.clusters.set([...names].map(([id, name]) => ({ id, name })).sort((a, b) => a.id.localeCompare(b.id)));
          if (!cameras.length) return of([] as Sighting[]);
          return forkJoin(cameras.flatMap((camera) => (['GARBAGE_TRUCK_PASS', 'GARBAGE_TRUCK_STOP'] as const).map((type) =>
            this.cameraService.events(camera.camera_id, { limit: 50, type }).pipe(
              map((events) => events.map((event) => ({ clusterId: camera.cluster_id, timestamp: event.timestamp, stopped: type === 'GARBAGE_TRUCK_STOP' }))),
              catchError(() => of([] as Sighting[]))
            )
          ))).pipe(map((lists) => lists.flat()));
        }),
        catchError(() => of(this.sightings() ?? []))
      )),
      takeUntilDestroyed()
    ).subscribe((sightings) => { this.sightings.set(sightings); this.now.set(Date.now()); });
  }
}

function clock(value: string): string {
  const parts = beirutParts(value);
  return `${String(parts.hour).padStart(2, '0')}:${String(parts.minute).padStart(2, '0')}`;
}

function ago(minutes: number): string {
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ${minutes % 60} min ago`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? 'day' : 'days'} ${hours % 24} h ago`;
}
