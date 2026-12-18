# Platform status map

Maps the Unified Multi-Agent Research & Program Intelligence Platform vision to
what exists in this repository today.

**Boundary:** command-center surfaces are **registry / bookkeeping only** unless
a row explicitly says otherwise. Agents, analysis tools, scaffolds, and Ollama
are **not executed** by the API.

## Dashboard modules

| Vision module | Status | Notes |
| --- | --- | --- |
| Executive Command Center | Partial | Overview metrics, agents, toolchain, platforms |
| Program Intelligence Center | Live | Search/filters for platform, category, visibility, status, reward band |
| Security Toolchain Center | Live (catalog) | Static tools marked `not_checked` |
| Agent Lounge | Live | Experiences + local WS event stream; no agent runtime |
| Knowledge Graph Explorer | Live | Items + directed relations |
| Reporting Center | Live | Draft lifecycle only |
| Treasury Operations | Live | Ledger + reconcile bookkeeping |
| Infrastructure Operations | Live | Host samples + service stubs; orchestrator registry |
| Development Operations | Live | Elite swarm coverage + blueprint gaps |
| Pattern Library | Live | Organizational memory catalog |
| Layouts & deployments | Live | File-backed `agents/` + `deployments/` manifests |
| Workflow Center | Live | Manual tasks + pack/blueprint handoffs; suggestions only |

## Architecture layers

| Vision layer | Status | Notes |
| --- | --- | --- |
| Frontend (React/TS/Vite/Tailwind) | Live | Command-center panels |
| API (Rust/Axum/SQLx) | Live | REST + Streamable HTTP MCP |
| Orchestrator (scheduler / workflow engine / event bus) | Registry | Seeded catalog; no scheduling or durable bus |
| Agents / models runtime | Not started | Profiles and layouts only |
| PostgreSQL | Live | Primary store + migrations |
| Knowledge graph | Live | Relational edges in Postgres |
| Vector storage / RAG / Ollama | Not started | Called out in lab deployment notes only |
| Object storage | Not started | — |
| Tauri desktop | Not started | — |
| Auth / WebSockets (beyond lounge) | Partial | MCP token auth; lounge broadcast WS |

## Multi-agent development languages

Packs exist for Rust, Python, TypeScript, React, PostgreSQL, Go, C++, Solidity.
Each language pack now has at least one development blueprint. Elite Development
Team members are linked across packs.

## Roadmap phases (condensed)

1. **Foundation** — in progress (repo, Rust, Node, Postgres).
2. **Backend services** — REST live; WebSockets partial; authentication deferred.
3. **Frontend** — primary panels live.
4. **Agent systems** — registries + layouts only; runtime/event bus not wired.
5. **Command center** — most modules present as registries; deepen telemetry and
   collaboration next without crossing the no-execution boundary.

## Success criteria checklist

- [x] Centralized operational dashboard (overview + panels)
- [x] Agent coordination framework (registry + swarm plans + layouts)
- [x] Program intelligence directory
- [x] Knowledge graph management
- [x] Real-time telemetry (host samples; service stubs)
- [x] Analytics & reporting (report drafts; treasury)
- [x] Research operations tracking (workflows, research blueprints)
- [ ] Sustainable long-term architecture (ongoing — auth, durable bus, AI layer)
