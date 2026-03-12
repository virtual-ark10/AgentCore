import {
	HISTORY_EVENT_TYPES,
	createHistoryEvent,
	createSafetyDecision,
	redactHistory,
	summarizeHistory,
	validateEnvironmentState,
	validateSafetyDecision,
	validateToolInput,
} from '../types/index.js'
import { connectDb } from '../db/connectDb.js'
import { AgentEvent, AgentMemory, AgentSession, AgentSummary } from '../models/index.js'
import { createAgentTools } from '../tools/index.js'

export class AgentCore extends EventTarget {
	constructor({
		appAdapter,
		llm,
		systemPrompt = '',
		tools = [],
		maxSteps = 8,
		confirmationPolicy,
		persistence = {},
	} = {}) {
		super()

		if (!appAdapter || typeof appAdapter.getEnvironmentState !== 'function') {
			throw new TypeError('AgentCore requires an appAdapter with getEnvironmentState().')
		}

		this.appAdapter = appAdapter
		this.backendAdapter =
			typeof appAdapter.getBackendAdapter === 'function' ? appAdapter.getBackendAdapter() : null
		this.llm = llm ?? null
		this.systemPrompt = systemPrompt
		this.maxSteps = maxSteps
		this.confirmationPolicy = confirmationPolicy ?? defaultConfirmationPolicy
		this.tools = createAgentTools(tools)
		this.history = []
		this.status = 'idle'
		this._stopRequested = false
		this.sessionId = createSessionId()
		this.persistence = {
			enabled: persistence.enabled ?? Boolean(process.env.MONGODB_URI),
			connectOptions: persistence.connectOptions ?? {},
			channel: persistence.channel ?? 'web',
			metadata: persistence.metadata ?? {},
			tags: Array.isArray(persistence.tags) ? persistence.tags : [],
		}
		this._persistenceReady = false
		this._persistedEventIds = new Set()
	}

	setSystemPrompt(systemPrompt) {
		this.systemPrompt = String(systemPrompt ?? '')
	}

	registerTool(tool) {
		this.tools.set(tool.name, tool)
		return this
	}

	stop() {
		this._stopRequested = true
	}

	getRedactedHistory() {
		return redactHistory(this.history)
	}

	buildPrompt({ userQuery, state, step }) {
		return {
			systemPrompt: this.systemPrompt,
			userRequest: userQuery,
			step,
			environmentState: state,
			historySummary: summarizeHistory(this.history),
			availableTools: Array.from(this.tools.values()).map((tool) => ({
				name: tool.name,
				description: tool.description,
				kind: tool.kind,
				mutating: tool.mutating,
				requiresConfirmation: tool.requiresConfirmation,
			})),
		}
	}

