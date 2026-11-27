import { create } from "zustand";
import { generateAlerts, type Alert } from "./mock/generateAlerts";

export type { Alert, Provenance } from "./mock/generateAlerts";
export const START_TIME = 2 * 3600 + 38 * 60;
export const DECISION_TIME = 2 * 3600 + 42 * 60 + 30;
export const END_TIME = 2 * 3600 + 52 * 60;
export const REPLAY_DATE = "2026-11-27";

export function formatTime(seconds: number): string {
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    Math.floor(seconds) % 60,
  ]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

export function systemClock(elapsedSeconds: number) {
  const total = START_TIME + Math.max(0, Math.floor(elapsedSeconds));
  const days = Math.floor(total / 86400);
  const [year, month, day] = REPLAY_DATE.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  const stamp = [
    date.getUTCFullYear(),
    date.getUTCMonth() + 1,
    date.getUTCDate(),
  ]
    .map((part, index) =>
      index === 0 ? String(part) : String(part).padStart(2, "0"),
    )
    .join("-");
  return { date: stamp, time: formatTime(total % 86400) };
}

const INITIAL_SYSTEM_TIME = 2 * 3600 + 39 * 60 + 55;
let systemOrigin = Date.now() - (INITIAL_SYSTEM_TIME - START_TIME) * 1000;

function resetSystemClock() {
  systemOrigin = Date.now();
}

export function readSystemClock() {
  return systemClock(Math.floor((Date.now() - systemOrigin) / 1000));
}

function systemSeconds() {
  return START_TIME + Math.floor((Date.now() - systemOrigin) / 1000);
}

const recordings = generateAlerts().map((alert) => Object.freeze(alert));
const snapshots = new Map<number, readonly Alert[]>();

// Only this boundary reads the full recording. Each prefix is cached and frozen, so a caller cannot sort or extend the array the other panels are reading.
export function visibleAlerts(simTime: number): readonly Alert[] {
  let count = recordings.findIndex((record) => record.ts > simTime);
  if (count < 0) count = recordings.length;
  let snapshot = snapshots.get(count);
  if (!snapshot) {
    snapshot = Object.freeze(recordings.slice(0, count));
    snapshots.set(count, snapshot);
  }
  return snapshot;
}

export function loopForRack(rackId: string): number | null {
  const match = /^R(\d{2})(?:$|-)/i.exec(rackId);
  if (!match) return null;
  const rack = Number(match[1]);
  return rack >= 1 && rack <= 40 ? Math.ceil(rack / 10) : null;
}

export function alertsForSelection(
  alerts: readonly Alert[],
  selection: string | null,
): readonly Alert[] {
  if (!selection || /^hall/i.test(selection)) return alerts;
  const loop = /^loop[ -]?(\d)$/i.exec(selection);
  if (loop) {
    return alerts.filter(
      (alert) =>
        alert.location === "Loop " + loop[1] ||
        loopForRack(alert.location) === Number(loop[1]),
    );
  }
  return alerts.filter(
    (alert) => alert.deviceId === selection || alert.location === selection,
  );
}

export function rackTemperatures(
  alerts: readonly Alert[],
): Record<string, number> {
  const temperatures: Record<string, number> = {};
  for (const alert of alerts) {
    if (
      alert.temperatureC !== undefined &&
      loopForRack(alert.location) !== null
    ) {
      temperatures[alert.location] = Math.max(
        temperatures[alert.location] ?? 0,
        alert.temperatureC,
      );
    }
  }
  return temperatures;
}

export type EvidenceRef = {
  alertId?: string;
  deviceId: string;
  ts: number;
  note: string;
};
export type InferredClaim = {
  id: string;
  text: string;
  confidence: "low" | "medium" | "high";
  status: "hypothesis" | "confirmed";
  evidence: EvidenceRef[];
  observedGpuCount: number;
  potentialExposure: { racks: number; gpus: number };
  notYetKnown: string[];
};

export function inferredClaim(visible: readonly Alert[]): InferredClaim | null {
  const loopAlerts = alertsForSelection(visible, "Loop 3");
  const stop = loopAlerts.find(
    (a) => a.deviceId === "P3" && a.severity === "critical",
  );
  if (!stop) return null;
  const temperatures = loopAlerts.filter(
    (a) => a.temperatureC !== undefined && a.ts >= stop.ts,
  );
  const first = temperatures[0];
  const second = temperatures.find((a) => a.location !== first?.location);
  if (!first || !second) return null;
  const observed = new Set(temperatures.map((a) => a.deviceId)).size;
  return {
    id: "loop-3-cooling",
    text: "Loop 3 cooling is likely degraded because P3 stopped.",
    confidence: "medium",
    status: "hypothesis",
    evidence: [
      {
        alertId: stop.id,
        deviceId: stop.deviceId,
        ts: stop.ts,
        note: "P3 flow = 0",
      },
      ...[first, second].map((a) => ({
        alertId: a.id,
        deviceId: a.deviceId,
        ts: a.ts,
        note: a.deviceId + " " + a.temperatureC + "°C",
      })),
      {
        deviceId: "Loop 3",
        ts: START_TIME,
        note: "P3 serves Loop 3 / R21–R30.",
      },
    ],
    observedGpuCount: observed,
    potentialExposure: { racks: 10, gpus: 300 },
    notYetKnown: ["P3 may not be the only faulty component."],
  };
}

