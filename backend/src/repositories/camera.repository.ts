import type { RowDataPacket } from 'mysql2';

import { databasePool } from '../config/database.js';
import type { Camera, CameraEvent, CameraEventQuery, CameraStatus } from '../models/camera.js';

// A camera with an event in the last 24 hours is active.
const activeWindowMs = 24 * 60 * 60 * 1000;

interface CameraRow extends RowDataPacket, Omit<Camera, 'status'> {}

interface CameraEventRow extends RowDataPacket {
  event_id: number;
  event_type: string;
  confidence: number | null;
  objects_detected: number | null;
  timestamp: Date;
  snapshot: string | null;
}

export function cameraStatus(lastEventTime: Date | null, now = Date.now()): CameraStatus {
  if (!lastEventTime) return 'NO_EVENTS';
  return now - lastEventTime.getTime() <= activeWindowMs ? 'ACTIVE' : 'IDLE';
}

export function snapshotUrl(snapshot: string | null): string | null {
  const name = snapshot?.trim();
  return name ? `/snapshots/${encodeURIComponent(name)}` : null;
}

export async function findAllCameras(): Promise<Camera[]> {
  const [rows] = await databasePool.query<CameraRow[]>(`
    SELECT c.camera_id, c.cluster_id, bc.location_name AS location,
           (SELECT MAX(de.timestamp) FROM detection_events de
             WHERE de.camera_id = c.camera_id) AS last_event_time,
           (SELECT de.event_type FROM detection_events de
             WHERE de.camera_id = c.camera_id
             ORDER BY de.timestamp DESC, de.event_id DESC LIMIT 1) AS last_event_type,
           (SELECT COUNT(*) FROM detection_events de
             WHERE de.camera_id = c.camera_id) AS event_count
    FROM cameras c
    JOIN bin_clusters bc ON c.cluster_id = bc.cluster_id
    ORDER BY c.camera_id
  `);
  const now = Date.now();
  return rows.map((row) => ({
    camera_id: row.camera_id,
    cluster_id: row.cluster_id,
    location: row.location,
    status: cameraStatus(row.last_event_time, now),
    last_event_time: row.last_event_time,
    last_event_type: row.last_event_type,
    event_count: Number(row.event_count)
  }));
}

// Newest first. "before" is an event id: the page continues after that event,
// ordered by time and then id, so events that arrive out of order are not skipped.
// Returns null when "before" is not an event of this camera.
export async function findCameraEvents(cameraId: string, query: CameraEventQuery): Promise<CameraEvent[] | null> {
  const conditions = ['camera_id = ?'];
  const parameters: (string | number | Date)[] = [cameraId];

  if (query.type) {
    conditions.push('event_type = ?');
    parameters.push(query.type);
  }
  if (query.before !== null) {
    const [cursor] = await databasePool.execute<(RowDataPacket & { timestamp: Date })[]>(
      'SELECT timestamp FROM detection_events WHERE event_id = ? AND camera_id = ?',
      [query.before, cameraId]
    );
    if (!cursor[0]) return null;
    conditions.push('(timestamp < ? OR (timestamp = ? AND event_id < ?))');
    parameters.push(cursor[0].timestamp, cursor[0].timestamp, query.before);
  }

  // limit is a validated integer from 1 to 100.
  const [rows] = await databasePool.query<CameraEventRow[]>(
    `SELECT event_id, event_type, confidence, objects_detected, timestamp, snapshot
     FROM detection_events
     WHERE ${conditions.join(' AND ')}
     ORDER BY timestamp DESC, event_id DESC
     LIMIT ${query.limit}`,
    parameters
  );
  return rows.map((row) => ({
    event_id: row.event_id,
    event_type: row.event_type,
    confidence: row.confidence,
    objects_detected: row.objects_detected,
    timestamp: row.timestamp,
    snapshot_url: snapshotUrl(row.snapshot)
  }));
}

export async function findCameraClusterId(cameraId: string): Promise<string | null> {
  const [rows] = await databasePool.execute<(RowDataPacket & { clusterId: string })[]>(
    'SELECT cluster_id AS clusterId FROM cameras WHERE camera_id = ? LIMIT 1', [cameraId]
  );
  return rows[0]?.clusterId ?? null;
}

export async function cameraExists(cameraId: string): Promise<boolean> {
  const [rows] = await databasePool.execute<RowDataPacket[]>(
    'SELECT 1 FROM cameras WHERE camera_id = ? LIMIT 1', [cameraId]
  );
  return rows.length > 0;
}
