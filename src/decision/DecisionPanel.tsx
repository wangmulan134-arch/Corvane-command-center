import { useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, ReactNode } from "react";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../components/ui/collapsible";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import {
  BellRing,
  BookOpen,
  CalendarClock,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  Database,
  FileCheck2,
  Network,
  Search,
  ShieldCheck,
  Table2,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../components/ui/dialog";
import { Hint } from "../components/ui/tooltip";
import { racks } from "../hall/layout";
import {
  ESCALATE_DECISION,
  FACILITIES_DECISION,
  NOTIFY_DECISION,
  formatTime,
  inferredClaim,
  timelineTrends,
  useSimulation,
  visibleAlerts,
} from "../simulation";
import {
  protectLoopDirective,
  systemRecommendations,
} from "../recommendations";
import type { Alert, ExecutedAction, InferredClaim } from "../simulation";
import "./decision.css";

type PanelProps = {
  onAlerts: () => void;
};
type Choice = "escalate" | "notify";
type DecisionStatus = "pending" | "protecting" | "monitoring";
type PanelTab = "overview" | "alert";
const panelTabs: PanelTab[] = ["overview", "alert"];
const coolingLoopCount = new Set(racks.map((rack) => rack.loop)).size;

function useArrivingIds(ids: readonly string[]) {
  const seeded = useRef(false);
  const seen = useRef(new Set<string>());
  const [arriving, setArriving] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const key = ids.join("\0");
  useEffect(() => {
    const list = key === "" ? [] : key.split("\0");
    if (!seeded.current) {
      for (const id of list) seen.current.add(id);
      seeded.current = true;
      return;
    }
    const next = new Set<string>();
    for (const id of list) {
      if (!seen.current.has(id)) next.add(id);
      seen.current.add(id);
    }
    setArriving((previous) =>
      previous.size === next.size && [...previous].every((id) => next.has(id))
        ? previous
        : next,
    );
  }, [key]);
  return arriving;
}

function shortFact(alert: Alert) {
  if (alert.deviceId === "P3") return "P3 stopped · flow = 0";
  if (alert.temperatureC !== undefined)
    return `${alert.deviceId} reached ${alert.temperatureC}°C`;
  return `${alert.deviceId} · ${alert.message}`;
}

export function ProvenanceBadge({ value }: { value: string }) {
  return <span className="dp-provenance">{value}</span>;
}

function DecisionTabs({
  tab,
  count,
  onTab,
}: {
  tab: PanelTab;
  count: number;
  onTab: (tab: PanelTab) => void;
}) {
  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    const index = panelTabs.indexOf(tab);
    const next =
      event.key === "ArrowRight"
        ? panelTabs[(index + 1) % panelTabs.length]
        : event.key === "ArrowLeft"
          ? panelTabs[(index - 1 + panelTabs.length) % panelTabs.length]
          : event.key === "Home"
            ? panelTabs[0]
            : event.key === "End"
              ? panelTabs[panelTabs.length - 1]
              : null;
    if (!next || next === tab) return;
    event.preventDefault();
    onTab(next);
    document.getElementById(`decision-${next}-tab`)?.focus();
  }
  return (
    <div
      className="dp-tabs"
      role="tablist"
      aria-label="Cooling views"
      onKeyDown={onKey}
    >
      {panelTabs.map((id) => {
        const selected = tab === id;
        return (
          <button
            key={id}
            type="button"
            className="dp-tab"
            id={`decision-${id}-tab`}
            role="tab"
            aria-selected={selected}
            aria-controls={`decision-${id}-view`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onTab(id)}
          >
            {id === "overview" ? "Overview" : "All alerts"}
            {id === "alert" && <span className="dp-count">{count}</span>}
          </button>
        );
      })}
    </div>
  );
}

