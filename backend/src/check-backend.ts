import 'dotenv/config';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { RowDataPacket } from 'mysql2';
import type { Bin } from './models/bin.js';
import type { Camera, CameraEvent } from './models/camera.js';
import type { SensorReading } from './models/sensor-reading.js';
import { isReadingStale } from './services/bin.service.js';

async function getJson<T>(baseUrl: string, path: string): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, { signal: AbortSignal.timeout(15000) });
  assert.equal(response.status, 200, `${path} returned HTTP ${response.status}`);
  return response.json() as Promise<T>;
}

async function expectStatus(baseUrl: string, path: string, status: number): Promise<void> {
  const response = await fetch(`${baseUrl}${path}`, { signal: AbortSignal.timeout(15000) });
  assert.equal(response.status, status, `${path} should return HTTP ${status}`);
}

async function checkBackend(): Promise<void> {
  const { databasePool, verifyDatabaseConnection } = await import('./config/database.js');
  let server: ReturnType<(typeof import('./app.js'))['app']['listen']> | undefined;

  try {
    await verifyDatabaseConnection();

    for (const table of ['bin_clusters', 'bins', 'sensor_readings', 'cameras', 'detection_events']) {
      const [rows] = await databasePool.query<(RowDataPacket & { count: number })[]>(
        `SELECT COUNT(*) AS count FROM ${table}`
      );
      console.log(`${table}: ${rows[0].count} rows`);
    }

    const { app } = await import('./app.js');
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    assert(address && typeof address !== 'string');
    const baseUrl = `http://127.0.0.1:${address.port}`;

    assert.deepEqual(await getJson(baseUrl, '/api/health'), { status: 'ok' });
    console.log('GET /api/health: passed');

    const bins = await getJson<Bin[]>(baseUrl, '/api/bins');
    assert(Array.isArray(bins));
    const [counts] = await databasePool.query<(RowDataPacket & { count: number })[]>(
      'SELECT COUNT(*) AS count FROM bins'
    );
    assert.equal(bins.length, counts[0].count);

    for (const bin of bins) {
      const [readings] = await databasePool.execute<RowDataPacket[]>(
        `SELECT fill_level_percentage AS fillLevelPercentage,
                smoke_detected AS smokeDetected, tilt_angle AS tiltAngle, timestamp
         FROM sensor_readings WHERE bin_id = ?
         ORDER BY timestamp DESC, id DESC LIMIT 1`,
        [bin.binId]
      );
      const latest = readings[0];
      assert.equal(bin.fillLevelPercentage, latest?.fillLevelPercentage ?? null);
      assert.equal(bin.smokeDetected, latest?.smokeDetected ?? null);
      assert.equal(bin.tiltAngle, latest?.tiltAngle ?? null);
      assert.equal(bin.lastUpdated, latest ? latest.timestamp.toISOString() : null);
      assert.equal(bin.readingStale, isReadingStale(latest?.timestamp ?? null));
      const fill = bin.fillLevelPercentage;
      const expectedStatus = fill === null ? null : fill >= 95 ? 'CRITICAL'
        : fill >= 85 ? 'NEEDS_COLLECTION' : fill >= 70 ? 'WARNING' : 'NORMAL';
      assert.equal(bin.computedStatus, expectedStatus);
    }

    console.log(`GET /api/bins: passed (${bins.length} bins; latest readings and statuses verified)`);
    if (bins.length === 0) console.log('The database is reachable but contains no bins.');

    if (bins.length) {
      const bin = bins[0];
      assert.deepEqual(await getJson(baseUrl, `/api/bins/${bin.binId}`), bin);
      const history = await getJson<SensorReading[]>(baseUrl, `/api/bins/${bin.binId}/readings`);
      const [historyCount] = await databasePool.execute<(RowDataPacket & { count: number })[]>(
        'SELECT COUNT(*) AS count FROM sensor_readings WHERE bin_id = ?', [bin.binId]
      );
      assert.equal(history.length, historyCount[0].count);
      assert(history.every((reading) => reading.binId === bin.binId));
      for (let index = 1; index < history.length; index++) {
        assert(history[index - 1].timestamp <= history[index].timestamp);
      }
      await expectStatus(baseUrl, '/api/bins/DOES_NOT_EXIST', 404);
      await expectStatus(baseUrl, '/api/bins/DOES_NOT_EXIST/readings', 404);
      console.log('GET /api/bins/:id and /api/bins/:id/readings: passed');
    }

    const allReadings = await getJson<SensorReading[]>(baseUrl, '/api/sensor-readings');
    const [readingCount] = await databasePool.query<(RowDataPacket & { count: number })[]>(
      'SELECT COUNT(*) AS count FROM sensor_readings'
    );
    assert.equal(allReadings.length, readingCount[0].count);
    if (bins.length) {
      const selected = await getJson<SensorReading[]>(baseUrl, `/api/sensor-readings?bin_id=${bins[0].binId}`);
      assert(selected.every((reading) => reading.binId === bins[0].binId));
      assert.equal(selected.length, allReadings.filter((reading) => reading.binId === bins[0].binId).length);
    }
    await expectStatus(baseUrl, '/api/sensor-readings?from=invalid', 400);
    console.log('GET /api/sensor-readings: passed (count and filters verified)');

    const cameras = await getJson<Camera[]>(baseUrl, '/api/cameras');
    const [cameraCount] = await databasePool.query<(RowDataPacket & { count: number })[]>(
      'SELECT COUNT(*) AS count FROM cameras'
    );
    assert.equal(cameras.length, cameraCount[0].count);
    const [eventCount] = await databasePool.query<(RowDataPacket & { count: number })[]>(
      'SELECT COUNT(*) AS count FROM detection_events'
    );
    const totalEvents = Number(eventCount[0].count);
    for (const camera of cameras) {
      assert(camera.camera_id && camera.cluster_id && camera.location);
      assert(['ACTIVE', 'IDLE', 'NO_EVENTS'].includes(camera.status));
      assert.equal(camera.status === 'NO_EVENTS', camera.event_count === 0);
      assert.equal(camera.last_event_time === null, camera.event_count === 0);
    }
    assert.equal(cameras.reduce((sum, camera) => sum + camera.event_count, 0), totalEvents);
    console.log('GET /api/cameras: passed');

    for (const camera of cameras) {
      const events = await getJson<CameraEvent[]>(baseUrl, `/api/cameras/${camera.camera_id}/events?limit=100`);
      assert.equal(events.length, Math.min(camera.event_count, 100));
      for (let index = 1; index < events.length; index++) {
        assert(events[index - 1].timestamp >= events[index].timestamp);
      }
      assert(events.every((event) => event.snapshot_url === null || event.snapshot_url.startsWith('/snapshots/')));
      if (events.length) {
        assert.equal(events[0].timestamp, camera.last_event_time);
        const after = await getJson<CameraEvent[]>(baseUrl, `/api/cameras/${camera.camera_id}/events?limit=100&before=${events[0].event_id}`);
        assert.deepEqual(after, events.slice(1, 101));
      }
    }
    if (cameras.length) {
      const id = cameras[0].camera_id;
      await expectStatus(baseUrl, `/api/cameras/${id}/events?type=GARBAGE_TRUCK_PASS`, 200);
      await expectStatus(baseUrl, `/api/cameras/${id}/events?type=INVALID`, 400);
      await expectStatus(baseUrl, `/api/cameras/${id}/events?limit=0`, 400);
      await expectStatus(baseUrl, `/api/cameras/${id}/events?before=abc`, 400);
    }
    await expectStatus(baseUrl, '/api/cameras/DOES_NOT_EXIST/events', 404);
    console.log('GET /api/cameras/:id/events: passed (order, paging, filters)');

    await expectStatus(baseUrl, '/api/detection-events/invalid', 400);
    await expectStatus(baseUrl, '/api/detection-events/999999999', 404);
    await expectStatus(baseUrl, '/snapshots/CAM_999_2000-01-01_00-00-00_MISSING.jpg', 404);
    console.log('GET /api/detection-events/:id and /snapshots: passed');

    const summary = await getJson<{
      totalBins: number; normalBins: number; warningBins: number;
      needsCollectionBins: number; criticalBins: number;
      staleBins: number;
      totalAiEvents: number; activeAiEvents: null;
      totalCameras: number; onlineCameras: null; lastUpdated: string | null;
    }>(baseUrl, '/api/dashboard/summary');
    assert.equal(summary.totalBins, bins.length);
    assert.equal(summary.normalBins, bins.filter((bin) => bin.computedStatus === 'NORMAL').length);
    assert.equal(summary.warningBins, bins.filter((bin) => bin.computedStatus === 'WARNING').length);
    assert.equal(summary.needsCollectionBins, bins.filter((bin) => bin.computedStatus === 'NEEDS_COLLECTION').length);
    assert.equal(summary.criticalBins, bins.filter((bin) => bin.computedStatus === 'CRITICAL').length);
    assert.equal(summary.staleBins, bins.filter((bin) => bin.readingStale).length);
    assert.equal(summary.totalAiEvents, totalEvents);
    assert.equal(summary.totalCameras, cameras.length);
    assert.equal(summary.activeAiEvents, null);
    assert.equal(summary.onlineCameras, null);
    console.log('GET /api/dashboard/summary: passed');
  } finally {
    if (server) {
      const runningServer = server;
      runningServer.closeAllConnections();
      await new Promise<void>((resolve, reject) => {
        runningServer.close((error) => error ? reject(error) : resolve());
      });
    }
    await databasePool.end();
  }
}

checkBackend().catch((error: unknown) => {
  console.error('Backend verification failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
