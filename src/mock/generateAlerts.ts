import {
  CRITICAL_TEMPERATURE,
  WARNING_TEMPERATURE,
} from "../hall/layout";

export type Provenance = "supplied" | "generated" | "inferred" | "assumption";

export type Alert = {
  id: string;
  ts: number;
  deviceId: string;
  location: string;
  severity: "info" | "warning" | "critical";
  message: string;
  provenance: "supplied" | "generated";
  temperatureC?: number;
};

const at = (minute: number, second = 0) => (2 * 60 + minute) * 60 + second;

// Transcribed from the exercise. Temperature is an index into the supplied text.
const supplied: Alert[] = [
  {
    id: "ALT-001",
    ts: at(40),
    deviceId: "P3",
    location: "Loop 3",
    severity: "critical",
    message: "Pump stopped; flow fell to zero.",
    provenance: "supplied",
  },
  {
    id: "ALT-002",
    ts: at(42, 10),
    deviceId: "R21-G01",
    location: "R21",
    severity: "warning",
    message: "GPU temperature reached 86°C.",
    temperatureC: 86,
    provenance: "supplied",
  },
  {
    id: "ALT-003",
    ts: at(42, 30),
    deviceId: "R22-G01",
    location: "R22",
    severity: "warning",
    message: "GPU temperature reached 87°C.",
    temperatureC: 87,
    provenance: "supplied",
  },
  {
    id: "ALT-004",
    ts: at(43),
    deviceId: "R21-G01",
    location: "R21",
    severity: "warning",
    message: "Training workload slowed due to heat.",
    provenance: "supplied",
  },
  {
    id: "ALT-005",
    ts: at(44),
    deviceId: "SW-A",
    location: "Location unconfirmed",
    severity: "warning",
    message: "Network port errors increased.",
    provenance: "supplied",
  },
  {
    id: "ALT-006",
    ts: at(44, 15),
    deviceId: "SW-B",
    location: "Location unconfirmed",
    severity: "warning",
    message: "Network port errors increased.",
    provenance: "supplied",
  },
];

function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

type GeneratedFields = Pick<
  Alert,
  "deviceId" | "location" | "message" | "temperatureC"
>;

function severityForTemperature(celsius: number): Alert["severity"] {
  if (celsius >= CRITICAL_TEMPERATURE) return "critical";
  if (celsius >= WARNING_TEMPERATURE) return "warning";
  return "info";
}

export function generateAlerts(seed = 4230): Alert[] {
  const random = seededRandom(seed);
  const fields: GeneratedFields[] = [];
  const knownTemperatures = new Set(
    supplied
      .filter((row) => row.temperatureC !== undefined)
      .map((row) => row.deviceId),
  );
  for (let rack = 21; rack <= 30; rack++) {
    const location = "R" + rack;
    for (let gpu = 1; gpu <= 30; gpu++) {
      const deviceId = location + "-G" + String(gpu).padStart(2, "0");
      if (knownTemperatures.has(deviceId)) continue;
      const temperatureC = 85 + Math.floor(random() * 9);
      fields.push({
        deviceId,
        location,
        temperatureC,
        message: "GPU temperature reached " + temperatureC + "°C.",
      });
    }
  }
  // 298 additional GPUs and 36 fan/workload records complete the 340-alert trace.
  for (let index = 0; index < 36; index++) {
    const location = "R" + (21 + (index % 10));
    const fan = index < 20;
    const deviceId = fan
      ? location + "-F0" + (1 + Math.floor(index / 10))
      : location +
        "-G" +
        String(1 + Math.floor(random() * 30)).padStart(2, "0");
    fields.push({
      deviceId,
      location,
      message: fan
        ? "Rack fan reached full speed."
        : "Training workload slowed due to heat.",
    });
  }
  for (let i = fields.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [fields[i], fields[j]] = [fields[j], fields[i]];
  }
  const first = at(44, 31);
  const last = at(52);
  return [
    ...supplied.map((record) => ({ ...record })),
    ...fields.map(
      (record, index): Alert => ({
        ...record,
        id: "ALT-" + String(supplied.length + index + 1).padStart(3, "0"),
        ts: first + Math.floor((index * (last - first)) / (fields.length - 1)),
        severity:
          record.temperatureC === undefined
            ? "warning"
            : severityForTemperature(record.temperatureC),
        provenance: "generated",
      }),
    ),
  ];
}
