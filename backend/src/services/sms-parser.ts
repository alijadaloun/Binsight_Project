import { HttpError } from '../middleware/http-error.js';
import type { NewSensorReading } from '../models/sensor-reading.js';
import { optionalNumber, requireId, requireTimestamp } from '../controllers/ingestion-validation.js';

// One reading per line: bin_id,cluster_id,fill,smoke_detected,tilt,timestamp
// e.g. BIN_001,CLUSTER_001,62,0,3.4,2026-12-04T11:00:00
export function parseSmsReadings(text: string): NewSensorReading[] {
  if (!text.trim() || text.length > 1600) throw new HttpError(400, 'SMS text must be 1-1600 characters.');

  const lines = text.trim().split(/\r?\n/).filter((line) => line.trim());
  if (lines.length > 20) throw new HttpError(400, 'SMS contains too many readings.');

  const seen = new Set<string>();
  return lines.map((line) => {
    const fields = line.split(',').map((field) => field.trim());
    if (fields.length !== 6) {
      throw new HttpError(400, 'Each SMS line must be bin_id,cluster_id,fill,smoke_detected,tilt,timestamp.');
    }

    const binId = requireId(fields[0], 'bin_id');
    const clusterId = requireId(fields[1], 'cluster_id');
    if (seen.has(binId)) throw new HttpError(400, `Duplicate bin_id in SMS: ${binId}.`);
    seen.add(binId);

    const [fill, smoke, tilt] = fields.slice(2, 5).map((value) => (value === '' ? NaN : Number(value)));
    const fillLevelPercentage = optionalNumber(fill, 'fill_level_percentage', 0, 100);
    const smokeValue = optionalNumber(smoke, 'smoke_detected', 0, 1);
    const tiltAngle = optionalNumber(tilt, 'tilt_angle', -999.99, 999.99);
    if (fillLevelPercentage === null || smokeValue === null || tiltAngle === null) {
      throw new HttpError(400, 'Every SMS reading needs fill, smoke_detected, and tilt.');
    }
    if (smokeValue !== 0 && smokeValue !== 1) {
      throw new HttpError(400, 'smoke_detected must be 0 or 1.');
    }

    return {
      binId,
      clusterId,
      fillLevelPercentage,
      smokeDetected: smokeValue === 1,
      tiltAngle,
      timestamp: requireTimestamp(fields[5])
    };
  });
}