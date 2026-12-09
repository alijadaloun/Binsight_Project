import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { Bin, Camera, CameraEvent, CameraEventType, CollectionAnalysis, DashboardSummary, SensorReading } from './models';

@Injectable({ providedIn: 'root' })
export class BinService {
  private readonly http = inject(HttpClient);

  list(): Observable<Bin[]> { return this.http.get<Bin[]>('/api/bins'); }
  get(id: string): Observable<Bin> { return this.http.get<Bin>(`/api/bins/${encodeURIComponent(id)}`); }
  readings(id: string): Observable<SensorReading[]> {
    return this.http.get<SensorReading[]>(`/api/bins/${encodeURIComponent(id)}/readings`);
  }
}

@Injectable({ providedIn: 'root' })
export class SensorService {
  private readonly http = inject(HttpClient);

  list(filters: { binId?: string; from?: string; to?: string } = {}): Observable<SensorReading[]> {
    let params = new HttpParams();
    if (filters.binId) params = params.set('bin_id', filters.binId);
    if (filters.from) params = params.set('from', filters.from);
    if (filters.to) params = params.set('to', filters.to);
    return this.http.get<SensorReading[]>('/api/sensor-readings', { params });
  }
}

@Injectable({ providedIn: 'root' })
export class CameraService {
  private readonly http = inject(HttpClient);
  list(): Observable<Camera[]> { return this.http.get<Camera[]>('/api/cameras'); }

  // Newest first. "before" continues after that event id (Load more).
  events(cameraId: string, options: { limit?: number; before?: number; type?: CameraEventType | null } = {}): Observable<CameraEvent[]> {
    let params = new HttpParams().set('limit', options.limit ?? 20);
    if (options.before !== undefined) params = params.set('before', options.before);
    if (options.type) params = params.set('type', options.type);
    return this.http.get<CameraEvent[]>(`/api/cameras/${encodeURIComponent(cameraId)}/events`, { params });
  }
}

@Injectable({ providedIn: 'root' })
export class CollectionService {
  private readonly http = inject(HttpClient);
  list(): Observable<CollectionAnalysis> { return this.http.get<CollectionAnalysis>('/api/collections'); }
}

@Injectable({ providedIn: 'root' })
export class DashboardService {
  private readonly http = inject(HttpClient);
  summary(): Observable<DashboardSummary> { return this.http.get<DashboardSummary>('/api/dashboard/summary'); }
}
