import type { GpuReading, HallViewProps } from "./layout";
import {
  CRITICAL_TEMPERATURE,
  loopZ,
  PUMP_X,
  RACK_H,
  racks,
  WARNING_TEMPERATURE,
} from "./layout";

export type LabelTone = "critical" | "warning" | "protected" | "nominal";

export type AssetLabelModel = {
  id: string;
  caption: string;
  detail: string;
  value?: string;
  unit?: string;
  tone: LabelTone;
};

export type SceneCallout = AssetLabelModel & {
  anchor: [number, number, number];
  stem?: boolean;
  selected: boolean;
  compact?: boolean;
};

export type CalloutMark = {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  stem: boolean;
  gap?: number;
};

export type CalloutSpot = { shift: number; lift: number };

const CALLOUT_GAP = 34;

function calloutBox(mark: CalloutMark, shift: number, lift: number) {
  const gap = mark.gap ?? CALLOUT_GAP;
  const bottom = mark.y - gap - lift;
  const left = mark.x + shift - mark.width / 2;
  return { left, right: left + mark.width, top: bottom - mark.height, bottom };
}

function centeredBox(mark: CalloutMark, shift: number, lift: number) {
  const centerX = mark.x + shift;
  const centerY = mark.y - lift;
  return {
    left: centerX - mark.width / 2,
    right: centerX + mark.width / 2,
    top: centerY - mark.height / 2,
    bottom: centerY + mark.height / 2,
  };
}

function calloutsOverlap(
  a: { left: number; right: number; top: number; bottom: number },
  b: { left: number; right: number; top: number; bottom: number },
) {
  return (
    a.left < b.right + 8 &&
    a.right > b.left - 8 &&
    a.top < b.bottom + 6 &&
    a.bottom > b.top - 6
  );
}

function calloutInside(
  rect: { left: number; right: number; top: number; bottom: number },
  bounds?: { width: number; height: number },
) {
  return (
    !bounds ||
    (rect.left >= 4 &&
      rect.right <= bounds.width - 4 &&
      rect.top >= 4 &&
      rect.bottom <= bounds.height - 4)
  );
}

