import { timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

// The Pi sends X-API-Key: <SNAPSHOT_KEY> with each photo upload.
export function requireSnapshotKey(request: Request, response: Response, next: NextFunction): void {
  const configured = process.env.SNAPSHOT_KEY?.trim();
  if (!configured || configured.length < 32) {
    response.status(503).json({ error: 'Snapshot upload is disabled until SNAPSHOT_KEY is configured.' });
    return;
  }

  const actual = Buffer.from(request.get('x-api-key') ?? '');
  const expected = Buffer.from(configured);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    response.status(401).json({ error: 'Invalid snapshot key.' });
    return;
  }
  next();
}
