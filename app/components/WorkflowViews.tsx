import { Fragment, type CSSProperties } from "react";
import { ArrowRightIcon } from "@phosphor-icons/react/dist/ssr/ArrowRight";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/ssr/CheckCircle";
import { ClockIcon } from "@phosphor-icons/react/dist/ssr/Clock";
import { ClipboardTextIcon } from "@phosphor-icons/react/dist/ssr/ClipboardText";
import { CubeIcon } from "@phosphor-icons/react/dist/ssr/Cube";
import { GitBranchIcon } from "@phosphor-icons/react/dist/ssr/GitBranch";
import { WarningIcon } from "@phosphor-icons/react/dist/ssr/Warning";
import { RecoveryCandidates } from "./RecoveryCandidates";
import type {
  ComponentSummary,
  IncidentSummary,
  RecoveryCandidate,
  WorkflowImpact,
  WorkflowTask,
  WorkflowTaskState,
} from "../lib/types";
import styles from "./WorkflowViews.module.scss";

const stateLabels: Record<WorkflowTaskState, string> = {
  completed: "Completed",
  blocked: "Blocked",
  waiting: "Waiting",
  "simulated-risk": "Simulated risk",
  unaffected: "Unaffected",
};

function StateIcon({ state }: { state: WorkflowTaskState }) {
  if (state === "completed") return <CheckCircleIcon size={18} weight="fill" />;
  if (state === "waiting") return <ClockIcon size={18} weight="bold" />;
  if (state === "blocked" || state === "simulated-risk") return <WarningIcon size={18} weight="fill" />;
  return <CheckCircleIcon size={18} />;
}

function StateBadge({ state }: { state: WorkflowTaskState }) {
  return (
    <span className={styles.stateBadge} data-state={state}>
      <StateIcon state={state} /> {stateLabels[state]}
    </span>
  );
}

function TaskCard({
  task,
  incident,
  selected,
  onSelect,
}: {
  task: WorkflowTask;
  incident: IncidentSummary | null;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      className={`${styles.taskCard} ${selected ? styles.selected : ""}`}
      data-state={task.state}
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
    >
      <span className={styles.taskHeading}>
        <span className={styles.entityIcon}><ClipboardTextIcon size={20} weight="duotone" /></span>
        <span><small>Task {task.sequence}</small><strong>{task.name}</strong><i>{task.id}</i></span>
      </span>
      <StateBadge state={task.state} />
      <span className={styles.robotList}>
        {task.robots.map((robot) => (
          <span className={styles.robotRow} key={robot.id}>
            <img src="/assets/robot-arm-icon.png" alt="" />
            <span><strong>{robot.name}</strong><small>{robot.id}</small></span>
            {robot.impacted ? (
              <em>{incident ? incident.id : "Scenario"}</em>
            ) : null}
          </span>
        ))}
      </span>
    </button>
  );
}

function WorkflowMap({
  workflow,
  incident,
  focused,
  selectedTaskId,
  onSelectTask,
}: {
  workflow: WorkflowImpact;
  incident: IncidentSummary | null;
  focused: boolean;
  selectedTaskId: string | null;
  onSelectTask: (taskId: string | null) => void;
}) {
  return (
    <div className={styles.map}>
      <div className={styles.taskStack}>
        {workflow.tasks.map((task) => (
          <TaskCard
            task={task}
            incident={incident}
            selected={focused && selectedTaskId === task.id}
            onSelect={() => onSelectTask(task.id)}
            key={task.id}
          />
        ))}
      </div>
      <ArrowRightIcon className={styles.flowArrow} size={28} weight="bold" aria-hidden="true" />
      <button
        className={`${styles.workflowCard} ${focused && selectedTaskId === null ? styles.selected : ""}`}
        type="button"
        onClick={() => onSelectTask(null)}
        aria-pressed={focused && selectedTaskId === null}
      >
        <span className={styles.workflowTitle}>
          <span className={styles.workflowIcon}><GitBranchIcon size={27} weight="duotone" /></span>
          <span><small>Workflow</small><strong>{workflow.id}</strong><b>{workflow.name}</b></span>
        </span>
        <span className={styles.riskBadge}><WarningIcon size={15} weight="fill" /> {workflow.status === "at-risk" ? "At risk" : "Simulated risk"}</span>
        <span className={styles.workflowMetrics} data-has-downtime={incident ? "true" : undefined}>
          <span><strong>{workflow.tasks.length}</strong><small>Tasks</small></span>
          <span><strong>{workflow.tasks.filter((task) => task.state === "blocked").length}</strong><small>Blocked</small></span>
          <span><strong>{workflow.orders.length}</strong><small>Orders</small></span>
          {incident ? <span><strong>{incident.cumulativeDowntime}</strong><small>Cumulative downtime</small></span> : null}
        </span>
        {workflow.progress !== null ? (
          <span className={styles.progress}>
            <span><i style={{ width: `${workflow.progress}%` }} /></span>
            <small>{workflow.progress}% complete</small>
          </span>
        ) : null}
      </button>
      <ArrowRightIcon className={styles.flowArrow} size={28} weight="bold" aria-hidden="true" />
      <div className={styles.orderStack}>
        {workflow.orders.map((order) => (
          <article className={styles.orderCard} key={order.id}>
            <span className={styles.orderIcon}><CubeIcon size={22} weight="duotone" /></span>
            <span><small>Order</small><strong>{order.id}</strong><b>{order.customerName}</b><i>{order.name}</i></span>
            <em>{workflow.status === "at-risk" ? "At risk" : "Scenario"}</em>
          </article>
        ))}
      </div>
    </div>
  );
}

