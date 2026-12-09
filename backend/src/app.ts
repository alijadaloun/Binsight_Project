import express from 'express';

import { snapshotDirectory } from './config/snapshots.js';
import { errorHandler } from './middleware/error-handler.js';
import { binRouter } from './routes/bin.routes.js';
import { cameraRouter } from './routes/camera.routes.js';
import { collectionRouter } from './routes/collection.routes.js';
import { dashboardRouter } from './routes/dashboard.routes.js';
import { detectionEventRouter } from './routes/detection-event.routes.js';
import { sensorReadingRouter } from './routes/sensor-reading.routes.js';
import { snapshotRouter } from './routes/snapshot.routes.js';

export const app = express();

app.use(express.json());

app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok' });
});

app.use('/api/bins', binRouter);
app.use('/api/sensor-readings', sensorReadingRouter);
app.use('/api/cameras', cameraRouter);
app.use('/api/detection-events', detectionEventRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/collections', collectionRouter);
app.use('/api/snapshots', snapshotRouter);
// Event photos uploaded by the Pi: GET /snapshots/<filename>.
app.use('/snapshots', express.static(snapshotDirectory, {
  index: false,
  dotfiles: 'deny',
  setHeaders: (response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    // A retried upload can replace a photo, so browsers revalidate instead of caching blindly.
    response.setHeader('Cache-Control', 'no-cache');
  }
}));
app.use(errorHandler);
