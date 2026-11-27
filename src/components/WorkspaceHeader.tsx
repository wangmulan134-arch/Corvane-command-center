import { useEffect, useState } from "react";
import { Activity, Focus, Layers3, Moon, Sun, Waypoints } from "lucide-react";
import { readSystemClock, START_TIME, type Alert } from "../simulation";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { Hint } from "./ui/tooltip";
function ThemeMode() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="theme-switch" role="group" aria-label="Color mode">
        <Hint label="Dark mode">
          <Button
            type="button"
            variant="ghost"
            aria-pressed="true"
            aria-label="Dark mode"
          >
            <Moon size={14} />
          </Button>
        </Hint>
        <Hint label="Light mode">
          <Button
            type="button"
            variant="ghost"
            aria-pressed="false"
            aria-label="Light mode"
            onClick={() => setOpen(true)}
          >
            <Sun size={14} />
          </Button>
        </Hint>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Light mode</DialogTitle>
            <DialogDescription>In development.</DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    </>
  );
}
function useSystemClock() {
  const [clock, setClock] = useState(readSystemClock);
  useEffect(() => {
    const timer = window.setInterval(() => setClock(readSystemClock()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return clock;
}
export function TopBar() {
  const clock = useSystemClock();
  return (
    <header className="topbar">
      <div className="wordmark">
        <img src="/corvane.svg" alt="" />
        <strong>CORVANE</strong>
      </div>
      <span className="nav-separator" />
      <div className="product-trail">
        <h1>Command center</h1>
      </div>
      <div className="top-tools">
        <Hint label="System time">
          <time
            className="clock-panel"
            dateTime={`${clock.date}T${clock.time}`}
          >
            <span className="sr-only">System time </span>
            <span>{clock.date}</span>
            <span>{clock.time}</span>
          </time>
        </Hint>
        <span className="nav-separator" />
        <ThemeMode />
        <span className="avatar" aria-label="Operator Ana">
          AN
        </span>
      </div>
    </header>
  );
}
function RackMap({ active }: { active: (index: number) => boolean }) {
  return (
    <svg className="rack-mini" viewBox="0 0 66 30" aria-hidden="true">
      {Array.from({ length: 40 }, (_, i) => (
        <rect
          key={i}
          x={(i % 10) * 6.6}
          y={Math.floor(i / 10) * 7.5}
          width={4.1}
          height={4.8}
          rx={0.8}
          fill={active(i) ? "currentColor" : "#2a3036"}
        />
      ))}
    </svg>
  );
}
function AlertHistory({ records, time }: { records: Alert[]; time: number }) {
  const stepX = (ts: number) =>
    2 + ((ts - START_TIME) / Math.max(1, time - START_TIME)) * 59;
  const coords = [
    "M 2 25",
    ...records.map(
      (a, i) =>
        "H " + stepX(a.ts) + " V " + (25 - (20 * (i + 1)) / records.length),
    ),
    "H 62",
  ].join(" ");
  return (
    <svg className="history-mini" viewBox="0 0 66 30" aria-hidden="true">
      <path d={coords + " V 28 H 2 Z"} fill="currentColor" opacity=".08" />
      <path d={coords} fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
export function Metrics({
  records,
  time,
  observed,
  inferred,
  critical,
  warnings,
}: {
  records: Alert[];
  time: number;
  observed: number;
  inferred: boolean;
  critical: number;
  warnings: number;
}) {
  const activeRacks = new Set(
    records.filter((a) => a.temperatureC !== undefined).map((a) => a.location),
  );
  const cards = [
    {
      title: "Cooling loops",
      value: "04",
      icon: Waypoints,
      color: "aqua",
      detail: "40 racks",
      extra: "1,200 GPUs",
      mini: (
        <div className="mini-loops">
          {[1, 2, 3, 4].map((i) => (
            <i key={i} className={i === 3 && critical ? "at-risk" : ""} />
          ))}
        </div>
      ),
    },
    {
      title: "Active alerts",
      value: String(records.length).padStart(2, "0"),
      icon: Activity,
      color: "coral",
      detail: critical + " critical",
      extra: warnings + " warning" + (warnings === 1 ? "" : "s"),
      mini: <AlertHistory records={records} time={time} />,
    },
    {
      title: "Observed impact",
      value: String(observed).padStart(2, "0"),
      unit: "GPUs",
      icon: Focus,
      color: "amber",
      detail: "Temperature warnings",
      mini: (
        <RackMap
          active={(i) => activeRacks.has("R" + String(i + 1).padStart(2, "0"))}
        />
      ),
    },
    {
      title: "Potential exposure",
      value: inferred ? "300" : "—",
      unit: inferred ? "GPUs" : "",
      icon: Layers3,
      color: "violet",
      detail: inferred ? "10 racks in Loop 3" : "Awaiting evidence",
      extra: inferred ? "Inferred" : undefined,
      mini: <RackMap active={(i) => inferred && i >= 20 && i < 30} />,
    },
  ];
  return (
    <section className="metrics" aria-label="Hall summary">
      {cards.map((c) => (
        <div className={"metric " + c.color} key={c.title}>
          <div className="metric-label">
            <c.icon size={15} />
            {c.title}
          </div>
          <div className="metric-main">
            <strong>{c.value}</strong>
            {c.unit && <span>{c.unit}</span>}
          </div>
          <div className="metric-desc">
            {c.detail}
            {c.extra && (
              <>
                <i /> <span>{c.extra}</span>
              </>
            )}
          </div>
          <div className="metric-watermark" aria-hidden>
            {c.mini}
          </div>
        </div>
      ))}
    </section>
  );
}
