import { AfterViewInit, Component, ElementRef, Input, OnChanges, OnDestroy, ViewChild, signal } from '@angular/core';
import * as L from 'leaflet';
import { Bin, ComputedBinStatus } from '../core/models';
import { displayName } from './display-name';

const colors: Record<ComputedBinStatus, string> = {
  NORMAL: '#16846b', WARNING: '#d89d2c', NEEDS_COLLECTION: '#df693b', CRITICAL: '#c4384b'
};

@Component({ selector: 'app-cluster-map', template: '<div class="map-surface"><div #canvas class="map-canvas" aria-label="Bin cluster map"></div>@if (tilesUnavailable()) { <div class="map-tile-error" role="status">Street map unavailable</div> } @else if (tilesLoading()) { <div class="map-tile-error" role="status">Loading street map</div> }</div>' })
export class ClusterMap implements AfterViewInit, OnChanges, OnDestroy {
  @Input() bins: Bin[] = [];
  @Input() focusCluster: string | null = null;
  @ViewChild('canvas') private canvas!: ElementRef<HTMLDivElement>;
  private map?: L.Map;
  private readonly markers = L.layerGroup();
  readonly tilesUnavailable = signal(false);
  readonly tilesLoading = signal(true);
  private tileTimeout?: ReturnType<typeof setTimeout>;
  private lastFocus: string | null = null;
  private hasFramed = false;

  ngAfterViewInit(): void {
    this.map = L.map(this.canvas.nativeElement, { scrollWheelZoom: false, zoomSnap: 0.5, zoomAnimation: true, markerZoomAnimation: true, fadeAnimation: true });
    const tiles = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; OpenStreetMap contributors'
    });
    tiles.on('tileerror', () => { this.tilesLoading.set(false); this.tilesUnavailable.set(true); });
    tiles.on('tileload', () => { this.tilesLoading.set(false); this.tilesUnavailable.set(false); });
    tiles.addTo(this.map);
    this.tileTimeout = setTimeout(() => {
      if (this.tilesLoading()) { this.tilesLoading.set(false); this.tilesUnavailable.set(true); }
    }, 5000);
    this.markers.addTo(this.map);
    this.render();
    setTimeout(() => this.map?.invalidateSize(), 0);
  }

  ngOnChanges(): void { this.render(); }
  ngOnDestroy(): void { clearTimeout(this.tileTimeout); this.map?.remove(); }

  private render(): void {
    if (!this.map) return;
    this.markers.clearLayers();
    const groups = new Map<string, Bin[]>();
    for (const bin of this.bins) {
      if (bin.latitude === null || bin.longitude === null) continue;
      groups.set(bin.clusterId, [...(groups.get(bin.clusterId) ?? []), bin]);
    }
    const points: L.LatLngExpression[] = [];
    let focusMarker: L.Marker | undefined;
    const rank: Record<ComputedBinStatus, number> = {
      NORMAL: 0, WARNING: 1, NEEDS_COLLECTION: 2, CRITICAL: 3
    };
    for (const [clusterId, bins] of groups) {
      const first = bins[0];
      const point: L.LatLngExpression = [first.latitude!, first.longitude!];
      points.push(point);
      const status = bins.reduce<ComputedBinStatus | null>((worst, bin) =>
        bin.computedStatus && (!worst || rank[bin.computedStatus] > rank[worst]) ? bin.computedStatus : worst, null);
      const fallen = bins.filter((bin) => bin.fallen).map((bin) => displayName(bin.binId));
      const popup = document.createElement('div');
      for (const [index, detail] of [
        first.locationName ?? displayName(first.clusterId), displayName(first.clusterId), `${bins.length} bins`,
        ...(fallen.length ? [`Fallen over: ${fallen.join(', ')}`] : []),
        `Status: ${status?.replaceAll('_', ' ') ?? 'Unknown'}`,
        `Highest fill: ${Math.max(...bins.map((bin) => bin.fillLevelPercentage ?? 0)).toFixed(1)}%`,
        `Last update: ${bins.map((bin) => bin.lastUpdated).filter(Boolean).sort().at(-1) ?? 'Unavailable'}`
      ].entries()) {
        const line = document.createElement(index ? 'div' : 'strong');
        line.textContent = detail;
        popup.append(line);
      }
      // HTML markers keep a fixed size and glide with the map during zoom (SVG circles stretch, then snap back).
      const fill = fallen.length ? colors.CRITICAL : status ? colors[status] : '#71827f';
      const ring = fallen.length ? '#c83855' : '#fff';
      const icon = L.divIcon({
        className: 'cluster-dot',
        html: `<span style="--dot-fill:${fill};--dot-ring:${ring}"></span>`,
        iconSize: [28, 28], iconAnchor: [14, 14], popupAnchor: [0, -14]
      });
      const marker = L.marker(point, { icon, keyboard: true, title: first.locationName ?? displayName(clusterId) })
        .bindPopup(popup).addTo(this.markers);
      if (clusterId === this.focusCluster) focusMarker = marker;
    }
    // Only move the camera when the focus changes, so the 30s refresh doesn't yank the map around.
    const focusKey = focusMarker ? this.focusCluster : null;
    if (focusKey === this.lastFocus && this.hasFramed) return;
    const firstFrame = !this.hasFramed;
    this.lastFocus = focusKey;
    this.hasFramed = true;
    if (focusMarker) {
      const target = focusMarker;
      if (firstFrame && points.length) this.map.fitBounds(L.latLngBounds(points), { padding: [36, 36], maxZoom: 14, animate: false });
      this.map.flyTo(target.getLatLng(), 17, { duration: 1.2 });
      this.map.once('moveend', () => target.openPopup());
    } else if (points.length) this.map.flyToBounds(L.latLngBounds(points), { padding: [36, 36], maxZoom: 14 });
  }
}
