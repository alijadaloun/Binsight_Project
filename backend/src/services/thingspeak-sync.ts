import { ensureMonitoredBin, findBinById, updateBinStatus } from '../repositories/bin.repository.js';
import { createSensorReading, hasSensorReadingAt } from '../repositories/sensor-reading.repository.js';
import { storedBinStatus } from './thresholds.js';
import { applyThingSpeakUpdate, CarriedReading, clusterIdFromBinCode, fetchThingSpeakFeeds } from './thingspeak.js';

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

export function startThingSpeakSync(): void {
  const channelId = process.env.THINGSPEAK_CHANNEL_ID?.trim();
  const readApiKey = process.env.THINGSPEAK_READ_API_KEY?.trim();
  if (!channelId || !readApiKey) {
    console.warn('ThingSpeak sync is off until THINGSPEAK_CHANNEL_ID and THINGSPEAK_READ_API_KEY are set.');
    return;
  }

  const seconds = Number(process.env.THINGSPEAK_POLL_SECONDS ?? 20);
  if (!Number.isFinite(seconds) || seconds < 15) {
    throw new Error('THINGSPEAK_POLL_SECONDS must be a number of seconds, at least 15.');
  }

  let running = false;
  const tick = async (): Promise<void> => {
    if (running) return;
    running = true;
    try {
      const inserted = await syncThingSpeakReadings();
      if (inserted > 0) console.log(`ThingSpeak: stored ${inserted} new reading(s).`);
    } catch (error) {
      console.error('ThingSpeak sync failed.', error instanceof Error ? error.message : error);
    } finally {
      running = false;
    }
  };

  void tick();
  setInterval(() => { void tick(); }, seconds * 1000);
}
