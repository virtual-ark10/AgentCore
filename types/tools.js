/**
 * @typedef {Object} AgentTool
 * @property {string} name
 * @property {string} description
 * @property {'query' | 'mutation' | 'support'} kind
 * @property {boolean} mutating
 * @property {boolean} requiresConfirmation
 * @property {(input: unknown) => unknown} [validate]
 * @property {(context: Record<string, unknown>, input: unknown) => Promise<unknown>} execute
 */

export function defineTool(tool) {
	validateToolDefinition(tool)
	return Object.freeze(tool)
}

export function validateToolDefinition(tool) {
	if (typeof tool !== 'object' || tool === null) {
		throw new TypeError('Tool definition must be an object.')
	}

	if (!tool.name || typeof tool.name !== 'string') {
		throw new TypeError('Tool definition requires a string name.')
	}

	if (!tool.description || typeof tool.description !== 'string') {
		throw new TypeError(`Tool "${tool.name}" requires a description.`)
	}

	if (!['query', 'mutation', 'support'].includes(tool.kind)) {
		throw new TypeError(`Tool "${tool.name}" must declare kind: query, mutation, or support.`)
	}

	if (typeof tool.mutating !== 'boolean') {
		throw new TypeError(`Tool "${tool.name}" must declare mutating as a boolean.`)
	}

	if (typeof tool.requiresConfirmation !== 'boolean') {
		throw new TypeError(`Tool "${tool.name}" must declare requiresConfirmation as a boolean.`)
	}

	if (tool.validate !== undefined && typeof tool.validate !== 'function') {
		throw new TypeError(`Tool "${tool.name}" validate must be a function when provided.`)
	}

	if (typeof tool.execute !== 'function') {
		throw new TypeError(`Tool "${tool.name}" execute must be a function.`)
	}
}

export function indexTools(tools) {
	return new Map(tools.map((tool) => [tool.name, tool]))
}

export function validateToolInput(tool, input) {
	return typeof tool.validate === 'function' ? tool.validate(input) : input
}
