# AgentCore

**AgentCore** is an ESM JavaScript orchestration layer for SaaS “action agents”.

It turns user requests into **validated tool calls**, with **confirmation/safety gates**, maintains **evented history + summaries**, supports an **OpenRouter LLM adapter**, and can optionally persist **sessions/events/memory** to MongoDB via Mongoose.

## What This Is For

- Add a “do it for me” copilot to a SaaS app with **auditable**, **safe** backend actions
- Keep an append-only trail of: user queries → tool calls → confirmations → results
- Separate concerns cleanly: orchestration vs app state vs backend operations

This is not a browser automation framework. It’s a backend/app workflow orchestration loop.

## Features

- **Orchestration loop**: step-by-step tool execution with status + history events
- **Adapters**: clean boundary between app state and backend operations
- **Tool registry**: explicit, validated tools (no “call any endpoint”)
- **Safety**: risk classification + confirmation gating for mutating actions
- **LLM**: OpenRouter adapter (env-based), plus pluggable LLM interface
- **Persistence (optional)**: Mongo models for sessions, events, summaries, and durable memory

## Install

```bash
npm install
```

## Environment Variables

### OpenRouter

- `OPENROUTER_API_KEY`
- `OPENROUTER_MODEL`
- `OPENROUTER_BASE_URL` (optional, default `https://openrouter.ai/api/v1`)
- `OPENROUTER_APP_NAME` (optional)
- `OPENROUTER_SITE_URL` (optional)

### MongoDB (optional persistence)

- `MONGODB_URI`
- `MONGODB_DB_NAME` (optional)

## Project Layout

```text
AgentCore/
  core/        # orchestration loop
  adapter/     # app state + backend boundary
  tools/       # tool helpers (done, ask_user, backend tool wrappers)
  types/       # runtime validation + redaction + history helpers
  llm/         # OpenRouter adapter (pluggable)
  db/          # Mongo connector (shared)
  models/      # Mongoose models (sessions/events/memory/summaries)
```

## Quick Start (Smoke Test)

```bash
node --input-type=module -e "import { AgentCore } from './AgentCore/core/AgentCore.js'; console.log(typeof AgentCore)"
```

## Minimal Usage Example

This example:

- uses a dummy LLM that immediately returns `done`
- provides an `AppAdapter` state resolver
- disables persistence (no Mongo needed)

```js
import { AgentCore } from './AgentCore/core/AgentCore.js'
import { AppAdapter } from './AgentCore/adapter/AppAdapter.js'

const llm = {
  invoke: async () => ({ toolName: 'done', input: { success: true, message: 'Hello from AgentCore' } }),
}

const appAdapter = new AppAdapter({
  stateResolver: async () => ({
    session: { userId: 'u1', role: 'admin', tenantId: 't1' },
    location: { area: 'dashboard', route: '/home', view: 'home' },
    selection: { entityIds: [] },
    appState: {},
    constraints: { readOnlyMode: false, blockers: [], warnings: [] },
    capabilities: { enabledTools: ['done', 'ask_user'], confirmationRequiredTools: [] },
    historyContext: { recentUserQueries: [], recentToolCalls: [] },
  }),
})

const agent = new AgentCore({
  appAdapter,
  llm,
  persistence: { enabled: false },
})

const result = await agent.execute('Say hello')
console.log(result)
```

## OpenRouter LLM Adapter

`AgentCore/llm/OpenRouterLlmAdapter.js` reads config from env:

- `OPENROUTER_API_KEY`
- `OPENROUTER_MODEL`

Usage:

```js
import { OpenRouterLlmAdapter } from './AgentCore/llm/index.js'
const llm = OpenRouterLlmAdapter.fromEnv()
```

## Persistence (MongoDB)

Persistence is **optional** and controlled by:

- `persistence.enabled` in `new AgentCore({ ... })`, or
- automatically enabled when `MONGODB_URI` is set

When enabled, AgentCore will write:

- `AgentSession`: session lifecycle
- `AgentEvent`: append-only redacted event stream
- `AgentSummary`: rolling summary
- `AgentMemory`: session-scoped `latest_summary`

## Safety Notes

- Prefer **business-level tools** (e.g. `create_invoice`) over generic tools (e.g. `call_endpoint`)
- Require confirmations for any mutating tool (billing, deletes, sends, bulk actions)
- Do not rely on prompts alone for safety: enforce policy in code

