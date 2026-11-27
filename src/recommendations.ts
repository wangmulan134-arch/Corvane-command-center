import type { Alert } from "./mock/generateAlerts";

export const protectLoopDirective =
  "Pause new workload placements on racks R21–R30.";

export type SystemRecommendation = {
  id: "inspect-p3" | "check-loop-3" | "protect-loop-3";
  ts: number;
  title: string;
  body: string;
  deviceId: string;
};

// The same evidence steps the decision panel stacks: the pump stop, the first
// temperature report, then a second report from a different location.
export function systemRecommendations(
  alerts: readonly Alert[],
): SystemRecommendation[] {
  const stopped = alerts.find(
    (alert) => alert.deviceId === "P3" && alert.severity === "critical",
  );
  if (!stopped) return [];
  const reports = alerts.filter(
    (alert) => alert.temperatureC !== undefined && alert.ts >= stopped.ts,
  );
  const first = reports[0];
  const formed = first
    ? reports.find((alert) => alert.location !== first.location)
    : undefined;
  const layers: SystemRecommendation[] = [
    {
      id: "inspect-p3",
      ts: stopped.ts,
      title: "Inspect P3",
      body: "Verify pump state and check whether backup cooling is available.",
      deviceId: "P3",
    },
  ];
  if (first)
    layers.push({
      id: "check-loop-3",
      ts: first.ts,
      title: "Check Loop 3 cooling",
      body: `Check cooling at ${first.location} and verify flow in Loop 3.`,
      deviceId: first.location,
    });
  if (formed)
    layers.push({
      id: "protect-loop-3",
      ts: formed.ts,
      title: "Protect Loop 3",
      body: protectLoopDirective,
      deviceId: "Loop 3",
    });
  return layers;
}
