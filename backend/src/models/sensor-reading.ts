export interface SensorReading {
  id: number;
  binId: string;
  clusterId: string;
  fillLevelPercentage: number | null;
  smokeDetected: boolean | null;
  tiltAngle: number | null;
  timestamp: Date;
}

export interface SensorReadingFilters {
  binId?: string;
  from?: Date;
  to?: Date;
}

export interface NewSensorReading {
  binId: string;
  clusterId: string;
  fillLevelPercentage: number | null;
  smokeDetected?: boolean | null;
  tiltAngle: number | null;
  timestamp: Date;
}
