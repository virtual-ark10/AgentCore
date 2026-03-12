import mongoose from 'mongoose'

const AgentMemorySchema = new mongoose.Schema(
	{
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
		scope: {
			type: String,
			enum: ['user', 'tenant', 'session'],
			default: 'user',
			index: true,
		},
		sessionId: {
			type: String,
			default: null,
			index: true,
			trim: true,
		},
		namespace: {
			type: String,
			default: 'default',
			index: true,
			trim: true,
		},
		key: {
			type: String,
			required: true,
			trim: true,
		},
		value: {
			type: mongoose.Schema.Types.Mixed,
			required: true,
		},
		source: {
			type: String,
			default: 'agent',
			trim: true,
		},
		confidence: {
			type: Number,
			default: 1,
			min: 0,
			max: 1,
		},
		lastUsedAt: {
			type: Date,
			default: Date.now,
			index: true,
		},
		expiresAt: {
			type: Date,
			default: null,
			index: true,
		},
	},
	{
		timestamps: true,
		versionKey: false,
	}
)

AgentMemorySchema.index(
	{ userId: 1, tenantId: 1, scope: 1, sessionId: 1, namespace: 1, key: 1 },
	{ unique: true }
)

export const AgentMemory =
	mongoose.models.AgentMemory || mongoose.model('AgentMemory', AgentMemorySchema)
