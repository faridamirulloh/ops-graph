import process from "node:process";
import neo4j from "neo4j-driver";

try {
  process.loadEnvFile?.(".env");
} catch {
  // Environment variables may already be supplied by the shell or container.
}

const { COGNODB_URI: uri, COGNODB_USERNAME: username, COGNODB_PASSWORD: password } = process.env;
if (!uri || !username || !password) {
  throw new Error("Set COGNODB_URI, COGNODB_USERNAME, and COGNODB_PASSWORD before seeding");
}

const driver = neo4j.driver(uri, neo4j.auth.basic(username, password));
const session = driver.session({ defaultAccessMode: neo4j.session.WRITE });

const zones = [
  { id: "ZONE-A", name: "Inbound Hall" },
  { id: "ZONE-B", name: "Assembly Cell" },
  { id: "ZONE-C", name: "Finishing Line" },
  { id: "ZONE-D", name: "Dispatch Bay" },
];

const capabilities = [
  { id: "CAP-GRIP", name: "Grip handling" },
  { id: "CAP-LIFT", name: "Heavy lift" },
  { id: "CAP-PACK", name: "Packaging" },
  { id: "CAP-VISION", name: "Machine vision" },
  { id: "CAP-CAL", name: "Precision calibration" },
  { id: "CAP-WELD", name: "Arc welding" },
  { id: "CAP-NAV", name: "Autonomous navigation" },
  { id: "CAP-ASSEMBLY", name: "Precision assembly" },
];

const robots = [
  { id: "R01", name: "Atlas-01", status: "available", workload: 38 },
  { id: "R02", name: "Atlas-02", status: "available", workload: 46 },
  { id: "R03", name: "Nova-03", status: "degraded", workload: 82 },
  { id: "R04", name: "Nova-04", status: "available", workload: 32 },
  { id: "R05", name: "Iris-05", status: "offline", workload: 54 },
  { id: "R06", name: "Iris-06", status: "available", workload: 27 },
  { id: "R07", name: "Forge-07", status: "degraded", workload: 67 },
  { id: "R08", name: "Forge-08", status: "available", workload: 44 },
  { id: "R09", name: "Transit-09", status: "degraded", workload: 73 },
  { id: "R10", name: "Transit-10", status: "available", workload: 21 },
];

const componentKinds = [
  { suffix: "SERVO", name: "Servo Drive", type: "actuator" },
  { suffix: "GRIPPER", name: "Gripper Assembly", type: "end-effector" },
  { suffix: "VISION", name: "Vision Camera", type: "sensor" },
];
const incidentComponents = new Set(["CMP-R03-SERVO", "CMP-R07-GRIPPER", "CMP-R05-VISION", "CMP-R09-BATTERY"]);
const components = robots.flatMap((robot) => componentKinds.map((kind, index) => {
  const battery = robot.id === "R09" && index === 2;
  const suffix = battery ? "BATTERY" : kind.suffix;
  const id = `CMP-${robot.id}-${suffix}`;
  return {
    id,
    robotId: robot.id,
    name: `${robot.name} ${battery ? "Battery Pack" : kind.name}`,
    type: battery ? "power" : kind.type,
    status: incidentComponents.has(id) ? (id === "CMP-R03-SERVO" ? "fault" : "degraded") : "healthy",
  };
}));

const tasks = [
  { id: "TASK-01", name: "Inbound material staging" },
  { id: "TASK-02", name: "Assembly preparation" },
  { id: "TASK-03", name: "Primary packaging" },
  { id: "TASK-04", name: "Label verification" },
  { id: "TASK-05", name: "Precision assembly" },
  { id: "TASK-06", name: "Optical inspection" },
  { id: "TASK-07", name: "Structural welding" },
  { id: "TASK-08", name: "Palletizing" },
  { id: "TASK-09", name: "Quality gate" },
  { id: "TASK-10", name: "Dispatch sorting" },
  { id: "TASK-11", name: "Material transfer" },
  { id: "TASK-12", name: "Final staging" },
  { id: "TASK-13", name: "Carton sealing" },
  { id: "TASK-14", name: "Package vision check" },
  { id: "TASK-15", name: "Dimensional inspection" },
];

const workflows = [
  { id: "WF-01", name: "Inbound preparation" },
  { id: "WF-02", name: "Retail packaging" },
  { id: "WF-03", name: "Precision fabrication" },
  { id: "WF-04", name: "Quality and palletizing" },
  { id: "WF-05", name: "Outbound fulfillment" },
];

