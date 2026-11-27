import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type WheelEvent,
} from "react";
import { createPortal } from "react-dom";
import { Minus, Pause, Play, Plus, RotateCcw } from "lucide-react";
import { systemRecommendations } from "../recommendations";
import {
  DAY_SECONDS,
  END_TIME,
  formatTime,
  START_TIME,
  timelineEvents,
  timelineTrends,
  useSimulation,
  visibleAlerts,
  type ExecutedAction,
  type TimelineEvent,
  type TrendPoint,
} from "../simulation";
import { cn } from "../lib/utils";
import { Button } from "./ui/button";
import { ToggleGroup, ToggleGroupItem } from "./ui/toggle-group";
import { Hint } from "./ui/tooltip";

const SPEEDS = [1, 10, 30, 60];
const PLOT_WIDTH = 1000;
const PLOT_HEIGHT = 100;
const MIN_SPAN = 10 * 60;
const DEFAULT_SPAN = 10 * 60;
const LOOKAHEAD = 3 * 60;
const WHEEL_ZOOM_THRESHOLD = 40;

function clampWindow(start: number, span: number): [number, number] {
  const width = Math.min(DAY_SECONDS, Math.max(MIN_SPAN, span));
  const next = Math.min(Math.max(0, start), DAY_SECONDS - width);
  return [next, next + width];
}

function zoomWindow(
  start: number,
  end: number,
  anchor: number,
  factor: number,
): [number, number] {
  const span = end - start;
  const nextSpan = span * factor;
  const ratio = span <= 0 ? 0.5 : (anchor - start) / span;
  return clampWindow(
    anchor - nextSpan * Math.min(1, Math.max(0, ratio)),
    nextSpan,
  );
}

function axisTicks(start: number, end: number) {
  const span = end - start;
  const step =
    span > 8 * 3600
      ? 3600
      : span > 3 * 3600
        ? 1800
        : span > 90 * 60
          ? 600
          : span > 30 * 60
            ? 300
            : 60;
  const first = Math.ceil((start + 1) / step) * step;
  const ticks: {
    ts: number;
    label: string;
    minor: boolean;
    align?: "start" | "end";
  }[] = [];
  for (let ts = first; ts < end; ts += step) {
    const hour = Math.floor(ts / 3600) % 24;
    const minute = Math.floor(ts / 60) % 60;
    const ratio = (ts - start) / span;
    ticks.push({
      ts,
      label: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
      minor: step >= 3600 && span > 12 * 3600 && hour % 2 === 1,
      align: ratio < 0.04 ? "start" : ratio > 0.96 ? "end" : undefined,
    });
  }
  return ticks;
}

function spanLabel(span: number) {
  if (span >= DAY_SECONDS - 1) return "24h";
  if (span >= 3600) return `${Math.round((span / 3600) * 10) / 10}h`;
  return `${Math.max(1, Math.round(span / 60))}m`;
}

function place(ts: number, start: number, end: number) {
  return `${((ts - start) / (end - start)) * 100}%`;
}

function curvePath(
  points: TrendPoint[],
  max: number,
  start: number,
  end: number,
) {
  const span = Math.max(end - start, 1);
  const xOf = (ts: number) => ((ts - start) / span) * PLOT_WIDTH;
  const yOf = (value: number) =>
    (1 - value / Math.max(max, 1e-6)) * PLOT_HEIGHT;
  if (points.length === 0) return "";
  const knots = points.map((point) => ({
    x: Math.min(PLOT_WIDTH, Math.max(0, xOf(point.ts))),
    y: yOf(point.value),
  }));
  const lastX = knots[knots.length - 1].x;
  const step = 6;
  const count = Math.max(1, Math.ceil(lastX / step));
  const raw: number[] = [];
  let knot = 0;
  for (let index = 0; index <= count; index++) {
    const x = Math.min(lastX, index * step);
    while (knot + 1 < knots.length && knots[knot + 1].x <= x + 0.01) knot += 1;
    raw.push(knots[knot].y);
  }
  const radius = 7;
  const smooth = raw.map((_, index) => {
    let sum = 0;
    let weight = 0;
    for (let offset = -radius; offset <= radius; offset++) {
      const sample = raw[Math.min(raw.length - 1, Math.max(0, index + offset))];
      const weightAt = radius + 1 - Math.abs(offset);
      sum += sample * weightAt;
      weight += weightAt;
    }
    return sum / weight;
  });
  const n = (value: number) => value.toFixed(2);
  let path = `M 0 ${n(smooth[0])}`;
  for (let index = 1; index < smooth.length; index++) {
    path += ` L ${n(Math.min(lastX, index * step))} ${n(smooth[index])}`;
  }
  return path;
}

