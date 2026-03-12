import { createEnvironmentState, validateEnvironmentState } from '../types/state.js'
import { BackendAdapter } from './BackendAdapter.js'

export class AppAdapter extends EventTarget {
	constructor({ stateResolver, backendAdapter, initialState } = {}) {
		super()

		this.stateResolver = stateResolver ?? null
		this.backendAdapter = backendAdapter ?? new BackendAdapter()
		this.initialState = createEnvironmentState(initialState)
	}

	async getEnvironmentState(runtimeContext = {}) {
		if (!this.stateResolver) {
			return validateEnvironmentState(createEnvironmentState(this.initialState))
		}

		const resolvedState = await this.stateResolver(runtimeContext)
		return validateEnvironmentState(createEnvironmentState(resolvedState))
	}

	getBackendAdapter() {
		return this.backendAdapter
	}

	emitEvent(type, detail = {}) {
		this.dispatchEvent(new CustomEvent(type, { detail }))
	}
}
