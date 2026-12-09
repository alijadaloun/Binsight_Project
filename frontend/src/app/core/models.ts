export type ComputedBinStatus = 'NORMAL' | 'WARNING' | 'NEEDS_COLLECTION' | 'CRITICAL';

export interface BinCluster {
  clusterId: string;
  locationName: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface Bin extends BinCluster {
  binId: string;
  status: string | null;
  computedStatus: ComputedBinStatus | null;
  readingStale: boolean;
  fallen: boolean;
  fillLevelPercentage: number | null;
  smokeDetected: boolean | null;
  tiltAngle: number | null;
  lastUpdated: string | null;
}

export interface SensorReading {
  id: number;
  binId: string;
  clusterId: string;
  fillLevelPercentage: number | null;
  smokeDetected: boolean | null;
  tiltAngle: number | null;
  timestamp: string;
}

// The Pi sends events, not heartbeats: ACTIVE means an event in the last 24 hours.
export type CameraStatus = 'ACTIVE' | 'IDLE' | 'NO_EVENTS';

export interface Camera {
  camera_id: string;
  cluster_id: string;
  location: string | null;
  status: CameraStatus;
  last_event_time: string | null;
  last_event_type: CameraEventType | null;
  event_count: number;
}

export type CameraEventType = 'GARBAGE_OUTSIDE_BIN' | 'GARBAGE_TRUCK_PASS' | 'GARBAGE_TRUCK_STOP';

export interface CameraEvent {
  event_id: number;
  event_type: CameraEventType;
  confidence: number | null;
  objects_detected: number | null;
  timestamp: string;
  snapshot_url: string | null;
}

export type CollectionStatus = 'CONFIRMED' | 'INCOMPLETE' | 'PENDING' | 'MISSED' | 'OVERDUE';

export interface CollectionRecord {
  status: CollectionStatus;
  binId: string;
  clusterId: string;
  locationName: string | null;
  eventId: number | null;
  cameraId: string | null;
  fullSince: string;
  truckAt: string | null;
  fillBefore: number;
  fillAfter: number | null;
  responseMinutes: number | null;
}

export interface CollectionAnalysis {
  summary: { confirmed: number; incomplete: number; pending: number; missed: number; overdue: number; averageResponseMinutes: number | null };
  records: CollectionRecord[];
}

export interface DashboardSummary {
  totalBins: number;
  normalBins: number;
  warningBins: number;
  needsCollectionBins: number;
  criticalBins: number;
  staleBins: number;
  fallenBins: number;
  totalAiEvents: number;
  activeAiEvents: number | null;
  totalCameras: number;
  onlineCameras: number | null;
  lastUpdated: string | null;
  fullFillPercentage: number;
  fallenTiltDegrees: number;
}