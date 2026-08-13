import process from "node:process";
import assert from "node:assert/strict";
import neo4j from "neo4j-driver";
import { formatDowntime } from "../app/lib/time.ts";

try {
  process.loadEnvFile?.(".env");
} catch {
  // Environment variables may already be supplied by the shell or container.
}

const { COGNODB_URI: uri, COGNODB_USERNAME: username, COGNODB_PASSWORD: password } = process.env;
if (!uri || !username || !password) throw new Error("CognoDB credentials are required");

const driver = neo4j.driver(uri, neo4j.auth.basic(username, password));
const session = driver.session();
const asNumber = (value) => neo4j.isInt(value) ? value.toNumber() : Number(value);

async function count(query, parameters = {}) {
  const result = await session.run(query, parameters);
  return asNumber(result.records[0].get("total"));
}

async function compatibleRobots(componentId) {
  const requiredResult = await session.run(`
    MATCH (c:Component {id: $componentId})-[:INSTALLED_IN]->(:Robot)
          -[:ASSIGNED_TO]->(:Task)-[:REQUIRES]->(cap:Capability)
    RETURN DISTINCT cap.id AS id
  `, { componentId });
  const required = new Set(requiredResult.records.map((record) => record.get("id")));
  const candidateResult = await session.run(`
    MATCH (c:Component {id: $componentId})-[:INSTALLED_IN]->(failed:Robot)-[:LOCATED_IN]->(failedZone:Zone)
    MATCH (candidate:Robot)-[:LOCATED_IN]->(zone:Zone)
    MATCH (candidate)-[:HAS_CAPABILITY]->(cap:Capability)
    WHERE candidate.id <> failed.id AND candidate.status = 'available'
    RETURN candidate.id AS id, candidate.workload AS workload, zone.id AS zoneId,
           failedZone.id AS failedZoneId, cap.id AS capabilityId
  `, { componentId });
  const grouped = new Map();
  for (const record of candidateResult.records) {
    const id = record.get("id");
    const candidate = grouped.get(id) ?? {
      id,
      workload: asNumber(record.get("workload")),
      sameZone: record.get("zoneId") === record.get("failedZoneId"),
      capabilities: new Set(),
    };
    candidate.capabilities.add(record.get("capabilityId"));
    grouped.set(id, candidate);
  }
  return [...grouped.values()]
    .filter((candidate) => required.size && [...required].every((id) => candidate.capabilities.has(id)))
    .sort((a, b) => Number(b.sameZone) - Number(a.sameZone) || a.workload - b.workload);
}

try {
  assert.equal(formatDowntime("2026-08-11T00:00:00.000Z", "2026-08-11T00:00:30.000Z"), "<1m", "sub-minute downtime must remain readable");
  assert.equal(formatDowntime("2026-08-11T00:00:00.000Z", "2026-08-13T04:15:00.000Z"), "2d 4h 15m", "downtime must span days and hours");
  assert.equal(formatDowntime("2026-08-11T00:01:00.000Z", "2026-08-11T00:00:00.000Z"), "<1m", "future occurrence times must clamp to zero");
  assert.equal(await count("MATCH (n) RETURN count(n) AS total"), 113, "seed must preserve node count");
  assert.equal(await count("MATCH ()-[r]->() RETURN count(r) AS total"), 192, "seed must preserve relationship count");
  assert.equal(await count(`
    MATCH (:Task)-[membership:PART_OF]->(workflow:Workflow)
    WITH workflow, count(membership) AS total, count(DISTINCT membership.sequence) AS uniqueSequences,
         min(membership.sequence) AS firstSequence, max(membership.sequence) AS lastSequence
    WHERE total = uniqueSequences AND firstSequence = 1 AND lastSequence = total
    RETURN count(workflow) AS total
  `), 5, "every workflow must have a contiguous task sequence");
  assert.equal(await count("MATCH (:Incident)-[:BLOCKS]->(:Task) RETURN count(*) AS total"), 5, "incidents must identify blocked tasks");
  assert.equal(await count("MATCH (i:Incident) WHERE i.firstOccurredAt IS NOT NULL RETURN count(i) AS total"), 4, "every incident must preserve its first occurrence");
  assert.equal(await count(`
    MATCH (:Incident {id: 'INC-1042'})-[:BLOCKS]->(:Task {id: 'TASK-13'})
    MATCH (:Incident {id: 'INC-1038'})-[:BLOCKS]->(:Task {id: 'TASK-07'})
    MATCH (:Incident {id: 'INC-1038'})-[:BLOCKS]->(:Task {id: 'TASK-08'})
    MATCH (:Incident {id: 'INC-1031'})-[:BLOCKS]->(:Task {id: 'TASK-06'})
    MATCH (:Incident {id: 'INC-1027'})-[:BLOCKS]->(:Task {id: 'TASK-11'})
    RETURN count(*) AS total
  `), 1, "incident-to-task block mappings must be preserved");
  assert.ok(await count(`
    MATCH (:Incident {id: 'INC-1042'})-[:AFFECTS]->(:Component)-[:INSTALLED_IN]->(:Robot)
          -[:ASSIGNED_TO]->(:Task)-[:PART_OF]->(:Workflow)-[:FULFILLS]->(:Order)-[:FOR]->(customer:Customer)
    RETURN count(customer) AS total
  `) > 0, "critical incident must reach a customer in six relationships");

  const servoCandidates = await compatibleRobots("CMP-R03-SERVO");
  assert.deepEqual(servoCandidates.map((candidate) => candidate.id), ["R04", "R08"], "same-zone candidate must rank first");
  assert.deepEqual(await compatibleRobots("CMP-R05-VISION"), [], "camera incident must have no recovery candidate");
  assert.equal(await count("MATCH (i:Incident {id: $id}) RETURN count(i) AS total", { id: "INC-DOES-NOT-EXIST" }), 0);

  const before = await count("MATCH (e:MonitorEvent) RETURN count(e) AS total");
  const updateResult = await session.executeWrite((transaction) => transaction.run(`
    MATCH (i:Incident {id: $incidentId})-[:HAS_EVENT]->(e:MonitorEvent {id: $eventId})
    WITH i, e, i.firstOccurredAt AS firstOccurredAt
    SET i.firstOccurredAt = coalesce(i.firstOccurredAt, i.observedAt, $occurredAt),
        i.observedAt = $occurredAt,
        e.metric = $metric, e.value = $value, e.occurredAt = $occurredAt, e.sequence = $sequence
    RETURN e.id AS id, i.firstOccurredAt = firstOccurredAt AS preserved
  `, {
    incidentId: "INC-1042",
    eventId: "EV-INC-1042-1",
    metric: "smoke_probe",
    value: 1,
    occurredAt: new Date().toISOString(),
    sequence: 999,
  }));
  assert.equal(updateResult.records[0].get("preserved"), true, "simulator updates must not change the first occurrence");
  assert.equal(await count("MATCH (e:MonitorEvent) RETURN count(e) AS total"), before, "simulator must rotate existing event slots");

  console.log(JSON.stringify({ event: "smoke_complete", status: "passed", checks: 15 }));
} finally {
  await session.close();
  await driver.close();
}
