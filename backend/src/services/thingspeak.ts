export interface ThingSpeakReading {
  entryId: number;
  timestamp: Date;
  binCode: number | null;
  clusterCode: number | null;
  fillLevelPercentage: number | null;
  smokeDetected: boolean | null;
  tiltAngle: number | null;
}

export interface CarriedReading {
  fillLevelPercentage: number | null;
  smokeDetected: boolean | null;
  tiltAngle: number | null;
}

function parseMeasurement(value: unknown, min: number, max: number): number | null {
  if (value === null || value === undefined || value === '') return null;
  const text = typeof value === 'string' ? value.trim() : value;
  if (typeof text === 'string' && text.toLowerCase() === 'null') return null;
  const number = typeof text === 'number' ? text : typeof text === 'string' ? Number(text) : Number.NaN;
  if (!Number.isFinite(number) || number < min || number > max) return null;
  return Math.round(number * 100) / 100;
}

function parseCode(value: unknown): number | null {
  const number = parseMeasurement(value, 0, 999999);
  if (number === null || !Number.isInteger(number)) return null;
  return number;
}

function parseFeed(feed: unknown): ThingSpeakReading | null {
  if (!feed || typeof feed !== 'object') return null;
  const record = feed as Record<string, unknown>;
  const entryId = typeof record.entry_id === 'number' ? record.entry_id : Number(record.entry_id);
  const timestamp = typeof record.created_at === 'string' ? new Date(record.created_at) : new Date(Number.NaN);
  const fillLevelPercentage = parseMeasurement(record.field1, 0, 100);
  const smoke = parseMeasurement(record.field2, 0, 1);
  const tiltAngle = parseMeasurement(record.field3, -999.99, 999.99);
  const binCode = parseCode(record.field4);
  const clusterCode = parseCode(record.field5);
  if (!Number.isInteger(entryId) || Number.isNaN(timestamp.getTime()) || binCode === null) return null;
  if (fillLevelPercentage === null && smoke === null && tiltAngle === null) return null;
  return {
    entryId,
    timestamp,
    binCode,
    clusterCode,
    fillLevelPercentage,
    smokeDetected: smoke === null ? null : smoke >= 1,
    tiltAngle
  };
}

// Field 4 says which bin sent the sample. A missing measurement stays null so the
// previous value for that bin can be kept. An update with no measurements is skipped.
export function parseThingSpeakFeeds(payload: unknown): ThingSpeakReading[] {
  if (!payload || typeof payload !== 'object' || !Array.isArray((payload as { feeds?: unknown }).feeds)) {
    throw new Error('ThingSpeak response did not include a feeds list.');
  }

  const readings = (payload as { feeds: unknown[] }).feeds.flatMap((feed) => {
    const reading = parseFeed(feed);
    return reading ? [reading] : [];
  });
  readings.sort((left, right) => left.timestamp.getTime() - right.timestamp.getTime() || left.entryId - right.entryId);
  return readings;
}

export function applyThingSpeakUpdate(previous: CarriedReading, update: ThingSpeakReading): CarriedReading {
  return {
    fillLevelPercentage: update.fillLevelPercentage ?? previous.fillLevelPercentage,
    smokeDetected: update.smokeDetected ?? previous.smokeDetected,
    tiltAngle: update.tiltAngle ?? previous.tiltAngle
  };
}

export function clusterIdFromBinCode(binCode: number): string {
  const code = String(binCode);
  return code.length > 2 ? code.slice(0, -2) : code;
}

// Reads the latest 100 entries of a channel. includeStatus adds each entry's status
// text, which ThingSpeak leaves out unless status=true is asked for.
export async function fetchThingSpeakChannel(
  channelId: string, readApiKey: string, includeStatus = false
): Promise<unknown> {
  const url = new URL(`https://api.thingspeak.com/channels/${encodeURIComponent(channelId)}/feeds.json`);
  url.searchParams.set('api_key', readApiKey);
  url.searchParams.set('results', '100');
  if (includeStatus) url.searchParams.set('status', 'true');

  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`ThingSpeak returned HTTP ${response.status}.`);
  return response.json();
}

export async function fetchThingSpeakFeeds(channelId: string, readApiKey: string): Promise<ThingSpeakReading[]> {
  return parseThingSpeakFeeds(await fetchThingSpeakChannel(channelId, readApiKey));
}
