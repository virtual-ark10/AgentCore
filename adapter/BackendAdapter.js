export class BackendAdapter {
	constructor({ operations = {} } = {}) {
		this.operations = new Map(Object.entries(operations))
	}

	registerOperation(name, handler) {
		if (!name || typeof name !== 'string') {
			throw new TypeError('Backend operation name must be a string.')
		}

		if (typeof handler !== 'function') {
			throw new TypeError(`Backend operation "${name}" must be a function.`)
		}

		this.operations.set(name, handler)
		return this
	}

	hasOperation(name) {
		return this.operations.has(name)
	}

	async execute(operation, input, context = {}) {
		const handler = this.operations.get(operation)

		if (!handler) {
			throw new Error(`Unknown backend operation: ${operation}`)
		}

		return await handler(input, context)
	}
}
