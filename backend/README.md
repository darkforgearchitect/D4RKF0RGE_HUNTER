# D4RKF0RGE API

The Axum API serves health and dashboard endpoints and the first persistent
program-directory slice. It requires Rust 1.89+ and PostgreSQL at startup; the
service applies the SQL migrations in `database/migrations` before listening.

## Run locally

1. Create a PostgreSQL database and set `DATABASE_URL` (see
   [`.env.example`](.env.example)). The application reads environment variables
   directly; export them in your shell before starting it.
2. From `backend`, run `cargo run`.

The server binds to `127.0.0.1:8080` by default. `API_HOST`, `API_PORT`, and
`RUST_LOG` can be overridden. The REST API has no authentication yet and should
not be exposed to an untrusted network. The MCP endpoint requires a strong
`MCP_API_TOKEN`; it returns `503` when no token is configured.

## Endpoints

- `GET /health/live` — process liveness.
- `GET /health/ready` — returns `503` until PostgreSQL is reachable.
- `POST /mcp` — authenticated Streamable HTTP MCP endpoint. Tools cover reading
  agents, developer capability packs, swarm plans and members, assistant
  profiles, knowledge, programs, knowledge relationships, lounge entries,
  workflow tasks, and report drafts;   filtering developer packs, listing their
  linked agents, and matching a capability or language to packs and agents;
  listing and updating development and research blueprints; creating developer
  packs, blueprints, swarm plans, swarm memberships, assistant profiles, lounge
  entries, and knowledge relationships; updating developer packs and linking
  agents to them; queuing or updating workflow tasks (including optional pack
  and blueprint handoffs) and report drafts; and suggesting workflow assignees
  with elite pack-linked agents preferred. Swarm and workflow records are
  bookkeeping only. The server does not execute agents, shell commands,
  security tools, proofs of concept, or patches.
  External MCP servers are not connected by this endpoint.
- `GET /api/metrics` — process uptime, API-host CPU, memory, and mounted-storage
  usage, plus PostgreSQL connectivity and event-bus, agent-runtime, and
  model-runtime health. Event-bus detail is enriched from the orchestrator
  registry when present. Service checks that are not integrated yet are
  explicitly marked `not_configured`; host samples are measured when requested
  and are not persisted.
- `GET /api/orchestrator` — list Task Scheduler, Workflow Engine, and Event Bus
  registry rows with status counts. `GET`/`PUT /api/orchestrator/{id}` retrieve
  or update status, summary, and detail. Catalog only; nothing is scheduled or
  executed (`execution: "not_started"`).
- Migration `0015_orchestrator_registry.sql` seeds the three orchestrator
  components.
- `GET /api/pattern-library`, `POST /api/pattern-library`,
  `GET`/`PUT`/`DELETE /api/pattern-library/{id}` — manage reusable pattern
  library entries (language, tags, body, optional pack/blueprint/knowledge
  links). Migration `0016_pattern_library.sql` seeds starter patterns.
  Catalog only; patterns are not applied or executed.
- `GET /api/agent-layouts`, `GET /api/agent-layouts/{id}` — list or retrieve JSON
  manifests from the repository `agents/` directory.
- `GET /api/deployments`, `GET /api/deployments/{id}` — list or retrieve JSON
  manifests from the repository `deployments/` directory. Both catalogs are
  file-backed registry metadata only (`execution: "not_started"`). Override the
  repo root with `D4RKF0RGE_ROOT` when the API does not run next to those folders.
- `GET /api/toolchain` — returns the static tool catalog with each tool marked
  `not_checked`; it does not inspect installed binaries or start tool processes.
- `GET /api/treasury` — returns the newest 100 ledger entries, lifetime totals
  grouped by currency, and the newest 50 audit events.
- `POST /api/treasury/entries` — append a manual income or expense record.
  Amounts must be positive with at most two decimal places; currency is a
  three-letter code, normalized to uppercase. Each record is immutable after
  creation; corrections should be entered as a separate offsetting record.
- `POST /api/treasury/entries/{id}/reconcile` — mark a pending record as
  reconciled. Record creation and reconciliation each produce an audit event.
  These endpoints record bookkeeping only; they do not move funds or identify
  an individual actor because authentication is not yet implemented.
- `GET /api/workflows` — list manually tracked workflow tasks and status totals.
- `POST /api/workflows` — add a task with an optional due date, priority,
  assigned agent profile, developer pack, and development blueprint.