const customers = [
  { id: "CUS-01", name: "Aruna Retail" },
  { id: "CUS-02", name: "Boreal Medical" },
  { id: "CUS-03", name: "Cobalt Mobility" },
  { id: "CUS-04", name: "Delta Components" },
  { id: "CUS-05", name: "Eka Consumer" },
  { id: "CUS-06", name: "Frontier Labs" },
  { id: "CUS-07", name: "Garuda Logistics" },
];

const orders = Array.from({ length: 10 }, (_, index) => ({
  id: `ORD-${String(index + 1).padStart(3, "0")}`,
  name: `Production order ${String(index + 1).padStart(3, "0")}`,
  priority: index < 4 ? "expedite" : "standard",
}));

const incidents = [
  { id: "INC-1042", componentId: "CMP-R03-SERVO", title: "Servo over-temperature", summary: "Thermal drift on Nova-03 threatens two retail packaging tasks and their customer orders.", severity: "critical", severityRank: 1, status: "active", observedAt: "2026-08-11T09:15:00.000Z" },
  { id: "INC-1038", componentId: "CMP-R07-GRIPPER", title: "Gripper pressure variance", summary: "Unstable grip pressure is reducing confidence across welding and palletizing work.", severity: "high", severityRank: 2, status: "active", observedAt: "2026-08-11T09:10:00.000Z" },
  { id: "INC-1031", componentId: "CMP-R05-VISION", title: "Camera confidence loss", summary: "The inspection camera cannot maintain the confidence threshold required for precision work.", severity: "medium", severityRank: 3, status: "investigating", observedAt: "2026-08-11T09:05:00.000Z" },
  { id: "INC-1027", componentId: "CMP-R09-BATTERY", title: "Battery discharge anomaly", summary: "Transit-09 is discharging faster than expected while serving outbound material flow.", severity: "medium", severityRank: 3, status: "monitoring", observedAt: "2026-08-11T09:00:00.000Z" },
];

const eventProfiles = {
  "INC-1042": { metric: "servo_temperature", base: 84, unit: "°C", status: "critical" },
  "INC-1038": { metric: "grip_pressure", base: 39, unit: "kPa", status: "warning" },
  "INC-1031": { metric: "camera_confidence", base: 64, unit: "%", status: "warning" },
  "INC-1027": { metric: "battery_voltage", base: 23, unit: "V", status: "warning" },
};
const events = incidents.flatMap((incident, incidentIndex) => Array.from({ length: 5 }, (_, index) => ({
  id: `EV-${incident.id}-${index + 1}`,
  incidentId: incident.id,
  componentId: incident.componentId,
  metric: eventProfiles[incident.id].metric,
  value: eventProfiles[incident.id].base + index * 0.7,
  unit: eventProfiles[incident.id].unit,
  status: eventProfiles[incident.id].status,
  occurredAt: new Date(Date.UTC(2026, 7, 11, 8, incidentIndex * 6 + index)).toISOString(),
  sequence: index + 1,
})));

const robotZones = [
  ["R01", "ZONE-A"], ["R02", "ZONE-A"], ["R03", "ZONE-B"], ["R04", "ZONE-B"],
  ["R05", "ZONE-B"], ["R06", "ZONE-B"], ["R07", "ZONE-C"], ["R08", "ZONE-C"],
  ["R09", "ZONE-D"], ["R10", "ZONE-D"],
].map(([from, to]) => ({ from, to }));

const robotTasks = [
  ["R01", "TASK-01"], ["R01", "TASK-02"], ["R02", "TASK-01"], ["R02", "TASK-08"],
  ["R03", "TASK-03"], ["R03", "TASK-04"], ["R03", "TASK-13"], ["R03", "TASK-14"], ["R04", "TASK-09"],
  ["R05", "TASK-05"], ["R05", "TASK-06"], ["R05", "TASK-15"], ["R06", "TASK-09"],
  ["R07", "TASK-07"], ["R07", "TASK-08"], ["R08", "TASK-10"],
  ["R09", "TASK-11"], ["R09", "TASK-12"], ["R10", "TASK-10"],
].map(([from, to]) => ({ from, to }));

const taskWorkflows = [
  ["TASK-01", "WF-01", 1], ["TASK-02", "WF-01", 2],
  ["TASK-03", "WF-02", 1], ["TASK-04", "WF-02", 2],
  ["TASK-13", "WF-02", 3], ["TASK-14", "WF-02", 4],
  ["TASK-07", "WF-03", 1], ["TASK-05", "WF-03", 2],
  ["TASK-06", "WF-03", 3], ["TASK-15", "WF-03", 4],
  ["TASK-08", "WF-04", 1], ["TASK-09", "WF-04", 2],
  ["TASK-11", "WF-05", 1], ["TASK-10", "WF-05", 2], ["TASK-12", "WF-05", 3],
].map(([from, to, sequence]) => ({ from, to, sequence }));

