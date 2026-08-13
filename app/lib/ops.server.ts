import neo4j, { type Record as Neo4jRecord } from "neo4j-driver";
import { openReadSession } from "./db.server";
import { errorDetails, log } from "./log.server";
import { formatDowntime } from "./time";
import type {
  ComponentSummary,
  DashboardData,
  GraphStep,
  IncidentSummary,
  MonitorEvent,
  RecoveryCandidate,
  WorkflowImpact,
  WorkflowTask,
} from "./types";

export class OpsGraphError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 503,
  ) {
    super(message);
  }
}

function string(record: Neo4jRecord, key: string) {
  return String(record.get(key) ?? "");
}

function number(record: Neo4jRecord, key: string) {
  const value = record.get(key);
  return neo4j.isInt(value) ? value.toNumber() : Number(value ?? 0);
}

function incidentFrom(record: Neo4jRecord, generatedAt: string): IncidentSummary {
  const firstOccurredAt = string(record, "firstOccurredAt");
  return {
    id: string(record, "id"),
    title: string(record, "title"),
    summary: string(record, "summary"),
    severity: string(record, "severity") as IncidentSummary["severity"],
    status: string(record, "status"),
    componentId: string(record, "componentId"),
    robotName: string(record, "robotName"),
    firstOccurredAt,
    observedAt: string(record, "observedAt"),
    cumulativeDowntime: formatDowntime(firstOccurredAt, generatedAt),
  };
}

function componentFrom(record: Neo4jRecord): ComponentSummary {
  return {
    id: string(record, "id"),
    name: string(record, "name"),
    type: string(record, "type"),
    status: string(record, "status"),
    robotId: string(record, "robotId"),
    robotName: string(record, "robotName"),
  };
}

