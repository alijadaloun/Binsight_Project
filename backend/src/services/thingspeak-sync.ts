import { ensureMonitoredBin, findBinById, updateBinStatus } from '../repositories/bin.repository.js';
import { findCameraClusterId } from '../repositories/camera.repository.js';
import { insertThingSpeakDetectionEvent } from '../repositories/detection-event.repository.js';
import { createSensorReading, hasSensorReadingAt } from '../repositories/sensor-reading.repository.js';
import { storedBinStatus } from './thresholds.js';
import { applyThingSpeakUpdate, CarriedReading, clusterIdFromBinCode, fetchThingSpeakFeeds } from './thingspeak.js';
import { fetchThingSpeakCameraFeeds } from './thingspeak-camera.js';

export async function syncThingSpeakReadings(): Promise<number> {
  const channelId = process.env.THINGSPEAK_CHANNEL_ID?.trim();
  const readApiKey = process.env.THINGSPEAK_READ_API_KEY?.trim();
  if (!channelId || !readApiKey) return 0;

  const readings = await fetchThingSpeakFeeds(channelId, readApiKey);
  const carriedByBin = new Map<string, { latestMs: number; carried: CarriedReading }>();
  let inserted = 0;

  for (const reading of readings) {
    if (reading.binCode === null) continue;
    // ThingSpeak sends numbers (field4 = 101, field5 = 1); the database uses BIN_101 / CLUSTER_001.
    const binId = `BIN_${String(reading.binCode).padStart(3, '0')}`;
    const clusterNumber = reading.clusterCode ?? Number(clusterIdFromBinCode(reading.binCode));
    const clusterId = `CLUSTER_${String(clusterNumber).padStart(3, '0')}`;
    await ensureMonitoredBin(binId, clusterId, false);   // never move an existing bin

    let state = carriedByBin.get(binId);
    if (!state) {
      const existing = await findBinById(binId);
      state = {
        latestMs: existing?.lastUpdated?.getTime() ?? Number.NEGATIVE_INFINITY,
        carried: {
          fillLevelPercentage: existing?.fillLevelPercentage ?? null,
          smokeDetected: existing?.smokeDetected ?? null,
          tiltAngle: existing?.tiltAngle ?? null
        }
      };
      carriedByBin.set(binId, state);
    }
    if (reading.timestamp.getTime() <= state.latestMs) continue;
    if (await hasSensorReadingAt(binId, reading.timestamp)) continue;

    state.carried = applyThingSpeakUpdate(state.carried, reading);
    await createSensorReading({
      binId,
      fillLevelPercentage: state.carried.fillLevelPercentage,
      clusterId,
      smokeDetected: state.carried.smokeDetected,
      tiltAngle: state.carried.tiltAngle,
      timestamp: reading.timestamp
    });
    state.latestMs = reading.timestamp.getTime();
    inserted += 1;

    if (state.carried.fillLevelPercentage != null && state.carried.tiltAngle != null) {
      await updateBinStatus(binId, storedBinStatus(state.carried.fillLevelPercentage, state.carried.tiltAngle));
    }
  }

  return inserted;
}

// Entries already reported as unusable, so each poll does not log them again.
const skippedCameraEntries = new Set<number>();

function skipCameraEntry(entryId: number, reason: string): void {
  if (skippedCameraEntries.has(entryId)) return;
  skippedCameraEntries.add(entryId);
  console.warn(`ThingSpeak camera entry ${entryId} skipped: ${reason}`);
}

export async function syncThingSpeakCameraEvents(): Promise<number> {
  const channelId = process.env.THINGSPEAK_CAMERA_CHANNEL_ID?.trim();
  const readApiKey = process.env.THINGSPEAK_CAMERA_READ_API_KEY?.trim();
  if (!channelId || !readApiKey) return 0;

  const entries = await fetchThingSpeakCameraFeeds(channelId, readApiKey);
  const clusterByCamera = new Map<string, string | null>();
  let inserted = 0;

  for (const entry of entries) {
    if (!clusterByCamera.has(entry.cameraId)) {
      clusterByCamera.set(entry.cameraId, await findCameraClusterId(entry.cameraId));
    }
    const cameraClusterId = clusterByCamera.get(entry.cameraId);
    // The foreign key would reject an unknown camera, so it is skipped here instead.
    if (!cameraClusterId) {
      skipCameraEntry(entry.entryId, `camera ${entry.cameraId} is not in the cameras table.`);
      continue;
    }
    const added = await insertThingSpeakDetectionEvent({
      cameraId: entry.cameraId,
      eventType: entry.eventType,
      confidence: entry.confidence,
      timestamp: entry.timestamp,
      snapshot: entry.snapshot,
      objectsDetected: entry.objectsDetected,
      thingspeakEntryId: entry.entryId
    });
    if (!added) continue;
    inserted += 1;
    // field4 is only a check: the event's cluster always comes from cameras.cluster_id.
    if (entry.clusterId !== null && entry.clusterId !== cameraClusterId) {
      console.warn(`ThingSpeak camera entry ${entry.entryId}: field4 says ${entry.clusterId}, but ${entry.cameraId} is in ${cameraClusterId}. Stored under ${cameraClusterId}.`);
    }
  }

  return inserted;
}

interface ThingSpeakJob {
  name: string;
  configured: boolean;
  sync: () => Promise<number>;
  stored: string;
}

export function startThingSpeakSync(): void {
  const jobs: ThingSpeakJob[] = [
    {
      name: 'ThingSpeak',
      configured: Boolean(process.env.THINGSPEAK_CHANNEL_ID?.trim() && process.env.THINGSPEAK_READ_API_KEY?.trim()),
      sync: syncThingSpeakReadings,
      stored: 'reading(s)'
    },
    {
      name: 'ThingSpeak camera',
      configured: Boolean(process.env.THINGSPEAK_CAMERA_CHANNEL_ID?.trim() && process.env.THINGSPEAK_CAMERA_READ_API_KEY?.trim()),
      sync: syncThingSpeakCameraEvents,
      stored: 'detection event(s)'
    }
  ];

  if (!jobs[0].configured) {
    console.warn('ThingSpeak sync is off until THINGSPEAK_CHANNEL_ID and THINGSPEAK_READ_API_KEY are set.');
  }
  if (!jobs[1].configured) {
    console.warn('ThingSpeak camera sync is off until THINGSPEAK_CAMERA_CHANNEL_ID and THINGSPEAK_CAMERA_READ_API_KEY are set.');
  }
  const active = jobs.filter((job) => job.configured);
  if (!active.length) return;

  const seconds = Number(process.env.THINGSPEAK_POLL_SECONDS ?? 20);
  if (!Number.isFinite(seconds) || seconds < 15) {
    throw new Error('THINGSPEAK_POLL_SECONDS must be a number of seconds, at least 15.');
  }

  for (const job of active) {
    let running = false;
    const tick = async (): Promise<void> => {
      if (running) return;
      running = true;
      try {
        const inserted = await job.sync();
        if (inserted > 0) console.log(`${job.name}: stored ${inserted} new ${job.stored}.`);
      } catch (error) {
        console.error(`${job.name} sync failed.`, error instanceof Error ? error.message : error);
      } finally {
        running = false;
      }
    };

    void tick();
    setInterval(() => { void tick(); }, seconds * 1000);
  }
}
