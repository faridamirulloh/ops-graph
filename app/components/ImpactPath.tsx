import { useId, type CSSProperties } from "react";
import { ClipboardTextIcon } from "@phosphor-icons/react/dist/ssr/ClipboardText";
import { CubeIcon } from "@phosphor-icons/react/dist/ssr/Cube";
import { GitBranchIcon } from "@phosphor-icons/react/dist/ssr/GitBranch";
import { UsersThreeIcon } from "@phosphor-icons/react/dist/ssr/UsersThree";
import { WarningIcon } from "@phosphor-icons/react/dist/ssr/Warning";
import type { GraphStep, ImpactPath } from "../lib/types";
import styles from "./ImpactPath.module.scss";

function Connector({ label, alert = false }: { label: string; alert?: boolean }) {
  const markerId = useId().replaceAll(":", "");

  return (
    <div className={`${styles.edge} ${alert ? styles.alertEdge : ""}`}>
      <span>{label}</span>
      <svg viewBox="0 0 100 12" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <marker id={markerId} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 0 8 4 0 8Z" />
          </marker>
        </defs>
        <path d="M0 6H96" markerEnd={`url(#${markerId})`} />
      </svg>
    </div>
  );
}

function splitGeometry(count: number) {
  const heightPx = Math.max(80, count * 80 + Math.max(0, count - 1) * 32);
  return {
    heightPx,
    endpointYs: Array.from({ length: count }, (_, index) => 40 + index * 112),
  };
}

if (import.meta.env.DEV) {
  const singleBranch = splitGeometry(1);
  const threeBranches = splitGeometry(3);
  console.assert(
    singleBranch.heightPx === 80 &&
      singleBranch.endpointYs.join() === "40" &&
      threeBranches.heightPx === 304 &&
      threeBranches.endpointYs.join() === "40,152,264",
    "Split connectors must match their branch count",
  );
}

function SplitConnector({ labels }: { labels: string[] }) {
  const markerId = useId().replaceAll(":", "");
  const { heightPx, endpointYs } = splitGeometry(labels.length);
  const sourceY = heightPx / 2;

  return (
    <div className={styles.splitEdges} style={{ height: `${heightPx / 16}rem` }} aria-hidden="true">
      <svg viewBox={`0 0 64 ${heightPx}`} preserveAspectRatio="none">
        <defs>
          <marker id={markerId} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0 0 8 4 0 8Z" />
          </marker>
        </defs>
        {endpointYs.map((endpointY) => (
          <path
            key={endpointY}
            d={`M0 ${sourceY}C24 ${sourceY} 18 ${endpointY} 60 ${endpointY}`}
            markerEnd={`url(#${markerId})`}
          />
        ))}
      </svg>
      {labels.map((label, index) => (
        <span key={`${label}-${index}`} style={{ top: `${(endpointYs[index] / heightPx) * 100}%` }}>
          {label}
        </span>
      ))}
    </div>
  );
}

function NodeIcon({ type }: { type: GraphStep["type"] }) {
  const props = { size: 17, weight: "regular" as const };
  if (type === "robot") return <img src="/assets/robot-arm-icon.png" alt="" />;
  if (type === "task") return <ClipboardTextIcon {...props} />;
  if (type === "workflow") return <GitBranchIcon {...props} />;
  if (type === "order") return <CubeIcon {...props} />;
  if (type === "customer") return <UsersThreeIcon {...props} />;
  return <CubeIcon {...props} />;
}

function GraphNode({
  step,
  selectedId,
  onSelect,
}: {
  step: GraphStep;
  selectedId: string;
  onSelect: (step: GraphStep) => void;
}) {
  return (
    <button
      className={`${styles.node} ${styles[step.type]} ${selectedId === step.id ? styles.selected : ""}`}
      type="button"
      onClick={() => onSelect(step)}
      aria-pressed={selectedId === step.id}
    >
      <span className={styles.nodeIcon}><NodeIcon type={step.type} /></span>
      <span className={styles.nodeText}>
        <small>{step.type}</small>
        <strong>{step.label}</strong>
        <span>{step.id}</span>
      </span>
    </button>
  );
}

function uniqueSteps(paths: ImpactPath[], type: GraphStep["type"]) {
  const steps = paths.flatMap((path) => path.steps.filter((step) => step.type === type));
  return [...new Map(steps.map((step) => [step.id, step])).values()];
}

export function ImpactGraph({
  paths,
  incident,
  component,
  selectedId,
  zoom,
  onSelect,
}: {
  paths: ImpactPath[];
  incident: { id: string; title: string } | null;
  component: { id: string; name: string };
  selectedId: string;
  zoom: number;
  onSelect: (step: GraphStep) => void;
}) {
  if (!paths.length) {
    return <div className={styles.empty}>This component has no active downstream work.</div>;
  }

  const robot = uniqueSteps(paths, "robot")[0];
  const tasks = uniqueSteps(paths, "task");
  const workflows = uniqueSteps(paths, "workflow");
  const orders = uniqueSteps(paths, "order");
  const customers = uniqueSteps(paths, "customer");
  const branches = tasks.map((task, index) => ({
    task,
    workflow: workflows[index % workflows.length],
    order: orders[index % orders.length],
    customer: customers[index % customers.length],
  }));
  const incidentStep: GraphStep = {
    id: incident?.id ?? component.id,
    type: "incident",
    label: incident?.title ?? "Simulated component failure",
  };

  return (
    <div
      className={styles.viewport}
      style={{ "--graph-zoom": zoom } as CSSProperties}
    >
      <div className={styles.graph}>
        <button
          className={`${styles.incidentNode} ${selectedId === incidentStep.id ? styles.selected : ""}`}
          type="button"
          onClick={() => onSelect(incidentStep)}
          aria-pressed={selectedId === incidentStep.id}
        >
          <WarningIcon size={24} weight="fill" />
          <span className={styles.incidentCopy}>
            <small>{incident?.id ?? "SIMULATED"}</small>
            <strong>{incidentStep.label}</strong>
          </span>
          <span className={styles.componentLine}>
            <img src="/assets/servo-drive.png" alt="" />
            <span>
              <strong>{component.name}</strong>
              <small>{component.id}</small>
            </span>
          </span>
          <b>{incident ? "Active" : "Scenario"}</b>
        </button>

        <Connector label="affects" alert />
        <GraphNode step={robot} selectedId={selectedId} onSelect={onSelect} />

        <SplitConnector labels={branches.map(() => "performs")} />

        <div className={styles.branches}>
          {branches.map((branch) => (
            <div className={styles.branch} key={branch.task.id}>
              <GraphNode step={branch.task} selectedId={selectedId} onSelect={onSelect} />
              <Connector label="part of" />
              <GraphNode step={branch.workflow} selectedId={selectedId} onSelect={onSelect} />
              <Connector label="drives" />
              <GraphNode step={branch.order} selectedId={selectedId} onSelect={onSelect} />
              <Connector label="for" />
              <GraphNode step={branch.customer} selectedId={selectedId} onSelect={onSelect} />
            </div>
          ))}
        </div>
      </div>

    </div>
  );
}
