import { NextFunction, Request, Response } from 'express';
import { HttpError } from './http-error.js';

export function errorHandler(error: unknown, _request: Request, response: Response, _next: NextFunction): void {
  if (error instanceof HttpError) {
    response.status(error.status).json({ error: error.message });
    return;
  }

  // Body parser errors (e.g. 413 for a photo over 5 MB, 400 for malformed JSON) carry a
  // client status and are safe to report.
  if (error && typeof error === 'object' && 'expose' in error && error.expose === true) {
    const status = Number((error as { status?: unknown }).status);
    if (Number.isInteger(status) && status >= 400 && status < 500) {
      const message = status === 413 ? 'The request body is too large.' : 'The request body could not be read.';
      response.status(status).json({ error: message });
      return;
    }
  }

  console.error(error);
  response.status(500).json({ error: 'Unable to retrieve monitoring data.' });
}
