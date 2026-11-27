export type GpuReading = { celsius: number; ts: number };

export interface HallViewProps {
  temperatures: Record<string, number>;
  gpuReadings?: Record<string, GpuReading>;
  pumpStopped: boolean;
  inferred: boolean;
  protecting: boolean;
  selection: string | null;
  onSelect: (id: string) => void;
  zoom: number;
  onZoom?: (zoom: number) => void;
  angle: number;
  onHeading?: (heading: number) => void;
  showLabels: boolean;
  showLoops: boolean;
}

export const MIN_ZOOM = 0.75;
export const MAX_ZOOM = 2;

export function clampZoom(zoom: number) {
  return Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom)) * 100) / 100;
}

export type Point = [number, number, number];
export const FLOOR_X = 14.7;
export const FLOOR_Z = 12.3;
export const RACK_W = 0.89;
export const RACK_H = 1.94;
export const RACK_D = 1.34;
// Nameplate on the aisle door, just under the lid. Width stays inside the door.
export const RACK_PLATE_W = 0.66;
export const RACK_PLATE_H = 0.4;
export const RACK_PLATE_TOP = RACK_H - 0.07;
export const RACK_SHELL = "#8a9096";
export const RACK_TOP_IDLE = "#9ea4a9";
export const PUMP_X = -6.27;
export const PROTECT_COLOR = "#0ccc6c";
// Snug shell over Loop 3. The top edge matches the protection frame.
export const loop3Cover = {
  x: 0.63,
  w: 11.95,
  d: 1.76,
  y0: 0.22,
  y1: RACK_H + 0.215,
};
export const loopZ = (i: number) => -4.45 + i * 2.94;
export const racks = Array.from({ length: 40 }, (_, i) => ({
  id: "R" + String(i + 1).padStart(2, "0"),
  loop: Math.floor(i / 10) + 1,
  x: -4.64 + 1.17 * (i % 10),
  z: loopZ(Math.floor(i / 10)),
}));

export const WARNING_TEMPERATURE = 86;
export const CRITICAL_TEMPERATURE = 91;

// Other loops step back when one loop is selected. The selected row stays as it is.
export const LOOP_REST_GAIN = 0.7;

export function selectedLoop(selection: string | null) {
  const match = /^Loop ([1-4])$/.exec(selection ?? "");
  return match ? Number(match[1]) : null;
}

export function temperatureColor(value?: number) {
  if (value === undefined) return "#0c3c6c";
  if (value >= CRITICAL_TEMPERATURE) return "#e5484d";
  if (value >= WARNING_TEMPERATURE) return "#fff200";
  return "#0ccc6c";
}

export function cameraDirection(angle: number): Point {
  const azimuth = ((angle - 36) * Math.PI) / 180;
  const elevation = (32 * Math.PI) / 180;
  return [
    Math.sin(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    Math.cos(azimuth) * Math.cos(elevation),
  ];
}

// Degrees from the door normal. Beyond this the front nameplates turn away.
export const DOOR_YAW_LIMIT = 70;

export function clampHeading(angle: number) {
  const theta = angle - 36;
  const cycle = Math.round(theta / 360);
  let local = theta - cycle * 360;
  if (local > 180) local -= 360;
  if (local < -180) local += 360;
  const clamped = Math.min(DOOR_YAW_LIMIT, Math.max(-DOOR_YAW_LIMIT, local));
  return 36 + cycle * 360 + clamped;
}

export function viewHeading([x, , z]: Point) {
  return (Math.atan2(x, z) * 180) / Math.PI + 36;
}

// Fit the entire plinth, the tall cabinet lids and the near-side pump marker.
export function viewScale(width: number, height: number, zoom: number) {
  return Math.min(width / 21.0, height / 12.65) * zoom;
}
