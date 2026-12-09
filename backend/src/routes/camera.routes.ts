import { Router } from 'express';

import { listCameraEvents, listCameras } from '../controllers/camera.controller.js';

export const cameraRouter = Router();
cameraRouter.get('/', listCameras);
cameraRouter.get('/:id/events', listCameraEvents);