function WorkflowExecution({
  workflow,
  incident,
  selectedTaskId,
  onSelectTask,
}: {
  workflow: WorkflowImpact;
  incident: IncidentSummary | null;
  selectedTaskId: string | null;
  onSelectTask: (taskId: string | null) => void;
}) {
  const legendStates: WorkflowTaskState[] = incident
    ? ["completed", "blocked", "waiting"]
    : ["simulated-risk", "unaffected"];

  return (
    <div className={styles.execution}>
      <div className={styles.executionHeader}>
        <span><small>Workflow execution</small><strong>{workflow.id} · {workflow.name}</strong></span>
        <span className={styles.legend}>
          {legendStates.map((state) => (
            <span data-state={state} key={state}><StateIcon state={state} /> {stateLabels[state]}</span>
          ))}
        </span>
      </div>

      <div className={styles.stageLane}>
        {workflow.tasks.map((task, index) => (
          <Fragment key={task.id}>
            {index > 0 ? <ArrowRightIcon className={styles.stageArrow} size={24} weight="bold" aria-hidden="true" /> : null}
            <button
              className={`${styles.stageCard} ${selectedTaskId === task.id ? styles.selected : ""}`}
              data-state={task.state}
              type="button"
              onClick={() => onSelectTask(task.id)}
              aria-pressed={selectedTaskId === task.id}
            >
              <span className={styles.stageNumber} data-state={task.state}><StateIcon state={task.state} /> {task.sequence}</span>
              <span className={styles.stageTitle}><ClipboardTextIcon size={24} weight="duotone" /><span><strong>{task.name}</strong><small>{task.id}</small></span></span>
              <span className={styles.stageRobots}>
                {task.robots.map((robot) => <span key={robot.id}><img src="/assets/robot-arm-icon.png" alt="" /> {robot.name}</span>)}
              </span>
              {task.state === "blocked" || task.state === "simulated-risk" ? (
                <span className={styles.incidentCallout}><WarningIcon size={15} weight="fill" /> {incident?.id ?? "Simulated component risk"}</span>
              ) : null}
            </button>
          </Fragment>
        ))}
      </div>

      <div className={styles.orderLanes}>
        <strong>Order throughput</strong>
        {workflow.orders.map((order) => (
          <div className={styles.orderLane} key={order.id}>
            <span className={styles.orderLabel}><CubeIcon size={20} weight="duotone" /><span><strong>{order.id}</strong><small>{order.customerName}</small></span></span>
            <span className={styles.orderStages}>
              {workflow.tasks.map((task) => (
                <span data-state={task.state} key={task.id}><StateIcon state={task.state} /><small>{stateLabels[task.state]}</small></span>
              ))}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function WorkflowView({
  mode,
  workflows,
  incident,
  selectedWorkflowId,
  selectedTaskId,
  zoom,
  onSelectTask,
}: {
  mode: "workflow-map" | "workflow-execution";
  workflows: WorkflowImpact[];
  incident: IncidentSummary | null;
  selectedWorkflowId: string | null;
  selectedTaskId: string | null;
  zoom: number;
  onSelectTask: (workflowId: string, taskId: string | null) => void;
}) {
  if (!workflows.length) return <div className={styles.empty}>No affected workflow is available for this selection.</div>;
  const multiple = workflows.length > 1;

  return (
    <div className={styles.viewport} style={{ "--workflow-zoom": zoom } as CSSProperties}>
      <div className={styles.scaled}>
        <div className={multiple ? styles.multiWorkflowList : undefined}>
          {workflows.map((workflow) => (
            <section className={multiple ? styles.multiWorkflowSection : undefined} aria-label={`${workflow.id} ${workflow.name}`} key={workflow.id}>
              {multiple && mode === "workflow-map" ? (
                <div className={styles.multiWorkflowHeader}>
                  <GitBranchIcon size={20} weight="duotone" />
                  <span><small>Affected workflow</small><strong>{workflow.id} · {workflow.name}</strong></span>
                </div>
              ) : null}
              {mode === "workflow-map" ? (
                <WorkflowMap
                  workflow={workflow}
                  incident={incident}
                  focused={selectedWorkflowId === workflow.id}
                  selectedTaskId={selectedWorkflowId === workflow.id ? selectedTaskId : null}
                  onSelectTask={(taskId) => onSelectTask(workflow.id, taskId)}
                />
              ) : (
                <WorkflowExecution
                  workflow={workflow}
                  incident={incident}
                  selectedTaskId={selectedWorkflowId === workflow.id ? selectedTaskId : null}
                  onSelectTask={(taskId) => onSelectTask(workflow.id, taskId)}
                />
              )}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

export function WorkflowInspector({
  workflow,
  task,
  incident,
  component,
  requiredCapabilities,
  recoveryCandidates,
}: {
  workflow: WorkflowImpact;
  task: WorkflowTask | null;
  incident: IncidentSummary | null;
  component: ComponentSummary;
  requiredCapabilities: string[];
  recoveryCandidates: RecoveryCandidate[];
}) {
  const affectedTasks = workflow.tasks.filter((item) => item.impacted);
  const focus = task;
  const simulated = workflow.status === "simulated-risk";

  return (
    <>
      <section className={styles.inspectorSummary}>
        <div className={styles.inspectorEntity}>
          <span className={styles.workflowIcon}><GitBranchIcon size={27} weight="duotone" /></span>
          <span><small>Workflow</small><strong>{workflow.name}</strong><i>{workflow.id}</i></span>
          <em>{workflow.status === "at-risk" ? "At risk" : "Simulation"}</em>
        </div>
        <div className={styles.inspectorMetrics}>
          <span><strong>{workflow.tasks.length}</strong><small>Tasks</small></span>
          <span><strong>{workflow.orders.length}</strong><small>Orders</small></span>
          <span><strong>{affectedTasks.length}</strong><small>Affected</small></span>
          <span><strong>{workflow.progress === null ? "Forecast" : `${workflow.progress}%`}</strong><small>{workflow.progress === null ? "Mode" : "Progress"}</small></span>
        </div>
        {workflow.progress !== null ? <div className={styles.inspectorProgress}><i style={{ width: `${workflow.progress}%` }} /></div> : null}
      </section>

      <section className={styles.inspectorDetails}>
        <div className={styles.inspectorSectionTitle}>
          <strong>{focus ? "Selected task" : "Affected tasks"}</strong>
          <small>{focus?.id ?? `${affectedTasks.length} tasks`}</small>
        </div>
        {focus ? (
          <div className={styles.focusTask}>
            <span><ClipboardTextIcon size={22} weight="duotone" /><strong>{focus.name}</strong></span>
            <StateBadge state={focus.state} />
            <dl>
              <div><dt>Sequence</dt><dd>{focus.sequence} of {workflow.tasks.length}</dd></div>
              <div><dt>Resources</dt><dd>{focus.robots.map((robot) => robot.name).join(", ")}</dd></div>
              <div><dt>Source</dt><dd>{component.name}</dd></div>
              {incident ? <div><dt>Blocked since</dt><dd>{new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(incident.firstOccurredAt))}</dd></div> : null}
            </dl>
          </div>
        ) : (
          <div className={styles.affectedList}>{affectedTasks.map((item) => <span key={item.id}><strong>{item.name}</strong><small>{item.id}</small></span>)}</div>
        )}
        <div className={styles.inspectorSectionTitle}><strong>Downstream orders</strong><small>{workflow.orders.length} {simulated ? "potentially affected" : "at risk"}</small></div>
        <div className={styles.inspectorOrders}>
          {workflow.orders.map((order) => <span key={order.id}><CubeIcon size={17} weight="duotone" /><span><strong>{order.id}</strong><small>{order.customerName}</small></span><em>{simulated ? "Scenario" : "At risk"}</em></span>)}
        </div>
      </section>

      <section className={styles.inspectorRecovery} id="workflow-recovery">
        <div className={styles.inspectorSectionTitle}><strong>Recovery guidance</strong><small>Read only</small></div>
        <RecoveryCandidates candidates={recoveryCandidates} requiredCapabilities={requiredCapabilities} />
      </section>
    </>
  );
}
