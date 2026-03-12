const DEFAULT_OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1'

export class OpenRouterLlmAdapter {
	constructor({
		apiKey = readEnv('OPENROUTER_API_KEY'),
		model = readEnv('OPENROUTER_MODEL'),
		baseURL = readEnv('OPENROUTER_BASE_URL', DEFAULT_OPENROUTER_BASE_URL),
		appName = readEnv('OPENROUTER_APP_NAME', 'AgentCore'),
		siteUrl = readEnv('OPENROUTER_SITE_URL', ''),
		temperature = 0,
		fetchImpl = globalThis.fetch,
	} = {}) {
		if (!apiKey) {
			throw new Error('Missing OPENROUTER_API_KEY.')
		}

		if (!model) {
			throw new Error('Missing OPENROUTER_MODEL.')
		}

		if (typeof fetchImpl !== 'function') {
			throw new TypeError('OpenRouterLlmAdapter requires a fetch implementation.')
		}

		this.apiKey = apiKey
		this.model = model
		this.baseURL = baseURL
		this.appName = appName
		this.siteUrl = siteUrl
		this.temperature = temperature
		this.fetch = fetchImpl.bind(globalThis)
	}

	static fromEnv(options = {}) {
		return new OpenRouterLlmAdapter(options)
	}

	async invoke(prompt, { signal, tools = [] } = {}) {
		const requestBody = {
			model: this.model,
			temperature: this.temperature,
			response_format: { type: 'json_object' },
			messages: [
				{
					role: 'system',
					content: createSystemMessage(prompt),
				},
				{
					role: 'user',
					content: createUserMessage(prompt, tools),
				},
			],
		}

		const response = await this.fetch(`${this.baseURL}/chat/completions`, {
			method: 'POST',
			headers: createHeaders({
				apiKey: this.apiKey,
				appName: this.appName,
				siteUrl: this.siteUrl,
			}),
			body: JSON.stringify(requestBody),
			signal,
		})

		if (!response.ok) {
			const text = await response.text().catch(() => '')
			throw new Error(`OpenRouter request failed: ${response.status} ${response.statusText} ${text}`.trim())
		}

		const data = await response.json()
		const message = data?.choices?.[0]?.message

		if (!message) {
			throw new Error('OpenRouter response did not include a message choice.')
		}

		if (message.tool_calls?.[0]?.function?.name) {
			return {
				toolCall: {
					name: message.tool_calls[0].function.name,
					args: parseJson(message.tool_calls[0].function.arguments ?? '{}'),
				},
				rawResponse: data,
			}
		}

		const content = flattenMessageContent(message.content)

		if (!content) {
			throw new Error('OpenRouter response content was empty.')
		}

		const parsed = parseJson(extractJson(content))
		const normalized = normalizeJsonAction(parsed)

		return {
			...normalized,
			rawResponse: data,
		}
	}
}

function createHeaders({ apiKey, appName, siteUrl }) {
	const headers = {
		'Content-Type': 'application/json',
		Authorization: `Bearer ${apiKey}`,
		'X-Title': appName,
	}

	if (siteUrl) {
		headers['HTTP-Referer'] = siteUrl
	}

	return headers
}

function createSystemMessage(prompt) {
	const basePrompt = typeof prompt?.systemPrompt === 'string' ? prompt.systemPrompt : ''

	return [
		basePrompt,
		'You are the orchestration model for AgentCore.',
		'Always return a single JSON object and no surrounding prose.',
		'Choose exactly one tool for the next action.',
		'Use this JSON shape: {"toolName":"<tool>","input":{...}}',
		'Only use tool names that appear in the provided tool list.',
		'If the task is complete, choose the "done" tool.',
	].filter(Boolean).join('\n\n')
}

function createUserMessage(prompt, tools) {
	const toolList = (tools.length > 0 ? tools : prompt?.availableTools ?? []).map((tool) => ({
		name: tool.name,
		description: tool.description,
		kind: tool.kind,
		mutating: Boolean(tool.mutating),
		requiresConfirmation: Boolean(tool.requiresConfirmation),
	}))

	return JSON.stringify(
		{
			task: prompt?.userRequest ?? '',
			step: prompt?.step ?? 0,
			historySummary: prompt?.historySummary ?? [],
			environmentState: prompt?.environmentState ?? {},
			availableTools: toolList,
			instructions: [
				'Return valid JSON only.',
				'Select one tool.',
				'Set input to an object.',
				'Use done when the task is finished or cannot proceed safely.',
			],
		},
		null,
		2
	)
}

function flattenMessageContent(content) {
	if (typeof content === 'string') {
		return content
	}

	if (Array.isArray(content)) {
		return content
			.map((part) => {
				if (typeof part === 'string') {
					return part
				}

				if (part && typeof part === 'object' && typeof part.text === 'string') {
					return part.text
				}

				return ''
			})
			.join('\n')
	}

	return ''
}

function extractJson(content) {
	const fencedMatch = content.match(/```(?:json)?\s*([\s\S]*?)```/i)
	if (fencedMatch?.[1]) {
		return fencedMatch[1].trim()
	}

	const firstBrace = content.indexOf('{')
	const lastBrace = content.lastIndexOf('}')

	if (firstBrace >= 0 && lastBrace > firstBrace) {
		return content.slice(firstBrace, lastBrace + 1)
	}

	return content.trim()
}

function parseJson(value) {
	try {
		return JSON.parse(value)
	} catch (error) {
		throw new Error(`Failed to parse model JSON output: ${String(error)}`)
	}
}

function normalizeJsonAction(parsed) {
	if (!parsed || typeof parsed !== 'object') {
		throw new Error('Model JSON output must be an object.')
	}

	if (typeof parsed.toolName === 'string') {
		return {
			toolName: parsed.toolName,
			input: ensureObject(parsed.input),
		}
	}

	if (parsed.action && typeof parsed.action.tool === 'string') {
		return {
			toolName: parsed.action.tool,
			input: ensureObject(parsed.action.input),
		}
	}

	throw new Error('Model JSON output must include "toolName" or "action.tool".')
}

function ensureObject(value) {
	return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : {}
}

function readEnv(name, fallback = '') {
	const env = typeof process !== 'undefined' && process?.env ? process.env : {}
	const value = env[name]
	return typeof value === 'string' && value.length > 0 ? value : fallback
}
