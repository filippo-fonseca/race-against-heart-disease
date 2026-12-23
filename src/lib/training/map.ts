/** Web Mercator maths for the street map behind a route. Pure, so it can be tested. */

import type { TraceRoute } from "./types";

/** Position on the world map, both axes 0 to 1 from the north-west corner. */
export function mercator(lat: number, lng: number): { x: number; y: number } {
  const s = Math.sin((lat * Math.PI) / 180);
  return { x: lng / 360 + 0.5, y: 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI) };
}

const TILE_PX = 256;
const MAX_ZOOM = 17;
/** Clear space around the route, as a share of its longer side. */
const PAD = 0.12;

export interface MapFrame {
  /** The visible part of the route's own units, as an SVG viewBox. */
  viewBox: string;
  /** Map tiles with their place in the frame, in percent. */
  tiles: { key: string; url: string; left: number; top: number; width: number; height: number }[];
}

/**
 * The frame around a route and the OpenStreetMap tiles that fill it. It is
 * worked out from the trimmed route alone, so it says nothing about the part
 * that was cut. `px` is roughly how wide the map is drawn.
 */
export function mapFrame(route: TraceRoute, aspect: number, px: number): MapFrame | null {
  if (!route.at) return null;
  const [x, y, unit] = route.at;
  const pad = Math.max(route.w, route.h) * PAD;
  const w = Math.max(route.w + pad * 2, (route.h + pad * 2) * aspect);
  const h = w / aspect;
  const left = (route.w - w) / 2;
  const top = (route.h - h) / 2;

  // The first zoom at which tiles are drawn at their own size or smaller.
  const zoom = Math.min(MAX_ZOOM, Math.max(0, Math.ceil(Math.log2(px / (TILE_PX * w * unit)))));
  const n = 2 ** zoom;
  const x0 = (x + left * unit) * n;
  const y0 = (y + top * unit) * n;
  const across = w * unit * n;
  const down = h * unit * n;
  const tiles: MapFrame["tiles"] = [];
  for (let ty = Math.max(0, Math.floor(y0)); ty < Math.min(n, y0 + down); ty++) {
    for (let tx = Math.floor(x0); tx < x0 + across; tx++) {
      tiles.push({
        key: `${tx}/${ty}`,
        url: `https://tile.openstreetmap.org/${zoom}/${((tx % n) + n) % n}/${ty}.png`,
        left: ((tx - x0) / across) * 100,
        top: ((ty - y0) / down) * 100,
        width: 100 / across,
        height: 100 / down,
      });
    }
  }
  return { viewBox: `${left} ${top} ${w} ${h}`, tiles };
}