	async execute(userQuery, { onAskUser, onConfirm, signal } = {}) {
		if (!this.llm || typeof this.llm.invoke !== 'function') {
			throw new TypeError('AgentCore requires an llm with an invoke(prompt) method.')
		}

		if (!userQuery || typeof userQuery !== 'string') {
			throw new TypeError('AgentCore.execute requires a non-empty userQuery string.')
		}

		this._stopRequested = false
		this.history = []
		this.sessionId = createSessionId()
		this._persistenceReady = false
		this._persistedEventIds = new Set()
		this.#setStatus('running')
		await this.#pushHistory(HISTORY_EVENT_TYPES.USER_QUERY, { text: userQuery })

		try {
			for (let step = 0; step < this.maxSteps; step++) {
				this.#assertNotStopped(signal)

				const state = validateEnvironmentState(
					await this.appAdapter.getEnvironmentState({
						userQuery,
						step,
						history: this.getRedactedHistory(),
					})
				)

				await this.#ensurePersistenceReady(state, userQuery)

				await this.#pushHistory(HISTORY_EVENT_TYPES.STATE_SNAPSHOT, {
					step,
					state: {
						session: state.session,
						location: state.location,
						selection: state.selection,
						constraints: state.constraints,
					},
				})

				const prompt = this.buildPrompt({ userQuery, state, step })
				const modelResult = await this.llm.invoke(prompt, {
					signal,
					tools: Array.from(this.tools.values()),
				})
				const choice = normalizeModelChoice(modelResult)
				const tool = this.tools.get(choice.toolName)

				if (!tool) {
					throw new Error(`Model selected unknown tool: ${choice.toolName}`)
				}

				const validatedInput = validateToolInput(tool, choice.input)
				const safetyDecision = validateSafetyDecision(
					await this.confirmationPolicy({
						tool,
						input: validatedInput,
						state,
						userQuery,
						history: this.getRedactedHistory(),
					})
				)

				await this.#pushHistory(HISTORY_EVENT_TYPES.TOOL_CALL, {
					step,
					toolName: tool.name,
					input: validatedInput,
					safetyDecision,
				})

				if (!safetyDecision.allowed) {
					return this.#finalize(false, safetyDecision.reason ?? 'Action blocked by safety policy.')
				}

				if (safetyDecision.requiresConfirmation) {
					await this.#pushHistory(HISTORY_EVENT_TYPES.CONFIRMATION_REQUESTED, {
						step,
						toolName: tool.name,
						input: validatedInput,
						riskLevel: safetyDecision.riskLevel,
						reason: safetyDecision.reason,
					})

					const approved = typeof onConfirm === 'function'
						? Boolean(
								await onConfirm({
									toolName: tool.name,
									input: validatedInput,
									riskLevel: safetyDecision.riskLevel,
									reason: safetyDecision.reason,
								})
							)
						: false

					await this.#pushHistory(HISTORY_EVENT_TYPES.CONFIRMATION_RECEIVED, {
						step,
						toolName: tool.name,
						approved,
					})

					if (!approved) {
						return this.#finalize(false, `Confirmation denied for "${tool.name}".`)
					}
				}

				const result = await tool.execute(
					{
						agent: this,
						appAdapter: this.appAdapter,
						backendAdapter: this.backendAdapter,
						state,
						history: this.getRedactedHistory(),
						userQuery,
						onAskUser,
					},
					validatedInput
				)

				await this.#pushHistory(HISTORY_EVENT_TYPES.TOOL_RESULT, {
					step,
					toolName: tool.name,
					result,
				})

				if (tool.name === 'done') {
					return this.#finalize(Boolean(result.success), String(result.message ?? ''))
				}
			}

			return this.#finalize(false, 'Step limit reached before the task was completed.')
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error)
			await this.#pushHistory(HISTORY_EVENT_TYPES.ERROR, { message })
			return await this.#finalize(false, message)
		}
	}

	#assertNotStopped(signal) {
		if (this._stopRequested) {
			throw new Error('Task stopped by caller.')
		}

		if (signal?.aborted) {
			throw new Error('Task aborted by signal.')
		}
	}

	async #pushHistory(type, payload) {
		const event = createHistoryEvent(type, payload)
		this.history.push(event)
		this.dispatchEvent(new Event('historychange'))

		await this.#persistEvent(event)
	}

	async #finalize(success, message) {
		await this.#pushHistory(HISTORY_EVENT_TYPES.FINAL_RESPONSE, { success, message })
		this.#setStatus(success ? 'completed' : 'error')

		await this.#persistFinalState({ success, message })

		return {
			success,
			message,
			history: this.getRedactedHistory(),
		}
	}

	async #ensurePersistenceReady(state, userQuery) {
		if (!this.persistence.enabled || this._persistenceReady) {
			return
		}

		await connectDb(this.persistence.connectOptions)

		await AgentSession.findOneAndUpdate(
			{ sessionId: this.sessionId },
			{
				$set: {
					userId: state.session.userId,
					tenantId: state.session.tenantId ?? null,
					status: 'active',
					channel: this.persistence.channel,
					lastActiveAt: new Date(),
					currentRoute: state.location.route ?? '',
					currentArea: state.location.area ?? '',
					metadata: {
						...this.persistence.metadata,
						initialUserQuery: userQuery,
					},
					tags: this.persistence.tags,
				},
				$setOnInsert: {
					sessionId: this.sessionId,
					startedAt: new Date(),
				},
			},
			{ upsert: true, new: true }
		)

		this._persistenceReady = true

		for (const historicalEvent of this.history) {
			await this.#persistEvent(historicalEvent)
		}
	}

	async #persistEvent(event) {
		if (!this.persistence.enabled || !this._persistenceReady || this._persistedEventIds.has(event.id)) {
			return
		}

		const redactedEvent = redactHistory([event])[0]
		const latestStateSnapshot = getLatestStateSnapshot(this.history)

		const session = latestStateSnapshot?.payload?.state?.session ?? {}
		const tenantId = session.tenantId ?? null
		const userId = session.userId ?? 'anonymous'
		const location = latestStateSnapshot?.payload?.state?.location ?? {}

		await AgentEvent.create({
			sessionId: this.sessionId,
			userId,
			tenantId,
			type: redactedEvent.type,
			step: getStepFromPayload(redactedEvent.payload),
			toolName: redactedEvent.payload?.toolName ?? null,
			message: deriveEventMessage(redactedEvent),
			payload: redactedEvent.payload,
			redacted: true,
			createdAt: new Date(redactedEvent.timestamp),
		})
		this._persistedEventIds.add(event.id)

		await AgentSession.findOneAndUpdate(
			{ sessionId: this.sessionId },
			{
				$set: {
					userId,
					tenantId,
					lastActiveAt: new Date(),
					currentRoute: location.route ?? '',
					currentArea: location.area ?? '',
				},
			}
		)
	}

	async #persistFinalState({ success, message }) {
		if (!this.persistence.enabled || !this._persistenceReady) {
			return
		}

		const latestStateSnapshot = getLatestStateSnapshot(this.history)
		const session = latestStateSnapshot?.payload?.state?.session ?? {}
		const tenantId = session.tenantId ?? null
		const userId = session.userId ?? 'anonymous'
		const recentToolNames = this.history
			.filter((event) => event.type === HISTORY_EVENT_TYPES.TOOL_CALL)
			.map((event) => event.payload?.toolName)
			.filter(Boolean)
			.slice(-10)
		const summary = summarizeHistory(this.getRedactedHistory(), 20).join('\n')
		const lastUserQuery = this.history.find((event) => event.type === HISTORY_EVENT_TYPES.USER_QUERY)?.payload
			?.text ?? ''
		const finalStatus = success ? 'completed' : 'error'

		await Promise.all([
			AgentSession.findOneAndUpdate(
				{ sessionId: this.sessionId },
				{
					$set: {
						userId,
						tenantId,
						status: finalStatus,
						lastActiveAt: new Date(),
						endedAt: new Date(),
					},
				}
			),
			AgentSummary.findOneAndUpdate(
				{ sessionId: this.sessionId },
				{
					$set: {
						userId,
						tenantId,
						status: finalStatus,
						lastUserQuery,
						summary,
						openLoops: success ? [] : [message],
						recentToolNames,
						lastModel: this.llm?.model ?? '',
						lastSyncedAt: new Date(),
					},
				},
				{ upsert: true, new: true }
			),
			AgentMemory.findOneAndUpdate(
				{
					userId,
					tenantId,
					scope: 'session',
					sessionId: this.sessionId,
					namespace: 'agent',
					key: 'latest_summary',
				},
				{
					$set: {
						value: {
							status: finalStatus,
							lastUserQuery,
							summary,
							recentToolNames,
						},
						source: 'agent-core',
						lastUsedAt: new Date(),
					},
				},
				{ upsert: true, new: true }
			),
		])
	}

	#setStatus(status) {
		if (this.status !== status) {
			this.status = status
			this.dispatchEvent(new Event('statuschange'))
		}
	}
}

