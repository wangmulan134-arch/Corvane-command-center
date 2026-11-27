import { Component, useEffect, useRef, type ReactNode } from "react";
import { HallPlan } from "./HallPlan";
import HallScene from "./HallScene";
import { clampZoom, MAX_ZOOM, MIN_ZOOM, type HallViewProps } from "./layout";
import "./hall.css";

const WHEEL_GAIN = 0.0022;

class RendererBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export function HallView3D(props: HallViewProps) {
  const surface = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = surface.current;
    const onZoom = props.onZoom;
    if (!el || !onZoom) return;
    let pending = 0;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
      pending += -event.deltaY * unit * WHEEL_GAIN;
      const raw = props.zoom * Math.exp(pending);
      const next = clampZoom(raw);
      if (next === props.zoom) {
        if (raw < MIN_ZOOM || raw > MAX_ZOOM) pending = 0;
        return;
      }
      pending = 0;
      onZoom(next);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [props.zoom, props.onZoom]);
  return (
    <div className="hall-render-surface" ref={surface}>
      <RendererBoundary fallback={<HallPlan {...props} />}>
        <HallScene {...props} />
      </RendererBoundary>
    </div>
  );
}
