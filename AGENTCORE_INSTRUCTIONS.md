# AgentCore Build Instructions

## Purpose
Build an `AgentCore` orchestration layer for the current SaaS application.

`AgentCore` should bridge:

- user input
- system prompt and app instructions
- environment state snapshots
- backend operations and internal tools
- memory/history of user interactions
- final response output to the user
- confirmation and safety logic for risky actions

This is a good idea if the current app has:

- repeatable workflows
- backend operations that can be safely wrapped as tools
- a need for natural-language control or copilots
- enough domain rules to justify an orchestration layer

This is a bad idea if the app mostly needs simple search/chat with no actions, or if backend actions are too unsafe or too loosely defined.

## Core Principle
Do not copy `page-agent` literally.

Copy the pattern:

- structured system prompt
- structured environment state
- typed tool registry
- adapter boundary between generic agent logic and app-specific operations
- append-only history with compact summaries
- explicit confirmation/safety gates

Rewrite for this app:

- the system prompt
- the environment state format
- the tool list
- the adapter layer
- confirmation/safety logic

## Folder Name
Create and use the folder `AgentCore`.

Recommended internal structure:

```text
AgentCore/
  README.md
  AGENTCORE_INSTRUCTIONS.md
  prompts/
    system.md
    output-contract.md
  db/
    connectDb.js
  types/
    state.js
    tools.js
    history.js
    safety.js
  core/
    AgentCore.js
    PromptBuilder.js
    ToolRegistry.js
    HistoryManager.js
    ConfirmationPolicy.js
  adapter/
    AppAdapter.js
    BackendAdapter.js
    index.js
  tools/
    index.js
    queryTools.js
    mutationTools.js
    supportTools.js
  models/
    AgentSession.js
    AgentEvent.js
    AgentMemory.js
    AgentSummary.js
    index.js
  docs/
    tool-catalog.md
    state-format.md
    safety-model.md
```

If the current codebase already has a good architecture location for this, place the implementation there but preserve the same module responsibilities.

## What AgentCore Must Do
`AgentCore` is the orchestration layer, not the raw business logic layer.

Responsibilities:

- accept a user request
- load current app context
- build a structured prompt
- expose only approved tools to the model
- decide when a tool call requires confirmation
- maintain step history and condensed memory
- call backend and app adapters
- return a final user-facing response
- expose events/logs for UI and debugging

Non-responsibilities:

- raw database access without validation
- directly embedding unsafe business rules in prompt text only
- bypassing app permissions
- doing irreversible actions without policy checks

## Implementation Order
Implement in this order.

1. Audit the current app.
2. Define the system prompt for this app.
3. Define the environment state format.
4. Define the adapter layer.
5. Define the tool list.
6. Define confirmation and safety logic.
7. Implement history and memory behavior.
8. Implement the orchestration loop.
9. Add observability and tests.

## 1. Audit The Current App
Before writing `AgentCore`, inspect the current app and document:

- primary entities
- user roles and permission boundaries
- core workflows
- destructive operations
- operations that already exist in backend services
- frontend state sources
- APIs that can be wrapped as tools
- actions that should never be fully autonomous

Create `AgentCore/docs/tool-catalog.md` with:

- tool name
- business purpose
- input shape
- read-only vs mutating
- confirmation required or not
- permission checks required
- failure cases

## 2. System Prompt Requirements
Create `AgentCore/prompts/system.md`.

The system prompt must be aligned to the current app, not generic browser automation.

It must define:

- the assistant's role in the product
- allowed behaviors
- forbidden behaviors
- when to ask clarifying questions
- when to use tools vs answer directly
- when to require confirmation
- how to report partial failure
- output style for the user

The system prompt must include:

- domain vocabulary for the current app
- business constraints
- role/permission awareness
- preference for structured tool use over hallucinated answers
- explicit instruction to never invent backend state

It must not include:

- browser-specific wording unless the app actually needs it
- generic claims about capabilities the current app does not have
- permission assumptions

Edge cases for the system prompt:

- ambiguous user request
- user asks for an action they do not have permission for
- user requests a destructive change
- required app context is missing
- tool returns partial data
- multiple valid actions are possible

## 3. Environment State Format Requirements
Create `AgentCore/types/state.js` and `AgentCore/docs/state-format.md`.

The environment state format is the structured snapshot of what the agent can see and reason over.

Minimum required fields:

- current user identity or role context
- current workspace, tenant, or account
- current page or product area
- relevant selected entity IDs
- recent user actions
- app-visible state relevant to the current request
- available tool capability summary
- warnings or blockers

