export const HISTORY_EVENT_TYPES = Object.freeze({
	USER_QUERY: 'user_query',
	STATE_SNAPSHOT: 'state_snapshot',
	TOOL_CALL: 'tool_call',
	TOOL_RESULT: 'tool_result',
	CONFIRMATION_REQUESTED: 'confirmation_requested',
	CONFIRMATION_RECEIVED: 'confirmation_received',
	ERROR: 'error',
	FINAL_RESPONSE: 'final_response',
})

/**
 * @typedef {Object} HistoryEvent
 * @property {string} id
 * @property {string} type
 * @property {number} timestamp
 * @property {Record<string, unknown>} payload
 */

export function createHistoryEvent(type, payload = {}) {
	return {
		id: createEventId(type),
		type,
		timestamp: Date.now(),
		payload,
	}
}

export function createEventId(type) {
	return `${type}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
}

export function summarizeHistory(events, limit = 12) {
	return events.slice(-limit).map((event) => {
		const payload = event.payload ?? {}

		switch (event.type) {
			case HISTORY_EVENT_TYPES.USER_QUERY:
				return `User asked: ${payload.text ?? ''}`.trim()
			case HISTORY_EVENT_TYPES.TOOL_CALL:
				return `Tool called: ${payload.toolName ?? 'unknown'}`
			case HISTORY_EVENT_TYPES.TOOL_RESULT:
				return `Tool result: ${payload.toolName ?? 'unknown'} => ${stringifyBrief(payload.result)}`
			case HISTORY_EVENT_TYPES.CONFIRMATION_REQUESTED:
				return `Confirmation requested for ${payload.toolName ?? 'unknown'}`
			case HISTORY_EVENT_TYPES.CONFIRMATION_RECEIVED:
				return `Confirmation ${payload.approved ? 'approved' : 'denied'}`
			case HISTORY_EVENT_TYPES.ERROR:
				return `Error: ${payload.message ?? 'Unknown error'}`
			case HISTORY_EVENT_TYPES.FINAL_RESPONSE:
				return `Final response: ${payload.message ?? ''}`.trim()
			default:
				return `${event.type}: ${stringifyBrief(payload)}`
		}
	})
}

export function redactHistory(events) {
	return events.map((event) => ({
		...event,
		payload: redactValue(event.payload),
	}))
}

export function redactValue(value) {
	if (Array.isArray(value)) {
		return value.map((item) => redactValue(item))
	}

	if (typeof value !== 'object' || value === null) {
		return value
	}

	return Object.fromEntries(
		Object.entries(value).map(([key, nestedValue]) => {
			if (/(secret|token|password|apiKey|authorization)/i.test(key)) {
				return [key, '[REDACTED]']
			}

			return [key, redactValue(nestedValue)]
		})
	)
}

function stringifyBrief(value) {
	if (typeof value === 'string') {
		return value
	}

	try {
		return JSON.stringify(value)
	} catch {
		return '[Unserializable]'
	}
}
