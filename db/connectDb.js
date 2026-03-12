import mongoose from 'mongoose'

const DEFAULT_SERVER_SELECTION_TIMEOUT_MS = 10000

const globalCache = globalThis.__agentCoreMongooseCache ?? {
	conn: null,
	promise: null,
}

globalThis.__agentCoreMongooseCache = globalCache

export async function connectDb(options = {}) {
	const mongoUri = options.mongoUri ?? process.env.MONGODB_URI
	const dbName = options.dbName ?? process.env.MONGODB_DB_NAME

	if (!mongoUri) {
		throw new Error('Missing MONGODB_URI.')
	}

	if (globalCache.conn) {
		return globalCache.conn
	}

	if (!globalCache.promise) {
		const connectOptions = {
			serverSelectionTimeoutMS:
				options.serverSelectionTimeoutMS ?? DEFAULT_SERVER_SELECTION_TIMEOUT_MS,
		}

		if (dbName) {
			connectOptions.dbName = dbName
		}

		globalCache.promise = mongoose.connect(mongoUri, connectOptions).then((instance) => instance)
	}

	try {
		globalCache.conn = await globalCache.promise
	} catch (error) {
		globalCache.promise = null
		throw error
	}

	return globalCache.conn
}

export function disconnectDb() {
	globalCache.conn = null
	globalCache.promise = null
	return mongoose.disconnect()
}

export function getDbConnectionState() {
	return mongoose.connection.readyState
}
