import { useCallback, useEffect, useRef, useState } from "react";
import { Maximize2, Minus, Plus, RotateCcw, X } from "lucide-react";
import { HallView3D } from "../hall/HallView3D";
import {
  clampHeading,
  clampZoom,
  MAX_ZOOM,
  MIN_ZOOM,
  type GpuReading,
} from "../hall/layout";
import { TopologyTree } from "./TopologyTree";
import { Button } from "./ui/button";
import { ToggleGroup, ToggleGroupItem } from "./ui/toggle-group";
import { Hint } from "./ui/tooltip";
type Props = {
  gpuReadings: Record<string, GpuReading>;
  temperatures: Record<string, number>;
  pumpStopped: boolean;
  inferred: boolean;
  protecting: boolean;
  selection: string | null;
  onSelect: (id: string | null) => void;
  onAlerts: () => void;
  count: number;
};
function unwrapHeading(previous: number, absolute: number) {
  const base = ((absolute % 360) + 360) % 360;
  const prevMod = ((previous % 360) + 360) % 360;
  let delta = base - prevMod;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  const next = previous + delta;
  return Math.abs(next - previous) < 0.2 ? previous : next;
}
function OrientationControl({
  onReset,
  bind,
}: {
  onReset: () => void;
  bind: (paint: (heading: number) => void) => () => void;
}) {
  const [heading, setHeading] = useState(0);
  useEffect(
    () =>
      bind((absolute) => {
        setHeading((previous) => unwrapHeading(previous, absolute));
      }),
    [bind],
  );
  return (
    <Hint label="Reset model orientation">
      <Button
        type="button"
        variant="ghost"
        className="map-orientation"
        aria-label="Reset model orientation"
        onClick={onReset}
      >
        <svg width="30" height="31" viewBox="0 0 30 31" aria-hidden="true">
          <g
            transform={`rotate(${heading} 15 17)`}
            fill="none"
            strokeWidth="1.5"
          >
            <path d="M15 17V4" stroke="#0cb9ff" />
            <path d="m15 17 12 7" stroke="#5c646c" />
            <path d="M15 17 3 24" stroke="#5c646c" />
          </g>
          <circle cx="15" cy="17" r="2" fill="#c4ced7" />
        </svg>
      </Button>
    </Hint>
  );
}
export function RackHeatLegend({
  inferred,
  protecting,
}: {
  inferred: boolean;
  protecting: boolean;
}) {
  return (
    <div className="scene-legend">
      <div className="scene-legend-label">Peak GPU temperature</div>
      <div className="scene-keys">
        <span>
          <i className="legend-square neutral" />
          Nominal
        </span>
        <span>
          <i className="legend-square warn" />
          Warning
        </span>
        <span>
          <i className="legend-square crit" />
          Critical
        </span>
        {inferred && (
          <span>
            <i className={"legend-dash " + (protecting ? "protected" : "")} />
            {protecting ? "Protecting" : "Potential impact"}
          </span>
        )}
      </div>
    </div>
  );
}
export function HallPanel(props: Props) {
  const [zoom, setZoom] = useState(1),
    [angle, setAngle] = useState(0),
    [showLabels, labels] = useState(true),
    [showLoops, loops] = useState(true),
    [max, setMax] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const headingRef = useRef(0);
  const paintRef = useRef<(heading: number) => void>(() => {});
  const publish = useCallback((next: number) => {
    headingRef.current = next;
    paintRef.current(next);
  }, []);
  const bind = useCallback((paint: (heading: number) => void) => {
    paintRef.current = paint;
    paint(headingRef.current);
    return () => {
      paintRef.current = () => {};
    };
  }, []);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") setMax(false);
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);
  useEffect(() => {
    publish(angle);
  }, [angle, publish]);
  function resetOrientation() {
    const home = Math.round(headingRef.current / 360) * 360;
    const turned = Math.abs(headingRef.current - home) >= 0.5;
    setAngle((current) => {
      if (!turned) {
        const forced = 360 * (Math.floor(current / 360) + 1);
        return forced === current ? current + 360 : forced;
      }
      return Math.abs(home - current) < 1e-4 ? current + 360 : home;
    });
  }
  function rotateView() {
    setAngle((current) => {
      const next = clampHeading(headingRef.current + 45);
      if (Math.abs(next - headingRef.current) < 0.5) return current;
      return Math.abs(next - current) < 1e-4 ? current + 360 : next;
    });
  }
  return (
    <section
      className={"hall-panel panel " + (max ? "maximized" : "")}
      ref={panel}
      aria-label="Hall topology"
    >
      <div className="viewport">
        <HallView3D
          {...props}
          zoom={zoom}
          angle={angle}
          showLabels={showLabels}
          showLoops={showLoops}
          onZoom={setZoom}
          onHeading={publish}
        />
        <TopologyTree
          selection={props.selection}
          onSelect={props.onSelect}
          temperatures={props.temperatures}
          pumpStopped={props.pumpStopped}
          onAlerts={props.onAlerts}
          count={props.count}
        />
        <div className="scene-tools">
          <OrientationControl onReset={resetOrientation} bind={bind} />
          <ToggleGroup
            type="multiple"
            className="scene-modes"
            aria-label="Scene layers"
            value={[
              ...(showLabels ? ["labels"] : []),
              ...(showLoops ? ["loops"] : []),
            ]}
            onValueChange={(v) => {
              labels(v.includes("labels"));
              loops(v.includes("loops"));
            }}
          >
            <Hint label="Equipment labels">
              <ToggleGroupItem value="labels">Labels</ToggleGroupItem>
            </Hint>
            <Hint label="Cooling loops">
              <ToggleGroupItem value="loops">Loops</ToggleGroupItem>
            </Hint>
          </ToggleGroup>
          <div className="zoom-bar">
            <Button
              type="button"
              variant="ghost"
              aria-label="Zoom out"
              disabled={zoom <= MIN_ZOOM}
              onClick={() => setZoom((z) => clampZoom(z - 0.25))}
            >
              <Minus size={14} />
            </Button>
            <Hint label="Reset camera">
              <Button
                type="button"
                variant="ghost"
                className="zoom-readout"
                onClick={() => {
                  setZoom(1);
                  setAngle((a) => 360 * (Math.floor(a / 360) + 1));
                }}
              >
                {Math.round(zoom * 100)}%
              </Button>
            </Hint>
            <Button
              type="button"
              variant="ghost"
              aria-label="Zoom in"
              disabled={zoom >= MAX_ZOOM}
              onClick={() => setZoom((z) => clampZoom(z + 0.25))}
            >
              <Plus size={14} />
            </Button>
            <span className="zoom-split" aria-hidden="true" />
            <Button
              type="button"
              variant="ghost"
              className="rotate-view"
              aria-label="Rotate camera"
              onClick={rotateView}
            >
              <RotateCcw size={14} />
            </Button>
          </div>
          <Button
            type="button"
            variant="ghost"
            className="scene-icon"
            aria-label={max ? "Exit expanded view" : "Expand topology view"}
            onClick={() => setMax(!max)}
          >
            {max ? <X size={14} /> : <Maximize2 size={14} />}
          </Button>
        </div>
        <RackHeatLegend
          inferred={props.inferred}
          protecting={props.protecting}
        />
      </div>
    </section>
  );
}
