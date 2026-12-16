import mongoose from 'mongoose';

// Register all schemas/models to prevent MissingSchemaError during Next.js route-splitting / hot-reloads
import '@/models/Agency';
import '@/models/Approval';
import '@/models/ApprovedWork';
import '@/models/BOQ';
import '@/models/Bank';
import '@/models/Bill';
import '@/models/DTP';
import '@/models/F1';
import '@/models/LOA';
import '@/models/Package';
import '@/models/ProgressEntry';
import '@/models/TechnicalSanction';
import '@/models/Tender';
import '@/models/User';
import '@/models/Village';
import '@/models/WorkOrder';

const getMongoUri = () => process.env.MONGODB_URI;

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
}

// Global scope to preserve connection across hot reloads in development
type GlobalWithMongoose = { mongoose?: MongooseCache };
let cached = (global as unknown as GlobalWithMongoose).mongoose as MongooseCache;

if (!cached) {
  cached = (global as unknown as GlobalWithMongoose).mongoose = { conn: null, promise: null };
}

async function dbConnect() {
  const MONGODB_URI = getMongoUri();
  if (!MONGODB_URI) {
    throw new Error('Please define the MONGODB_URI environment variable inside .env.local');
  }
  if (cached.conn) {
    return cached.conn;
  }

  if (!cached.promise) {
    const opts = {
      bufferCommands: false,
      // M0 is connection-limited; the driver default (100) multiplied by
      // serverless instances exhausts the cluster's allowed connections.
      maxPoolSize: 10,
      minPoolSize: 1,
      // Fail fast instead of the default 30s server selection on a bad region.
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      maxIdleTimeMS: 60000,
      // Never build indexes from a cold lambda; run scripts/ensure_indexes.mjs.
      autoIndex: process.env.NODE_ENV !== 'production',
    };

    cached.promise = mongoose.connect(MONGODB_URI, opts).then((mongoose) => {
      return mongoose;
    });
  }

  try {
    cached.conn = await cached.promise;
  } catch (e) {
    cached.promise = null;
    throw e;
  }

  return cached.conn;
}

export default dbConnect;
