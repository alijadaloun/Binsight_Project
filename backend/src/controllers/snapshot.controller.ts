import { randomBytes } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';

import { snapshotDirectory, snapshotFilenamePattern } from '../config/snapshots.js';
import { HttpError } from '../middleware/http-error.js';

export function requireSnapshotFilename(request: Request<{ filename: string }>, _response: Response, next: NextFunction): void {
  if (!snapshotFilenamePattern.test(request.params.filename)) {
    next(new HttpError(400, 'Filename must look like CAM_001_2026-12-09_12-00-00_GARBAGE_OUTSIDE_BIN.jpg.'));
    return;
  }
  next();
}

function isJpeg(body: Buffer): boolean {
  return body.length >= 3 && body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff;
}

// POST /api/snapshots/:filename with the raw JPEG as the body (Content-Type: image/jpeg).
// The Pi may retry, so an existing file is replaced. The photo may arrive before or
// after its event is synced from ThingSpeak; the two are matched only by file name.
export async function uploadSnapshot(request: Request<{ filename: string }>, response: Response, next: NextFunction): Promise<void> {
  try {
    if (!request.is('image/jpeg')) throw new HttpError(415, 'Send the photo as the raw body with Content-Type: image/jpeg.');
    const body: unknown = request.body;
    if (!Buffer.isBuffer(body) || body.length === 0) throw new HttpError(400, 'The request body is empty.');
    if (!isJpeg(body)) throw new HttpError(400, 'The request body is not a JPEG image.');

    const filename = request.params.filename;
    const target = path.join(snapshotDirectory, filename);
    // Write beside the target, then rename, so a half-written photo is never served.
    const temporary = `${target}.${randomBytes(6).toString('hex')}.tmp`;
    await mkdir(snapshotDirectory, { recursive: true });
    await writeFile(temporary, body);
    try {
      await rename(temporary, target);
    } catch {
      // Windows can refuse to replace a file that is being read; write it in place instead.
      await writeFile(target, body);
      await rm(temporary, { force: true });
    }

    response.status(201).json({ filename, url: `/snapshots/${filename}`, bytes: body.length });
  } catch (error) {
    next(error);
  }
}
