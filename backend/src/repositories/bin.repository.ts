import { RowDataPacket } from 'mysql2';

import { databasePool } from '../config/database.js';
import { Bin } from '../models/bin.js';

interface BinRow extends RowDataPacket, Omit<Bin, 'computedStatus' | 'readingStale' | 'fallen'> {}

const binsWithLatestReadingQuery = `
  SELECT
    b.bin_id AS binId,
    b.status,
    bc.cluster_id AS clusterId,
    bc.location_name AS locationName,
    bc.latitude AS latitude,
    bc.longitude AS longitude,
    sr.fill_level_percentage AS fillLevelPercentage,
    sr.smoke_detected AS smokeDetected,
    sr.tilt_angle AS tiltAngle,
    sr.timestamp AS lastUpdated
  FROM bins b
  JOIN bin_clusters bc ON b.cluster_id = bc.cluster_id
  LEFT JOIN sensor_readings sr ON sr.id = (
    SELECT sr2.id
    FROM sensor_readings sr2
    WHERE sr2.bin_id = b.bin_id
    ORDER BY sr2.timestamp DESC, sr2.id DESC
    LIMIT 1
  )
`;

function withSmoke(bin: Omit<Bin, 'computedStatus' | 'readingStale' | 'fallen'>): Omit<Bin, 'computedStatus' | 'readingStale' | 'fallen'> {
  const value = bin.smokeDetected as boolean | number | null;
  // Tilt is shown as a positive angle from upright: -45 and 45 both mean 45° over.
  const tilt = bin.tiltAngle === null || bin.tiltAngle === undefined ? null : Math.abs(Number(bin.tiltAngle));
  return { ...bin, tiltAngle: tilt, smokeDetected: value === null || value === undefined ? null : value === true || value === 1 };
}

export async function ensureMonitoredBin(binId: string, clusterId: string, updateCluster: boolean): Promise<void> {
  await databasePool.execute(
    `INSERT INTO bin_clusters (cluster_id, location_name) VALUES (?, ?)
     ON DUPLICATE KEY UPDATE location_name = IF(location_name IS NULL OR location_name = '', VALUES(location_name), location_name)`,
    [clusterId, `Cluster ${clusterId}`]
  );
  const [rows] = await databasePool.execute<RowDataPacket[]>(
    'SELECT cluster_id AS clusterId FROM bins WHERE bin_id = ?',
    [binId]
  );
  if (!rows[0]) {
    await databasePool.execute(
      `INSERT INTO bins (bin_id, cluster_id, status) VALUES (?, ?, 'NORMAL')`,
      [binId, clusterId]
    );
    return;
  }
  if (updateCluster && rows[0].clusterId !== clusterId) {
    await databasePool.execute('UPDATE bins SET cluster_id = ? WHERE bin_id = ?', [clusterId, binId]);
  }
}

export async function findAllBins(): Promise<Omit<Bin, 'computedStatus' | 'readingStale' | 'fallen'>[]> {
  const [rows] = await databasePool.query<BinRow[]>(`${binsWithLatestReadingQuery} ORDER BY b.bin_id`);
  return rows.map(withSmoke);
}

export async function updateBinStatus(binId: string, status: string): Promise<void> {
  await databasePool.execute('UPDATE bins SET status = ? WHERE bin_id = ?', [status, binId]);
}

export async function findBinById(binId: string): Promise<Omit<Bin, 'computedStatus' | 'readingStale' | 'fallen'> | null> {
  const [rows] = await databasePool.execute<BinRow[]>(
    `${binsWithLatestReadingQuery} WHERE b.bin_id = ?`,
    [binId]
  );
  return rows[0] ? withSmoke(rows[0]) : null;
}
