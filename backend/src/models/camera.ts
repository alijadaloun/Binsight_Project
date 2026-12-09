// The Pi sends events, not heartbeats, so a camera's status comes from its last event.
export type CameraStatus = 'ACTIVE' | 'IDLE' | 'NO_EVENTS';

export interface Camera {
  camera_id: string;
  cluster_id: string;
  location: string | null;
  status: CameraStatus;
  last_event_time: Date | null;
  last_event_type: string | null;
  event_count: number;
}

export interface CameraEvent {
  event_id: number;
  event_type: string;
  confidence: number | null;
  objects_detected: number | null;
  timestamp: Date;
  snapshot_url: string | null;
}

export interface CameraEventQuery {
  limit: number;
  before: number | null;
  type: string | null;
}