- `GET /api/workflows/suggested-assignees` — recommend agent profiles for a
  handoff, preferring Elite Development Team members linked to the selected
  pack (or the blueprint's pack). Recommendations only.
- `GET /api/workflows/{id}`, `PUT /api/workflows/{id}`, and
  `DELETE /api/workflows/{id}` — retrieve, replace, or delete a task. Statuses
  are `queued`, `in_progress`, `blocked`, and `completed`; priorities are
  `low`, `normal`, `high`, and `urgent`. Deleting an agent, pack, or blueprint
  clears the matching optional references.
  Workflow records coordinate work only: they do not schedule jobs, invoke
  tools, or execute agents.
- `GET /api/developer-capabilities`, `POST /api/developer-capabilities`,
  `GET /api/developer-capabilities/{id}`,
  `PUT /api/developer-capabilities/{id}`, and
  `DELETE /api/developer-capabilities/{id}` — manage language-scoped developer
  capability packs. Names are unique (maximum 100 characters), languages are
  required (maximum 40), summaries are limited to 4,000 characters, and
  capabilities follow the same 20×40 limit as agent profiles. States are
  `planned`, `ready`, and `paused`. Packs are registry metadata only.
  Migrations seed packs for Rust, Python, TypeScript, React, PostgreSQL, Go,
  C++, and Solidity; seeds never overwrite packs with the same name.
  Migration `0012_elite_development_team.sql` seeds five development agent
  profiles, the Elite Development Team swarm (lead/follower), pack links with
  proficiency, and an Elite Development Assistant. Seeds skip rows that already
  exist by name or membership.
  The list accepts optional `q` (name or summary), `language`, `capability`
  (case-insensitive exact entry), and `status` filters plus `limit` (1–200,
  default 100) and `offset`. Each pack reports its linked `agent_count`.
- `GET /api/developer-capabilities/{id}/agents`,
  `POST /api/developer-capabilities/{id}/agents`, and
  `DELETE /api/developer-capabilities/{id}/agents/{agent_id}` — link agent
  profiles to a pack with a `learning`, `proficient` (default), or `expert`
  proficiency. Posting returns `201` for a new link and `200` when an existing
  link's proficiency is updated. Links are removed with their pack or agent.
- `GET /api/developer-capabilities/match?capability=…&language=…` — return the
  packs and agent profiles that cover a capability, a language, or both. Agents
  match through pack links or their own profile capabilities, and each result
  names its `source`. The response is a recommendation with
  `execution: "not_started"`; it does not assign or run anything.
- `GET /api/swarms`, `POST /api/swarms`, `GET /api/swarms/{id}`,
  `PUT /api/swarms/{id}`, and `DELETE /api/swarms/{id}` — manage swarm
  orchestration plans. Coordination modes are `manual`, `round_robin`, and
  `lead_follower`; plan states are `draft`, `staged`, `active`, `paused`, and
  `archived`. Plans document intended coordination only and never launch agents.
- `GET /api/swarms/{id}/members`, `POST /api/swarms/{id}/members`, and
  `DELETE /api/swarms/{swarm_id}/members/{member_id}` — assign or remove agent
  profiles from a swarm plan. Membership is registry metadata only.
- `GET /api/assistants`, `POST /api/assistants`, `GET /api/assistants/{id}`,
  `PUT /api/assistants/{id}`, and `DELETE /api/assistants/{id}` — manage
  assistant capability profiles with focus areas, optional preferred models,
  and capability lists. Profiles are registry metadata only.
- `GET /api/development-operations` — Development Operations overview for the
  Elite Development Team swarm and members, language-pack coverage with elite
  agent links, development blueprints, and coverage gaps (`pack_without_elite`,
  `language_without_blueprint`, `blueprint_without_pack`, `swarm_missing`).
  The response includes `execution: "not_started"` and never assigns or runs
  work.
- `GET /api/development-blueprints`, `POST /api/development-blueprints`,
  `GET /api/development-blueprints/{id}`,
  `PUT /api/development-blueprints/{id}`, and
  `DELETE /api/development-blueprints/{id}` — manage development blueprints with
  language, stack entries, outline steps, and an optional link to a developer
  capability pack. The list accepts `q`, `language`, `stack`, `status`,
  `pack_id`, `limit` (1–200, default 100), and `offset`. Migrations seed Axum,
  React, and Solidity blueprints; migration `0014_blueprint_coverage_gaps.sql`
  adds Python, TypeScript, PostgreSQL, Go, and C++ outlines so every language
  pack has at least one development blueprint. Blueprints are registry metadata
  only and never generate scaffolds.
- `GET /api/research-blueprints`, `POST /api/research-blueprints`,
  `GET /api/research-blueprints/{id}`, `PUT /api/research-blueprints/{id}`, and
  `DELETE /api/research-blueprints/{id}` — manage research engagement blueprints
  with planning and reporting steps and optional links to a program or report
  draft. The list accepts `q`, `engagement_focus`, `status`, `program_id`,
  `report_id`, `limit`, and `offset`. Seeds cover public, private, and VDP
  engagement templates. Blueprints document workflows only.
- `GET /api/agents` — list registered agent profiles. The response is marked
  `registry_only`; this endpoint does not execute agents or report runtime
  activity.
- `GET /api/agents/{id}`, `POST /api/agents`, `PUT /api/agents/{id}`, and
  `DELETE /api/agents/{id}` — retrieve, create, update, or delete an agent
  profile. Names are unique (maximum 100 characters), roles are required
  (maximum 80), descriptions are limited to 4,000 characters, models to 120,
  and capabilities to 20 entries of 40 characters each. Profile states are
  `planned`, `ready`, and `paused`.
- `GET /api/agent-lounge` — list manually curated discoveries, patterns,
  lessons, and handoffs, with counts by type.
- `GET /api/agent-lounge/events` — read-only WebSocket stream of experience
  create, update, and delete events. Clients should refresh the REST overview
  after `resync_required` or reconnecting. Events are relayed in-process; the
  REST overview remains the source of truth. The stream relays shared records;
  it does not start or execute agents.
- `POST /api/agent-lounge` and `PUT /api/agent-lounge/{id}` — create or replace
  an experience entry. `kind` must be `discovery`, `pattern`, `lesson`, or
  `handoff`; title is required (maximum 160 characters), content is required
  (maximum 8,000 characters), and optional `agent_id` and `knowledge_item_id`
  references must exist.
- `GET /api/agent-lounge/{id}` and `DELETE /api/agent-lounge/{id}` — retrieve
  or delete an experience entry. These are shared records, not live agent
  messages or evidence of agent execution.
- `GET /api/programs` — list programs; supports `q`, `platform`, `category`,
  `visibility`, `status`, `min_reward`, `max_reward`, `limit` (1-100, default
  50), and `offset` (default 0).
- `POST /api/programs` — create a program. `name`, `platform`, and `category`
  are required; `reward_max` must be non-negative.
- `GET /api/programs/{id}`, `PUT /api/programs/{id}`, and
  `DELETE /api/programs/{id}` — retrieve, replace, or delete a program by UUID.
  Update requests use the same fields as create; omitted `status` preserves
  the current status.
- `GET /api/platforms` and `GET /api/platforms/{id}` — list registered
  platforms or retrieve one by UUID. The initial catalog is seeded with the
  platforms available in the Program Directory.
- `GET /api/reports` and `GET /api/reports/{id}` — list report drafts or
  retrieve one by UUID.
- `POST /api/reports` and `PUT /api/reports/{id}` — create or update a report
  title, Markdown body (up to 500,000 characters), and lifecycle status
  (`draft`, `in_review`, `approved`, or `archived`). Titles are required and
  limited to 200 characters.
- `DELETE /api/reports/{id}` — delete a report by UUID.
- `GET /api/knowledge-items` — list knowledge items with optional `q`,
  `category`, `limit` (1-100, default 50), and `offset` filters.
- `GET /api/knowledge-items/{id}`, `POST /api/knowledge-items`,
  `PUT /api/knowledge-items/{id}`, and `DELETE /api/knowledge-items/{id}` —
  retrieve, create, update, or delete knowledge items. Titles are required
  (maximum 200 characters), summaries are limited to 20,000 characters, and
  categories are limited to 80 characters. Each item supports up to 20 tags
  with a maximum of 40 characters each.
- `GET /api/knowledge-relations` — list knowledge relationships, optionally
  filtered by `item_id`; `limit` is 1-200 (default 100) and `offset` defaults
  to 0.
- `POST /api/knowledge-relations` and `DELETE /api/knowledge-relations/{id}` —
  create or remove a directed relationship between two knowledge items.
  Relationships cannot point to the same item, and labels are required with
  an 80-character maximum. Duplicate links return `409`; deleting a knowledge
  item removes its associated relationships.

Validated input errors return `400`; malformed or incomplete JSON is rejected
by Axum with `422`. Missing programs, agents, knowledge items, and relationships
return `404`; duplicate agent names and knowledge relationships return `409`.
Database failures return a generic `500` response while the underlying error is
logged.