const incidentTasks = [
  ["INC-1042", "TASK-13"],
  ["INC-1038", "TASK-07"], ["INC-1038", "TASK-08"],
  ["INC-1031", "TASK-06"],
  ["INC-1027", "TASK-11"],
].map(([incidentId, taskId]) => ({ incidentId, taskId }));

const workflowOrders = orders.map((order, index) => ({ from: `WF-${String(Math.floor(index / 2) + 1).padStart(2, "0")}`, to: order.id }));
const orderCustomers = orders.map((order, index) => ({ from: order.id, to: customers[index % customers.length].id }));

const taskCapabilities = [
  ["TASK-01", "CAP-LIFT"], ["TASK-02", "CAP-ASSEMBLY"],
  ["TASK-03", "CAP-GRIP"], ["TASK-03", "CAP-PACK"],
  ["TASK-04", "CAP-PACK"], ["TASK-04", "CAP-VISION"],
  ["TASK-05", "CAP-CAL"], ["TASK-05", "CAP-ASSEMBLY"],
  ["TASK-06", "CAP-VISION"], ["TASK-06", "CAP-CAL"],
  ["TASK-07", "CAP-WELD"], ["TASK-08", "CAP-LIFT"], ["TASK-08", "CAP-GRIP"],
  ["TASK-09", "CAP-VISION"], ["TASK-10", "CAP-NAV"],
  ["TASK-11", "CAP-NAV"], ["TASK-11", "CAP-LIFT"], ["TASK-12", "CAP-NAV"],
  ["TASK-13", "CAP-GRIP"], ["TASK-13", "CAP-PACK"],
  ["TASK-14", "CAP-PACK"], ["TASK-14", "CAP-VISION"],
  ["TASK-15", "CAP-VISION"], ["TASK-15", "CAP-CAL"],
].map(([from, to]) => ({ from, to }));

const robotCapabilities = [
  ["R01", "CAP-GRIP"], ["R01", "CAP-CAL"],
  ["R02", "CAP-GRIP"], ["R02", "CAP-LIFT"],
  ["R03", "CAP-GRIP"], ["R03", "CAP-PACK"], ["R03", "CAP-VISION"],
  ["R04", "CAP-GRIP"], ["R04", "CAP-PACK"], ["R04", "CAP-VISION"],
  ["R05", "CAP-VISION"], ["R05", "CAP-CAL"], ["R06", "CAP-VISION"],
  ["R07", "CAP-GRIP"], ["R07", "CAP-LIFT"], ["R07", "CAP-WELD"],
  ["R08", "CAP-GRIP"], ["R08", "CAP-LIFT"], ["R08", "CAP-WELD"], ["R08", "CAP-PACK"], ["R08", "CAP-VISION"],
  ["R09", "CAP-NAV"], ["R09", "CAP-LIFT"], ["R10", "CAP-NAV"], ["R10", "CAP-LIFT"],
].map(([from, to]) => ({ from, to }));

const constraints = [
  "CREATE CONSTRAINT FOR (n:Incident) REQUIRE n.id IS UNIQUE",
  "CREATE CONSTRAINT FOR (n:Component) REQUIRE n.id IS UNIQUE",
  "CREATE CONSTRAINT FOR (n:MonitorEvent) REQUIRE n.id IS UNIQUE",
  "CREATE CONSTRAINT FOR (n:Robot) REQUIRE n.id IS UNIQUE",
  "CREATE CONSTRAINT FOR (n:Task) REQUIRE n.id IS UNIQUE",
  "CREATE CONSTRAINT FOR (n:Workflow) REQUIRE n.id IS UNIQUE",
  "CREATE CONSTRAINT FOR (n:Order) REQUIRE n.id IS UNIQUE",
  "CREATE CONSTRAINT FOR (n:Customer) REQUIRE n.id IS UNIQUE",
  "CREATE CONSTRAINT FOR (n:Capability) REQUIRE n.id IS UNIQUE",
  "CREATE CONSTRAINT FOR (n:Zone) REQUIRE n.id IS UNIQUE",
];

async function createConstraint(query) {
  try {
    await session.run(query);
  } catch (error) {
    if (!/already|equivalent|exist/i.test(error.message)) throw error;
  }
}

async function run(query, rows) {
  await session.run(query, { rows });
}