function PanelHeading({
  icon,
  title,
  end,
}: {
  icon?: ReactNode;
  title: string;
  end?: ReactNode;
}) {
  return (
    <div className="dp-heading">
      {icon && (
        <span aria-hidden="true" className="dp-heading-icon">
          {icon}
        </span>
      )}
      <h3>{title}</h3>
      {end && <span className="dp-heading-end">{end}</span>}
    </div>
  );
}

function pumpStopAlert(alerts: readonly Alert[]) {
  return alerts.find(
    (alert) => alert.deviceId === "P3" && alert.severity === "critical",
  );
}

function temperatureReports(alerts: readonly Alert[], since: number) {
  return alerts.filter(
    (alert) => alert.temperatureC !== undefined && alert.ts >= since,
  );
}

function reportedPeak(alerts: readonly Alert[], since: number) {
  const values = temperatureReports(alerts, since).flatMap((alert) =>
    alert.temperatureC === undefined ? [] : [alert.temperatureC],
  );
  return values.length ? Math.max(...values) : null;
}

// Evidence is the smallest set that supports the recommendation on screen.
// Inspect P3: the pump stop. Check Loop 3 cooling: that stop plus the temperature
// reports at the rack being checked. Protect Loop 3: the stop plus the two
// temperature reports in different locations that make it a loop-level decision.
function decisionEvidence(alerts: readonly Alert[]) {
  const stopped = pumpStopAlert(alerts);
  if (!stopped) return [];
  const reports = temperatureReports(alerts, stopped.ts);
  const first = reports[0];
  if (!first) return [stopped];
  const formed = reports.find((alert) => alert.location !== first.location);
  return formed ? [stopped, first, formed] : [stopped, ...reports];
}

function MonitoringOverview({
  alerts,
  simTime,
}: {
  alerts: readonly Alert[];
  simTime: number;
}) {
  const stopped = pumpStopAlert(alerts);
  if (!stopped && alerts.length === 0) {
    const trends = timelineTrends(simTime);
    const flow = trends.flow[trends.flow.length - 1]?.value ?? 0;
    const temperature =
      trends.temperature[trends.temperature.length - 1]?.value ?? 0;
    return (
      <section
        className="dp-decision state-monitoring"
        aria-labelledby="decision-title"
      >
        <div className="dp-decision-heading">
          <h2 id="decision-title" tabIndex={-1}>
            Loop 3 cooling
          </h2>
          <Badge variant="normal" size="lg" role="status">
            Nominal
          </Badge>
        </div>
        <dl className="dp-cooling-readout">
          <div>
            <dt>Cooling flow</dt>
            <dd>{flow} L/min</dd>
          </div>
          <div>
            <dt>GPU temperature</dt>
            <dd>{temperature}°C</dd>
          </div>
        </dl>
      </section>
    );
  }
  if (stopped) {
    const temperature = reportedPeak(alerts, stopped.ts);
    const time = formatTime(stopped.ts);
    return (
      <section
        className="dp-decision state-monitoring"
        aria-labelledby="decision-title"
      >
        <div className="dp-decision-heading">
          <h2 id="decision-title" tabIndex={-1}>
            Loop 3 cooling
          </h2>
        </div>
        <dl className="dp-cooling-readout">
          <div>
            <dt>Cooling flow</dt>
            <dd className="is-danger">0 L/min</dd>
          </div>
          <div>
            <dt>
              {temperature === null ? "GPU temperature" : "Reported GPU peak"}
            </dt>
            {temperature === null ? (
              <dd className="is-awaiting">Awaiting report</dd>
            ) : (
              <dd className="is-peak">{temperature}°C</dd>
            )}
          </div>
        </dl>
        <p className="dp-cooling-note">
          P3 stopped · <time dateTime={time}>{time}</time>
        </p>
      </section>
    );
  }
  const critical = alerts.filter(
    (alert) => alert.severity === "critical",
  ).length;
  const warnings = alerts.filter(
    (alert) => alert.severity === "warning",
  ).length;
  const tone = critical > 0 ? "critical" : warnings > 0 ? "warning" : "info";
  const label =
    tone === "critical"
      ? "Critical alerts recorded"
      : tone === "warning"
        ? "Warnings recorded"
        : "Alerts recorded";
  return (
    <section
      className="dp-decision state-monitoring"
      aria-labelledby="decision-title"
    >
      <div className="dp-decision-heading dp-monitoring-heading">
        <h2 id="decision-title" tabIndex={-1}>
          Monitoring cooling
        </h2>
        <span
          className="dp-state dp-monitoring-state"
          data-tone={tone}
          role="status"
        >
          <i aria-hidden="true" />
          {label}
        </span>
      </div>
      <dl className="dp-monitoring-stats">
        <div>
          <dt>Critical</dt>
          <dd>{critical}</dd>
        </div>
        <div>
          <dt>Warnings</dt>
          <dd>{warnings}</dd>
        </div>
        <div>
          <dt>Cooling loops</dt>
          <dd>{coolingLoopCount}</dd>
        </div>
      </dl>
    </section>
  );
}