function normalizeModelChoice(result) {
	if (!result || typeof result !== 'object') {
		throw new TypeError('Model result must be an object.')
	}

	if (result.toolCall && typeof result.toolCall.name === 'string') {
		return {
			toolName: result.toolCall.name,
			input: result.toolCall.args ?? {},
		}
	}

	if (result.action && typeof result.action.tool === 'string') {
		return {
			toolName: result.action.tool,
			input: result.action.input ?? {},
		}
	}

	if (typeof result.toolName === 'string') {
		return {
			toolName: result.toolName,
			input: result.input ?? {},
		}
	}

	throw new Error('Model result must include toolCall.name, action.tool, or toolName.')
}

async function defaultConfirmationPolicy({ tool, state }) {
	if (state.constraints?.readOnlyMode && tool.mutating) {
		return createSafetyDecision({
			allowed: false,
			requiresConfirmation: false,
			riskLevel: 'high',
			reason: 'The app is currently in read-only mode.',
		})
	}

	if (Array.isArray(state.constraints?.blockers) && state.constraints.blockers.length > 0 && tool.mutating) {
		return createSafetyDecision({
			allowed: false,
			requiresConfirmation: false,
			riskLevel: 'high',
			reason: `Action blocked: ${state.constraints.blockers.join('; ')}`,
		})
	}

	return createSafetyDecision({
		allowed: true,
		requiresConfirmation: Boolean(tool.requiresConfirmation),
		riskLevel: tool.requiresConfirmation ? 'medium' : 'none',
	})
}

function createSessionId() {
	return `session_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

function getLatestStateSnapshot(history) {
	for (let index = history.length - 1; index >= 0; index--) {
		if (history[index]?.type === HISTORY_EVENT_TYPES.STATE_SNAPSHOT) {
			return history[index]
		}
	}

	return null
}

function getStepFromPayload(payload) {
	return Number.isInteger(payload?.step) ? payload.step : null
}

function deriveEventMessage(event) {
	switch (event.type) {
		case HISTORY_EVENT_TYPES.USER_QUERY:
			return `User asked: ${event.payload?.text ?? ''}`.trim()
		case HISTORY_EVENT_TYPES.TOOL_CALL:
			return `Tool called: ${event.payload?.toolName ?? 'unknown'}`
		case HISTORY_EVENT_TYPES.TOOL_RESULT:
			return `Tool completed: ${event.payload?.toolName ?? 'unknown'}`
		case HISTORY_EVENT_TYPES.CONFIRMATION_REQUESTED:
			return `Confirmation requested for ${event.payload?.toolName ?? 'unknown'}`
		case HISTORY_EVENT_TYPES.CONFIRMATION_RECEIVED:
			return `Confirmation ${event.payload?.approved ? 'approved' : 'denied'}`
		case HISTORY_EVENT_TYPES.ERROR:
			return String(event.payload?.message ?? 'Unknown error')
		case HISTORY_EVENT_TYPES.FINAL_RESPONSE:
			return String(event.payload?.message ?? '')
		default:
			return event.type
	}
}