export type Decision = {
  id: "escalate-loop3" | "notify-p3" | "notify-facilities";
  label: string;
  consequences: string[];
  simulatedActions: string[];
};
export const ESCALATE_DECISION: Decision = {
  id: "escalate-loop3",
  label: "Escalate & protect Loop 3",
  consequences: [
    "Open a cooling incident and protect workloads on R21–R30.",
    "New work waits for placement, and long-running jobs incur checkpoint overhead.",
  ],
  simulatedActions: [
    "Notify facilities to inspect P3.",
    "Pause new workload placement on Loop 3.",
    "Checkpoint jobs running longer than 24 hours.",
  ],
};
export const FACILITIES_DECISION: Decision = {
  id: "notify-facilities",
  label: "Notify Facilities to inspect P3",
  consequences: [
    "Facilities is asked to verify the stopped P3 pump and whether backup cooling is available. Workload placement stays unchanged.",
  ],
  simulatedActions: [
    "Notify Facilities that P3 stopped and flow fell to zero.",
    "Ask Facilities to inspect P3 and check for backup cooling.",
  ],
};
export const NOTIFY_DECISION: Decision = {
  id: "notify-p3",
  label: "Notify the implementation team to handle the P3 pump fault",
  consequences: [
    "The implementation team is asked to inspect and repair the stopped P3 pump. Workload placement stays unchanged.",
  ],
  simulatedActions: [
    "Notify the implementation team that P3 stopped and flow fell to zero.",
    "Request repair of the P3 pump.",
  ],
};
export type Status = "monitoring" | "pending" | "protecting";
export type ExecutedAction = {
  id: string;
  ts: number;
  decisionId: Decision["id"];
  label: string;
  steps: string[];
};
export type TimelineEvent = {
  id: string;
  ts: number;
  label: string;
  detail: string;
  kind: "critical" | "warning" | "decision" | "action" | "info";
  deviceId?: string;
};

export const DAY_SECONDS = 24 * 3600;
const NOMINAL_FLOW_LPM = 100;
const NOMINAL_TEMP_C = 60;

export type TrendPoint = { ts: number; value: number };

function hold(points: TrendPoint[], ts: number, value: number) {
  const last = points[points.length - 1];
  if (last && last.ts === ts) last.value = value;
  else points.push({ ts, value });
}

// Day-scale traces. Flow holds at 100 L/min and temperature at 60°C until a visible reading replaces them.
export function timelineTrends(simTime: number) {
  const end = Math.min(Math.max(0, simTime), DAY_SECONDS);
  const visible = visibleAlerts(end);
  const flow: TrendPoint[] = [{ ts: 0, value: NOMINAL_FLOW_LPM }];
  const stop = visible.find(
    (alert) => alert.deviceId === "P3" && alert.severity === "critical",
  );
  if (stop) hold(flow, stop.ts, 0);
  hold(flow, end, flow[flow.length - 1].value);

  const temperature: TrendPoint[] = [{ ts: 0, value: NOMINAL_TEMP_C }];
  let peak = NOMINAL_TEMP_C;
  for (const alert of visible) {
    if (alert.temperatureC !== undefined && alert.temperatureC > peak) {
      peak = alert.temperatureC;
      hold(temperature, alert.ts, peak);
    }
  }
  hold(temperature, end, peak);

  const alarms: TrendPoint[] = [{ ts: 0, value: 0 }];
  visible.forEach((alert, index) => hold(alarms, alert.ts, index + 1));
  hold(alarms, end, visible.length);
  return { flow, temperature, alarms };
}

export function timelineEvents(
  simTime: number,
  actions: ExecutedAction[],
): TimelineEvent[] {
  const events: TimelineEvent[] = [];
  const visible = visibleAlerts(simTime);
  for (const a of visible) {
    if (a.provenance !== "supplied") continue;
    const isDecision = a.ts === DECISION_TIME;
    events.push({
      id: a.id,
      ts: a.ts,
      label: isDecision
        ? "Decision point"
        : a.deviceId === "P3"
          ? "P3 stopped"
          : a.temperatureC
            ? a.location + " warning"
            : a.deviceId.startsWith("SW")
              ? a.deviceId + " port errors"
              : "Training slowed",
      detail: a.deviceId + " · " + a.message,
      deviceId: a.deviceId,
      kind: isDecision
        ? "decision"
        : a.severity === "critical"
          ? "critical"
          : "warning",
    });
  }
  if (simTime >= END_TIME) {
    events.push({
      id: "end",
      ts: END_TIME,
      label: "Recording end",
      detail: visible.length + " known alerts.",
      kind: "info",
    });
  }
  for (const action of actions) {
    if (action.ts <= simTime)
      events.push({
        id: action.id,
        ts: action.ts,
        label: action.label,
        detail: action.steps.join(" "),
        kind: "action",
      });
  }
  return events.filter((e) => e.ts <= simTime).sort((a, b) => a.ts - b.ts);
}