export function DecisionCard({
  status,
  simTime,
  alerts,
  active,
  locked,
  notified,
  choose,
}: {
  status: DecisionStatus;
  simTime: number;
  active: boolean;
  locked?: boolean;
  notified?: boolean;
  alerts: readonly Alert[];
  choose: (choice: Choice) => void;
}) {
  if (pumpStopAlert(alerts))
    return <MonitoringOverview alerts={alerts} simTime={simTime} />;
  if (status === "monitoring" && !active)
    return <MonitoringOverview alerts={alerts} simTime={simTime} />;

  const isProtecting = status === "protecting";
  return (
    <section
      className={`dp-decision state-${status}`}
      aria-labelledby="decision-title"
    >
      <div className="dp-decision-heading">
        <h2 id="decision-title" tabIndex={-1}>
          {isProtecting
            ? "Protecting Loop 3"
            : active
              ? "Protect Loop 3?"
              : "Monitoring cooling"}
        </h2>
        {status === "pending" && (
          <span className="dp-state">
            <i />
            Pending
          </span>
        )}
      </div>
      <p className="dp-decision-description">
        {isProtecting
          ? "New work waits for placement on R21–R30, and long-running jobs are checkpointed."
          : active
            ? "Pause new workloads and notify Facilities to inspect the stopped P3 pump."
            : "Watching pump flow and GPU temperatures for signs of a cooling incident."}
      </p>
      {active && !isProtecting && !locked && (
        <div className="dp-decision-buttons">
          <Button
            className="dp-button dp-button-primary"
            onClick={() => choose("escalate")}
          >
            <ShieldCheck />
            Escalate &amp; protect Loop 3
          </Button>
          {!notified && (
            <Button
              className="dp-button dp-button-secondary"
              onClick={() => choose("notify")}
            >
              <BellRing />
              <span>
                Notify the implementation team to handle the P3 pump fault
              </span>
            </Button>
          )}
        </div>
      )}
      {isProtecting && (
        <div className="dp-footnote">
          <span>
            <CheckCheck size={12} /> Protection started
          </span>
        </div>
      )}
    </section>
  );
}

function RecommendationSpark() {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path
        fill="currentColor"
        d="M8 .8C9.2 4.2 11.8 6.8 15.2 8 11.8 9.2 9.2 11.8 8 15.2 6.8 11.8 4.2 9.2 .8 8 4.2 6.8 6.8 4.2 8 .8Z"
      />
    </svg>
  );
}

function recommendationLayers(alerts: readonly Alert[]) {
  return systemRecommendations(alerts).map((layer) => ({
    id: layer.id,
    time: formatTime(layer.ts),
    title: layer.title,
    body: layer.body,
  }));
}

function protectBrief(facts: InferredClaim) {
  const { gpus, racks } = facts.potentialExposure;
  return `P3 stopped, and two racks reported high GPU temperatures. Loop 3 cooling is likely degraded. Up to ${gpus} GPUs across ${racks} racks could be affected.`;
}

