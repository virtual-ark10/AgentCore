import { defineTool, indexTools } from '../types/tools.js'

export function createDoneTool() {
	return defineTool({
		name: 'done',
		description: 'Finish the task and return a final response to the user.',
		kind: 'support',
		mutating: false,
		requiresConfirmation: false,
		validate(input) {
			const normalized = ensureObject(input)
			return {
				success: normalized.success !== false,
				message: String(normalized.message ?? ''),
			}
		},
		async execute(_context, input) {
			return input
		},
	})
}

export function createAskUserTool() {
	return defineTool({
		name: 'ask_user',
		description: 'Ask the user a clarifying question before continuing.',
		kind: 'support',
		mutating: false,
		requiresConfirmation: false,
		validate(input) {
			const normalized = ensureObject(input)
			return {
				question: String(normalized.question ?? ''),
			}
		},
		async execute(context, input) {
			if (typeof context.onAskUser !== 'function') {
				throw new Error('ask_user requires an onAskUser callback.')
			}

			const answer = await context.onAskUser(input.question)
			return {
				question: input.question,
				answer: answer == null ? '' : String(answer),
			}
		},
	})
}

export function createBackendTool({
	name,
	description,
	operation,
	kind = 'query',
	mutating = false,
	requiresConfirmation = mutating,
	validate,
}) {
	return defineTool({
		name,
		description,
		kind,
		mutating,
		requiresConfirmation,
		validate(input) {
			return typeof validate === 'function' ? validate(input) : ensureObject(input)
		},
		async execute(context, input) {
			if (!context.backendAdapter || typeof context.backendAdapter.execute !== 'function') {
				throw new Error(`Tool "${name}" requires a backendAdapter with an execute method.`)
			}

			return await context.backendAdapter.execute(operation, input, context)
		},
	})
}

export function createAgentTools(customTools = []) {
	const tools = [createDoneTool(), createAskUserTool(), ...customTools]
	return indexTools(tools)
}

function ensureObject(value) {
	if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
		return value
	}

	return {}
}