function liveWindow(now: number): [number, number] {
  const end = Math.max(START_TIME + DEFAULT_SPAN, now + LOOKAHEAD);
  return clampWindow(end - DEFAULT_SPAN, DEFAULT_SPAN);
}

function sameWindow(current: [number, number], next: [number, number]) {
  return current[0] === next[0] && current[1] === next[1];
}

function clipSeries(
  points: readonly TrendPoint[],
  start: number,
  end: number,
): TrendPoint[] {
  let held = points[0]?.value ?? 0;
  const visible: TrendPoint[] = [];
  for (const point of points) {
    if (point.ts < start) {
      held = point.value;
      continue;
    }
    if (visible.length === 0 && point.ts > start)
      visible.push({ ts: start, value: held });
    if (point.ts > end) break;
    visible.push(point);
    held = point.value;
  }
  if (visible.length === 0) visible.push({ ts: start, value: held });
  return visible;
}

function seriesPeak(points: readonly TrendPoint[]) {
  return points.reduce((peak, point) => Math.max(peak, point.value), 0);
}

function axisFromPeak(peak: number) {
  const safe = Math.max(0, peak);
  if (safe <= 3) return { max: 4, ticks: [4, 3, 2, 1, 0] };
  const target = safe * 1.08;
  const magnitude = Math.pow(10, Math.floor(Math.log10(Math.max(target, 1))));
  const steps = [1, 2, 5, 10]
    .flatMap((factor) => [(factor * magnitude) / 10, factor * magnitude])
    .filter((step) => step >= 1);
  const unique = [
    ...new Set(steps.map((step) => Math.round(step * 1000) / 1000)),
  ];
  let best: { max: number; step: number; score: number } | null = null;
  for (const step of unique) {
    const max = Math.ceil((target - 1e-9) / step) * step;
    if (max < safe) continue;
    const intervals = Math.round(max / step);
    if (intervals < 3 || intervals > 6) continue;
    const slack = (max - safe) / Math.max(max, 1);
    const score = Math.abs(intervals - 5) * 0.35 + slack;
    if (!best || score < best.score) best = { max, step, score };
  }
  const chosen = best ?? { max: Math.max(4, Math.ceil(target)), step: 1 };
  const ticks: number[] = [];
  for (let value = chosen.max; value >= -1e-6; value -= chosen.step)
    ticks.push(Math.round(value * 1000) / 1000);
  return { max: chosen.max, ticks };
}