function SystemRecommendation({
  alerts,
  arriving,
  notified,
  canReview,
  claim,
  onNotify,
  onReview,
}: {
  alerts: readonly Alert[];
  arriving: ReadonlySet<string>;
  notified: boolean;
  canReview: boolean;
  claim: InferredClaim | null;
  onNotify: () => void;
  onReview: () => void;
}) {
  const layers = recommendationLayers(alerts);
  if (!layers.length) return null;
  const showNotify = !notified;
  return (
    <div className="dp-recommend-dock">
      <div
        className="dp-recommend-stack"
        role="list"
        aria-label="System recommendations"
      >
        {layers.map((layer, index) => {
          const current = index === layers.length - 1;
          const facts = current && layer.id === "protect-loop-3" ? claim : null;
          const showReview = facts !== null && canReview;
          return (
            <section
              key={layer.id}
              role="listitem"
              className={
                "dp-recommend " +
                (current ? "is-current" : "is-prior") +
                (arriving.has(layer.id) ? " is-arriving" : "")
              }
              style={{ zIndex: index + 1 }}
              aria-current={current ? "true" : undefined}
            >
              <div className="dp-recommend-head">
                <span className="dp-recommend-kicker" hidden={!current}>
                  <RecommendationSpark />
                  System recommendation
                </span>
                <time dateTime={layer.time}>{layer.time}</time>
              </div>
              <h3>{layer.title}</h3>
              <div
                className="dp-recommend-detail"
                aria-hidden={current ? undefined : true}
              >
                <div>
                  {facts ? (
                    <>
                      <p className="dp-recommend-directive">
                        {protectLoopDirective}
                      </p>
                      <p>{protectBrief(facts)}</p>
                    </>
                  ) : (
                    <p>{layer.body}</p>
                  )}
                  {current && (showReview || showNotify) && (
                    <div className="dp-recommend-actions">
                      {showReview && (
                        <Button
                          type="button"
                          className="dp-button dp-button-primary"
                          onClick={onReview}
                        >
                          Review &amp; protect Loop 3
                        </Button>
                      )}
                      {showNotify && (
                        <Button
                          type="button"
                          className="dp-button dp-button-primary"
                          onClick={onNotify}
                        >
                          Notify Facilities
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function PumpStopBrief({
  alerts,
  arriving,
}: {
  alerts: readonly Alert[];
  arriving: ReadonlySet<string>;
}) {
  const stopped = pumpStopAlert(alerts);
  if (!stopped) return null;
  return (
    <section className="dp-section dp-pump-evidence">
      <h3>Evidence</h3>
      <ul>
        {decisionEvidence(alerts).map((alert) => {
          const stamp = formatTime(alert.ts);
          return (
            <li
              key={alert.id}
              className={arriving.has(alert.id) ? "is-arriving" : undefined}
            >
              <time dateTime={stamp}>{stamp}</time>
              <strong>{alert.deviceId}</strong>
              <Badge
                className="dp-severity-chip"
                variant={alert.severity}
                size="sm"
              >
                {alert.severity}
              </Badge>
              <small>{alert.provenance}</small>
              <p>{alert.message}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function FacilitiesDialog({
  open,
  dismiss,
}: {
  open: boolean;
  dismiss: () => void;
}) {
  const returnFocus = useRef<HTMLElement | null>(null);
  const { notifyFacilities } = useSimulation();
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) dismiss();
      }}
    >
      <DialogContent
        className="dp-dialog"
        onOpenAutoFocus={() => {
          returnFocus.current =
            document.activeElement instanceof HTMLElement
              ? document.activeElement
              : null;
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const destination = returnFocus.current?.isConnected
            ? returnFocus.current
            : document.getElementById("decision-title");
          destination?.focus({ preventScroll: true });
        }}
      >
        <DialogHeader>
          <span className="dp-dialog-icon">
            <BellRing />
          </span>
          <DialogTitle>Notify Facilities?</DialogTitle>
          <DialogDescription>
            Ask Facilities to inspect the stopped P3 pump.
          </DialogDescription>
        </DialogHeader>
        <h4 className="dp-subtitle">Simulated actions</h4>
        <ul className="dp-confirm-list">
          {FACILITIES_DECISION.simulatedActions.map((action) => (
            <li key={action}>
              <BellRing size={16} />
              <span>{action}</span>
            </li>
          ))}
        </ul>
        <p className="dp-consequences">
          <strong>Operational effect</strong>{" "}
          {FACILITIES_DECISION.consequences.join(" ")}
        </p>
        <div className="dp-dialog-actions">
          <Button className="dp-button dp-button-secondary" onClick={dismiss}>
            Cancel
          </Button>
          <Button
            className="dp-button dp-button-primary"
            onClick={() => {
              notifyFacilities();
              dismiss();
            }}
          >
            <BellRing />
            Send notification
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function KnownFactsPanel({
  alerts,
  onAlerts,
}: {
  alerts: readonly Alert[];
  onAlerts: () => void;
}) {
  if (alerts.length === 0) return null;
  return (
    <section className="dp-section dp-facts">
      <PanelHeading
        title="Alert Events"
        end={<span className="dp-count">{alerts.length}</span>}
      />
      <div
        className="dp-fact-scroll"
        role="group"
        aria-label="Alert timeline"
        tabIndex={0}
      >
        <ol className="dp-fact-list">
          {alerts.map((alert) => {
            const time = formatTime(alert.ts);
            return (
              <li key={alert.id} className={`dp-fact dp-${alert.severity}`}>
                <div className="dp-fact-meta">
                  <time dateTime={time}>{time}</time>
                  <Badge variant={alert.severity} size="sm">
                    {alert.severity}
                  </Badge>
                </div>
                <p>{shortFact(alert)}</p>
                {alert.location === "Location unconfirmed" && (
                  <small>{alert.location}</small>
                )}
                {alert.provenance === "generated" && (
                  <ProvenanceBadge value={alert.provenance} />
                )}
              </li>
            );
          })}
        </ol>
      </div>
      <Button variant="ghost" className="dp-row-link" onClick={onAlerts}>
        <Database size={13} />
        <span>View more</span>
        <ChevronRight size={14} />
      </Button>
    </section>
  );
}

const alertSeverities = ["All", "Critical", "Warning", "Info"] as const;

function AllAlertsPanel({
  alerts,
  onOpenTable,
}: {
  alerts: readonly Alert[];
  onOpenTable: () => void;
}) {
  const [query, setQuery] = useState("");
  const [severity, setSeverity] =
    useState<(typeof alertSeverities)[number]>("All");
  const term = query.trim().toLowerCase();
  const rows = alerts.filter((alert) => {
    const matchesSeverity =
      severity === "All" || severity.toLowerCase() === alert.severity;
    const haystack = [alert.id, alert.deviceId, alert.location, alert.message]
      .join(" ")
      .toLowerCase();
    return matchesSeverity && haystack.includes(term);
  });
  return (
    <div className="dp-all-alerts">
      <div className="dp-alert-tools">
        <Label className="dp-alert-search">
          <Search size={14} aria-hidden="true" />
          <Input
            aria-label="Search known alerts"
            placeholder="Search assets or alerts…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </Label>
        <Select
          value={severity}
          onValueChange={(value) => {
            if (alertSeverities.some((item) => item === value))
              setSeverity(value as (typeof alertSeverities)[number]);
          }}
        >
          <SelectTrigger aria-label="Severity filter">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {alertSeverities.map((item) => (
              <SelectItem key={item} value={item}>
                {item}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Hint label="Alerts table" side="bottom">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="dp-alert-table"
            aria-label="Alerts table"
            onClick={onOpenTable}
          >
            <Table2 size={15} />
          </Button>
        </Hint>
      </div>
      {rows.length > 0 ? (
        <ol className="dp-alert-list" aria-label="All alerts">
          {rows.map((alert) => {
            const time = formatTime(alert.ts);
            return (
              <li
                key={alert.id}
                className={`dp-alert-row dp-${alert.severity}`}
              >
                <div className="dp-fact-meta">
                  <time dateTime={time}>{time}</time>
                  <Badge variant={alert.severity} size="sm">
                    {alert.severity}
                  </Badge>
                </div>
                <p>
                  <strong>{alert.deviceId}</strong> {alert.message}
                </p>
                <small>
                  {alert.location} · {alert.provenance}
                </small>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="dp-empty">
          {alerts.length === 0
            ? "No alerts recorded at this cutoff."
            : "No matching alerts."}
        </p>
      )}
    </div>
  );
}

export function ExecutedActionsList({
  actions,
}: {
  actions: ExecutedAction[];
}) {
  if (!actions.length) return null;
  return (
    <section className="dp-section dp-executed">
      <PanelHeading icon={<FileCheck2 />} title="Action log" />
      {[...actions].reverse().map((action) => {
        const time = formatTime(action.ts);
        return (
          <Collapsible className="dp-record" key={action.id}>
            <CollapsibleTrigger className="dp-disclosure">
              <span className="dp-disclosure-label">{action.label}</span>
              <time dateTime={time}>{time}</time>
              <ChevronDown
                size={15}
                className="dp-disclosure-chevron"
                aria-hidden="true"
              />
            </CollapsibleTrigger>
            <CollapsibleContent>
              <ul>
                {action.steps.map((step) => (
                  <li key={step}>
                    <Check size={13} aria-hidden="true" />
                    {step}
                  </li>
                ))}
              </ul>
            </CollapsibleContent>
          </Collapsible>
        );
      })}
    </section>
  );
}

export function ActionConfirmDialog({
  choice,
  dismiss,
  claim,
  alerts,
}: {
  choice: Choice | null;
  dismiss: () => void;
  claim: InferredClaim;
  alerts: readonly Alert[];
}) {
  const returnFocus = useRef<HTMLElement | null>(null);
  const { protect, notifyP3 } = useSimulation();
  const isNotify = choice === "notify";
  const decision = isNotify ? NOTIFY_DECISION : ESCALATE_DECISION;
  const icons = [BellRing, Network, CalendarClock];
  const evidence = claim.evidence.flatMap((ref) => {
    const alert = alerts.find((record) => record.id === ref.alertId);
    return alert ? [shortFact(alert)] : [];
  });
  return (
    <Dialog
      open={choice !== null}
      onOpenChange={(next) => {
        if (!next) dismiss();
      }}
    >
      <DialogContent
        className="dp-dialog"
        onOpenAutoFocus={() => {
          returnFocus.current =
            document.activeElement instanceof HTMLElement
              ? document.activeElement
              : null;
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const destination = returnFocus.current?.isConnected
            ? returnFocus.current
            : document.getElementById("decision-title");
          destination?.focus({ preventScroll: true });
        }}
      >
        <DialogHeader>
          <span className="dp-dialog-icon">
            {isNotify ? <BellRing /> : <ShieldCheck />}
          </span>
          <DialogTitle>
            {isNotify
              ? "Notify the implementation team?"
              : "Review & protect Loop 3?"}
          </DialogTitle>
          <DialogDescription>
            {isNotify
              ? "Ask the implementation team to handle the P3 pump fault."
              : "Declare a simulated cooling incident and apply these protections to Loop 3."}
          </DialogDescription>
        </DialogHeader>
        <div className="dp-confirm-evidence">
          <strong>
            <BookOpen size={14} />
            Evidence at decision point
          </strong>
          <p>{evidence.join(" · ")}. P3 serves R21–R30.</p>
          <span>{protectLoopDirective}</span>
        </div>
        <h4 className="dp-subtitle">Simulated actions</h4>
        <ul className="dp-confirm-list">
          {decision.simulatedActions.map((action, index) => {
            const Icon = isNotify ? BellRing : (icons[index] ?? Check);
            return (
              <li key={action}>
                <Icon size={16} />
                <span>{action}</span>
              </li>
            );
          })}
        </ul>
        <p className="dp-consequences">
          <strong>Operational effect</strong> {decision.consequences.join(" ")}
        </p>
        <div className="dp-dialog-actions">
          <Button className="dp-button dp-button-secondary" onClick={dismiss}>
            Cancel
          </Button>
          <Button
            className="dp-button dp-button-primary"
            onClick={() => {
              if (isNotify) notifyP3();
              else protect();
              dismiss();
            }}
          >
            {isNotify ? <BellRing /> : <ShieldCheck />}
            {isNotify ? "Send notification" : "Confirm protection"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function DecisionPanel({ onAlerts }: PanelProps) {
  const { coveredTime, status, actions } = useSimulation();
  const alerts = useMemo(() => visibleAlerts(coveredTime), [coveredTime]);
  const claim = useMemo(() => inferredClaim(alerts), [alerts]);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [facilitiesOpen, setFacilitiesOpen] = useState(false);
  const [tab, setTab] = useState<PanelTab>("overview");
  const facilitiesNotified = actions.some(
    (action) =>
      action.decisionId === "notify-facilities" && action.ts <= coveredTime,
  );
  const arrivingRecommendations = useArrivingIds(
    systemRecommendations(alerts).map((item) => item.id),
  );
  const arrivingEvidence = useArrivingIds(
    decisionEvidence(alerts).map((alert) => alert.id),
  );
  const showDecisionBasis = status !== "protecting" && !!claim;
  // Reset transient UI if the simulation returns to its initial monitoring state.
  const [previousActive, setPreviousActive] = useState(!!claim);
  if (previousActive !== !!claim) {
    setPreviousActive(!!claim);
    setChoice(null);
  }
  return (
    <aside className="decision-panel" aria-label="Decision and evidence">
      <DecisionTabs tab={tab} count={alerts.length} onTab={setTab} />
      <div
        className="dp-tabpanel"
        id="decision-overview-view"
        role="tabpanel"
        aria-labelledby="decision-overview-tab"
        hidden={tab !== "overview"}
      >
        <DecisionCard
          {...{ status, alerts }}
          simTime={coveredTime}
          active={!!claim}
          notified={actions.some(
            (action) =>
              action.decisionId === "notify-p3" && action.ts <= coveredTime,
          )}
          choose={setChoice}
        />
        {pumpStopAlert(alerts) && (
          <SystemRecommendation
            alerts={alerts}
            arriving={arrivingRecommendations}
            notified={facilitiesNotified}
            canReview={status === "pending"}
            claim={showDecisionBasis ? claim : null}
            onNotify={() => setFacilitiesOpen(true)}
            onReview={() => setChoice("escalate")}
          />
        )}
        <div className="dp-scroll" aria-label="Overview">
          <ExecutedActionsList
            actions={actions.filter((action) => action.ts <= coveredTime)}
          />
          {pumpStopAlert(alerts) ? (
            <PumpStopBrief alerts={alerts} arriving={arrivingEvidence} />
          ) : (
            <KnownFactsPanel alerts={alerts} onAlerts={() => setTab("alert")} />
          )}
        </div>
      </div>
      <div
        className="dp-tabpanel"
        id="decision-alert-view"
        role="tabpanel"
        aria-labelledby="decision-alert-tab"
        hidden={tab !== "alert"}
      >
        <AllAlertsPanel alerts={alerts} onOpenTable={onAlerts} />
      </div>
      {claim && (
        <ActionConfirmDialog
          {...{ choice, claim, alerts }}
          dismiss={() => setChoice(null)}
        />
      )}
      <FacilitiesDialog
        open={facilitiesOpen}
        dismiss={() => setFacilitiesOpen(false)}
      />
    </aside>
  );
}

export default DecisionPanel;