Recommended TypeScript shape:

```ts
export interface EnvironmentState {
  session: {
    userId: string
    role: string
    tenantId?: string
  }
  location: {
    area: string
    route?: string
    view?: string
  }
  selection: {
    entityType?: string
    entityId?: string
    entityIds?: string[]
  }
  appState: Record<string, unknown>
  constraints: {
    readOnlyMode?: boolean
    blockers: string[]
    warnings: string[]
  }
  capabilities: {
    enabledTools: string[]
    confirmationRequiredTools: string[]
  }
  historyContext: {
    recentUserQueries: string[]
    recentToolCalls: string[]
  }
}
```

Requirements:

- must be serializable
- must avoid leaking secrets
- must be concise enough for prompt context
- must be stable across requests
- must make permission constraints visible

Edge cases:

- missing tenant or workspace
- stale selected entity
- user opens multiple tabs or contexts
- app state is too large to include fully
- conflicting frontend state vs backend truth

If state is large, summarize it before prompt injection.

## 4. Adapter Layer Requirements
Create `AgentCore/adapter/AppAdapter.js` and `AgentCore/adapter/BackendAdapter.js`.

The adapter layer isolates `AgentCore` from app implementation details.

`AppAdapter` responsibilities:

- gather environment state
- read current route/view
- read selected entities
- read user and tenant context
- surface frontend-only warnings/blockers
- optionally dispatch UI events

`BackendAdapter` responsibilities:

- call approved backend operations
- normalize backend responses
- map backend errors into agent-safe errors
- enforce auth/session boundaries

Recommended interfaces:

```ts
export interface AppAdapter {
  getEnvironmentState(): Promise<EnvironmentState>
  emitEvent?(event: AgentEvent): void
}

export interface BackendAdapter {
  execute<TInput = unknown, TOutput = unknown>(
    operation: string,
    input: TInput
  ): Promise<TOutput>
}
```

Requirements:

- no prompt-building logic inside adapters
- no LLM logic inside adapters
- adapters should be deterministic and testable
- adapters must not silently swallow backend failures

Edge cases:

- expired auth
- network timeouts
- entity deleted between selection and action
- backend returns validation errors
- backend operation succeeds but partial side effects occur

## 5. Tool List Requirements
Create `AgentCore/tools/index.js` and split tools by responsibility.

Every tool must have:

- name
- description
- typed input schema
- execution function
- read-only or mutating classification
- confirmation metadata

Recommended categories:

- `query` tools: search, fetch, inspect, explain
- `mutation` tools: create, update, delete, submit, send
- `support` tools: ask user, request confirmation, summarize history, done

Tool design rules:

- prefer business-level tools over low-level primitives
- avoid giant multi-purpose tools
- do not expose direct raw SQL or unsafe admin endpoints unless absolutely necessary
- tools should map to app concepts the model can reason about

Good tool examples:

- `search_customers`
- `get_invoice_details`
- `create_draft_invoice`
- `update_subscription_plan`
- `send_followup_email`
- `request_user_confirmation`
- `done`

Bad tool examples:

- `call_any_endpoint`
- `run_any_query`
- `execute_arbitrary_code`

Edge cases:

- duplicate records returned from search
- tool input references an entity that no longer exists
- tool succeeds but downstream job is async
- tool requires a missing field not present in user request
- tool changes state in a way that requires refresh before next step

## 6. Confirmation And Safety Logic Requirements
Create `AgentCore/core/ConfirmationPolicy.js` and `AgentCore/types/safety.js`.

This is mandatory.

Do not rely on prompt wording alone for safety.

Implement a policy layer that classifies tools and requests by risk.

Minimum risk levels:

- `none`
- `low`
- `medium`
- `high`
- `critical`

Require explicit confirmation for:

- deletes
- sends
- billing changes
- permission changes
- irreversible submissions
- bulk operations
- actions affecting external customers

Recommended policy shape:

```ts
export interface SafetyDecision {
  allowed: boolean
  requiresConfirmation: boolean
  riskLevel: 'none' | 'low' | 'medium' | 'high' | 'critical'
  reason?: string
}
```

The policy must evaluate:

- user permissions
- tool type
- target entity count
- reversibility
- monetary impact
- external side effects

Edge cases:

- user asks for "delete all"
- model chooses wrong entity after fuzzy search
- bulk action spans multiple tenants
- user confirms once, but context changes before execution
- retry causes duplicated mutation

For mutating tools, require idempotency keys where possible.

## 7. History And Memory Requirements
Create `AgentCore/core/HistoryManager.js` and `AgentCore/types/history.js`.