export async function getDashboardData(
  selected: { incidentId: string } | { componentId: string },
): Promise<DashboardData> {
  let session: ReturnType<typeof openReadSession> | undefined;

  try {
    const generatedAt = new Date().toISOString();
    session = openReadSession();
    const incidentsResult = await session.run(`
      MATCH (i:Incident)-[:AFFECTS]->(c:Component)-[:INSTALLED_IN]->(r:Robot)
      RETURN i.id AS id, i.title AS title, i.summary AS summary,
             i.severity AS severity, i.status AS status, i.observedAt AS observedAt,
             coalesce(i.firstOccurredAt, i.observedAt) AS firstOccurredAt,
             c.id AS componentId, r.name AS robotName
      ORDER BY i.severityRank, i.observedAt DESC
    `);
    const incidents = incidentsResult.records.map((record) => incidentFrom(record, generatedAt));

    const componentsResult = await session.run(`
      MATCH (c:Component)-[:INSTALLED_IN]->(r:Robot)
      RETURN c.id AS id, c.name AS name, c.type AS type, c.status AS status,
             r.id AS robotId, r.name AS robotName
      ORDER BY r.name, c.name
    `);
    const components = componentsResult.records.map(componentFrom);

    const incident = "incidentId" in selected
      ? incidents.find((item) => item.id === selected.incidentId) ?? null
      : null;
    const componentId = incident?.componentId ?? ("componentId" in selected ? selected.componentId : "");
    const component = components.find((item) => item.id === componentId);

    if ("incidentId" in selected && !incident) {
      throw new OpsGraphError(`Incident ${selected.incidentId} was not found`, 404);
    }
    if (!component) {
      throw new OpsGraphError(`Component ${componentId} was not found`, 404);
    }

    const pathsResult = await session.run(
      `
        MATCH (c:Component {id: $componentId})-[:INSTALLED_IN]->(r:Robot)
              -[:ASSIGNED_TO]->(t:Task)-[:PART_OF]->(w:Workflow)
              -[:FULFILLS]->(o:Order)-[:FOR]->(customer:Customer)
        RETURN c.id AS componentId, c.name AS componentName,
               r.id AS robotId, r.name AS robotName,
               t.id AS taskId, t.name AS taskName,
               w.id AS workflowId, w.name AS workflowName,
               o.id AS orderId, o.name AS orderName,
               customer.id AS customerId, customer.name AS customerName
        ORDER BY t.id, o.id
      `,
      { componentId },
    );

    const paths = pathsResult.records.map((record) => {
      const steps: GraphStep[] = [];
      if (incident) {
        steps.push({ id: incident.id, type: "incident", label: incident.title });
      }
      steps.push({
        id: string(record, "componentId"),
        type: "component",
        label: string(record, "componentName"),
        relationship: incident ? "AFFECTS" : undefined,
      });
      steps.push({
        id: string(record, "robotId"),
        type: "robot",
        label: string(record, "robotName"),
        relationship: "INSTALLED_IN",
      });
      steps.push({
        id: string(record, "taskId"),
        type: "task",
        label: string(record, "taskName"),
        relationship: "ASSIGNED_TO",
      });
      steps.push({
        id: string(record, "workflowId"),
        type: "workflow",
        label: string(record, "workflowName"),
        relationship: "PART_OF",
      });
      steps.push({
        id: string(record, "orderId"),
        type: "order",
        label: string(record, "orderName"),
        relationship: "FULFILLS",
      });
      steps.push({
        id: string(record, "customerId"),
        type: "customer",
        label: string(record, "customerName"),
        relationship: "FOR",
      });
      return { id: `${string(record, "taskId")}-${string(record, "orderId")}`, steps };
    });

    const workflowTasksResult = await session.run(
      `
        MATCH (:Component {id: $componentId})-[:INSTALLED_IN]->(affectedRobot:Robot)
              -[:ASSIGNED_TO]->(:Task)-[:PART_OF]->(workflow:Workflow)
        WITH DISTINCT workflow, affectedRobot
        MATCH (task:Task)-[membership:PART_OF]->(workflow)
        MATCH (robot:Robot)-[:ASSIGNED_TO]->(task)
        OPTIONAL MATCH (incident:Incident {id: $incidentId})-[:BLOCKS]->(task)
        RETURN workflow.id AS workflowId, workflow.name AS workflowName,
               task.id AS taskId, task.name AS taskName, membership.sequence AS sequence,
               robot.id AS robotId, robot.name AS robotName,
               robot.id = affectedRobot.id AS impactedRobot,
               incident.id AS blockedIncidentId
        ORDER BY workflow.id, membership.sequence, robot.id
      `,
      { componentId, incidentId: incident?.id ?? "" },
    );

    type WorkflowDraft = {
      id: string;
      name: string;
      tasks: Map<string, Omit<WorkflowTask, "state"> & { blocked: boolean }>;
      orders: WorkflowImpact["orders"];
    };
    const workflowDrafts = new Map<string, WorkflowDraft>();
    for (const record of workflowTasksResult.records) {
      const workflowId = string(record, "workflowId");
      const draft = workflowDrafts.get(workflowId) ?? {
        id: workflowId,
        name: string(record, "workflowName"),
        tasks: new Map(),
        orders: [],
      };
      const taskId = string(record, "taskId");
      const impactedRobot = Boolean(record.get("impactedRobot"));
      const task = draft.tasks.get(taskId) ?? {
        id: taskId,
        name: string(record, "taskName"),
        sequence: number(record, "sequence"),
        impacted: false,
        blocked: Boolean(record.get("blockedIncidentId")),
        robots: [],
      };
      task.impacted ||= impactedRobot;
      task.robots.push({
        id: string(record, "robotId"),
        name: string(record, "robotName"),
        impacted: impactedRobot,
      });
      draft.tasks.set(taskId, task);
      workflowDrafts.set(workflowId, draft);
    }

    const workflowOrdersResult = await session.run(
      `
        MATCH (:Component {id: $componentId})-[:INSTALLED_IN]->(:Robot)
              -[:ASSIGNED_TO]->(:Task)-[:PART_OF]->(workflow:Workflow)
              -[:FULFILLS]->(order:Order)-[:FOR]->(customer:Customer)
        RETURN DISTINCT workflow.id AS workflowId, order.id AS orderId, order.name AS orderName,
                        customer.id AS customerId, customer.name AS customerName
        ORDER BY workflow.id, order.id
      `,
      { componentId },
    );
    for (const record of workflowOrdersResult.records) {
      workflowDrafts.get(string(record, "workflowId"))?.orders.push({
        id: string(record, "orderId"),
        name: string(record, "orderName"),
        customerId: string(record, "customerId"),
        customerName: string(record, "customerName"),
      });
    }

    const workflows: WorkflowImpact[] = [...workflowDrafts.values()].map((draft) => {
      const orderedTasks = [...draft.tasks.values()].sort((a, b) => a.sequence - b.sequence || a.id.localeCompare(b.id));
      const blockedSequences = orderedTasks.filter((task) => task.blocked).map((task) => task.sequence);
      const firstBlocked = blockedSequences.length ? Math.min(...blockedSequences) : null;
      const tasks: WorkflowTask[] = orderedTasks.map(({ blocked, ...task }) => ({
        ...task,
        state: incident
          ? blocked
            ? "blocked"
            : firstBlocked === null
              ? task.impacted ? "blocked" : "waiting"
              : task.sequence < firstBlocked
                ? "completed"
                : "waiting"
          : task.impacted
            ? "simulated-risk"
            : "unaffected",
      }));
      const completed = tasks.filter((task) => task.state === "completed").length;
      return {
        id: draft.id,
        name: draft.name,
        status: incident ? "at-risk" : "simulated-risk",
        progress: incident ? Math.round((completed / Math.max(tasks.length, 1)) * 100) : null,
        tasks,
        orders: draft.orders,
      };
    });

    const capabilitiesResult = await session.run(
      `
        MATCH (c:Component {id: $componentId})-[:INSTALLED_IN]->(:Robot)
              -[:ASSIGNED_TO]->(:Task)-[:REQUIRES]->(cap:Capability)
        RETURN DISTINCT cap.id AS id, cap.name AS name
        ORDER BY cap.name
      `,
      { componentId },
    );
    const requiredCapabilities = capabilitiesResult.records.map((record) => ({
      id: string(record, "id"),
      name: string(record, "name"),
    }));

    const candidatesResult = await session.run(
      `
        MATCH (c:Component {id: $componentId})-[:INSTALLED_IN]->(failed:Robot)
              -[:LOCATED_IN]->(failedZone:Zone)
        MATCH (candidate:Robot)-[:LOCATED_IN]->(zone:Zone)
        MATCH (candidate)-[:HAS_CAPABILITY]->(cap:Capability)
        WHERE candidate.id <> failed.id AND candidate.status = 'available'
        RETURN candidate.id AS id, candidate.name AS name,
               candidate.workload AS workload, zone.id AS zoneId, zone.name AS zone,
               failedZone.id AS failedZoneId, cap.id AS capabilityId
        ORDER BY candidate.name, cap.name
      `,
      { componentId },
    );

    const grouped = new Map<string, RecoveryCandidate & { capabilityIds: Set<string> }>();
    for (const record of candidatesResult.records) {
      const id = string(record, "id");
      const candidate = grouped.get(id) ?? {
        id,
        name: string(record, "name"),
        zone: string(record, "zone"),
        workload: number(record, "workload"),
        sameZone: string(record, "zoneId") === string(record, "failedZoneId"),
        capabilities: [],
        capabilityIds: new Set<string>(),
      };
      candidate.capabilityIds.add(string(record, "capabilityId"));
      grouped.set(id, candidate);
    }

    const recoveryCandidates = [...grouped.values()]
      .filter((candidate) =>
        requiredCapabilities.length > 0 &&
        requiredCapabilities.every((capability) => candidate.capabilityIds.has(capability.id)),
      )
      .map(({ capabilityIds: _capabilityIds, ...candidate }) => ({
        ...candidate,
        capabilities: requiredCapabilities.map((capability) => capability.name),
      }))
      .sort(
        (a, b) =>
          Number(b.sameZone) - Number(a.sameZone) ||
          a.workload - b.workload ||
          a.name.localeCompare(b.name),
      );

    const eventsResult = await session.run(
      incident
        ? `
            MATCH (i:Incident {id: $incidentId})-[:HAS_EVENT]->(e:MonitorEvent)
                  -[:OBSERVED_ON]->(:Component)
            RETURN e.id AS id, i.id AS incidentId, e.metric AS metric,
                   e.value AS value, e.unit AS unit, e.status AS status,
                   e.occurredAt AS occurredAt
            ORDER BY e.occurredAt DESC LIMIT 8
          `
        : `
            MATCH (e:MonitorEvent)-[:OBSERVED_ON]->(c:Component {id: $componentId})
            OPTIONAL MATCH (i:Incident)-[:HAS_EVENT]->(e)
            RETURN e.id AS id, i.id AS incidentId, e.metric AS metric,
                   e.value AS value, e.unit AS unit, e.status AS status,
                   e.occurredAt AS occurredAt
            ORDER BY e.occurredAt DESC LIMIT 8
          `,
      { incidentId: incident?.id ?? "", componentId },
    );
    const recentEvents: MonitorEvent[] = eventsResult.records.map((record) => ({
      id: string(record, "id"),
      incidentId: record.get("incidentId") ? string(record, "incidentId") : null,
      metric: string(record, "metric"),
      value: number(record, "value"),
      unit: string(record, "unit"),
      status: string(record, "status"),
      occurredAt: string(record, "occurredAt"),
    }));

    const unique = (type: GraphStep["type"]) =>
      new Set(paths.flatMap((path) => path.steps.filter((step) => step.type === type).map((step) => step.id))).size;

    return {
      selection: {
        mode: incident ? "incident" : "component",
        incident,
        component,
      },
      incidents,
      components,
      paths,
      workflows,
      metrics: {
        robots: unique("robot") || 1,
        tasks: unique("task"),
        orders: unique("order"),
        customers: unique("customer"),
      },
      requiredCapabilities: requiredCapabilities.map((capability) => capability.name),
      recoveryCandidates,
      recentEvents,
      generatedAt,
    };
  } catch (error) {
    if (error instanceof OpsGraphError) throw error;
    log("error", "dashboard_query_failed", {
      selection: selected,
      ...errorDetails(error),
    });
    throw new OpsGraphError("CognoDB is temporarily unavailable", 503);
  } finally {
    await session?.close();
  }
}
