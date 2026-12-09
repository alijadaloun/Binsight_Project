import assert from 'node:assert/strict';
import { test } from 'node:test';

import { calculateStatus, storedBinStatus } from './thresholds.js';
import { applyThingSpeakUpdate, clusterIdFromBinCode, parseThingSpeakFeeds } from './thingspeak.js';

const channel = {
  feeds: [
    { created_at: '2026-12-04T08:00:00Z', entry_id: 1, field1: '40', field2: '0', field3: '2', field4: '101', field5: '200' },
    { created_at: '2026-12-04T08:01:00Z', entry_id: 2, field1: '100', field2: '1', field3: '30', field4: '101', field5: '200' },
    { created_at: '2026-12-04T08:02:00Z', entry_id: 3, field1: null, field2: null, field3: null, field4: '101', field5: '200' },
    { created_at: '2026-12-04T08:03:00Z', entry_id: 4, field1: '80', field2: '0', field3: '4', field4: null, field5: '200' }
  ]
};

test('reads fill, smoke, tilt, bin, and cluster, and skips empty or unaddressed updates', () => {
  const readings = parseThingSpeakFeeds(channel);
  assert.deepEqual(readings.map((reading) => reading.entryId), [1, 2]);
  assert.deepEqual(readings[1], {
    entryId: 2,
    timestamp: new Date('2026-12-04T08:01:00Z'),
    binCode: 101,
    clusterCode: 200,
    fillLevelPercentage: 100,
    smokeDetected: true,
    tiltAngle: 30
  });
  assert.equal(clusterIdFromBinCode(101), '1');
});

test('a null field keeps the previous value for that bin', () => {
  const merged = applyThingSpeakUpdate(
    { fillLevelPercentage: 40, smokeDetected: false, tiltAngle: 2 },
    {
      entryId: 8,
      timestamp: new Date('2026-12-04T08:05:00Z'),
      binCode: 101,
      clusterCode: null,
      fillLevelPercentage: null,
      smokeDetected: true,
      tiltAngle: null
    }
  );
  assert.deepEqual(merged, { fillLevelPercentage: 40, smokeDetected: true, tiltAngle: 2 });
});

test('rejects a payload that is not a ThingSpeak feed list', () => {
  assert.throws(() => parseThingSpeakFeeds({}), /feeds list/);
});

test('fill at 70% or more is full, and tilt at the limit is a fallen bin', () => {
  assert.equal(calculateStatus(62.5), 'NORMAL');
  assert.equal(calculateStatus(69.99), 'NORMAL');
  assert.equal(calculateStatus(70), 'WARNING');
  assert.equal(calculateStatus(90), 'NEEDS_COLLECTION');
  assert.equal(calculateStatus(96), 'CRITICAL');
  assert.equal(storedBinStatus(62.5, 4.4), 'NORMAL');
  assert.equal(storedBinStatus(72.5, 3.4), 'FULL');
  assert.equal(storedBinStatus(10, 45), 'FALLEN');
  assert.equal(storedBinStatus(80, -50), 'FALLEN');
});
