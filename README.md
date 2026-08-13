# OpsGraph

OpsGraph is a graph-powered operations explorer for manufacturing teams. It shows how a failed component can affect robots, tasks, workflows, customer orders, and customers, then ranks available robots that could take over the affected work.

Built for the WEXA AI graph database take-home with React Router, React, TypeScript, Express, SCSS Modules, CognoDB, and the official Neo4j JavaScript driver.

## Submission links

- **Live demo:** [ops-graph.faridamirulloh.web.id](https://ops-graph.faridamirulloh.web.id/)
- **Screen recording:** [Watch the OpsGraph demo](https://drive.google.com/file/d/1ZMZvPK_Ea6hkZFQf15lafxIrKhW7Wna8/view?usp=sharing)

## What you can explore

- Select an active incident or simulate a component failure.
- Trace impact from a component through factory work to customer orders.
- Compare incident, workflow map, and workflow execution views.
- Inspect blocked and downstream tasks.
- Find replacement robots that meet every required capability.
- Watch synthetic monitor updates arrive without refreshing the page.

## Why a graph database?

Operational impact is a relationship problem. The important question is not only which component failed, but what that component is connected to: its robot, assigned tasks, workflows, orders, and customers.

In a relational database, that investigation requires several join tables and increasingly complex queries as new dependency types are added. In a graph database, the dependency chain is stored directly and queried as a traversal. The same model also makes recovery matching natural: follow a failed robot's work to its required capabilities, then find available robots connected to all of them.

## Data model

```mermaid
graph LR
  I[Incident] -->|AFFECTS| C[Component]
  I -->|BLOCKS| T[Task]
  I -->|HAS_EVENT| E[MonitorEvent]
  E -->|OBSERVED_ON| C
  C -->|INSTALLED_IN| R[Robot]
  R -->|ASSIGNED_TO| T
  T -->|PART_OF sequence| W[Workflow]
  W -->|FULFILLS| O[Order]
  O -->|FOR| U[Customer]
  T -->|REQUIRES| P[Capability]
  R -->|HAS_CAPABILITY| P
  R -->|LOCATED_IN| Z[Zone]
```

| Node | Main properties |
| --- | --- |
| `Incident` | `id`, `title`, `summary`, `severity`, `severityRank`, `status`, `firstOccurredAt`, `observedAt` |
| `MonitorEvent` | `id`, `metric`, `value`, `unit`, `status`, `occurredAt`, `sequence` |
| `Component` | `id`, `name`, `type`, `status` |
| `Robot` | `id`, `name`, `status`, `workload` |
| `Task` | `id`, `name` |
| `Workflow` | `id`, `name` |
| `Order` | `id`, `name`, `priority` |
| `Customer`, `Capability`, `Zone` | `id`, `name` |

The realistic synthetic seed contains **113 nodes** and **192 relationships** across 10 robots, 30 components, 15 tasks, 5 workflows, 10 orders, 7 customers, 4 incidents, and 20 monitor-event slots. Unique constraints and `MERGE` make seeding idempotent.

## Screenshots

### Incident impact graph

![Incident impact graph](incident-graph.png)

### Workflow impact map

![Workflow impact map](workflow-map-implementation.png)

### Workflow execution

![Workflow execution](workflow-execution-implementation.png)

## Architecture

```mermaid
flowchart LR
  B[Browser] <-->|React Router data requests| A[Express and React Router SSR]
  B <-->|Server-sent events| A
  A --> Q[Parameterized query layer]
  Q --> D[(CognoDB over Bolt TLS)]
  S[Synthetic monitor] -->|Transactional updates| D
  S -->|graph-updated after commit| A
```

- React Router loaders keep database access on the server.
- `neo4j-driver` connects to CognoDB over `bolt+s://`.
- Runtime query values are passed as parameters; seed rows use `UNWIND $rows`.
- A deterministic simulator updates existing event slots every 12 seconds.
- Server-sent events notify the browser after a transaction commits; the browser then revalidates from CognoDB.
- Database failures are logged and rendered as a user-facing `503` state.

## Project structure

```text
app/
  components/          Graph, workflow, and recovery views
  lib/db.server.ts     CognoDB driver and sessions
  lib/ops.server.ts    Parameterized read queries and result mapping
  lib/monitor.server.ts  Synthetic transactional updates
  routes/dashboard.tsx Route validation, loading/error states, and dashboard UI
scripts/
  seed.mjs             Idempotent realistic seed data
  smoke.mjs            End-to-end graph and query checks
server/
  app.ts               Express, SSE, health check, and shutdown lifecycle
compose.yaml           Production container and optional Cloudflare tunnel
```

## Set up CognoDB Cloud

1. Create an account at [console.cognodb.com/signup](https://console.cognodb.com/signup).
2. Create a free `c0` instance and choose a region.
3. Save the generated password immediately; CognoDB shows it only once.
4. Keep these connection details:
   - URI: `bolt+s://<instance-id>.databases.cognodb.cloud:443`
   - Username: `cognodb`
   - Password: the generated instance password

The free tier provides burstable 0.5 vCPU, 256 MB RAM, 1 GB disk, and up to 200 connections. OpsGraph uses a maximum application pool of 20 connections and a small fixed dataset.

## Run locally

Requirements:

- Node.js 22.22 or newer
- pnpm 10 through Corepack
- A running CognoDB instance

1. Create a local `.env` file from `.env.example` and replace the CognoDB placeholders:

   ```dotenv
   PORT=3100
   COGNODB_URI=bolt+s://<instance-id>.databases.cognodb.cloud:443
   COGNODB_USERNAME=cognodb
   COGNODB_PASSWORD=<your-password>
   SIMULATOR_ENABLED=true
   TUNNEL_TOKEN=replace-me
   ```

   `.env` and `.env.production` are ignored by Git and Docker. Never commit credentials or tunnel tokens.

2. Install dependencies and load the sample graph:

   ```sh
   corepack pnpm install
   corepack pnpm seed
   ```

3. Start the development server:

   ```sh
   corepack pnpm dev
   ```

4. Open [http://localhost:3100](http://localhost:3100). The default view loads incident `INC-1042`.

Useful scenarios:

- `/?incident=INC-1042` — critical servo incident with two compatible recovery robots.
- `/?incident=INC-1031` — camera incident with no compatible recovery robot.
- `/?component=CMP-R03-SERVO` — component failure simulation.
- `/?incident=INC-1042&view=workflow-map&workflow=WF-02` — affected workflow map.
- `/?incident=INC-1042&view=workflow-execution&workflow=WF-02` — task execution state.

Set `SIMULATOR_ENABLED=false` to keep the seeded data static.

## Main graph queries

### Multi-hop customer impact

This five-hop traversal starts from a selected component and returns every affected task, workflow, order, and customer:

```cypher
MATCH (c:Component {id: $componentId})-[:INSTALLED_IN]->(r:Robot)
      -[:ASSIGNED_TO]->(t:Task)-[:PART_OF]->(w:Workflow)
      -[:FULFILLS]->(o:Order)-[:FOR]->(customer:Customer)
RETURN c, r, t, w, o, customer
ORDER BY t.id, o.id
```

For an incident selection, OpsGraph first follows `(:Incident)-[:AFFECTS]->(:Component)`, making the complete incident-to-customer path six relationships long.

### Recovery matching

OpsGraph follows the failed robot's tasks to their required capabilities, then finds available robots and their capabilities:

```cypher
MATCH (c:Component {id: $componentId})-[:INSTALLED_IN]->(failed:Robot)
      -[:LOCATED_IN]->(failedZone:Zone)
MATCH (candidate:Robot)-[:LOCATED_IN]->(zone:Zone)
MATCH (candidate)-[:HAS_CAPABILITY]->(cap:Capability)
WHERE candidate.id <> failed.id AND candidate.status = 'available'
RETURN candidate, zone, failedZone, cap
```

Candidates must provide every capability required by the affected tasks. They are ranked by same-zone availability, then workload, then name. Expressing the same many-to-many capability coverage and path context in a relational schema would require several join tables, grouping, and set comparison.

### Workflow execution state

The workflow query combines ordered `PART_OF.sequence` relationships with optional incident `BLOCKS` relationships. The server marks earlier tasks completed, directly blocked tasks blocked, and downstream tasks waiting. Component simulations use `simulated-risk` instead of inventing real execution progress.

All user-selected IDs are validated and passed separately from the Cypher text:

```js
await session.run(query, { componentId });
```

## Verification

Run the static checks:

```sh
corepack pnpm typecheck
corepack pnpm build
```

Run the database smoke check against the configured CognoDB instance:

```sh
corepack pnpm smoke
```

The smoke command seeds twice and verifies idempotent counts, workflow ordering, blocked-task mappings, the six-relationship customer path, recovery ranking, an empty recovery state, downtime formatting, parameterized lookup, and fixed event-slot rotation.

## Production deployment

The repository includes a multi-stage Docker image and Compose configuration. Compose binds the app to host loopback on port `3100` and can expose it through an outbound Cloudflare Tunnel.

1. Create `.env.production` from `.env.example` and set the real CognoDB credentials and `TUNNEL_TOKEN`.
2. In Cloudflare Zero Trust, create a remotely managed tunnel and route a public hostname to `http://ops-graph:3100`.
3. Select the local or remote Docker context that should host the application.
4. Deploy with the current Docker context:

   ```sh
   corepack pnpm deploy
   ```

5. Confirm the application and tunnel are running:

   ```sh
   docker compose --env-file .env.production ps
   ```

The deployment command builds the image, seeds CognoDB, and starts both Compose services. TLS terminates at Cloudflare; credentials remain environment variables.

## Runtime and failure behavior

- `GET /events` provides SSE with a 3-second retry hint and 15-second heartbeats.
- `GET /healthz` reports process health without restarting the container during a database outage.
- Invalid query parameters return `400`; missing selections return `404`; CognoDB failures return a recoverable `503` page.
- Loading, filtered-empty, no-path, no-recovery, and database-error states are rendered explicitly.
- `SIGTERM` and `SIGINT` stop the simulator, close SSE responses and the Neo4j driver, then exit within the Compose grace period.
- Logs are structured JSON on standard output.
