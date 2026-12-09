import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cameraIdFromCode, clusterIdFromCode, parseSnapshot, parseThingSpeakCameraFeeds } from './thingspeak-camera.js';

const channel = {
  feeds: [
    // Out of order on purpose: results come back oldest first.
    { created_at: '2026-12-09T10:05:00Z', entry_id: 2, field1: '3', field2: '0.874', field3: '1', field4: '1', field5: '1', status: 'CAM_001_2026-12-09_12-05-00.jpg' },
    { created_at: '2026-12-09T10:00:00Z', entry_id: 1, field1: '1', field2: '0.91', field3: '1', field4: '1', field5: '4', status: 'CAM_001_2026-12-09_12-00-00.jpg' },
    { created_at: '2026-12-09T10:06:00Z', entry_id: 3, field1: '7', field2: '0.9', field3: '1', field4: '1', field5: '2', status: 'x.jpg' },
    { created_at: '2026-12-09T10:07:00Z', entry_id: 4, field1: '2', field2: '0.8', field3: null, field4: '1', field5: '2', status: 'x.jpg' },
    { created_at: '2026-12-09T10:08:00Z', entry_id: 5, field1: '2', field2: '85', field3: '1', field4: null, field5: 'n/a', status: 'not a file name!' },
    { created_at: 'not a date', entry_id: 6, field1: '1', field2: '0.9', field3: '1', field4: '1', field5: '1' }
  ]
};

test('maps event code, confidence, camera, cluster, objects, snapshot and entry id', () => {
  const entries = parseThingSpeakCameraFeeds(channel);
  assert.deepEqual(entries.map((entry) => entry.entryId), [1, 2, 5]);
  assert.deepEqual(entries[0], {
    entryId: 1,
    timestamp: new Date('2026-12-09T10:00:00Z'),
    eventType: 'GARBAGE_OUTSIDE_BIN',
    confidence: 0.91,
    cameraId: 'CAM_001',
    clusterId: 'CLUSTER_001',
    objectsDetected: 4,
    snapshot: 'CAM_001_2026-12-09_12-00-00.jpg'
  });
  assert.equal(entries[1].eventType, 'GARBAGE_TRUCK_STOP');
  assert.equal(entries[1].confidence, 0.87);
});

test('skips unknown event codes and entries without a camera or time', () => {
  const ids = parseThingSpeakCameraFeeds(channel).map((entry) => entry.entryId);
  assert(!ids.includes(3), 'event code 7 is skipped');
  assert(!ids.includes(4), 'missing camera is skipped');
  assert(!ids.includes(6), 'invalid created_at is skipped');
});

test('bad optional values become null instead of dropping the event', () => {
  const entry = parseThingSpeakCameraFeeds(channel).find((item) => item.entryId === 5);
  assert.ok(entry);
  assert.equal(entry.eventType, 'GARBAGE_TRUCK_PASS');
  assert.equal(entry.confidence, null);
  assert.equal(entry.clusterId, null);
  assert.equal(entry.objectsDetected, null);
  assert.equal(entry.snapshot, null);
});

test('pads ThingSpeak numbers to database IDs', () => {
  assert.equal(cameraIdFromCode(1), 'CAM_001');
  assert.equal(cameraIdFromCode(12), 'CAM_012');
  assert.equal(clusterIdFromCode(1), 'CLUSTER_001');
});

test('rejects a payload that is not a ThingSpeak feed list', () => {
  assert.throws(() => parseThingSpeakCameraFeeds({}), /feeds list/);
});

test('stores only the snapshot file name, never a URL or path', () => {
  const name = 'CAM_001_2026-12-09_12-00-00_GARBAGE_OUTSIDE_BIN.jpg';
  assert.equal(parseSnapshot(name), name);
  assert.equal(parseSnapshot(`http://192.168.1.20:3000/snapshots/${name}`), name);
  assert.equal(parseSnapshot(`https://example.com/snapshots/${name}?x=1`), name);
  assert.equal(parseSnapshot(`/home/pi/snapshots/${name}`), name);
  assert.equal(parseSnapshot(`C:\\pi\\${name}`), name);
  assert.equal(parseSnapshot(''), null);
  assert.equal(parseSnapshot('   '), null);
  assert.equal(parseSnapshot('..'), null);
  assert.equal(parseSnapshot('../../etc/passwd'), 'passwd', 'path parts are dropped, so it cannot leave the folder');
  assert.equal(parseSnapshot('has space.jpg'), null);
  assert.equal(parseSnapshot(null), null);
});