function formatTick(value: number) {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function useTimelineWindow(
  simTime: number,
  coveredTime: number,
  playing: boolean,
) {
  const [view, setView] = useState<[number, number]>(() =>
    liveWindow(Math.max(simTime, coveredTime)),
  );
  const manual = useRef(false);
  const pinned = useRef(false);
  const fullDay = useRef(false);

  useEffect(() => {
    if (coveredTime <= START_TIME && simTime <= START_TIME) {
      manual.current = false;
      pinned.current = false;
      fullDay.current = false;
      const next = liveWindow(START_TIME);
      setView((current) => (sameWindow(current, next) ? current : next));
      return;
    }
    if (fullDay.current) return;
    if (!manual.current) {
      if (pinned.current) return;
      const next = liveWindow(coveredTime);
      setView((current) => (sameWindow(current, next) ? current : next));
      return;
    }
    setView((current) => {
      const [start, end] = current;
      const span = end - start;
      const inside = simTime >= start && simTime <= end;
      if (inside) {
        if (pinned.current || playing || span >= DAY_SECONDS - 1)
          return current;
        if (end - simTime > span * 0.08) return current;
        return clampWindow(simTime - span * 0.85, span);
      }
      if (pinned.current && !playing) return current;
      const anchor = simTime > end ? span * 0.85 : span * 0.15;
      return clampWindow(simTime - anchor, span);
    });
  }, [simTime, coveredTime, playing]);

  function show(next: [number, number], pin: boolean) {
    const span = next[1] - next[0];
    fullDay.current = span >= DAY_SECONDS - 1;
    manual.current = !fullDay.current;
    pinned.current = pin;
    setView(next);
  }

  function showFullDay() {
    manual.current = false;
    pinned.current = false;
    fullDay.current = true;
    setView((current) =>
      current[0] === 0 && current[1] === DAY_SECONDS
        ? current
        : [0, DAY_SECONDS],
    );
  }

  function setPinned(pin: boolean) {
    pinned.current = pin;
  }

  return { start: view[0], end: view[1], show, showFullDay, setPinned };
}

function recommendationMarks(coveredTime: number): TimelineEvent[] {
  return systemRecommendations(visibleAlerts(coveredTime)).map((item) => ({
    id: item.id,
    ts: item.ts,
    label: item.title,
    detail: item.body,
    kind: "decision",
    deviceId: item.deviceId,
  }));
}

function markSummary(event: TimelineEvent) {
  return event.kind === "decision"
    ? `System recommendation · ${event.label}`
    : event.detail;
}

function shownEvents(
  coveredTime: number,
  actions: ExecutedAction[],
): TimelineEvent[] {
  const recorded = timelineEvents(coveredTime, actions).map((event) => {
    if (event.label !== "Decision point" || !event.deviceId) return event;
    return {
      ...event,
      label: `${event.deviceId.split("-")[0]} warning`,
      kind: "warning" as const,
    };
  });
  return [...recorded, ...recommendationMarks(coveredTime)].sort(
    (a, b) =>
      a.ts - b.ts ||
      Number(a.kind === "decision") - Number(b.kind === "decision"),
  );
}

export function Timeline({
  onAnchor,
  onRestart,
}: {
  onAnchor: (event: TimelineEvent) => void;
  onRestart: () => void;
}) {
  const s = useSimulation();
  const {
    start: viewStart,
    end: viewEnd,
    show,
    showFullDay: resetDay,
    setPinned,
  } = useTimelineWindow(s.simTime, s.coveredTime, s.playing);
  const events = shownEvents(s.coveredTime, s.actions).filter(
    (event) => event.ts >= viewStart && event.ts <= viewEnd,
  );
  const trends = timelineTrends(s.coveredTime);
  const drawnEnd = Math.min(viewEnd, s.coveredTime);
  const flowLine = clipSeries(trends.flow, viewStart, drawnEnd);
  const temperatureLine = clipSeries(trends.temperature, viewStart, drawnEnd);
  const alarmLine = clipSeries(trends.alarms, viewStart, drawnEnd);
  const flowScale = axisFromPeak(
    Math.max(seriesPeak(flowLine), seriesPeak(temperatureLine)),
  );
  const alarmScale = axisFromPeak(seriesPeak(alarmLine));
  const behind = s.simTime < s.coveredTime;
  const finished = !behind && s.coveredTime >= END_TIME;
  const replay = finished && !s.playing;
  const liveFollow = !s.playing && !behind && !finished;
  const span = viewEnd - viewStart;
  const flow = trends.flow[trends.flow.length - 1]?.value ?? 0;
  const temperature =
    trends.temperature[trends.temperature.length - 1]?.value ?? 0;
  const alarms = trends.alarms[trends.alarms.length - 1]?.value ?? 0;
  const summary = `Loop 3 flow ${flow} liters per minute, max temperature ${temperature} degrees, ${alarms} alerts through ${formatTime(s.coveredTime)}`;
  const range = spanLabel(span);
  const wheelCarry = useRef(0);
  const wheelQuiet = useRef<number | undefined>(undefined);
  const axisDrag = useRef<{
    x: number;
    start: number;
    span: number;
    width: number;
    moved: boolean;
  } | null>(null);
  const scrubDrag = useRef<{
    x: number;
    opened: [number, number] | null;
  } | null>(null);

  useEffect(() => () => window.clearTimeout(wheelQuiet.current), []);

  function scrub(value: string) {
    if (scrubDrag.current?.opened) return;
    const next = Math.round(Number(value));
    if (!Number.isFinite(next)) return;
    const target = Math.min(s.coveredTime, Math.max(START_TIME, next));
    setPinned(target < s.coveredTime - 1);
    if (target !== s.simTime) s.seek(target);
  }

  function present(next: [number, number]) {
    show(next, s.simTime < next[0] || s.simTime > next[1]);
  }

  function zoom(factor: number) {
    const anchor =
      s.simTime >= viewStart && s.simTime <= viewEnd
        ? s.simTime
        : (viewStart + viewEnd) / 2;
    present(zoomWindow(viewStart, viewEnd, anchor, factor));
  }

  function onWheel(event: WheelEvent<HTMLDivElement>) {
    event.preventDefault();
    // Pinch and Ctrl+wheel only. A plain trackpad scroll was zooming the chart.
    if (!event.ctrlKey) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 800 : 1;
    const dy = event.deltaY * unit;
    if (Math.abs(event.deltaX * unit) > Math.abs(dy)) return;
    wheelCarry.current += dy;
    window.clearTimeout(wheelQuiet.current);
    wheelQuiet.current = window.setTimeout(() => {
      wheelCarry.current = 0;
    }, 200);
    if (Math.abs(wheelCarry.current) < WHEEL_ZOOM_THRESHOLD) return;
    const zoomOut = wheelCarry.current > 0;
    wheelCarry.current = 0;
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio =
      rect.width === 0 ? 0.5 : (event.clientX - rect.left) / rect.width;
    const factor = zoomOut ? 1.35 : 1 / 1.35;
    const anchor =
      viewStart + (viewEnd - viewStart) * Math.min(1, Math.max(0, ratio));
    present(zoomWindow(viewStart, viewEnd, anchor, factor));
  }

  function showFullDay(event: MouseEvent<HTMLButtonElement>) {
    if (event.detail === 0 || event.detail > 1) resetDay();
  }

  function onAxisKey(event: KeyboardEvent<HTMLDivElement>) {
    const span = viewEnd - viewStart;
    if (span >= DAY_SECONDS - 1) {
      if (
        event.key !== "ArrowLeft" &&
        event.key !== "ArrowRight" &&
        event.key !== "Home" &&
        event.key !== "End"
      )
        return;
      event.preventDefault();
      const nextSpan = DEFAULT_SPAN;
      const anchor =
        event.key === "Home" || event.key === "ArrowLeft"
          ? START_TIME
          : s.coveredTime;
      const ratio =
        event.key === "ArrowRight" || event.key === "End" ? 0.85 : 0.5;
      show(clampWindow(anchor - nextSpan * ratio, nextSpan), true);
      return;
    }
    const step = span * 0.2;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      show(clampWindow(viewStart - step, span), true);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      show(clampWindow(viewStart + step, span), true);
    } else if (event.key === "Home") {
      event.preventDefault();
      show(clampWindow(0, span), true);
    } else if (event.key === "End") {
      event.preventDefault();
      show(clampWindow(s.coveredTime - span * 0.85, span), true);
    }
  }

  function onPanStart(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    axisDrag.current = {
      x: event.clientX,
      start: viewStart,
      span: viewEnd - viewStart,
      width: rect.width,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  const axisPoint = useRef({ x: 0, y: 0 });
  const axisTipReady = useRef(false);
  const axisTipTimer = useRef<number | null>(null);
  const [axisTip, setAxisTip] = useState<{ x: number; y: number } | null>(null);

  function trackAxisTip(event: PointerEvent<HTMLDivElement>) {
    const half = 118;
    axisPoint.current = {
      x: Math.min(
        window.innerWidth - 8 - half,
        Math.max(8 + half, event.clientX),
      ),
      y: event.clientY,
    };
    if (axisTipReady.current) setAxisTip(axisPoint.current);
  }

  function onAxisEnter(event: PointerEvent<HTMLDivElement>) {
    trackAxisTip(event);
    if (axisTipTimer.current != null || axisTipReady.current) return;
    axisTipTimer.current = window.setTimeout(() => {
      axisTipTimer.current = null;
      axisTipReady.current = true;
      setAxisTip(axisPoint.current);
    }, 200);
  }

  function hideAxisTip() {
    if (axisTipTimer.current != null) {
      window.clearTimeout(axisTipTimer.current);
      axisTipTimer.current = null;
    }
    axisTipReady.current = false;
    setAxisTip(null);
  }

  useEffect(
    () => () => {
      if (axisTipTimer.current != null)
        window.clearTimeout(axisTipTimer.current);
    },
    [],
  );

  function onPanMove(event: PointerEvent<HTMLDivElement>) {
    trackAxisTip(event);
    const drag = axisDrag.current;
    if (!drag) return;
    const dx = event.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < 4) return;
    if (!drag.moved && drag.span >= DAY_SECONDS - 1) {
      const nextSpan = DEFAULT_SPAN;
      const next = clampWindow(s.coveredTime - nextSpan * 0.85, nextSpan);
      drag.moved = true;
      drag.start = next[0];
      drag.span = next[1] - next[0];
      drag.x = event.clientX;
      event.currentTarget.dataset.panning = "";
      show(next, true);
      return;
    }
    drag.moved = true;
    event.currentTarget.dataset.panning = "";
    show(
      clampWindow(drag.start + (-dx / drag.width) * drag.span, drag.span),
      true,
    );
  }

  function onPanEnd(event: PointerEvent<HTMLDivElement>) {
    axisDrag.current = null;
    delete event.currentTarget.dataset.panning;
    const rect = event.currentTarget.getBoundingClientRect();
    const inside =
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom;
    if (!inside) hideAxisTip();
  }

  function onScrubPointerDown(event: PointerEvent<HTMLInputElement>) {
    scrubDrag.current = { x: event.clientX, opened: null };
    if (viewEnd - viewStart >= DAY_SECONDS - 1)
      event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onScrubPointerMove(event: PointerEvent<HTMLInputElement>) {
    const drag = scrubDrag.current;
    if (!drag || event.buttons !== 1) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(
      1,
      Math.max(0, (event.clientX - rect.left) / rect.width),
    );
    if (!drag.opened) {
      if (
        viewEnd - viewStart < DAY_SECONDS - 1 ||
        Math.abs(event.clientX - drag.x) < 6
      )
        return;
      const nextSpan = DEFAULT_SPAN;
      const next = clampWindow(s.coveredTime - nextSpan * 0.85, nextSpan);
      const target = Math.min(
        s.coveredTime,
        Math.max(START_TIME, next[0] + (next[1] - next[0]) * ratio),
      );
      drag.opened = next;
      show(next, true);
      setPinned(target < s.coveredTime - 1);
      if (target !== s.simTime) s.seek(target);
      return;
    }
    const time = drag.opened[0] + (drag.opened[1] - drag.opened[0]) * ratio;
    const target = Math.min(s.coveredTime, Math.max(START_TIME, time));
    setPinned(target < s.coveredTime - 1);
    if (target !== s.simTime) s.seek(target);
  }

  function onScrubPointerEnd() {
    scrubDrag.current = null;
  }

  return (
    <section className="timeline panel" aria-label="Event timeline">
      <div className="trend-head">
        <ul className="trend-legend">
          <li>
            <i className="trend-swatch flow" />
            Loop 3 Flow (L/min)
          </li>
          <li>
            <i className="trend-swatch temp" />
            Max Temp (°C)
          </li>
          <li>
            <i className="trend-swatch alarms" />
            Alert
          </li>
        </ul>
        <div className="trend-transport">
          <time className="trend-clock" dateTime={formatTime(s.simTime)}>
            {formatTime(s.simTime)}
          </time>
          <Hint label={liveFollow ? "Following system time" : undefined}>
            <Button
              type="button"
              variant="outline"
              className="play-button"
              disabled={liveFollow}
              onClick={() => {
                if (replay) onRestart();
                else s.togglePlayback();
              }}
              aria-label={
                s.playing
                  ? "Pause playback"
                  : replay
                    ? "Replay from 02:38:00"
                    : liveFollow
                      ? "Following system time"
                      : "Play timeline to current time"
              }
            >
              {s.playing ? <Pause size={13} /> : <Play size={13} />}{" "}
              {s.playing ? "Pause" : replay ? "Replay" : "Play"}
            </Button>
          </Hint>
          <Hint label={s.playing ? undefined : "Available after Play starts"}>
            <ToggleGroup
              type="single"
              className="speed-group"
              aria-label={
                s.playing
                  ? "Playback speed"
                  : "Playback speed. Available after Play starts"
              }
              disabled={!s.playing}
              value={s.playing ? String(s.speed) : ""}
              onValueChange={(value) => {
                if (s.playing && value) s.setSpeed(Number(value));
              }}
            >
              {SPEEDS.map((speed) => (
                <ToggleGroupItem key={speed} value={String(speed)}>
                  {speed}×
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Hint>
          <div className="trend-zoom" role="group" aria-label="Timeline zoom">
            <Hint label="Zoom out">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="icon-button"
                aria-label="Zoom out timeline"
                disabled={span >= DAY_SECONDS - 1}
                onClick={() => zoom(2)}
              >
                <Minus size={13} />
              </Button>
            </Hint>
            <Hint label="Double-click to show the full day">
              <button
                type="button"
                className="trend-zoom-readout"
                aria-label={`Timeline range ${range}. Double-click to show the full day`}
                onClick={showFullDay}
              >
                {range}
              </button>
            </Hint>
            <Hint label="Zoom in">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="icon-button"
                aria-label="Zoom in timeline"
                disabled={span <= MIN_SPAN + 1}
                onClick={() => zoom(0.5)}
              >
                <Plus size={13} />
              </Button>
            </Hint>
          </div>
          {s.actions.length > 0 && (
            <Hint label="Restart session">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="icon-button"
                aria-label="Restart session"
                onClick={onRestart}
              >
                <RotateCcw size={13} />
              </Button>
            </Hint>
          )}
        </div>
      </div>
      <div className="trend-chart">
        <span className="axis-name left">Flow / Temp</span>
        <div className="y-axis left" aria-hidden="true">
          {flowScale.ticks.map((tick) => (
            <span
              key={tick}
              className="y-tick"
              style={{ top: `${(1 - tick / flowScale.max) * 100}%` }}
            >
              {formatTick(tick)}
            </span>
          ))}
        </div>
        <div className="trend-board" onWheelCapture={onWheel}>
          <div
            className="trend-hours"
            tabIndex={0}
            role="group"
            aria-label="Timeline axis. Drag sideways to view a historical time."
            onPointerEnter={onAxisEnter}
            onPointerMove={onPanMove}
            onPointerLeave={hideAxisTip}
            onPointerDown={onPanStart}
            onPointerUp={onPanEnd}
            onPointerCancel={onPanEnd}
            onKeyDown={onAxisKey}
          >
            <div aria-hidden="true">
              {axisTicks(viewStart, viewEnd).map((tick) => (
                <span
                  key={tick.ts}
                  className="trend-hour"
                  data-minor={tick.minor ? "" : undefined}
                  data-align={tick.align}
                  style={{ left: place(tick.ts, viewStart, viewEnd) }}
                >
                  {tick.label}
                </span>
              ))}
            </div>
          </div>
          {axisTip &&
            createPortal(
              <div
                className="tooltip-content axis-tip"
                role="tooltip"
                style={{ left: axisTip.x, top: axisTip.y }}
              >
                Drag to view a historical time
              </div>,
              document.body,
            )}
          <div className="trend-plot">
            <div className="trend-grid" aria-hidden="true">
              {flowScale.ticks
                .filter((tick) => tick > 0)
                .map((tick) => (
                  <i
                    key={tick}
                    className="trend-rule"
                    style={{ top: `${(1 - tick / flowScale.max) * 100}%` }}
                  />
                ))}
            </div>
            <svg
              className="trend-series"
              viewBox={`0 0 ${PLOT_WIDTH} ${PLOT_HEIGHT}`}
              preserveAspectRatio="none"
              role="img"
              aria-label={summary}
            >
              <path
                className="flow"
                d={curvePath(flowLine, flowScale.max, viewStart, viewEnd)}
              />
              <path
                className="temp"
                d={curvePath(
                  temperatureLine,
                  flowScale.max,
                  viewStart,
                  viewEnd,
                )}
              />
              <path
                className="alarms"
                d={curvePath(alarmLine, alarmScale.max, viewStart, viewEnd)}
              />
            </svg>
            {s.simTime >= viewStart && s.simTime <= viewEnd && (
              <div
                className="trend-cursor"
                style={{ left: place(s.simTime, viewStart, viewEnd) }}
                aria-hidden="true"
              />
            )}
          </div>
          <div className="trend-marks">
            {events.map((event, index) => (
              <Hint key={event.id} label={markSummary(event)} side="bottom">
                <button
                  type="button"
                  className={cn("trend-mark", event.kind)}
                  style={{
                    left: place(event.ts, viewStart, viewEnd),
                    top: `${4 + index * 12}px`,
                  }}
                  aria-label={`${formatTime(event.ts)} ${event.label}`}
                  onClick={() => onAnchor(event)}
                />
              </Hint>
            ))}
          </div>
          <input
            className="trend-scrub"
            type="range"
            min={viewStart}
            max={viewEnd}
            step={1}
            value={Math.min(viewEnd, Math.max(viewStart, s.simTime))}
            aria-label="Playback time"
            aria-valuetext={formatTime(s.simTime)}
            onChange={(event) => scrub(event.currentTarget.value)}
            onPointerDown={onScrubPointerDown}
            onPointerMove={onScrubPointerMove}
            onPointerUp={onScrubPointerEnd}
            onPointerCancel={onScrubPointerEnd}
          />
        </div>
        <span className="axis-name right">Alert</span>
        <div className="y-axis right" aria-hidden="true">
          {alarmScale.ticks.map((tick) => (
            <span
              key={tick}
              className="y-tick"
              style={{ top: `${(1 - tick / alarmScale.max) * 100}%` }}
            >
              {formatTick(tick)}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}
