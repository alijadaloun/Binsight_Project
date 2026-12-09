import express, { Router } from 'express';

import { maxSnapshotBytes } from '../config/snapshots.js';
import { requireSnapshotFilename, uploadSnapshot } from '../controllers/snapshot.controller.js';
import { requireSnapshotKey } from '../middleware/require-snapshot-key.js';

export const snapshotRouter = Router();
// Key first (401), then file name (400), then the body is read: over 5 MB is 413.
snapshotRouter.post(
  '/:filename',
  requireSnapshotKey,
  requireSnapshotFilename,
  express.raw({ type: 'image/jpeg', limit: maxSnapshotBytes }),
  uploadSnapshot
);
