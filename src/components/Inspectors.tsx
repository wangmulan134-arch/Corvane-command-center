import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ListFilter, RefreshCw, Search } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "./ui/dialog";
import { Badge } from "./ui/badge";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Hint } from "./ui/tooltip";
import {
  formatTime,
  useSimulation,
  visibleAlerts,
  type Alert,
} from "../simulation";
type ModalProps = { open: boolean; onClose: () => void };
const severityLevels = ["all", "critical", "warning", "info"] as const;
type SeverityLevel = (typeof severityLevels)[number];
type ColumnFilterKey = "asset" | "location" | "severity";
const severityOrder = ["critical", "warning", "info"] as const;
const deviceTypeOrder = ["Pump", "GPU", "Fan", "Switch"] as const;

function deviceType(deviceId: string) {
  if (/^P\d+$/.test(deviceId)) return "Pump";
  if (/^R\d+-G\d+$/.test(deviceId)) return "GPU";
  if (/^R\d+-F\d+$/.test(deviceId)) return "Fan";
  if (/^SW-/.test(deviceId)) return "Switch";
  return deviceId;
}

function locationRank(location: string) {
  if (location === "Loop 3") return 0;
  const rack = /^R(\d+)$/.exec(location);
  if (rack) return Number(rack[1]);
  if (location === "Location unconfirmed") return 1000;
  return 2000;
}

function toggleMember(current: ReadonlySet<string>, value: string) {
  const next = new Set(current);
  if (next.has(value)) next.delete(value);
  else next.add(value);
  return next;
}

