export type Severity = "critical" | "high" | "medium" | "low";

export interface IncidentSummary {
  id: string;
  title: string;
  summary: string;
  severity: Severity;
  status: string;
  componentId: string;
  robotName: string;
  firstOccurredAt: string;
  observedAt: string;
  cumulativeDowntime: string;
}

export interface ComponentSummary {
  id: string;
  name: string;
  type: string;
  status: string;
  robotId: string;
  robotName: string;
}

export interface GraphStep {
  id: string;
  type: "incident" | "component" | "robot" | "task" | "workflow" | "order" | "customer";
  label: string;
  relationship?: string;
}

export interface ImpactPath {
  id: string;
  steps: GraphStep[];
}

export type WorkflowTaskState = "completed" | "blocked" | "waiting" | "simulated-risk" | "unaffected";

export interface WorkflowTask {
  id: string;
  name: string;
  sequence: number;
  state: WorkflowTaskState;
  impacted: boolean;
  robots: Array<{ id: string; name: string; impacted: boolean }>;
}

export interface WorkflowImpact {
  id: string;
  name: string;
  status: "at-risk" | "simulated-risk";
  progress: number | null;
  tasks: WorkflowTask[];
  orders: Array<{ id: string; name: string; customerId: string; customerName: string }>;
}

export interface RecoveryCandidate {
  id: string;
  name: string;
  zone: string;
  workload: number;
  sameZone: boolean;
  capabilities: string[];
}

export interface MonitorEvent {
  id: string;
  incidentId: string | null;
  metric: string;
  value: number;
  unit: string;
  status: string;
  occurredAt: string;
}

export interface DashboardData {
  selection: {
    mode: "incident" | "component";
    incident: IncidentSummary | null;
    component: ComponentSummary;
  };
  incidents: IncidentSummary[];
  components: ComponentSummary[];
  paths: ImpactPath[];
  workflows: WorkflowImpact[];
  metrics: {
    robots: number;
    tasks: number;
    orders: number;
    customers: number;
  };
  requiredCapabilities: string[];
  recoveryCandidates: RecoveryCandidate[];
  recentEvents: MonitorEvent[];
  generatedAt: string;
}

export interface GraphUpdatedEvent {
  sequence: number;
  incidentId: string;
  occurredAt: string;
}
