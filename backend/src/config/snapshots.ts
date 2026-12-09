import path from 'node:path';

// backend/uploads/snapshots, whether running from src/ (tsx) or dist/ (node).
// SNAPSHOT_DIR overrides it.
export const snapshotDirectory = path.resolve(
  process.env.SNAPSHOT_DIR?.trim() || path.join(__dirname, '..', '..', 'uploads', 'snapshots')
);

// CAM_001_2026-12-09_12-00-00_GARBAGE_OUTSIDE_BIN.jpg
export const snapshotFilenamePattern = /^CAM_\d{3}_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}_[A-Z_]+\.jpg$/;

export const maxSnapshotBytes = 5 * 1024 * 1024;