type State = {
  simTime: number;
  coveredTime: number;
  playing: boolean;
  speed: number;
  status: Status;
  actions: ExecutedAction[];
  live: boolean;
  following: boolean;
  advanceSystemTime(): void;
  replay(): void;
  togglePlayback(): void;
  tick(): void;
  seek(ts: number): void;
  notifyP3(): void;
  notifyFacilities(): void;
  protect(): void;
  setSpeed(speed: number): void;
};

function actionsAt(time: number, actions: ExecutedAction[]) {
  return actions.filter((action) => action.ts <= time);
}

function governingAction(actions: ExecutedAction[]) {
  for (let index = actions.length - 1; index >= 0; index -= 1) {
    const action = actions[index];
    if (
      action.decisionId !== "notify-p3" &&
      action.decisionId !== "notify-facilities"
    )
      return action;
  }
  return undefined;
}

function statusAt(time: number, actions: ExecutedAction[]): Status {
  if (governingAction(actionsAt(time, actions))) return "protecting";
  return time < DECISION_TIME ? "monitoring" : "pending";
}

export function viewAt(time: number, actions: ExecutedAction[]) {
  return { status: statusAt(time, actions) };
}

export const useSimulation = create<State>((set, get) => ({
  simTime: START_TIME,
  coveredTime: START_TIME,
  playing: false,
  speed: 30,
  status: "monitoring",
  actions: [],
  live: true,
  following: true,
  advanceSystemTime() {
    const now = Math.min(Math.max(systemSeconds(), START_TIME), END_TIME);
    set((state) => {
      const reviewing = state.playing || !state.following;
      const simTime = reviewing ? Math.min(state.simTime, now) : now;
      return {
        coveredTime: now,
        simTime,
        live: now < END_TIME,
        following: !state.playing && (state.following || simTime >= now),
        ...viewAt(now, state.actions),
      };
    });
  },
  replay() {
    resetSystemClock();
    set({
      simTime: START_TIME,
      coveredTime: START_TIME,
      playing: false,
      following: true,
      live: true,
      actions: [],
      status: "monitoring",
    });
  },
  togglePlayback() {
    const s = get();
    if (s.playing) return set({ playing: false });
    if (s.simTime < s.coveredTime)
      return set({ playing: true, following: false });
    if (s.coveredTime >= END_TIME) s.replay();
  },
  setSpeed(speed) {
    if (!get().playing) return;
    if (Number.isFinite(speed) && speed > 0 && speed <= 300) set({ speed });
  },
  tick() {
    set((state) => {
      if (!state.playing) return state;
      const now = state.coveredTime;
      let time = Math.min(now, state.simTime + state.speed);
      const nextEvent = recordings.find(
        (a) =>
          a.provenance === "supplied" && a.ts > state.simTime && a.ts < now,
      );
      if (nextEvent) time = Math.min(time, nextEvent.ts);
      const caught = time >= now;
      return { ...state, simTime: time, playing: !caught, following: caught };
    });
  },
  seek(ts) {
    const state = get();
    if (!Number.isFinite(ts) || ts > state.coveredTime || ts < START_TIME)
      return;
    const atLive = ts >= state.coveredTime;
    set({
      simTime: atLive ? state.coveredTime : ts,
      playing: false,
      following: atLive,
    });
  },
  notifyFacilities() {
    const s = get();
    if (s.actions.some((action) => action.decisionId === "notify-facilities"))
      return;
    const actions: ExecutedAction[] = [
      ...s.actions,
      {
        id: "action-notify-facilities-" + s.coveredTime,
        decisionId: "notify-facilities",
        ts: s.coveredTime,
        label: "Facilities notified",
        steps: [...FACILITIES_DECISION.simulatedActions],
      },
    ];
    set({ actions, ...viewAt(s.coveredTime, actions) });
  },
  notifyP3() {
    const s = get();
    if (
      s.status === "monitoring" ||
      s.actions.some((action) => action.decisionId === "notify-p3")
    )
      return;
    const actions: ExecutedAction[] = [
      ...s.actions,
      {
        id: "action-notify-p3-" + s.coveredTime,
        decisionId: "notify-p3",
        ts: s.coveredTime,
        label: "Implementation team notified",
        steps: [...NOTIFY_DECISION.simulatedActions],
      },
    ];
    set({ actions, ...viewAt(s.coveredTime, actions) });
  },
  protect() {
    const s = get();
    if (s.status !== "pending") return;
    set({
      status: "protecting",
      actions: [
        ...s.actions,
        {
          id: "action-protect-" + s.coveredTime,
          decisionId: "escalate-loop3",
          ts: s.coveredTime,
          label: "Protection started",
          steps: [...ESCALATE_DECISION.simulatedActions],
        },
      ],
    });
  },
}));
