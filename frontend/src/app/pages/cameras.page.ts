import { Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, catchError, switchMap } from 'rxjs';

import { CameraService } from '../core/api.services';
import { Camera, CameraStatus } from '../core/models';
import { RefreshService } from '../core/refresh.service';
import { CameraEventsPanel } from '../shared/camera-events-panel';
import { ClusterLink } from '../shared/cluster-link';
import { DisplayNamePipe } from '../shared/display-name';
import { cameraStatusLabels, eventTypeLabel, formatBeirutTime } from '../shared/camera-events';

const statusHint = 'Based on the last event received';

@Component({
  imports: [CameraEventsPanel, ClusterLink, DisplayNamePipe],
  template: `
    <div class="page-heading"><div><p class="eyebrow">VIDEO MONITORING</p><h1>Cameras</h1><p>Registered cameras and what each one detected</p></div><span class="refresh-note">Next update in {{ refresh.remaining() }}s</span></div>
    @if (loading()) { <div class="message">Loading monitoring data...</div> }
    @else if (error() && !cameras().length) { <div class="message error">BinSight cannot be reached right now.</div> }
    @else if (!cameras().length) { <div class="message">No monitoring data available.</div> }
    @else {
      @if (error()) { <p class="refresh-error">Could not refresh. Showing the last data received.</p> }
      <div class="table-wrap camera-table-wrap"><table class="camera-table"><thead><tr><th>Camera</th><th>Cluster</th><th>Location</th><th [title]="statusHint">Status</th><th>Last Event</th><th>Events</th></tr></thead><tbody>
        @for (camera of cameras(); track camera.camera_id) {
          @let open = isOpen(camera.camera_id);
          <tr class="camera-row" [class.expanded]="open" (click)="toggle(camera.camera_id)">
            <td class="strong-cell">
              <button type="button" class="row-toggle" [attr.aria-expanded]="open" [attr.aria-controls]="'events-' + camera.camera_id"
                      (click)="$event.stopPropagation(); toggle(camera.camera_id)">
                <svg class="chevron" [class.open]="open" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>{{ camera.camera_id | displayName }}
              </button>
            </td>
            <td><app-cluster-link [clusterId]="camera.cluster_id" /></td>
            <td>{{ camera.location ?? 'Unknown' }}</td>
            <td><span class="status-tag camera-{{ camera.status.toLowerCase() }}" [title]="statusHint">{{ statusLabel(camera.status) }}</span></td>
            <td>{{ time(camera.last_event_time) }}@if (camera.last_event_type) { <span class="muted-note">{{ typeLabel(camera.last_event_type) }}</span> }</td>
            <td>
              <button type="button" class="link-button" [attr.aria-expanded]="open" [attr.aria-controls]="'events-' + camera.camera_id"
                      (click)="$event.stopPropagation(); toggle(camera.camera_id)">{{ camera.event_count }} {{ camera.event_count === 1 ? 'event' : 'events' }}</button>
            </td>
          </tr>
          @if (open) {
            <tr class="event-panel-row" [id]="'events-' + camera.camera_id">
              <td colspan="6"><app-camera-events-panel [cameraId]="camera.camera_id" /></td>
            </tr>
          }
        }
      </tbody></table></div>
    }
  `
})
export class CamerasPage {
  private readonly cameraService = inject(CameraService);
  readonly refresh = inject(RefreshService);
  readonly cameras = signal<Camera[]>([]);
  readonly loading = signal(true);
  readonly error = signal(false);
  // Open rows stay open across refreshes: the table rows are tracked by camera id.
  private readonly openRows = signal<ReadonlySet<string>>(new Set());

  readonly statusHint = statusHint;
  readonly time = formatBeirutTime;
  readonly typeLabel = eventTypeLabel;

  constructor() {
    this.refresh.ticks$.pipe(
      switchMap(() => this.cameraService.list().pipe(catchError(() => {
        this.error.set(true);
        this.loading.set(false);
        return EMPTY;
      }))),
      takeUntilDestroyed()
    ).subscribe((cameras) => {
      this.cameras.set(cameras);
      this.error.set(false);
      this.loading.set(false);
    });
  }

  isOpen(cameraId: string): boolean {
    return this.openRows().has(cameraId);
  }

  toggle(cameraId: string): void {
    this.openRows.update((rows) => {
      const next = new Set(rows);
      if (!next.delete(cameraId)) next.add(cameraId);
      return next;
    });
  }

  statusLabel(status: CameraStatus): string {
    return cameraStatusLabels[status] ?? status;
  }
}
