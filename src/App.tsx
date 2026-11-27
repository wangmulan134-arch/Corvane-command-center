import { useEffect, useMemo, useState } from "react";
import { Clock3 } from "lucide-react";
import { DecisionPanel } from "./decision/DecisionPanel";
import { HallPanel } from "./components/HallPanel";
import { AlertsTableSheet } from "./components/Inspectors";
import { Timeline } from "./components/Timeline";
import { TopBar } from "./components/WorkspaceHeader";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "./components/ui/dialog";
import { Button } from "./components/ui/button";
import type { GpuReading } from "./hall/layout";
import {
  formatTime,
  inferredClaim,
  rackTemperatures,
  useSimulation,
  viewAt,
  visibleAlerts,
  type TimelineEvent,
} from "./simulation";
export default function App() {
  const s = useSimulation();
  const recorded = visibleAlerts(s.coveredTime);
  const shown = visibleAlerts(s.simTime);
  const temperatures = useMemo(() => rackTemperatures(shown), [shown]);
  const sceneClaim = useMemo(() => inferredClaim(shown), [shown]);
  const gpuReadings = useMemo(() => {
    const readings: Record<string, GpuReading> = {};
    for (const alert of shown) {
      if (alert.temperatureC === undefined) continue;
      const previous = readings[alert.deviceId];
      if (previous && previous.celsius === alert.temperatureC) continue;
      readings[alert.deviceId] = { celsius: alert.temperatureC, ts: alert.ts };
    }
    return readings;
  }, [shown]);
  const scene = viewAt(s.simTime, s.actions);
  const [selection, select] = useState<string | null>(null),
    [sheet, setSheet] = useState<"alerts" | null>(null),
    [anchor, setAnchor] = useState<TimelineEvent | null>(null),
    [restart, setRestart] = useState(false);
  const stopped = shown.some(
    (a) => a.deviceId === "P3" && a.severity === "critical",
  );
  useEffect(() => {
    if (!s.playing) return;
    const timer = setInterval(s.tick, 1000);
    return () => clearInterval(timer);
  }, [s.playing, s.tick]);
  useEffect(() => {
    s.advanceSystemTime();
    const timer = setInterval(s.advanceSystemTime, 1000);
    return () => clearInterval(timer);
  }, [s.advanceSystemTime]);
  const replay = () => {
    setRestart(false);
    select(null);
    s.replay();
  };
  function requestRestart() {
    if (s.actions.length) setRestart(true);
    else replay();
  }
  return (
    <>
      <TopBar />
      <main className="workspace">
        <div className="workspace-grid">
          <HallPanel
            gpuReadings={gpuReadings}
            temperatures={temperatures}
            pumpStopped={stopped}
            inferred={!!sceneClaim}
            protecting={scene.status === "protecting"}
            selection={selection}
            onSelect={select}
            onAlerts={() => setSheet("alerts")}
            count={recorded.length}
          />
          <DecisionPanel onAlerts={() => setSheet("alerts")} />
        </div>
        <Timeline onAnchor={setAnchor} onRestart={requestRestart} />
      </main>
      <AlertsTableSheet
        open={sheet === "alerts"}
        onClose={() => setSheet(null)}
        alerts={recorded}
        time={s.coveredTime}
      />
      <Dialog
        open={!!anchor}
        onOpenChange={(v) => {
          if (!v) setAnchor(null);
        }}
      >
        <DialogContent>
          {anchor && (
            <>
              <DialogHeader>
                <span className="dialog-eyebrow">
                  <Clock3 size={14} />
                  {formatTime(anchor.ts)}
                </span>
                <DialogTitle>{anchor.label}</DialogTitle>
                <DialogDescription>{anchor.detail}</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                {anchor.deviceId && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      select(
                        anchor.deviceId!.startsWith("R")
                          ? anchor.deviceId!.split("-")[0]
                          : anchor.deviceId!,
                      );
                      setAnchor(null);
                    }}
                  >
                    Inspect asset
                  </Button>
                )}
                <Button
                  onClick={() => {
                    s.seek(anchor.ts);
                    select(null);
                    setAnchor(null);
                  }}
                >
                  View at this time
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={restart} onOpenChange={setRestart}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Restart simulation?</DialogTitle>
            <DialogDescription>
              Replay from 02:38:00 with a fresh action log.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRestart(false)}>
              Cancel
            </Button>
            <Button onClick={replay}>Restart replay</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
