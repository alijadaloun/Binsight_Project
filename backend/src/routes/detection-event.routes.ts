import { Router } from 'express';

import { postDetectionEvent, showDetectionEvent } from '../controllers/detection-event.controller.js';
import { requireIngestKey } from '../middleware/require-ingest-key.js';

export const detectionEventRouter = Router();
// The dashboard reads events per camera (GET /api/cameras/:id/events). GET /:id stays
// because POST returns it as the Location of the created event.
detectionEventRouter.post('/', requireIngestKey, postDetectionEvent);
detectionEventRouter.get('/:id', showDetectionEvent);
