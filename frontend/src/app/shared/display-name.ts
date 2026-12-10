import { Pipe, PipeTransform } from '@angular/core';

const labels: Record<string, string> = { CAM: 'Camera', CLUSTER: 'Cluster', BIN: 'Bin' };

/** Turns stored ids such as CAM_001 into friendly labels such as "Camera 1". Display only. */
export function displayName(id: string | null | undefined): string {
  if (!id) return '';
  const match = /^([A-Za-z]+)[_-]?0*(\d+)$/.exec(id);
  if (!match) return id;
  const label = labels[match[1].toUpperCase()];
  return label ? `${label} ${match[2]}` : id;
}

@Pipe({ name: 'displayName' })
export class DisplayNamePipe implements PipeTransform {
  transform(id: string | null | undefined): string { return displayName(id); }
}
