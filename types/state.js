export const ENVIRONMENT_STATE_VERSION = '1.0.0'

/**
 * @typedef {Object} EnvironmentState
 * @property {string} version
 * @property {{ userId: string, role: string, tenantId?: string | undefined }} session
 * @property {{ area: string, route?: string | undefined, view?: string | undefined }} location
 * @property {{ entityType?: string | undefined, entityId?: string | undefined, entityIds: string[] }} selection
 * @property {Record<string, unknown>} appState
 * @property {{ readOnlyMode: boolean, blockers: string[], warnings: string[] }} constraints
 * @property {{ enabledTools: string[], confirmationRequiredTools: string[] }} capabilities
 * @property {{ recentUserQueries: string[], recentToolCalls: string[] }} historyContext
 */

export function createEnvironmentState(overrides = {}) {
	return {
		version: ENVIRONMENT_STATE_VERSION,
		session: {
			userId: 'anonymous',
			role: 'unknown',
			tenantId: undefined,
			...(overrides.session ?? {}),
		},
		location: {
			area: 'unknown',
			route: undefined,
			view: undefined,
			...(overrides.location ?? {}),
		},
		selection: {
			entityType: undefined,
			entityId: undefined,
			entityIds: [],
			...(overrides.selection ?? {}),
		},
		appState: {
			...(overrides.appState ?? {}),
		},
		constraints: {
			readOnlyMode: false,
			blockers: [],
			warnings: [],
			...(overrides.constraints ?? {}),
		},
		capabilities: {
			enabledTools: [],
			confirmationRequiredTools: [],
			...(overrides.capabilities ?? {}),
		},
		historyContext: {
			recentUserQueries: [],
			recentToolCalls: [],
			...(overrides.historyContext ?? {}),
		},
	}
}

export function isPlainObject(value) {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function validateEnvironmentState(state) {
	if (!isPlainObject(state)) {
		throw new TypeError('Environment state must be an object.')
	}

	if (!isPlainObject(state.session)) {
		throw new TypeError('Environment state.session must be an object.')
	}

	if (typeof state.session.userId !== 'string' || typeof state.session.role !== 'string') {
		throw new TypeError('Environment state.session.userId and role must be strings.')
	}

	if (!isPlainObject(state.location) || typeof state.location.area !== 'string') {
		throw new TypeError('Environment state.location.area must be a string.')
	}

	if (!isPlainObject(state.selection) || !Array.isArray(state.selection.entityIds)) {
		throw new TypeError('Environment state.selection.entityIds must be an array.')
	}

	if (!isPlainObject(state.appState)) {
		throw new TypeError('Environment state.appState must be an object.')
	}

	if (!isPlainObject(state.constraints)) {
		throw new TypeError('Environment state.constraints must be an object.')
	}

	if (!Array.isArray(state.constraints.blockers) || !Array.isArray(state.constraints.warnings)) {
		throw new TypeError('Environment state constraints must use blockers and warnings arrays.')
	}

	if (!isPlainObject(state.capabilities)) {
		throw new TypeError('Environment state.capabilities must be an object.')
	}

	if (
		!Array.isArray(state.capabilities.enabledTools) ||
		!Array.isArray(state.capabilities.confirmationRequiredTools)
	) {
		throw new TypeError('Environment state capabilities must expose tool arrays.')
	}

	if (!isPlainObject(state.historyContext)) {
		throw new TypeError('Environment state.historyContext must be an object.')
	}

	if (
		!Array.isArray(state.historyContext.recentUserQueries) ||
		!Array.isArray(state.historyContext.recentToolCalls)
	) {
		throw new TypeError('Environment state historyContext must use arrays.')
	}

	return state
}
