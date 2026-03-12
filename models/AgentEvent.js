import mongoose from 'mongoose'

const AgentEventSchema = new mongoose.Schema(
	{
		sessionId: {
			type: String,
			required: true,
			index: true,
			trim: true,
		},
		userId: {
			type: String,
			required: true,
			index: true,
			trim: true,
		},
		tenantId: {
			type: String,
			default: null,
			index: true,
			trim: true,
		},
		type: {
			type: String,
			required: true,
			index: true,
			trim: true,
		},
		step: {
			type: Number,
			default: null,
			index: true,
		},
		toolName: {
			type: String,
			default: null,
			trim: true,
		},
		message: {
			type: String,
			default: '',
		},
		payload: {
			type: mongoose.Schema.Types.Mixed,
			default: {},
		},
		redacted: {
			type: Boolean,
			default: true,
		},
		createdAt: {
			type: Date,
			default: Date.now,
			index: true,
		},
	},
	{
		versionKey: false,
	}
)

AgentEventSchema.index({ sessionId: 1, createdAt: 1 })
AgentEventSchema.index({ userId: 1, createdAt: -1 })
AgentEventSchema.index({ sessionId: 1, type: 1, createdAt: -1 })

export const AgentEvent = mongoose.models.AgentEvent || mongoose.model('AgentEvent', AgentEventSchema)