try {
  for (const constraint of constraints) await createConstraint(constraint);

  await run("UNWIND $rows AS row MERGE (n:Zone {id: row.id}) SET n.name = row.name", zones);
  await run("UNWIND $rows AS row MERGE (n:Capability {id: row.id}) SET n.name = row.name", capabilities);
  await run("UNWIND $rows AS row MERGE (n:Robot {id: row.id}) SET n.name = row.name, n.status = row.status, n.workload = row.workload", robots);
  await run("UNWIND $rows AS row MERGE (n:Component {id: row.id}) SET n.name = row.name, n.type = row.type, n.status = row.status", components);
  await run("UNWIND $rows AS row MERGE (n:Task {id: row.id}) SET n.name = row.name", tasks);
  await run("UNWIND $rows AS row MERGE (n:Workflow {id: row.id}) SET n.name = row.name", workflows);
  await run("UNWIND $rows AS row MERGE (n:Order {id: row.id}) SET n.name = row.name, n.priority = row.priority", orders);
  await run("UNWIND $rows AS row MERGE (n:Customer {id: row.id}) SET n.name = row.name", customers);
  await run("UNWIND $rows AS row MERGE (n:Incident {id: row.id}) SET n.title = row.title, n.summary = row.summary, n.severity = row.severity, n.severityRank = row.severityRank, n.status = row.status, n.firstOccurredAt = coalesce(n.firstOccurredAt, row.observedAt), n.observedAt = row.observedAt", incidents);
  await run("UNWIND $rows AS row MERGE (n:MonitorEvent {id: row.id}) SET n.metric = row.metric, n.value = row.value, n.unit = row.unit, n.status = row.status, n.occurredAt = row.occurredAt, n.sequence = row.sequence", events);

  await run("UNWIND $rows AS row MATCH (a:Component {id: row.id}) MATCH (b:Robot {id: row.robotId}) MERGE (a)-[:INSTALLED_IN]->(b)", components);
  await run("UNWIND $rows AS row MATCH (a:Robot {id: row.from}) MATCH (b:Zone {id: row.to}) MERGE (a)-[:LOCATED_IN]->(b)", robotZones);
  await run("UNWIND $rows AS row MATCH (a:Robot {id: row.from}) MATCH (b:Task {id: row.to}) MERGE (a)-[:ASSIGNED_TO]->(b)", robotTasks);
  await run("UNWIND $rows AS row MATCH (a:Task {id: row.from}) MATCH (b:Workflow {id: row.to}) MERGE (a)-[r:PART_OF]->(b) SET r.sequence = row.sequence", taskWorkflows);
  await run("UNWIND $rows AS row MATCH (a:Workflow {id: row.from}) MATCH (b:Order {id: row.to}) MERGE (a)-[:FULFILLS]->(b)", workflowOrders);
  await run("UNWIND $rows AS row MATCH (a:Order {id: row.from}) MATCH (b:Customer {id: row.to}) MERGE (a)-[:FOR]->(b)", orderCustomers);
  await run("UNWIND $rows AS row MATCH (a:Task {id: row.from}) MATCH (b:Capability {id: row.to}) MERGE (a)-[:REQUIRES]->(b)", taskCapabilities);
  await run("UNWIND $rows AS row MATCH (a:Robot {id: row.from}) MATCH (b:Capability {id: row.to}) MERGE (a)-[:HAS_CAPABILITY]->(b)", robotCapabilities);
  await run("UNWIND $rows AS row MATCH (a:Incident {id: row.id}) MATCH (b:Component {id: row.componentId}) MERGE (a)-[:AFFECTS]->(b)", incidents);
  await run("UNWIND $rows AS row MATCH (a:Incident {id: row.incidentId}) MATCH (b:Task {id: row.taskId}) MERGE (a)-[:BLOCKS]->(b)", incidentTasks);
  await run("UNWIND $rows AS row MATCH (a:Incident {id: row.incidentId}) MATCH (b:MonitorEvent {id: row.id}) MERGE (a)-[:HAS_EVENT]->(b)", events);
  await run("UNWIND $rows AS row MATCH (a:MonitorEvent {id: row.id}) MATCH (b:Component {id: row.componentId}) MERGE (a)-[:OBSERVED_ON]->(b)", events);

  const counts = await session.run("MATCH (n) WITH count(n) AS nodes MATCH ()-[r]->() RETURN nodes, count(r) AS relationships");
  const record = counts.records[0];
  console.log(JSON.stringify({
    event: "seed_complete",
    nodes: record.get("nodes").toNumber(),
    relationships: record.get("relationships").toNumber(),
  }));
} finally {
  await session.close();
  await driver.close();
}