function ColumnFilter({
  label,
  open,
  options,
  selected,
  onOpen,
  onChange,
}: {
  label: string;
  open: boolean;
  options: { value: string; label: string; count: number }[];
  selected: ReadonlySet<string>;
  onOpen: (open: boolean) => void;
  onChange: (next: ReadonlySet<string>) => void;
}) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const onOpenRef = useRef(onOpen);
  const [term, setTerm] = useState("");
  const [place, setPlace] = useState({ top: 0, left: 0 });
  const [sheet, setSheet] = useState<HTMLElement | null>(null);
  useEffect(() => {
    onOpenRef.current = onOpen;
  });
  useEffect(() => {
    if (!open) return;
    const button = buttonRef.current;
    const host = button?.closest(".inspector-sheet");
    if (!(host instanceof HTMLElement) || !button) return;
    const position = () => {
      const hostBox = host.getBoundingClientRect();
      const box = button.getBoundingClientRect();
      const width = 240;
      setPlace({
        top: box.bottom - hostBox.top + 6,
        left: Math.max(
          12,
          Math.min(box.left - hostBox.left, hostBox.width - width - 12),
        ),
      });
    };
    position();
    setSheet(host);
    setTerm("");
    const scroller = host.querySelector(".table-scroll");
    scroller?.addEventListener("scroll", position);
    window.addEventListener("resize", position);
    const onPointer = (event: PointerEvent) => {
      const target = event.target;
      if (
        !(target instanceof Node) ||
        menuRef.current?.contains(target) ||
        button.contains(target)
      )
        return;
      onOpenRef.current(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => {
      scroller?.removeEventListener("scroll", position);
      window.removeEventListener("resize", position);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);
  const shown = options.filter((option) =>
    option.label.toLowerCase().includes(term.trim().toLowerCase()),
  );
  return (
    <div className="column-filter">
      <button
        ref={buttonRef}
        type="button"
        className="column-filter-button"
        data-active={selected.size > 0}
        aria-expanded={open}
        aria-label={`Filter ${label}`}
        onClick={() => onOpen(!open)}
      >
        <ListFilter size={12} />
      </button>
      {open &&
        sheet &&
        createPortal(
          <div
            ref={menuRef}
            className="column-filter-menu"
            role="dialog"
            aria-label={`${label} filter`}
            style={place}
          >
            {options.length > 6 && (
              <Label className="column-filter-search">
                <Search size={13} aria-hidden="true" />
                <Input
                  aria-label={`Search ${label} values`}
                  placeholder={`Search ${label.toLowerCase()}…`}
                  value={term}
                  onChange={(event) => setTerm(event.target.value)}
                />
              </Label>
            )}
            <div className="column-filter-list">
              {shown.map((option) => (
                <label key={option.value}>
                  <input
                    type="checkbox"
                    checked={selected.has(option.value)}
                    onChange={() =>
                      onChange(toggleMember(selected, option.value))
                    }
                  />
                  <span>{option.label}</span>
                  <b>{option.count}</b>
                </label>
              ))}
              {shown.length === 0 && <p>No matches</p>}
            </div>
            {selected.size > 0 && (
              <button type="button" onClick={() => onChange(new Set())}>
                Clear
              </button>
            )}
          </div>,
          sheet,
        )}
    </div>
  );
}

export function AlertsTableSheet({
  open,
  onClose,
  alerts,
  time,
}: { alerts: readonly Alert[]; time: number } & ModalProps) {
  const [query, setQuery] = useState("");
  const [severity, setSeverity] = useState<SeverityLevel>("all");
  const [types, setTypes] = useState<ReadonlySet<string>>(() => new Set());
  const [locations, setLocations] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [severities, setSeverities] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [openColumn, setOpenColumn] = useState<ColumnFilterKey | null>(null);
  const [spinning, setSpinning] = useState(false);
  const [loaded, setLoaded] = useState<readonly Alert[] | null>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  const spinTimer = useRef<number | undefined>(undefined);
  const source = loaded ?? alerts;
  useEffect(() => {
    setLoaded(null);
  }, [alerts]);
  useEffect(
    () => () => {
      window.clearTimeout(spinTimer.current);
    },
    [],
  );
  const refresh = () => {
    setOpenColumn(null);
    const cutoff = Math.max(time, useSimulation.getState().coveredTime);
    setLoaded(visibleAlerts(cutoff));
    setSpinning(true);
    window.clearTimeout(spinTimer.current);
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    spinTimer.current = window.setTimeout(
      () => setSpinning(false),
      reduce ? 0 : 600,
    );
  };
  const term = query.trim().toLowerCase();
  const searched = source.filter((record) =>
    [record.deviceId, record.location, record.message, record.id]
      .join(" ")
      .toLowerCase()
      .includes(term),
  );
  const passesColumns = (record: Alert, skip?: ColumnFilterKey) => {
    if (
      skip !== "asset" &&
      types.size > 0 &&
      !types.has(deviceType(record.deviceId))
    )
      return false;
    if (
      skip !== "location" &&
      locations.size > 0 &&
      !locations.has(record.location)
    )
      return false;
    if (
      skip !== "severity" &&
      severities.size > 0 &&
      !severities.has(record.severity)
    )
      return false;
    return true;
  };
  const counted = searched.filter((record) => passesColumns(record));
  const counts: Record<SeverityLevel, number> = {
    all: counted.length,
    critical: counted.filter((record) => record.severity === "critical").length,
    warning: counted.filter((record) => record.severity === "warning").length,
    info: counted.filter((record) => record.severity === "info").length,
  };
  const rows =
    severity === "all"
      ? counted
      : counted.filter((record) => record.severity === severity);
  const optionCounts = (
    key: ColumnFilterKey,
    value: (record: Alert) => string,
    order: readonly string[],
  ) => {
    const tally = new Map<string, number>();
    for (const record of searched) {
      if (
        !passesColumns(record, key) ||
        (severity !== "all" && record.severity !== severity)
      )
        continue;
      const name = value(record);
      tally.set(name, (tally.get(name) ?? 0) + 1);
    }
    const selected =
      key === "asset" ? types : key === "location" ? locations : severities;
    const present = [...new Set([...tally.keys(), ...selected])];
    const names =
      order.length > 0
        ? [
            ...order,
            ...present
              .filter((name) => !order.includes(name))
              .sort((a, b) => a.localeCompare(b)),
          ]
        : present.sort((a, b) =>
            key === "location"
              ? locationRank(a) - locationRank(b) || a.localeCompare(b)
              : a.localeCompare(b),
          );
    return names.map((name) => ({
      value: name,
      label: key === "severity" ? name[0].toUpperCase() + name.slice(1) : name,
      count: tally.get(name) ?? 0,
    }));
  };
  const filters: Record<
    ColumnFilterKey,
    {
      label: string;
      selected: ReadonlySet<string>;
      onChange: (next: ReadonlySet<string>) => void;
      options: { value: string; label: string; count: number }[];
    }
  > = {
    asset: {
      label: "Device type",
      selected: types,
      onChange: setTypes,
      options: optionCounts(
        "asset",
        (record) => deviceType(record.deviceId),
        deviceTypeOrder,
      ),
    },
    location: {
      label: "Location",
      selected: locations,
      onChange: setLocations,
      options: optionCounts("location", (record) => record.location, []),
    },
    severity: {
      label: "Severity",
      selected: severities,
      onChange: setSeverities,
      options: optionCounts(
        "severity",
        (record) => record.severity,
        severityOrder,
      ),
    },
  };
  const head = (label: string, key?: ColumnFilterKey) => (
    <th key={label}>
      {key ? (
        <span className="column-head">
          {label}
          <ColumnFilter
            {...filters[key]}
            open={openColumn === key}
            onOpen={(next) => setOpenColumn(next ? key : null)}
          />
        </span>
      ) : (
        label
      )}
    </th>
  );
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <DialogContent
        className="inspector-sheet"
        onEscapeKeyDown={(event) => {
          if (!openColumn) return;
          event.preventDefault();
          setOpenColumn(null);
        }}
      >
        <DialogHeader>
          <DialogTitle>Alerts table</DialogTitle>
        </DialogHeader>
        <div className="table-filters">
          <Label className="table-search">
            <Search size={14} aria-hidden="true" />
            <Input
              aria-label="Search known alerts"
              placeholder="Search assets or alerts…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </Label>
          <div
            className="severity-picks"
            role="group"
            aria-label="Filter alerts by severity"
          >
            {severityLevels.map((level) => (
              <button
                key={level}
                type="button"
                data-level={level}
                aria-pressed={severity === level}
                onClick={() => setSeverity(level)}
              >
                <span>{level === "all" ? "All" : level}</span>
                <b>{counts[level]}</b>
              </button>
            ))}
          </div>
          <Hint label="Refresh" side="bottom">
            <button
              type="button"
              className="table-refresh"
              aria-label="Refresh alerts"
              aria-busy={spinning}
              onClick={refresh}
            >
              <RefreshCw
                size={14}
                className={spinning ? "is-spinning" : undefined}
              />
            </button>
          </Hint>
        </div>
        <div className="table-scroll" ref={tableRef}>
          <table>
            <thead>
              <tr>
                {head("Time")}
                {head("Asset", "asset")}
                {head("Location", "location")}
                {head("Severity", "severity")}
                {head("Alert")}
                {head("Source")}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>{formatTime(r.ts)}</td>
                  <td>{r.deviceId}</td>
                  <td>{r.location}</td>
                  <td>
                    <Badge variant={r.severity} size="sm">
                      {r.severity}
                    </Badge>
                  </td>
                  <td>{r.message}</td>
                  <td>{r.provenance}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && (
            <p className="empty-note">No matching alerts at this cutoff.</p>
          )}
        </div>
        <div className="sheet-foot">
          {rows.length} visible {rows.length === 1 ? "record" : "records"}
        </div>
      </DialogContent>
    </Dialog>
  );
}
