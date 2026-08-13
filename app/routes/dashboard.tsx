import { useEffect, useRef, useState } from "react";
import { ArrowsOutIcon } from "@phosphor-icons/react/dist/ssr/ArrowsOut";
import { ClipboardTextIcon } from "@phosphor-icons/react/dist/ssr/ClipboardText";
import { CubeIcon } from "@phosphor-icons/react/dist/ssr/Cube";
import { FunnelIcon } from "@phosphor-icons/react/dist/ssr/Funnel";
import { GitBranchIcon } from "@phosphor-icons/react/dist/ssr/GitBranch";
import { LockIcon } from "@phosphor-icons/react/dist/ssr/Lock";
import { MinusIcon } from "@phosphor-icons/react/dist/ssr/Minus";
import { PlusIcon } from "@phosphor-icons/react/dist/ssr/Plus";
import { PulseIcon } from "@phosphor-icons/react/dist/ssr/Pulse";
import { StackIcon } from "@phosphor-icons/react/dist/ssr/Stack";
import { UsersThreeIcon } from "@phosphor-icons/react/dist/ssr/UsersThree";
import { WarningIcon } from "@phosphor-icons/react/dist/ssr/Warning";
import { XIcon } from "@phosphor-icons/react/dist/ssr/X";
import {
  Link,
  data,
  isRouteErrorResponse,
  useNavigation,
  useNavigate,
  useLoaderData,
  useRevalidator,
  useRouteError,
  type ClientLoaderFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from "react-router";
import { ImpactGraph } from "../components/ImpactPath";
import { RecoveryCandidates } from "../components/RecoveryCandidates";
import { WorkflowInspector, WorkflowView } from "../components/WorkflowViews";
import { OpsGraphError, getDashboardData } from "../lib/ops.server";
import type { GraphStep, GraphUpdatedEvent } from "../lib/types";
import styles from "./dashboard.module.scss";

export const meta: MetaFunction = () => [
  { title: "OpsGraph — Operational Impact Explorer" },
  {
    name: "description",
    content: "Trace operational incidents from factory components to affected customers.",
  },
];

const validId = /^[A-Z0-9_-]{1,64}$/i;
const dashboardViews = ["incident", "workflow-map", "workflow-execution"] as const;
const allWorkflowsId = "all";
type DashboardView = (typeof dashboardViews)[number];

function jsonError(message: string, status: number) {
  return new Response(JSON.stringify({ message }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const hasIncident = url.searchParams.has("incident");
  const hasComponent = url.searchParams.has("component");
  const view = url.searchParams.get("view") ?? "incident";
  const workflowId = url.searchParams.get("workflow");

  if (hasIncident && hasComponent) {
    throw jsonError("Choose either an incident or a component, not both", 400);
  }
  if (!dashboardViews.includes(view as DashboardView)) throw jsonError(`Invalid view ${view}`, 400);
  if (workflowId && !validId.test(workflowId)) throw jsonError("Invalid workflow ID", 400);

  const key = hasComponent ? "component" : "incident";
  const id = url.searchParams.get(key) ?? "INC-1042";
  if (!validId.test(id)) throw jsonError(`Invalid ${key} ID`, 400);

  try {
    const result = await getDashboardData(
      key === "component" ? { componentId: id } : { incidentId: id },
    );
    const allWorkflows = view !== "incident" && workflowId === allWorkflowsId;
    const selectedWorkflow = view === "incident"
      ? null
      : allWorkflows
        ? result.workflows[0]
        : workflowId
        ? result.workflows.find((workflow) => workflow.id === workflowId)
        : result.workflows[0];
    if (view !== "incident" && workflowId && !allWorkflows && !selectedWorkflow) {
      throw jsonError(`Workflow ${workflowId} is not affected by this selection`, 404);
    }
    if (allWorkflows && result.workflows.length < 2) {
      throw jsonError("Multiple affected workflows are not available for this selection", 404);
    }
    return data({
      ...result,
      ui: { view: view as DashboardView, workflowId: selectedWorkflow?.id ?? null, allWorkflows },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof OpsGraphError) throw jsonError(error.message, error.status);
    throw error;
  }
}

export async function clientLoader({ serverLoader }: ClientLoaderFunctionArgs) {
  return serverLoader<typeof loader>();
}

clientLoader.hydrate = true as const;

function formatTime(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(value));
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

function useLiveGraph() {
  const revalidator = useRevalidator();
  const revalidate = useRef(revalidator.revalidate);
  const [status, setStatus] = useState<"connecting" | "live" | "reconnecting">("connecting");
  const [lastSequence, setLastSequence] = useState<number | null>(null);
  revalidate.current = revalidator.revalidate;

  useEffect(() => {
    const source = new EventSource("/events");
    source.onopen = () => {
      setStatus("live");
      revalidate.current();
    };
    source.addEventListener("graph-updated", (rawEvent) => {
      const event = JSON.parse((rawEvent as MessageEvent).data) as GraphUpdatedEvent;
      setLastSequence(event.sequence);
      revalidate.current();
    });
    source.onerror = () => setStatus("reconnecting");
    return () => source.close();
  }, []);

  return { status, lastSequence, loading: revalidator.state !== "idle" };
}

function SelectedTypeIcon({ type }: { type: GraphStep["type"] }) {
  const props = { size: 26, weight: "duotone" as const };
  if (type === "robot") return <img src="/assets/robot-arm-icon.png" alt="" />;
  if (type === "task") return <ClipboardTextIcon {...props} />;
  if (type === "workflow") return <GitBranchIcon {...props} />;
  if (type === "order") return <CubeIcon {...props} />;
  if (type === "customer") return <UsersThreeIcon {...props} />;
  if (type === "incident") return <WarningIcon {...props} />;
  return <CubeIcon {...props} />;
}

function LoadingScreen() {
  return (
    <div className={styles.loadingPage} aria-busy="true">
      <div className={styles.loadingContent} role="status" aria-live="polite">
        <span className={styles.loadingBrand}>
          <img src="/assets/opsgraph-mark.png" alt="" />
          <strong>OpsGraph</strong>
        </span>
        <PulseIcon className={styles.loadingPulse} size={34} aria-hidden="true" />
        <h1>Mapping operational impact</h1>
        <p>Fetching live graph data…</p>
      </div>
    </div>
  );
}

export function HydrateFallback() {
  return <LoadingScreen />;
}

export default function Dashboard() {
  const dashboard = useLoaderData<typeof loader>();
  const navigate = useNavigate();
  const navigation = useNavigation();
  const live = useLiveGraph();
  const selectedIncident = dashboard.selection.incident;
  const component = dashboard.selection.component;
  const view = dashboard.ui.view;
  const selectedWorkflow = dashboard.workflows.find((workflow) => workflow.id === dashboard.ui.workflowId) ?? null;
  const graphPanel = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [incidentControls, setIncidentControls] = useState({ severity: "", status: "", robotName: "", sort: "severity" });
  const [simulationControls, setSimulationControls] = useState({ type: "", status: "", robotName: "", sort: "robotName" });
  const [selected, setSelected] = useState<GraphStep | null>({
    id: component.id,
    type: "component",
    label: component.name,
  });
  const [workflowFocus, setWorkflowFocus] = useState<{ workflowId: string; taskId: string | null } | null>(null);
  const [workflowInspectorOpen, setWorkflowInspectorOpen] = useState(true);

  useEffect(() => {
    setSelected({ id: component.id, type: "component", label: component.name });
  }, [component.id, component.name]);

  useEffect(() => {
    setWorkflowFocus(selectedWorkflow ? {
      workflowId: selectedWorkflow.id,
      taskId: view === "workflow-execution"
        ? selectedWorkflow.tasks.find((task) => task.state === "blocked" || task.state === "simulated-risk")?.id
          ?? selectedWorkflow.tasks[0]?.id
          ?? null
        : null,
    } : null);
    setWorkflowInspectorOpen(true);
  }, [view, selectedWorkflow?.id, dashboard.ui.allWorkflows]);

  useEffect(() => {
    const closePopovers = (event: PointerEvent) => {
      document.querySelectorAll<HTMLDetailsElement>("[data-scenario-popover][open]").forEach((popover) => {
        if (!popover.contains(event.target as Node | null)) popover.open = false;
      });
    };
    document.addEventListener("pointerdown", closePopovers);
    return () => document.removeEventListener("pointerdown", closePopovers);
  }, []);

  const filteredIncidents = dashboard.incidents
    .filter(
      (incident) =>
        (!incidentControls.severity || incident.severity === incidentControls.severity) &&
        (!incidentControls.status || incident.status === incidentControls.status) &&
        (!incidentControls.robotName || incident.robotName === incidentControls.robotName),
    )
    .sort((a, b) => {
      if (incidentControls.sort === "severity") {
        const severity = ["critical", "high", "medium", "low"];
        return severity.indexOf(a.severity) - severity.indexOf(b.severity);
      }
      if (incidentControls.sort === "observedAt") return b.observedAt.localeCompare(a.observedAt);
      const key = incidentControls.sort as "title" | "id" | "robotName" | "status";
      return a[key].localeCompare(b[key], undefined, { numeric: true, sensitivity: "base" });
    });

  const filteredComponents = dashboard.components
    .filter(
      (option) =>
        (!simulationControls.type || option.type === simulationControls.type) &&
        (!simulationControls.status || option.status === simulationControls.status) &&
        (!simulationControls.robotName || option.robotName === simulationControls.robotName),
    )
    .sort((a, b) => {
      const key = simulationControls.sort as "name" | "id" | "robotName" | "status" | "type";
      return a[key].localeCompare(b[key], undefined, { numeric: true, sensitivity: "base" });
    });

  const selectionKey = selectedIncident ? "incident" : "component";
  const selectionId = selectedIncident?.id ?? component.id;
  const dashboardHref = (
    nextView: DashboardView,
    nextWorkflowId?: string,
    nextSelection: { key: "incident" | "component"; id: string } = { key: selectionKey, id: selectionId },
  ) => {
    const params = new URLSearchParams({ [nextSelection.key]: nextSelection.id, view: nextView });
    if (nextView !== "incident" && nextWorkflowId) params.set("workflow", nextWorkflowId);
    return `/?${params}`;
  };
  const scenarioHref = (key: "incident" | "component", id: string) => dashboardHref(view, undefined, { key, id });
  const inspectedWorkflow = dashboard.workflows.find((workflow) => workflow.id === workflowFocus?.workflowId) ?? selectedWorkflow;
  const selectedWorkflowTask = inspectedWorkflow?.tasks.find((task) => task.id === workflowFocus?.taskId) ?? null;
  const visibleWorkflows = dashboard.ui.allWorkflows
    ? dashboard.workflows
    : selectedWorkflow
      ? [selectedWorkflow]
      : [];

  return (
    <>
      <div className={styles.shell}>
      <header className={styles.topbar}>
        <Link className={styles.brand} to="/" aria-label="OpsGraph home">
          <img src="/assets/opsgraph-mark.png" alt="" />
          <strong>OpsGraph</strong>
        </Link>

        <div className={styles.statusArea} aria-live="polite">
          <span className={`${styles.liveStatus} ${styles[live.status]}`}>
            <i />
            <span><strong>{live.status === "live" ? "Live" : live.status}</strong><small>Connected</small></span>
          </span>
          <span className={styles.updatedAt}>
            <strong>{live.loading ? "Updating…" : `Updated ${formatTime(dashboard.generatedAt)}`}</strong>
            <small>{formatDate(dashboard.generatedAt)}{live.lastSequence ? ` · #${live.lastSequence}` : ""}</small>
          </span>
          <PulseIcon className={styles.pulseIcon} size={22} />
        </div>
      </header>

      <main className={styles.workspace}>
        <aside className={styles.scenarioRail} aria-label="Graph scenarios">
          <section className={styles.scenarioGroup}>
            <div className={styles.scenarioHeading}>
              <span><WarningIcon size={15} weight="fill" /> Incidents</span>
              <small>{filteredIncidents.length}</small>
            </div>
            <details className={styles.scenarioPopover} data-scenario-popover>
              <summary aria-label="Filter and sort incidents"><FunnelIcon size={15} aria-hidden="true" /></summary>
              <div className={styles.popoverPanel}>
                <select
                  aria-label="Filter incidents by severity"
                  value={incidentControls.severity}
                  onChange={(event) => setIncidentControls({ ...incidentControls, severity: event.target.value })}
                >
                  <option value="">All severities</option>
                  {(["critical", "high", "medium", "low"] as const).map((severity) => (
                    <option value={severity} key={severity}>{severity}</option>
                  ))}
                </select>
                <select
                  aria-label="Filter incidents by status"
                  value={incidentControls.status}
                  onChange={(event) => setIncidentControls({ ...incidentControls, status: event.target.value })}
                >
                  <option value="">All statuses</option>
                  {[...new Set(dashboard.incidents.map((incident) => incident.status))].map((status) => (
                    <option value={status} key={status}>{status}</option>
                  ))}
                </select>
                <select
                  aria-label="Filter incidents by robot"
                  value={incidentControls.robotName}
                  onChange={(event) => setIncidentControls({ ...incidentControls, robotName: event.target.value })}
                >
                  <option value="">All robots</option>
                  {[...new Set(dashboard.incidents.map((incident) => incident.robotName))].map((robotName) => (
                    <option value={robotName} key={robotName}>{robotName}</option>
                  ))}
                </select>
                <select
                  aria-label="Sort incidents"
                  value={incidentControls.sort}
                  onChange={(event) => setIncidentControls({ ...incidentControls, sort: event.target.value })}
                >
                  <option value="severity">Sort: severity</option>
                  <option value="observedAt">Sort: newest</option>
                  <option value="title">Sort: title</option>
                  <option value="id">Sort: ID</option>
                  <option value="robotName">Sort: robot</option>
                  <option value="status">Sort: status</option>
                </select>
              </div>
            </details>
            <nav className={styles.scenarioList} aria-label="Incidents">
              {filteredIncidents.map((incident) => {
                const active = selectedIncident?.id === incident.id;
                return (
                  <Link
                    className={`${styles.scenarioCard} ${active ? styles.activeScenario : ""}`}
                    to={scenarioHref("incident", incident.id)}
                    aria-current={active ? "page" : undefined}
                    key={incident.id}
                  >
                    <span className={styles.scenarioMeta}>
                      <b>{incident.id}</b>
                      <i data-severity={incident.severity}>{incident.severity}</i>
                    </span>
                    <strong>{incident.title}</strong>
                    <small>{incident.robotName} · {incident.status}</small>
                  </Link>
                );
              })}
              {filteredIncidents.length === 0 ? <p className={styles.emptyScenarios}>No matching incidents.</p> : null}
            </nav>
          </section>

          <section className={styles.scenarioGroup}>
            <details className={styles.simulationDisclosure}>
              <summary className={`${styles.scenarioHeading} ${styles.simulationSummary}`}>
                <span><CubeIcon size={16} weight="duotone" /> Simulations</span>
                <small>{filteredComponents.length}</small>
              </summary>
              <p className={styles.scenarioHint}>Choose a component failure</p>
              <nav className={styles.scenarioList} aria-label="Simulated component failures">
                {filteredComponents.map((option) => {
                  const active = !selectedIncident && component.id === option.id;
                  return (
                    <Link
                      className={`${styles.scenarioCard} ${styles.simulationCard} ${active ? styles.activeScenario : ""}`}
                      to={scenarioHref("component", option.id)}
                      aria-current={active ? "page" : undefined}
                      key={option.id}
                    >
                      <span className={styles.scenarioMeta}>
                        <b>{option.id}</b>
                        <i>Scenario</i>
                      </span>
                      <strong>{option.name}</strong>
                      <small>{option.robotName} · {option.status}</small>
                    </Link>
                  );
                })}
                {filteredComponents.length === 0 ? <p className={styles.emptyScenarios}>No matching simulations.</p> : null}
              </nav>
            </details>
            <details className={styles.scenarioPopover} data-scenario-popover>
              <summary aria-label="Filter and sort simulations"><FunnelIcon size={15} aria-hidden="true" /></summary>
              <div className={styles.popoverPanel}>
                <select
                  aria-label="Filter simulations by type"
                  value={simulationControls.type}
                  onChange={(event) => setSimulationControls({ ...simulationControls, type: event.target.value })}
                >
                  <option value="">All types</option>
                  {[...new Set(dashboard.components.map((option) => option.type))].map((type) => (
                    <option value={type} key={type}>{type}</option>
                  ))}
                </select>
                <select
                  aria-label="Filter simulations by status"
                  value={simulationControls.status}
                  onChange={(event) => setSimulationControls({ ...simulationControls, status: event.target.value })}
                >
                  <option value="">All statuses</option>
                  {[...new Set(dashboard.components.map((option) => option.status))].map((status) => (
                    <option value={status} key={status}>{status}</option>
                  ))}
                </select>
                <select
                  aria-label="Filter simulations by robot"
                  value={simulationControls.robotName}
                  onChange={(event) => setSimulationControls({ ...simulationControls, robotName: event.target.value })}
                >
                  <option value="">All robots</option>
                  {[...new Set(dashboard.components.map((option) => option.robotName))].map((robotName) => (
                    <option value={robotName} key={robotName}>{robotName}</option>
                  ))}
                </select>
                <select
                  aria-label="Sort simulations"
                  value={simulationControls.sort}
                  onChange={(event) => setSimulationControls({ ...simulationControls, sort: event.target.value })}
                >
                  <option value="robotName">Sort: robot</option>
                  <option value="name">Sort: name</option>
                  <option value="id">Sort: ID</option>
                  <option value="status">Sort: status</option>
                  <option value="type">Sort: type</option>
                </select>
              </div>
            </details>
          </section>
        </aside>

        <section className={styles.canvasPanel} ref={graphPanel}>
          <div className={styles.graphToolbar}>
            <nav className={styles.viewModes} aria-label="Dashboard view">
              {([
                ["incident", "Incident view"],
                ["workflow-map", "Workflow map"],
                ["workflow-execution", "Workflow execution"],
              ] as const).map(([mode, label]) => (
                <Link
                  className={view === mode ? styles.activeView : ""}
                  to={dashboardHref(mode, mode === "incident" ? undefined : dashboard.ui.allWorkflows ? allWorkflowsId : inspectedWorkflow?.id)}
                  aria-current={view === mode ? "page" : undefined}
                  key={mode}
                >
                  {label}
                </Link>
              ))}
            </nav>
            {view !== "incident" && dashboard.workflows.length ? (
              <div className={styles.workflowControls}>
                <label className={styles.workflowPicker}>
                  <span>Workflow</span>
                  <select
                    value={inspectedWorkflow?.id ?? ""}
                    onChange={(event) => navigate(dashboardHref(view, event.target.value))}
                    aria-label="Select affected workflow"
                  >
                    {dashboard.workflows.map((workflow) => (
                      <option value={workflow.id} key={workflow.id}>{workflow.id} · {workflow.name}</option>
                    ))}
                  </select>
                </label>
                {dashboard.workflows.length > 1 ? (
                  <button
                    className={`${styles.multiWorkflowButton} ${dashboard.ui.allWorkflows ? styles.activeMultiWorkflow : ""}`}
                    type="button"
                    onClick={() => navigate(dashboardHref(view, dashboard.ui.allWorkflows ? inspectedWorkflow?.id : allWorkflowsId))}
                    aria-label={dashboard.ui.allWorkflows ? "Show selected workflow only" : `Show all ${dashboard.workflows.length} affected workflows`}
                    aria-pressed={dashboard.ui.allWorkflows}
                    title={dashboard.ui.allWorkflows ? "Show selected workflow only" : "Show all affected workflows"}
                  >
                    <StackIcon size={17} weight={dashboard.ui.allWorkflows ? "fill" : "regular"} />
                  </button>
                ) : null}
              </div>
            ) : null}
            <div className={styles.zoomControl}>
              <button type="button" onClick={() => setZoom((value) => Math.max(0.8, value - 0.1))} aria-label="Zoom out">
                <MinusIcon size={16} />
              </button>
              <span>{Math.round(zoom * 100)}%</span>
              <button type="button" onClick={() => setZoom((value) => Math.min(1.2, value + 0.1))} aria-label="Zoom in">
                <PlusIcon size={16} />
              </button>
              <button type="button" onClick={() => void graphPanel.current?.requestFullscreen()} aria-label="Open graph fullscreen">
                <ArrowsOutIcon size={16} />
              </button>
              <button type="button" aria-label="Graph is read only" title="Graph is read only">
                <LockIcon size={16} />
              </button>
            </div>
          </div>

          <div className={styles.graphStage}>
            {view === "incident" ? (
              <ImpactGraph
                paths={dashboard.paths}
                incident={selectedIncident ? { id: selectedIncident.id, title: selectedIncident.title } : null}
                component={{ id: component.id, name: component.name }}
                selectedId={selected?.id ?? ""}
                zoom={zoom}
                onSelect={setSelected}
              />
            ) : (
              <WorkflowView
                mode={view}
                workflows={visibleWorkflows}
                incident={selectedIncident}
                selectedWorkflowId={workflowFocus?.workflowId ?? null}
                selectedTaskId={workflowFocus?.taskId ?? null}
                zoom={zoom}
                onSelectTask={(workflowId, taskId) => {
                  setWorkflowFocus({ workflowId, taskId });
                  setWorkflowInspectorOpen(true);
                }}
              />
            )}
          </div>
        </section>

        {view === "incident" && selected ? (
          <aside className={styles.inspector}>
          <div className={styles.inspectorTopbar}>
            <span>Selected {selected.type}</span>
            <button
              type="button"
              aria-label="Close inspector"
              onClick={() => setSelected(null)}
            >
              <XIcon size={18} />
            </button>
          </div>

          <section className={styles.inspectorOverview}>
            <div className={styles.selectedEntity}>
              <span className={styles.selectedVisual}>
                {selected.type === "component" || selected.type === "incident" ? (
                  <img src="/assets/servo-drive.png" alt="Industrial servo drive" />
                ) : selected.type === "robot" ? (
                  <img src="/assets/robot-arm.png" alt="Industrial robot" />
                ) : (
                  <SelectedTypeIcon type={selected.type} />
                )}
              </span>
              <span>
                <strong>{selected.label}</strong>
                <small>{selected.id}</small>
              </span>
              <b>{selectedIncident ? "Active incident" : "Simulated scenario"}</b>
            </div>
            <details className={styles.overviewDetails}>
              <summary>{selectedIncident ? "Incident details" : "Scenario details"}</summary>
              <dl className={styles.details}>
                <div><dt>Incident ID</dt><dd>{selectedIncident?.id ?? "SIMULATED"}</dd></div>
                {selectedIncident ? (
                  <>
                    <div><dt>First occurred</dt><dd><time dateTime={selectedIncident.firstOccurredAt}>{formatDate(selectedIncident.firstOccurredAt)} · {formatTime(selectedIncident.firstOccurredAt)}</time></dd></div>
                    <div><dt>Last observed</dt><dd><time dateTime={selectedIncident.observedAt}>{formatDate(selectedIncident.observedAt)} · {formatTime(selectedIncident.observedAt)}</time></dd></div>
                    <div><dt>Cumulative downtime</dt><dd>{selectedIncident.cumulativeDowntime}</dd></div>
                  </>
                ) : (
                  <div><dt>Observed</dt><dd>{formatTime(dashboard.generatedAt)}</dd></div>
                )}
                <div><dt>Severity</dt><dd className={styles.severity}>{selectedIncident?.severity ?? "medium"}</dd></div>
                <div><dt>Status</dt><dd>{selectedIncident?.status ?? "simulated"}</dd></div>
                <div><dt>Component</dt><dd>{component.id}</dd></div>
                <div><dt>Message</dt><dd>{selectedIncident?.summary ?? `Simulated failure on ${component.name}`}</dd></div>
              </dl>
            </details>

            <div className={styles.impactBlock}>
              <div className={styles.sectionTitle}><strong>Impact summary</strong><small>Authoritative graph</small></div>
              <div className={styles.impactGrid}>
                {([
                  ["Robot", dashboard.metrics.robots],
                  ["Tasks", dashboard.metrics.tasks],
                  ["Orders", dashboard.metrics.orders],
                  ["Customers", dashboard.metrics.customers],
                ] as const).map(([label, value]) => (
                  <div key={label}><strong>{value}</strong><span>{label}</span></div>
                ))}
              </div>
            </div>
          </section>

          <section className={styles.recoveryPanel}>
            <div className={styles.sectionTitle}>
              <strong>Recovery match</strong>
              <small>{dashboard.requiredCapabilities.length} required capabilities</small>
            </div>
            <RecoveryCandidates
              candidates={dashboard.recoveryCandidates}
              requiredCapabilities={dashboard.requiredCapabilities}
            />
          </section>

          <section className={styles.activityPanel}>
            <div className={styles.sectionTitle}><strong>Recent signal activity</strong><small>Synthetic</small></div>
            <div className={styles.events}>
              {dashboard.recentEvents.slice(0, 5).map((event) => (
                <article key={event.id}>
                  <span>{formatTime(event.occurredAt)}</span>
                  <i className={styles[event.status]} />
                  <div><strong>{event.metric.replaceAll("_", " ")}</strong><small>{event.id}</small></div>
                  <b>{event.value}{event.unit}</b>
                </article>
              ))}
            </div>
          </section>
          </aside>
        ) : view !== "incident" && inspectedWorkflow && workflowInspectorOpen ? (
          <aside className={styles.inspector}>
            <div className={styles.inspectorTopbar}>
              <span>Selected {selectedWorkflowTask ? "task" : "workflow"}</span>
              <button type="button" aria-label="Close inspector" onClick={() => setWorkflowInspectorOpen(false)}>
                <XIcon size={18} />
              </button>
            </div>
            <WorkflowInspector
              workflow={inspectedWorkflow}
              task={selectedWorkflowTask}
              incident={selectedIncident}
              component={component}
              requiredCapabilities={dashboard.requiredCapabilities}
              recoveryCandidates={dashboard.recoveryCandidates}
            />
          </aside>
        ) : null}
      </main>
      </div>
      {navigation.state !== "idle" ? <LoadingScreen /> : null}
    </>
  );
}

export function ErrorBoundary() {
  const error = useRouteError();
  const status = isRouteErrorResponse(error) ? error.status : 500;
  const message = isRouteErrorResponse(error) && typeof error.data === "object" && error.data
    ? String((error.data as { message?: string }).message ?? "The request could not be completed")
    : "OpsGraph could not load the graph data";

  return (
    <main className={styles.errorPage}>
      <div>
        <span>{status}</span>
        <h1>{status === 503 ? "Graph data is temporarily unavailable" : "Selection unavailable"}</h1>
        <p>{message}</p>
        <Link to="/?incident=INC-1042">Return to the default incident</Link>
      </div>
    </main>
  );
}
