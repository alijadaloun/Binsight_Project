import { Component, DestroyRef, ElementRef, OnInit, inject, input, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';

import { CameraService } from '../core/api.services';
import { CameraEvent, CameraEventType } from '../core/models';
import { RefreshService } from '../core/refresh.service';
import { DisplayNamePipe } from './display-name';
import { cameraEventTypes, eventTypeLabel, eventTypeTone, formatBeirutTime, formatConfidence } from './camera-events';

const pageSize = 20;

function newestFirst(left: CameraEvent, right: CameraEvent): number {
  return right.timestamp.localeCompare(left.timestamp) || right.event_id - left.event_id;
}

// One camera's events, shown under its row on the Cameras page. It lives while the row is
// open: each refresh adds new events at the top and keeps what is already loaded.
@Component({
  selector: 'app-camera-events-panel',
  imports: [DisplayNamePipe],
  template: `
    <div class="event-panel">
      <div class="event-filter" role="group" [attr.aria-label]="'Filter ' + (cameraId() | displayName) + ' events'">
        @for (filter of filters; track filter.label) {
          <button type="button" [class.selected]="type() === filter.value" [attr.aria-pressed]="type() === filter.value"
                  (click)="setType(filter.value)">{{ filter.label }}</button>
        }
      </div>

      @if (loading()) {
        <p class="event-panel-note">Loading events…</p>
      } @else if (error() && !events().length) {
        <p class="event-panel-note error">Events could not be loaded. Trying again at the next update.</p>
      } @else if (!events().length) {
        <p class="event-panel-note">{{ type() ? 'No “' + label(type()) + '” events yet' : 'No events received yet' }}</p>
      } @else {
        @if (error()) { <p class="event-panel-note error inline">Could not refresh. Showing the last events received.</p> }
        <ul class="event-grid">
          @for (event of events(); track event.event_id) {
            <li class="event-card" [class.fresh]="fresh().has(event.event_id)">
              <button type="button" class="event-thumb" (click)="openPhoto(event)"
                      [attr.aria-label]="'Open ' + label(event.event_type) + ' at ' + time(event.timestamp)">
                @if (photoSrc(event); as src) {
                  <img [src]="src" alt="" width="160" height="120" loading="lazy" (error)="photoFailed(event.event_id)">
                } @else {
                  <span class="photo-placeholder">No photo yet</span>
                }
              </button>
              <span class="event-badge {{ tone(event.event_type) }}">{{ label(event.event_type) }}</span>
              <time [attr.datetime]="event.timestamp">{{ time(event.timestamp) }}</time>
              <span class="event-stats">
                <span>{{ confidence(event.confidence) }} <small>confidence</small></span>
                <span>{{ event.objects_detected ?? '—' }} <small>{{ event.objects_detected === 1 ? 'object' : 'objects' }}</small></span>
              </span>
            </li>
          }
        </ul>
        @if (hasMore()) {
          <div class="load-more">
            <button type="button" (click)="loadMore()" [disabled]="loadingMore()">{{ loadingMore() ? 'Loading…' : 'Load more' }}</button>
            @if (loadMoreError()) { <span class="event-panel-note error inline">Could not load more. Try again.</span> }
          </div>
        }
      }
    </div>

    <dialog #lightbox class="lightbox" (close)="selected.set(null)" (click)="closeOnBackdrop($event)"
            [attr.aria-label]="selected() ? label(selected()!.event_type) + ' photo' : 'Event photo'">
      <div class="lightbox-body">
        <button type="button" class="lightbox-close" (click)="closePhoto()" aria-label="Close">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
        @if (selected(); as event) {
          @if (photoSrc(event); as src) {
            <img class="lightbox-image" [src]="src" [alt]="label(event.event_type) + ' at ' + time(event.timestamp)" (error)="photoFailed(event.event_id)">
          } @else {
            <div class="photo-placeholder lightbox-placeholder">No photo yet</div>
          }
          <dl class="lightbox-details">
            <div><dt>Event</dt><dd><span class="event-badge {{ tone(event.event_type) }}">{{ label(event.event_type) }}</span></dd></div>
            <div><dt>Camera</dt><dd>{{ cameraId() | displayName }}</dd></div>
            <div><dt>Time (Beirut)</dt><dd>{{ time(event.timestamp) }}</dd></div>
            <div><dt>Confidence</dt><dd>{{ confidence(event.confidence) }}</dd></div>
            <div><dt>Objects detected</dt><dd>{{ event.objects_detected ?? '—' }}</dd></div>
          </dl>
        }
      </div>
    </dialog>
  `
})
export class CameraEventsPanel implements OnInit {
  readonly cameraId = input.required<string>();

  private readonly cameraService = inject(CameraService);
  private readonly refresh = inject(RefreshService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly lightbox = viewChild.required<ElementRef<HTMLDialogElement>>('lightbox');

  readonly filters: readonly { value: CameraEventType | null; label: string }[] = [
    { value: null, label: 'All' },
    ...cameraEventTypes.map(({ value, label }) => ({ value, label }))
  ];
  readonly type = signal<CameraEventType | null>(null);
  readonly events = signal<CameraEvent[]>([]);
  readonly loading = signal(true);
  readonly error = signal(false);
  readonly hasMore = signal(false);
  readonly loadingMore = signal(false);
  readonly loadMoreError = signal(false);
  readonly selected = signal<CameraEvent | null>(null);
  // Events added by a refresh, highlighted briefly.
  readonly fresh = signal<ReadonlySet<number>>(new Set());
  // Photos that failed to load (not uploaded yet, or missing). They are retried on each refresh.
  private readonly failed = signal<ReadonlySet<number>>(new Set());
  private readonly photoVersion = signal<ReadonlyMap<number, number>>(new Map());

  // A new filter starts a new generation; replies for an older one are ignored.
  private generation = 0;
  private newestRequest?: Subscription;

  readonly label = eventTypeLabel;
  readonly tone = eventTypeTone;
  readonly time = formatBeirutTime;
  readonly confidence = formatConfidence;

  ngOnInit(): void {
    this.refresh.ticks$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.loadNewest();
      this.retryPhotos();
    });
  }

  setType(type: CameraEventType | null): void {
    if (type === this.type()) return;
    this.generation += 1;
    this.type.set(type);
    this.events.set([]);
    this.hasMore.set(false);
    this.loadingMore.set(false);
    this.loadMoreError.set(false);
    this.error.set(false);
    this.loading.set(true);
    this.loadNewest();
  }

  loadMore(): void {
    const last = this.events().at(-1);
    if (!last || this.loadingMore()) return;
    const generation = this.generation;
    this.loadingMore.set(true);
    this.loadMoreError.set(false);
    this.cameraService.events(this.cameraId(), { limit: pageSize, before: last.event_id, type: this.type() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (older) => {
          if (generation !== this.generation) return;
          this.loadingMore.set(false);
          const known = new Set(this.events().map((event) => event.event_id));
          this.events.update((list) => [...list, ...older.filter((event) => !known.has(event.event_id))]);
          this.hasMore.set(older.length === pageSize);
        },
        error: () => {
          if (generation !== this.generation) return;
          this.loadingMore.set(false);
          this.loadMoreError.set(true);
        }
      });
  }

  photoSrc(event: CameraEvent): string | null {
    if (!event.snapshot_url || this.failed().has(event.event_id)) return null;
    const version = this.photoVersion().get(event.event_id);
    return version ? `${event.snapshot_url}?v=${version}` : event.snapshot_url;
  }

  photoFailed(eventId: number): void {
    if (this.failed().has(eventId)) return;
    this.failed.update((set) => new Set(set).add(eventId));
  }

  openPhoto(event: CameraEvent): void {
    this.selected.set(event);
    const dialog = this.lightbox().nativeElement;
    if (!dialog.open) dialog.showModal();
  }

  closePhoto(): void {
    this.lightbox().nativeElement.close();
  }

  // A click on the dimmed area outside the content lands on the <dialog> itself.
  closeOnBackdrop(event: MouseEvent): void {
    if (event.target === this.lightbox().nativeElement) this.closePhoto();
  }

  private loadNewest(): void {
    const generation = this.generation;
    this.newestRequest?.unsubscribe();
    this.newestRequest = this.cameraService.events(this.cameraId(), { limit: pageSize, type: this.type() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (latest) => {
          if (generation !== this.generation) return;
          this.error.set(false);
          if (this.loading() || !this.events().length) {
            this.loading.set(false);
            this.events.set(latest);
            this.hasMore.set(latest.length === pageSize);
            return;
          }
          this.mergeNewest(latest);
        },
        error: () => {
          if (generation !== this.generation) return;
          this.loading.set(false);
          this.error.set(true);
        }
      });
  }

  // New events go on top; events already shown keep their place (and "Load more" pages).
  private mergeNewest(latest: CameraEvent[]): void {
    const current = this.events();
    const known = new Set(current.map((event) => event.event_id));
    const added = latest.filter((event) => !known.has(event.event_id));
    if (!added.length) return;

    if (added.length === pageSize) {
      // A whole page of new events: there may be a gap, so restart from the newest page.
      this.events.set(latest);
      this.hasMore.set(true);
    } else {
      this.events.set([...added, ...current].sort(newestFirst));
    }
    this.markFresh(added.map((event) => event.event_id));
  }

  private markFresh(ids: number[]): void {
    this.fresh.update((set) => new Set([...set, ...ids]));
    setTimeout(() => this.fresh.update((set) => {
      const next = new Set(set);
      ids.forEach((id) => next.delete(id));
      return next;
    }), 4000);
  }

  // The photo can be uploaded a few seconds after the event. Check failed photos in the
  // background and show each one as soon as it loads, without flashing the placeholder.
  private retryPhotos(): void {
    for (const eventId of this.failed()) {
      const event = this.events().find((item) => item.event_id === eventId) ?? this.selected();
      if (!event?.snapshot_url || event.event_id !== eventId) continue;
      const version = Date.now();
      const probe = new Image();
      probe.onload = () => {
        this.photoVersion.update((map) => new Map(map).set(eventId, version));
        this.failed.update((set) => {
          const next = new Set(set);
          next.delete(eventId);
          return next;
        });
      };
      probe.src = `${event.snapshot_url}?v=${version}`;
    }
  }
}
