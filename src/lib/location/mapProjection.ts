export interface ProjectedPoint {
  x: number;
  y: number;
}

export interface MapViewBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ProjectableMarker {
  id: string;
  lat: number;
  lng: number;
  ciCount: number;
}

export interface MapClusterItem<T extends ProjectableMarker = ProjectableMarker> {
  id: string;
  isCluster: boolean;
  x: number;
  y: number;
  count: number;
  totalCiCount: number;
  markers: T[];
}

export const WORLD_VIEWBOX_WIDTH = 360;
export const WORLD_VIEWBOX_HEIGHT = 180;

/**
 * Equirectangular projection: maps (lat, lng) to SVG (x, y) coordinates.
 * lat in [-90, 90], lng in [-180, 180].
 */
export function projectLatLng(
  lat: number,
  lng: number,
  width = WORLD_VIEWBOX_WIDTH,
  height = WORLD_VIEWBOX_HEIGHT
): ProjectedPoint {
  const clampedLat = Math.max(-85, Math.min(85, lat));
  const clampedLng = Math.max(-180, Math.min(180, lng));
  const x = ((clampedLng + 180) / 360) * width;
  const y = ((90 - clampedLat) / 180) * height;
  return { x, y };
}

/**
 * Computes a padded SVG viewBox that fits all given lat/lng points,
 * preserving the world aspect ratio and clamping within world bounds.
 */
export function computeBoundsViewBox(
  points: ReadonlyArray<{ lat: number; lng: number }>,
  worldWidth = WORLD_VIEWBOX_WIDTH,
  worldHeight = WORLD_VIEWBOX_HEIGHT,
  minSpanWidth = 48
): MapViewBox {
  if (points.length === 0) {
    return { x: 0, y: 0, width: worldWidth, height: worldHeight };
  }

  const projected = points.map((p) => projectLatLng(p.lat, p.lng, worldWidth, worldHeight));
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const pt of projected) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }

  const rawW = Math.max(minSpanWidth, (maxX - minX) * 1.6 + 24);
  const rawH = Math.max(minSpanWidth * (worldHeight / worldWidth), (maxY - minY) * 1.6 + 16);

  const aspect = worldWidth / worldHeight;
  let boxW = rawW;
  let boxH = rawW / aspect;
  if (rawH > boxH) {
    boxH = rawH;
    boxW = rawH * aspect;
  }

  boxW = Math.min(worldWidth, boxW);
  boxH = Math.min(worldHeight, boxH);

  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  const x = Math.max(0, Math.min(worldWidth - boxW, centerX - boxW / 2));
  const y = Math.max(0, Math.min(worldHeight - boxH, centerY - boxH / 2));

  return { x, y, width: boxW, height: boxH };
}

/**
 * Greedily merges nearby markers within `thresholdPx / zoom` in SVG space.
 */
export function clusterMarkers<T extends ProjectableMarker>(
  markers: readonly T[],
  options?: {
    zoom?: number;
    thresholdPx?: number;
    width?: number;
    height?: number;
  }
): Array<MapClusterItem<T>> {
  const zoom = Math.max(1, options?.zoom ?? 1);
  const thresholdPx = options?.thresholdPx ?? 14;
  const width = options?.width ?? WORLD_VIEWBOX_WIDTH;
  const height = options?.height ?? WORLD_VIEWBOX_HEIGHT;

  // Disable clustering once zoomed in enough
  const effectiveThreshold = zoom >= 4 ? 0 : thresholdPx / zoom;

  const items: Array<{ marker: T; x: number; y: number }> = markers.map((marker) => {
    const pt = projectLatLng(marker.lat, marker.lng, width, height);
    return { marker, x: pt.x, y: pt.y };
  });

  const used = new Array<boolean>(items.length).fill(false);
  const clusters: Array<MapClusterItem<T>> = [];

  for (let i = 0; i < items.length; i++) {
    if (used[i]) continue;
    used[i] = true;

    const group = [items[i]];
    if (effectiveThreshold > 0) {
      for (let j = i + 1; j < items.length; j++) {
        if (used[j]) continue;
        const dx = items[j].x - items[i].x;
        const dy = items[j].y - items[i].y;
        if (Math.hypot(dx, dy) <= effectiveThreshold) {
          used[j] = true;
          group.push(items[j]);
        }
      }
    }

    const avgX = group.reduce((s, g) => s + g.x, 0) / group.length;
    const avgY = group.reduce((s, g) => s + g.y, 0) / group.length;
    const totalCiCount = group.reduce((s, g) => s + g.marker.ciCount, 0);

    clusters.push({
      id:
        group.length === 1
          ? group[0].marker.id
          : `cluster-${group.map((g) => g.marker.id).sort().join("-")}`,
      isCluster: group.length > 1,
      x: avgX,
      y: avgY,
      count: group.length,
      totalCiCount,
      markers: group.map((g) => g.marker),
    });
  }

  return clusters;
}
