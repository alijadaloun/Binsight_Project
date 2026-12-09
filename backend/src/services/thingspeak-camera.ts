import { fetchThingSpeakChannel } from './thingspeak.js';

export type DetectionEventType = 'GARBAGE_OUTSIDE_BIN' | 'GARBAGE_TRUCK_PASS' | 'GARBAGE_TRUCK_STOP';

// field1 on the camera channel. Any other code is skipped.
const eventTypeByCode: Record<number, DetectionEventType> = {
  1: 'GARBAGE_OUTSIDE_BIN',
  2: 'GARBAGE_TRUCK_PASS',
  3: 'GARBAGE_TRUCK_STOP'
};

export interface ThingSpeakCameraEntry {
  entryId: number;
  timestamp: Date;
  eventType: DetectionEventType;
  confidence: number | null;
  cameraId: string;
  clusterId: string | null;
  objectsDetected: number | null;
  snapshot: string | null;
}

function parseNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const text = typeof value === 'string' ? value.trim() : value;
  if (text === '' || (typeof text === 'string' && text.toLowerCase() === 'null')) return null;
  const number = typeof text === 'number' ? text : typeof text === 'string' ? Number(text) : Number.NaN;
  return Number.isFinite(number) ? number : null;
}

function parseWholeNumber(value: unknown, min: number): number | null {
  const number = parseNumber(value);
  return number !== null && Number.isSafeInteger(number) && number >= min ? number : null;
}

// The Pi sends plain numbers; the database uses padded IDs (1 -> CAM_001, 1 -> CLUSTER_001).
export function cameraIdFromCode(code: number): string {
  return `CAM_${String(code).padStart(3, '0')}`;
}

export function clusterIdFromCode(code: number): string {
  return `CLUSTER_${String(code).padStart(3, '0')}`;
}

// Only the file name is stored, never a URL or path: "http://x/snapshots/a.jpg" -> "a.jpg".
// Then the same rule as POST /api/detection-events applies.
export function parseSnapshot(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  let name = value.trim();
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(name)) {
    try { name = new URL(name).pathname; } catch { return null; }
  }
  name = name.split(/[\\/]/).pop() ?? '';
  try { name = decodeURIComponent(name); } catch { return null; }
  if (!name || name.length > 255 || name === '..' || !/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(name)) return null;
  return name;
}

function parseEntry(feed: unknown): ThingSpeakCameraEntry | null {
  if (!feed || typeof feed !== 'object') return null;
  const record = feed as Record<string, unknown>;

  const entryId = parseWholeNumber(record.entry_id, 1);
  // created_at is UTC ("...Z"). Like the sensor sync, the Date is written to MySQL
  // in the server's local time by the driver.
  const timestamp = typeof record.created_at === 'string' ? new Date(record.created_at) : new Date(Number.NaN);
  const eventCode = parseWholeNumber(record.field1, 0);
  const eventType = eventCode === null ? undefined : eventTypeByCode[eventCode];
  const cameraCode = parseWholeNumber(record.field3, 0);
  if (entryId === null || Number.isNaN(timestamp.getTime()) || !eventType || cameraCode === null) return null;

  // confidence is DECIMAL(4,2) from 0 to 1. A value outside that range is not stored.
  const rawConfidence = parseNumber(record.field2);
  const confidence = rawConfidence !== null && rawConfidence >= 0 && rawConfidence <= 1
    ? Math.round(rawConfidence * 100) / 100
    : null;
  const clusterCode = parseWholeNumber(record.field4, 0);

  return {
    entryId,
    timestamp,
    eventType,
    confidence,
    cameraId: cameraIdFromCode(cameraCode),
    clusterId: clusterCode === null ? null : clusterIdFromCode(clusterCode),
    objectsDetected: parseWholeNumber(record.field5, 0),
    snapshot: parseSnapshot(record.status)
  };
}

// Entries without a known event code (field1 = 1, 2 or 3), a camera number, a time,
// or an entry id are skipped. Results are oldest first.
export function parseThingSpeakCameraFeeds(payload: unknown): ThingSpeakCameraEntry[] {
  if (!payload || typeof payload !== 'object' || !Array.isArray((payload as { feeds?: unknown }).feeds)) {
    throw new Error('ThingSpeak camera response did not include a feeds list.');
  }
  const entries = (payload as { feeds: unknown[] }).feeds.flatMap((feed) => {
    const entry = parseEntry(feed);
    return entry ? [entry] : [];
  });
  entries.sort((left, right) => left.timestamp.getTime() - right.timestamp.getTime() || left.entryId - right.entryId);
  return entries;
}

export async function fetchThingSpeakCameraFeeds(channelId: string, readApiKey: string): Promise<ThingSpeakCameraEntry[]> {
  return parseThingSpeakCameraFeeds(await fetchThingSpeakChannel(channelId, readApiKey, true));
}
