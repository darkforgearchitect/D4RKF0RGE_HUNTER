# D4RKF0RGE Command Center

The React and TypeScript dashboard is built with Vite and Tailwind CSS. It
includes the command-center overview, API-backed program search and filters
(platform, category, visibility, status, reward band), program creation,
editing and confirmed deletion, platform counts, and explicit service/readiness
states from the API.

## Run locally

1. Install Node.js 20.19+ and run `npm install` from `frontend`.
2. Start the Rust API and PostgreSQL database using
   [`backend/README.md`](../backend/README.md).
3. Run `npm run dev` from `frontend` and open the URL printed by Vite.

The Vite development server proxies `/api` and `/health` to
`http://127.0.0.1:8080`. Set `API_PROXY_TARGET` in the frontend environment to
override this address.

## Checks

- `npm run build` — TypeScript check and production bundle.
- `npm run lint` — Oxlint.

The Reporting Center supports saved report drafts with Markdown content and
draft, in-review, approved, and archived statuses. The Knowledge Library stores
searchable notes with categories and tags. The Knowledge Graph Explorer maps
directed, labeled relationships between library entries. The Capability Registry
catalogs developer packs, swarm orchestration plans with membership, and
assistant profiles; it does not execute packs, swarms, or assistants. Its
Developer tab filters packs, links agent profiles to packs with a proficiency,
and looks up which packs and agents cover a capability or language. The Blueprint
Registry catalogs development scaffolds and research engagement plans, with
optional links to developer packs, programs, and report drafts; it does not
generate projects or run workflows. Development Operations shows elite-team
swarm membership, language-pack coverage, blueprint inventory, and coverage
gaps in one panel. Workflow Center can link tasks to a developer pack or
blueprint and ranks Elite Development Team members first when suggesting
assignees; suggestions are recommendations only. Infrastructure Operations
includes an orchestrator registry for Task Scheduler, Workflow Engine, and
Event Bus status (catalog only). Pattern Library catalogs reusable engineering
and research patterns linked to packs (organizational memory; not applied
automatically). Layouts & deployments lists file-backed manifests from
`agents/` and `deployments/` without starting processes. The Agent Registry
catalogs responsibilities and capabilities; it does not execute agents or
report runtime activity. Other command-center modules remain roadmap items.