export function separateCallouts(
  marks: CalloutMark[],
  bounds?: { width: number; height: number },
): Map<string, CalloutSpot> {
  const spots = new Map<string, CalloutSpot>();
  const occupied: {
    left: number;
    right: number;
    top: number;
    bottom: number;
  }[] = [];
  const ranked = marks
    .filter((mark) => mark.stem && /^R\d+$/.test(mark.id))
    .sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
  const uniform =
    ranked.every((mark) => mark.width < 96) ||
    ranked.every((mark) => mark.width >= 96);
  const racks = uniform ? ranked : ranked.filter((mark) => mark.width < 96);
  const loose = [
    ...(uniform ? [] : ranked.filter((mark) => mark.width >= 96)),
    ...marks.filter((mark) => mark.stem && !/^R\d+$/.test(mark.id)),
  ];

  const free = marks.filter((item) => !item.stem);

  if (racks.length) {
    const maxHeight = Math.max(...racks.map((mark) => mark.height));
    const first = racks[0];
    const last = racks[racks.length - 1];
    const span = Math.hypot(last.x - first.x, last.y - first.y);
    const tangent =
      span > 1
        ? { x: (last.x - first.x) / span, y: (last.y - first.y) / span }
        : { x: 1, y: 0 };
    const leftNormal = { x: -tangent.y, y: tangent.x };
    const rightNormal = { x: tangent.y, y: -tangent.x };
    let normal = leftNormal.y < rightNormal.y ? leftNormal : rightNormal;
    if (normal.y > -0.2) normal = { x: 0, y: -1 };
    const rise = Math.max(0.35, -normal.y);
    const gap = racks[0].gap ?? CALLOUT_GAP;
    const base = (gap + maxHeight / 2 + 4) / rise;
    const laneSpot = (
      mark: CalloutMark,
      index: number,
      lanes: number,
      pitch: number,
    ) => {
      const dist = base + (index % lanes) * pitch;
      return {
        shift: normal.x * dist,
        lift: -normal.y * dist - gap - maxHeight / 2,
      };
    };
    const topLimit = 16;
    let chosen: { lanes: number; pitch: number } | null = null;
    const laneCap = Math.min(6, racks.length);
    for (let lanes = 1; lanes <= laneCap && !chosen; lanes++) {
      for (let scale = 1; scale <= 3.2; scale += 0.2) {
        const pitch = ((maxHeight + 12) / rise) * scale;
        const rects = racks.map((mark, index) =>
          calloutBox(
            mark,
            laneSpot(mark, index, lanes, pitch).shift,
            laneSpot(mark, index, lanes, pitch).lift,
          ),
        );
        const clear = rects.every(
          (rect, index) =>
            rect.top >= topLimit &&
            calloutInside(rect, bounds) &&
            rects
              .slice(index + 1)
              .every((other) => !calloutsOverlap(rect, other)),
        );
        if (clear) {
          chosen = { lanes, pitch };
          break;
        }
      }
    }
    const lanes = chosen?.lanes ?? Math.min(4, racks.length);
    const pitch = chosen?.pitch ?? (maxHeight + 12) / rise;
    racks.forEach((mark, index) => {
      let dist = base + (index % lanes) * pitch;
      let spot = {
        shift: normal.x * dist,
        lift: -normal.y * dist - gap - maxHeight / 2,
      };
      for (
        let step = 0;
        step < 4 &&
        occupied.some((box) =>
          calloutsOverlap(calloutBox(mark, spot.shift, spot.lift), box),
        );
        step++
      ) {
        dist += 16;
        spot = {
          shift: normal.x * dist,
          lift: -normal.y * dist - gap - maxHeight / 2,
        };
      }
      const rounded = {
        shift: Math.round(spot.shift),
        lift: Math.round(Math.max(0, spot.lift)),
      };
      spots.set(mark.id, rounded);
      occupied.push(calloutBox(mark, rounded.shift, rounded.lift));
    });
  }

  for (const mark of free) {
    const options = [0, 28, 52].flatMap((lift) =>
      [0, 36, -28].map((shift) => ({ shift, lift })),
    );
    const placed =
      options.find((option) => {
        const rect = centeredBox(mark, option.shift, option.lift);
        return (
          calloutInside(rect, bounds) &&
          occupied.every((box) => !calloutsOverlap(rect, box))
        );
      }) ?? options[0];
    spots.set(mark.id, placed);
    occupied.push(centeredBox(mark, placed.shift, placed.lift));
  }

  const featured = loose.filter((mark) => /^R\d+$/.test(mark.id));
  const rest = loose.filter((mark) => !/^R\d+$/.test(mark.id));
  for (const mark of featured) {
    const options = [0, 32, 64, 96, 128].flatMap((lift) =>
      [0, 48, -48].map((shift) => ({ shift, lift })),
    );
    const placed =
      options.find((option) => {
        const rect = calloutBox(mark, option.shift, option.lift);
        return (
          calloutInside(rect, bounds) &&
          occupied.every((box) => !calloutsOverlap(rect, box))
        );
      }) ?? options[0];
    spots.set(mark.id, placed);
    occupied.push(calloutBox(mark, placed.shift, placed.lift));
  }
  for (const mark of rest) {
    const options = [0, 28, 56, 84].flatMap((lift) =>
      [0, -0.35, 0.35, -0.7].map((factor) => ({
        shift: Math.round(mark.width * factor),
        lift,
      })),
    );
    const placed =
      options.find((option) => {
        const rect = calloutBox(mark, option.shift, option.lift);
        return (
          calloutInside(rect, bounds) &&
          occupied.every((box) => !calloutsOverlap(rect, box))
        );
      }) ?? options[0];
    spots.set(mark.id, placed);
    occupied.push(calloutBox(mark, placed.shift, placed.lift));
  }
  return spots;
}

export function pumpLabel(stopped: boolean): AssetLabelModel {
  return stopped
    ? {
        id: "P3",
        caption: "P3 flow",
        detail: "Stopped",
        value: "0",
        unit: "L/min",
        tone: "critical",
      }
    : {
        id: "P3",
        caption: "P3 flow",
        detail: "Running",
        value: "—",
        unit: "L/min",
        tone: "nominal",
      };
}

