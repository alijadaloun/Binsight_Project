import { AfterViewInit, Component, ElementRef, Input, OnChanges, OnDestroy, ViewChild, signal } from '@angular/core';
import * as L from 'leaflet';
import { Bin, ComputedBinStatus } from '../core/models';
import { displayName } from './display-name';

const colors: Record<ComputedBinStatus, string> = {
  NORMAL: '#16846b', FULL: '#c4384b'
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
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; OpenStreetMap contributors'
    });
    // Only warn when no tile has loaded at all: a few failed tiles during a zoom are normal.
    let loadedAny = false;
    tiles.on('tileload', () => { loadedAny = true; this.tilesLoading.set(false); this.tilesUnavailable.set(false); });
    tiles.on('tileerror', () => { if (!loadedAny) { this.tilesLoading.set(false); this.tilesUnavailable.set(true); } });
    tiles.addTo(this.map);
    this.tileTimeout = setTimeout(() => {
      if (!loadedAny) { this.tilesLoading.set(false); this.tilesUnavailable.set(true); }
    }, 10000);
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
      NORMAL: 0, FULL: 1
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
      const fill = fallen.length ? colors.FULL : status ? colors[status] : '#71827f';
      const ring = fallen.length ? '#c83855' : '#fff';
      const icon = L.divIcon({
        className: 'cluster-dot',
        html: `<span style="--dot-fill:${fill};--dot-ring:${ring}"></span>`,
        iconSize: [28, 28], iconAnchor: [14, 14], popupAnchor: [0, -14]
      });
      const marker = L.marker(point, { icon, keyboard: true })
        .bindPopup(popup)
        .bindTooltip(binsBubble(first.locationName ?? displayName(clusterId), bins), {
          direction: 'top', offset: [0, -16], opacity: 1, className: 'bins-bubble'
        })
        .addTo(this.markers);
      // Hide the hover bubble while the click popup is open, so they never overlap.
      marker.on('popupopen', () => marker.closeTooltip());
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
    } else if (points.length) {
      // Leaflet can only fly from an existing view: the first time, jump straight to the clusters.
      const bounds = L.latLngBounds(points);
      if (firstFrame) this.map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14, animate: false });
      else this.map.flyToBounds(bounds, { padding: [36, 36], maxZoom: 14 });
    } else if (firstFrame) {
      // No bin has coordinates yet: still give the map a view (Amchit) so it can render.
      this.map.setView([34.1395, 35.6455], 14);
    }
  }
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

/** Hover bubble: a row of little bins, each filled to its real level, with its name tag above. */
function binsBubble(place: string, bins: Bin[]): string {
  const items = [...bins].sort((a, b) => a.binId.localeCompare(b.binId)).map((bin, index) => {
    const fill = Math.max(0, Math.min(100, bin.fillLevelPercentage ?? 0));
    const tone = bin.fallen ? 'fallen' : bin.fillLevelPercentage === null ? 'none' : bin.computedStatus === 'FULL' ? 'full' : 'ok';
    const level = 30 * fill / 100; // body is 30 units tall
    const caption = bin.fallen ? 'Fallen' : bin.fillLevelPercentage === null ? 'No data' : `${fill.toFixed(0)}%`;
    return `
      <div class="bb-bin ${tone}" style="--i:${index}">
        <span class="bb-tag">${escapeHtml(displayName(bin.binId))}</span>
        <div class="bb-art">
          ${bin.smokeDetected ? '<span class="bb-smoke"><i></i><i></i><i></i></span>' : ''}
          <svg viewBox="0 0 40 46" aria-hidden="true">
            <clipPath id="bb-clip-${escapeHtml(bin.binId)}"><path d="M8 12h24l-2.6 30a3 3 0 0 1-3 2.8H13.6a3 3 0 0 1-3-2.8z"/></clipPath>
            <path class="bb-body" d="M8 12h24l-2.6 30a3 3 0 0 1-3 2.8H13.6a3 3 0 0 1-3-2.8z"/>
            <g clip-path="url(#bb-clip-${escapeHtml(bin.binId)})">
              <rect class="bb-level" x="6" y="${(44.8 - level).toFixed(1)}" width="28" height="${level.toFixed(1)}"/>
              <path class="bb-wave" d="M6 ${(44.8 - level).toFixed(1)} q3.5 -2 7 0 t7 0 t7 0 t7 0 v2 h-28z"/>
            </g>
            <path class="bb-ribs" d="M16 18v20M20 18v20M24 18v20"/>
            <rect class="bb-lid" x="5" y="7" width="30" height="5" rx="2"/>
            <path class="bb-handle" d="M16 7V4.5h8V7"/>
          </svg>
        </div>
        <span class="bb-value">${caption}</span>
      </div>`;
  }).join('');
  const full = bins.filter((bin) => !bin.fallen && bin.computedStatus === 'FULL').length;
  const down = bins.filter((bin) => bin.fallen).length;
  const note = [full ? `${full} full` : '', down ? `${down} down` : ''].filter(Boolean).join(' · ') || 'All good';
  return `
    <div class="bb-head"><strong>${escapeHtml(place)}</strong><span>${bins.length} ${bins.length === 1 ? 'bin' : 'bins'} · ${note}</span></div>
    <div class="bb-row">${items}</div>`;
}
