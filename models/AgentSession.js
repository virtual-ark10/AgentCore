import mongoose from 'mongoose'

const AgentSessionSchema = new mongoose.Schema(
	{
		sessionId: {
			type: String,
			required: true,
			unique: true,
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
		status: {
			type: String,
			enum: ['active', 'completed', 'cancelled', 'error'],
			default: 'active',
			index: true,
		},
		channel: {
			type: String,
			default: 'web',
			trim: true,
		},
		startedAt: {
			type: Date,
			default: Date.now,
			index: true,
		},
		lastActiveAt: {
			type: Date,
			default: Date.now,
			index: true,
		},
		endedAt: {
			type: Date,
			default: null,
		},
		currentRoute: {
			type: String,
			default: '',
			trim: true,
		},
		currentArea: {
			type: String,
			default: '',
			trim: true,
		},
		metadata: {
			type: mongoose.Schema.Types.Mixed,
			default: {},
		},
		tags: {
			type: [String],
			default: [],
		},
	},
	{
		timestamps: true,
		versionKey: false,
	}
)

AgentSessionSchema.index({ userId: 1, startedAt: -1 })
AgentSessionSchema.index({ tenantId: 1, startedAt: -1 })

export const AgentSession =
	mongoose.models.AgentSession || mongoose.model('AgentSession', AgentSessionSchema)
