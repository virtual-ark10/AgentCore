import mongoose from 'mongoose'

const AgentSummarySchema = new mongoose.Schema(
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
		lastUserQuery: {
			type: String,
			default: '',
		},
		summary: {
			type: String,
			default: '',
		},
		openLoops: {
			type: [String],
			default: [],
		},
		recentToolNames: {
			type: [String],
			default: [],
		},
		lastModel: {
			type: String,
			default: '',
			trim: true,
		},
		lastSyncedAt: {
			type: Date,
			default: Date.now,
			index: true,
		},
	},
	{
		timestamps: true,
		versionKey: false,
	}
)

AgentSummarySchema.index({ userId: 1, lastSyncedAt: -1 })

export const AgentSummary =
	mongoose.models.AgentSummary || mongoose.model('AgentSummary', AgentSummarySchema)
