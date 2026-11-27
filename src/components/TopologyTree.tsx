import { useEffect, useRef, useState } from "react";
import {
  Boxes,
  ChevronDown,
  ChevronRight,
  CircleDot,
  GitFork,
  Layers3,
  Server,
  Table2,
  Waypoints,
} from "lucide-react";
const rackId = (n: number) => "R" + String(n).padStart(2, "0");
function viewedLoop(selection: string | null) {
  const loop = selection?.match(/^Loop (\d+)$/);
  if (loop) return Number(loop[1]);
  const pump = selection?.match(/^P(\d+)$/);
  if (pump) return Number(pump[1]);
  const rack = selection?.match(/^R(\d+)/);
  if (rack) {
    const index = Number(rack[1]);
    if (index >= 1 && index <= 40) return Math.floor((index - 1) / 10) + 1;
  }
  return 3;
}
export function TopologyTree({
  selection,
  onSelect,
  temperatures,
  pumpStopped,
  onAlerts,
  count,
}: {
  selection: string | null;
  onSelect: (id: string | null) => void;
  temperatures: Record<string, number>;
  pumpStopped: boolean;
  onAlerts: () => void;
  count: number;
}) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<number[]>([3]);
  const [rest, setRest] = useState<number[]>([]);
  const [hallOpen, setHallOpen] = useState(true);
  function toggleLoop(loop: number) {
    setExpanded((prev) =>
      prev.includes(loop) ? prev.filter((x) => x !== loop) : [...prev, loop],
    );
    onSelect("Loop " + loop);
  }
  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Node) || !anchorRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  const loop = viewedLoop(selection);
  return (
    <div className="structure-anchor" ref={anchorRef}>
      <button
        type="button"
        className={"structure-btn" + (open ? " on" : "")}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Structure, viewing Loop ${loop}`}
        onClick={() => setOpen((v) => !v)}
      >
        <GitFork size={15} />
        <span>Structure</span>
        <span className="structure-view">Loop {loop}</span>
      </button>
      {open && (
        <div
          className="structure-panel"
          role="dialog"
          aria-label="Topology tree"
        >
          <div className="structure-head">Topology tree</div>
          <div className="tree-scroll">
            <button
              className="hall-root"
              onClick={() => setHallOpen(!hallOpen)}
              aria-expanded={hallOpen}
            >
              {hallOpen ? <ChevronDown /> : <ChevronRight />}
              <Boxes />
              Data Hall A
            </button>
            {hallOpen && (
              <div className="branches">
                {[1, 2, 3, 4].map((loop) => {
                  const id = "Loop " + loop,
                    open = expanded.includes(loop),
                    start = (loop - 1) * 10 + 1,
                    critical = loop === 3 && pumpStopped;
                  const rackRow = (i: number) => {
                    const rack = rackId(i);
                    return (
                      <button
                        key={rack}
                        className={
                          "leaf " + (selection === rack ? "picked" : "")
                        }
                        onClick={() => onSelect(rack)}
                      >
                        <Server size={13} />
                        <span>{rack}</span>
                        {temperatures[rack] !== undefined ? (
                          <b className="temp">{temperatures[rack]}°</b>
                        ) : (
                          <i className="led nominal" />
                        )}
                      </button>
                    );
                  };
                  return (
                    <div
                      key={loop}
                      className={
                        "branch " +
                        (critical ? "troubled " : "") +
                        (selection === id ? "picked" : "")
                      }
                    >
                      <button
                        className="loop-row"
                        aria-expanded={open}
                        onClick={() => toggleLoop(loop)}
                      >
                        {open ? <ChevronDown /> : <ChevronRight />}
                        <Waypoints />
                        <span>Loop {loop}</span>
                        <i
                          className={"led " + (critical ? "warn" : "nominal")}
                        />
                      </button>
                      {open && (
                        <div className="leaves">
                          <button
                            className={
                              "leaf " +
                              (selection === "P" + loop ? "picked" : "")
                            }
                            onClick={() => onSelect("P" + loop)}
                          >
                            <CircleDot size={14} />
                            <span>P{loop} pump</span>
                            <i
                              className={
                                "led " + (critical ? "crit" : "nominal")
                              }
                            />
                          </button>
                          {rackRow(start)}
                          {rackRow(start + 1)}
                          <button
                            className="rack-group"
                            onClick={() =>
                              setRest((prev) =>
                                prev.includes(loop)
                                  ? prev.filter((x) => x !== loop)
                                  : [...prev, loop],
                              )
                            }
                            aria-expanded={rest.includes(loop)}
                          >
                            {rest.includes(loop) ? (
                              <ChevronDown size={12} />
                            ) : (
                              <ChevronRight size={12} />
                            )}{" "}
                            {rackId(start + 2)}–{rackId(start + 9)}
                          </button>
                          {rest.includes(loop) &&
                            Array.from({ length: 8 }, (_, i) =>
                              rackRow(start + 2 + i),
                            )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          <div className="tree-bottom">
            <div className="inventory">
              <Layers3 size={14} />
              40 racks <span>·</span> 1,200 GPUs
            </div>
            <button onClick={onAlerts} className="raw-link">
              <Table2 size={15} /> Alerts table <span>{count}</span>
              <ChevronRight size={13} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
