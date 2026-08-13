import { openWriteSession } from "./db.server";
import { errorDetails, log } from "./log.server";
import type { GraphUpdatedEvent } from "./types";

const templates = [
  { incidentId: "INC-1042", metric: "servo_temperature", value: 88.4, unit: "°C", status: "critical", componentStatus: "fault", workload: 82 },
  { incidentId: "INC-1038", metric: "grip_pressure", value: 41.2, unit: "kPa", status: "warning", componentStatus: "degraded", workload: 67 },
  { incidentId: "INC-1031", metric: "camera_confidence", value: 61.8, unit: "%", status: "warning", componentStatus: "degraded", workload: 54 },
  { incidentId: "INC-1027", metric: "battery_voltage", value: 21.7, unit: "V", status: "warning", componentStatus: "degraded", workload: 73 },
  { incidentId: "INC-1042", metric: "servo_vibration", value: 12.6, unit: "mm/s", status: "critical", componentStatus: "fault", workload: 84 },
  { incidentId: "INC-1038", metric: "grip_cycle_variance", value: 18.3, unit: "%", status: "warning", componentStatus: "degraded", workload: 69 },
  { incidentId: "INC-1031", metric: "camera_frame_loss", value: 14.1, unit: "%", status: "warning", componentStatus: "degraded", workload: 57 },
  { incidentId: "INC-1027", metric: "battery_discharge", value: 7.8, unit: "%/h", status: "warning", componentStatus: "degraded", workload: 76 },
] as const;

export function createSimulator(onUpdate: (event: GraphUpdatedEvent) => void) {
  let interval: NodeJS.Timeout | undefined;
  let sequence = 0;
  let transactionRunning = false;

  async function tick() {
    if (transactionRunning) return;
    transactionRunning = true;
    const nextSequence = sequence + 1;
    const template = templates[(nextSequence - 1) % templates.length];
    const occurredAt = new Date().toISOString();
    const eventId = `EV-${template.incidentId}-${((nextSequence - 1) % 5) + 1}`;
    let session: ReturnType<typeof openWriteSession> | undefined;

    try {
      session = openWriteSession();
      await session.executeWrite((transaction) =>
        transaction.run(
          `
            MATCH (i:Incident {id: $incidentId})-[:AFFECTS]->(c:Component)
                  -[:INSTALLED_IN]->(r:Robot)
            MATCH (i)-[:HAS_EVENT]->(e:MonitorEvent {id: $eventId})
            WITH i, c, r, e, coalesce(i.firstOccurredAt, i.observedAt, $occurredAt) AS firstOccurredAt
            SET i.firstOccurredAt = firstOccurredAt,
                i.observedAt = $occurredAt,
                c.status = $componentStatus,
                r.workload = $workload,
                e.metric = $metric,
                e.value = $value,
                e.unit = $unit,
                e.status = $status,
                e.occurredAt = $occurredAt,
                e.sequence = $sequence
            RETURN i.id AS incidentId
          `,
          { ...template, occurredAt, eventId, sequence: nextSequence },
        ),
      );
      sequence = nextSequence;
      log("info", "simulator_transaction_committed", {
        sequence,
        incidentId: template.incidentId,
        eventId,
      });
      onUpdate({ sequence, incidentId: template.incidentId, occurredAt });
    } catch (error) {
      log("error", "simulator_transaction_failed", {
        incidentId: template.incidentId,
        ...errorDetails(error),
      });
    } finally {
      await session?.close();
      transactionRunning = false;
    }
  }

  return {
    start() {
      if (process.env.SIMULATOR_ENABLED === "false" || interval) return;
      interval = setInterval(() => void tick(), 12_000);
      log("info", "simulator_started", { intervalMs: 12_000 });
    },
    stop() {
      if (!interval) return;
      clearInterval(interval);
      interval = undefined;
      log("info", "simulator_stopped");
    },
  };
}
