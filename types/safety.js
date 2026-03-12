export const RISK_LEVELS = Object.freeze({
	NONE: 'none',
	LOW: 'low',
	MEDIUM: 'medium',
	HIGH: 'high',
	CRITICAL: 'critical',
})

/**
 * @typedef {Object} SafetyDecision
 * @property {boolean} allowed
 * @property {boolean} requiresConfirmation
 * @property {'none' | 'low' | 'medium' | 'high' | 'critical'} riskLevel
 * @property {string | undefined} reason
 */

export function createSafetyDecision(overrides = {}) {
	return {
		allowed: true,
		requiresConfirmation: false,
		riskLevel: RISK_LEVELS.NONE,
		reason: undefined,
		...overrides,
	}
}

export function validateSafetyDecision(decision) {
	if (typeof decision !== 'object' || decision === null) {
		throw new TypeError('Safety decision must be an object.')
	}

	if (typeof decision.allowed !== 'boolean') {
		throw new TypeError('Safety decision.allowed must be a boolean.')
	}

	if (typeof decision.requiresConfirmation !== 'boolean') {
		throw new TypeError('Safety decision.requiresConfirmation must be a boolean.')
	}

	if (!Object.values(RISK_LEVELS).includes(decision.riskLevel)) {
		throw new TypeError(`Invalid risk level: ${String(decision.riskLevel)}`)
	}

	return decision
}
