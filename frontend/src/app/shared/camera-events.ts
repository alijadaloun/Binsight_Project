import { CameraEventType, CameraStatus } from '../core/models';

export const cameraEventTypes: readonly { value: CameraEventType; label: string; tone: string }[] = [
  { value: 'GARBAGE_OUTSIDE_BIN', label: 'Garbage outside bin', tone: 'outside' },
  { value: 'GARBAGE_TRUCK_PASS', label: 'Truck passed', tone: 'pass' },
  { value: 'GARBAGE_TRUCK_STOP', label: 'Truck stopped', tone: 'stop' }
];

export function eventTypeLabel(type: string | null): string {
  return cameraEventTypes.find((item) => item.value === type)?.label ?? (type ?? '').replaceAll('_', ' ').toLowerCase();
}

export function eventTypeTone(type: string | null): string {
  return cameraEventTypes.find((item) => item.value === type)?.tone ?? 'other';
}

export const cameraStatusLabels: Record<CameraStatus, string> = {
  ACTIVE: 'Active',
  IDLE: 'Idle',
  NO_EVENTS: 'No events'
};

// Bins and cameras are in Amchit, so times are shown in Beirut time: 9 Dec 2026, 19:40:12.
const beirutTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Beirut',
  day: 'numeric', month: 'short', year: 'numeric',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});

export function formatBeirutTime(value: string | null): string {
  if (!value) return 'None';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown' : beirutTime.format(date);
}

export function formatConfidence(value: number | null): string {
  return value === null ? '—' : `${Math.round(value * 100)}%`;
}