Track:

- raw user query
- normalized task/request
- tool calls
- tool outputs
- safety decisions
- confirmation responses
- final user response

Recommended event types:

- `user_query`
- `state_snapshot`
- `tool_call`
- `tool_result`
- `confirmation_requested`
- `confirmation_received`
- `error`
- `final_response`

Requirements:

- append-only event log
- compact summary for prompt reuse
- redact secrets before persistence
- separate internal logs from user-visible output

Edge cases:

- repeated similar user queries
- context window too small for full history
- user changes their mind mid-task
- long-running workflows with multiple confirmations

When history becomes large:

- keep full audit log internally
- create a rolling summary for LLM context

## 7.1 Persistence Requirements
Use a shared MongoDB connection module instead of standalone model-level connection code.

Create:

- `AgentCore/db/connectDb.js`
- `AgentCore/models/AgentSession.js`
- `AgentCore/models/AgentEvent.js`
- `AgentCore/models/AgentMemory.js`
- `AgentCore/models/AgentSummary.js`

Persistence rules:

- model files define schemas and models only
- connection logic lives only in `connectDb.js`
- repositories, services, or orchestration hooks call `await connectDb()` before database operations
- read `MONGODB_URI` from env
- optionally read `MONGODB_DB_NAME` from env
- keep all files as ESM JavaScript

Recommended collections:

- `AgentSession`: lifecycle for one user session
- `AgentEvent`: append-only event log for queries, tool calls, confirmations, and errors
- `AgentMemory`: durable key-value memory for user, tenant, or session scoped facts
- `AgentSummary`: rolling summary for compact LLM context reuse

Persistence edge cases:

- duplicate events during retries
- partial writes after a failed action
- stale session state after reconnect
- PII or secrets accidentally stored in raw payloads
- long-term memory entries that become invalid

Persistence policy:

- persist audit-worthy events and summaries
- redact secrets before writing to the database
- avoid using raw user input as the only long-term memory format
- prefer summaries and structured facts for durable memory
- add TTL or explicit retention rules where required by the product

## 8. Orchestration Loop Requirements
Create `AgentCore/core/AgentCore.js`.

The loop should:

1. accept a user request
2. load environment state
3. build prompt from prompt + state + compact history
4. invoke model
5. validate tool choice and inputs
6. run safety policy
7. request confirmation if required
8. execute tool through adapter
9. write events to history
10. repeat until done
11. return final user response

Required runtime behavior:

- one validated action at a time
- explicit status transitions
- abort/cancel support
- safe handling of retries
- clean final output contract

Do not:

- let the model directly mutate backend state without policy checks
- skip state refresh after impactful mutations
- trust model-selected entities without validation

## 9. Output To User Requirements
Create `AgentCore/prompts/output-contract.md`.

The user-facing response contract should define:

- how success is reported
- how partial completion is reported
- how failures are reported
- what detail level to use by default
- when to ask a follow-up question

User output should be:

- concise
- factual
- explicit about what action was taken
- explicit about uncertainty
- explicit when confirmation is required

## Coding Agent Instructions
When implementing `AgentCore` for the current app, do the following:

1. Inspect current routes, services, permissions, and primary workflows.
2. Infer the real app entities and replace placeholder examples with actual domain names.
3. Write `system.md` specifically for this product's workflows and safety boundaries.
4. Design `EnvironmentState` from the app's real session, route, entity, and backend context.
5. Build tool definitions around approved backend operations only.
6. Implement `AppAdapter` and `BackendAdapter` as the only bridge to app state and operations.
7. Implement confirmation policy before enabling mutating tools.
8. Add tests for high-risk actions, ambiguous selection, and retries.
9. Keep orchestration logic generic and business logic in tools/adapters.

## Minimum Test Matrix
The coding agent must add tests for:

- simple read-only query
- mutation requiring confirmation
- denied mutation without permission
- stale selected entity
- backend validation error
- retry after transient backend failure
- duplicate confirmation prevention
- final response after partial success

## Decision
Yes, this is a good idea if you want a reusable orchestration layer for your SaaS.

It becomes especially strong when:

- your backend already exposes clear service boundaries
- your product has repetitive workflows
- you want auditable AI actions instead of free-form chat

It becomes risky when:

- your operations are poorly typed
- permissions are inconsistent
- you expect the model to replace backend validation

The right implementation is:

- thin, typed, auditable orchestration
- strong adapters
- explicit confirmation rules
- domain-level tools

Not:

- a giant prompt plus unrestricted backend access
