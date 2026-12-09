import type { NextFunction, Request, Response } from 'express';

import { HttpError } from '../middleware/http-error.js';
import { cameraExists, findAllCameras, findCameraEvents } from '../repositories/camera.repository.js';

const eventTypes = ['GARBAGE_OUTSIDE_BIN', 'GARBAGE_TRUCK_PASS', 'GARBAGE_TRUCK_STOP'];

function queryText(value: unknown, name: string): string | null {
  if (value === undefined || value === '') return null;
  if (typeof value !== 'string') throw new HttpError(400, `${name} must be given once.`);
  return value;
}

function positiveInteger(value: string, name: string, max: number): number {
  if (!/^[1-9]\d*$/.test(value) || Number(value) > max) {
    throw new HttpError(400, `${name} must be a whole number from 1 to ${max}.`);
  }
  return Number(value);
}

export async function listCameras(_request: Request, response: Response, next: NextFunction): Promise<void> {
  try {
    response.json(await findAllCameras());
  } catch (error) {
    next(error);
  }
}

// GET /api/cameras/:id/events?limit=20&before=<event_id>&type=<event_type>
export async function listCameraEvents(request: Request<{ id: string }>, response: Response, next: NextFunction): Promise<void> {
  try {
    const limitText = queryText(request.query.limit, 'limit');
    const beforeText = queryText(request.query.before, 'before');
    const type = queryText(request.query.type, 'type');
    const limit = limitText === null ? 20 : positiveInteger(limitText, 'limit', 100);
    const before = beforeText === null ? null : positiveInteger(beforeText, 'before', 2147483647);
    if (type !== null && !eventTypes.includes(type)) {
      throw new HttpError(400, `type must be one of ${eventTypes.join(', ')}.`);
    }

    const cameraId = request.params.id;
    if (!await cameraExists(cameraId)) throw new HttpError(404, 'Camera not found.');
    const events = await findCameraEvents(cameraId, { limit, before, type });
    if (!events) throw new HttpError(400, 'before must be an event of this camera.');
    response.json(events);
  } catch (error) {
    next(error);
  }
}