export function temperatureTone(celsius: number): LabelTone {
  if (celsius >= CRITICAL_TEMPERATURE) return "critical";
  if (celsius >= WARNING_TEMPERATURE) return "warning";
  return "nominal";
}

export function rackLabel(
  id: string,
  deviceId: string,
  celsius: number,
  hotCount = 1,
): AssetLabelModel {
  const tone = temperatureTone(celsius);
  const status =
    tone === "critical"
      ? "Critical"
      : tone === "warning"
        ? "Warning"
        : "Nominal";
  const others = hotCount - 1;
  return {
    id,
    caption: deviceId,
    detail: others > 0 ? `${status} · ${others} more` : status,
    value: String(celsius),
    unit: "°C",
    tone,
  };
}

export function hotGpus(
  rackId: string,
  readings: Record<string, GpuReading> | undefined,
) {
  const prefix = rackId + "-G";
  return Object.entries(readings ?? {})
    .filter(
      ([id, reading]) =>
        id.startsWith(prefix) && reading.celsius >= WARNING_TEMPERATURE,
    )
    .map(([id, reading]) => ({ id, celsius: reading.celsius, ts: reading.ts }))
    .sort(
      (a, b) =>
        b.celsius - a.celsius || a.ts - b.ts || a.id.localeCompare(b.id),
    );
}

export function loopLabel(protecting: boolean): AssetLabelModel {
  return protecting
    ? {
        id: "Loop 3",
        caption: "Loop 3",
        detail: "Protecting",
        tone: "protected",
      }
    : { id: "Loop 3", caption: "Loop 3", detail: "Inferred", tone: "warning" };
}

export function sceneCallouts(
  props: Pick<
    HallViewProps,
    | "pumpStopped"
    | "gpuReadings"
    | "temperatures"
    | "inferred"
    | "protecting"
    | "selection"
  >,
): SceneCallout[] {
  const pump = pumpLabel(props.pumpStopped);
  const rackCallouts = racks.flatMap((rack) => {
    const reading = props.temperatures[rack.id];
    if (reading === undefined || reading < WARNING_TEMPERATURE) return [];
    const hot = hotGpus(rack.id, props.gpuReadings);
    const selected = props.selection === rack.id;
    return [
      {
        ...rackLabel(
          rack.id,
          hot[0]?.id ?? rack.id,
          reading,
          Math.max(hot.length, 1),
        ),
        anchor: [rack.x, RACK_H + 0.08, rack.z] as [number, number, number],
        selected,
      },
    ];
  });
  const compact = rackCallouts.length > 4;
  return [
    ...(props.pumpStopped
      ? [
          {
            ...pump,
            anchor: [PUMP_X, 0.82, loopZ(2) - 0.12] as [number, number, number],
            selected: props.selection === "P3",
          },
        ]
      : []),
    ...rackCallouts.map((item) => ({
      ...item,
      compact: compact && !item.selected,
    })),
    ...(props.inferred
      ? [
          {
            ...loopLabel(props.protecting),
            anchor: [5.94, 2.4, loopZ(2)] as [number, number, number],
            selected: props.selection === "Loop 3",
            stem: false,
          },
        ]
      : []),
  ];
}

export function AssetLabel({
  model,
  stem = true,
  compact = false,
  onSelect,
}: {
  model: AssetLabelModel;
  stem?: boolean;
  compact?: boolean;
  onSelect: (id: string) => void;
}) {
  const reading =
    model.value === undefined
      ? ""
      : [model.value, model.unit].filter(Boolean).join(" ");
  const name = [model.caption, model.detail, reading]
    .filter(Boolean)
    .join(", ");
  const value = model.value !== undefined && (
    <span className="callout-value">
      <b>{model.value}</b>
      <small>{compact ? "°" : model.unit}</small>
    </span>
  );
  return (
    <>
      <button
        type="button"
        data-id={model.id}
        aria-label={name}
        onClick={() => onSelect(model.id)}
      >
        <i />
        {compact ? (
          value
        ) : (
          <span className="callout-body">
            <span className="callout-main">
              <span className="callout-copy">
                <b>{model.caption}</b>
                <small>{model.detail}</small>
              </span>
              {value}
            </span>
          </span>
        )}
      </button>
      {stem ? <span className="leader" /> : null}
    </>
  );
}
