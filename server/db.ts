import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import type { RecoveryPolicyConfig } from '@kintex/self-healing-agent';
import {
  ActivityModel,
  ActivityRecord,
  ApplicationModel,
  ApplicationRecord,
  CartItemModel,
  CartItemRecord,
  IncidentModel,
  IncidentRecord,
  OrderModel,
  OrderRecord,
} from './models';

const DEFAULT_POLICY: RecoveryPolicyConfig = {
  maxRetries: 2,
  baseDelayMs: 250,
  requestTimeoutMs: 2500,
  autoRecovery: true,
  cacheFallback: true,
  cacheTtlMs: 120000,
  imageFallback: true,
  circuitBreakerThreshold: 3,
  circuitBreakerCooldownMs: 12000,
};

export const DEFAULT_APPLICATIONS: ApplicationRecord[] = [
  {
    appId: 'app_kintex_store',
    name: 'KinTex Flagship Store',
    subtitle: 'Architectural Desk & Audio Hardware',
    domain: 'store-hardware.kintex.local',
    apiKey: 'ktx_live_flagship_9a4e7c21b80f',
    connected: false,
    connectedAt: null,
    disconnectedAt: null,
    lastHeartbeatAt: null,
    sdkVersion: '1.0.0',
    policy: { ...DEFAULT_POLICY },
    faultState: { activeFault: 'none', persistent: false, triggeredAt: null },
    createdAt: new Date().toISOString(),
  },
  {
    appId: 'app_vespera_home',
    name: 'Vespera Home & Living',
    subtitle: 'Botanical Apothecary & Stoneware',
    domain: 'vespera-home.kintex.local',
    apiKey: 'ktx_live_vespera_3f8d12c6e54a',
    connected: false,
    connectedAt: null,
    disconnectedAt: null,
    lastHeartbeatAt: null,
    sdkVersion: '1.0.0',
    policy: { ...DEFAULT_POLICY },
    faultState: { activeFault: 'none', persistent: false, triggeredAt: null },
    createdAt: new Date().toISOString(),
  },
];

interface DiskDatabase {
  applications: ApplicationRecord[];
  incidents: IncidentRecord[];
  activities: ActivityRecord[];
  cartItems: CartItemRecord[];
  orders: OrderRecord[];
  idempotencyCache: Record<string, { status: number; body: unknown; createdAt: number }>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'kintex-db.json');

let useMongo = false;
let memoryDb: DiskDatabase = {
  applications: structuredClone(DEFAULT_APPLICATIONS),
  incidents: [],
  activities: [],
  cartItems: [],
  orders: [],
  idempotencyCache: {},
};

let writeChain: Promise<void> = Promise.resolve();

function persistToDisk(): Promise<void> {
  if (useMongo) return Promise.resolve();
  writeChain = writeChain.then(async () => {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmp = `${DB_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(memoryDb, null, 2), 'utf-8');
      fs.renameSync(tmp, DB_FILE);
    } catch (err) {
      console.error('[KinTex DB] Failed to persist disk store:', err);
    }
  });
  return writeChain;
}

export async function initDatabase(): Promise<{ mode: 'mongodb' | 'disk' }> {
  const mongoUri = process.env.MONGODB_URI?.trim();
  if (mongoUri) {
    try {
      await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5000 });
      useMongo = true;
      for (const app of DEFAULT_APPLICATIONS) {
        const existing = await ApplicationModel.findOne({ appId: app.appId }).lean();
        if (!existing) {
          await ApplicationModel.create(app);
        }
      }
      console.log('[KinTex DB] Connected to MongoDB via Mongoose.');
      return { mode: 'mongodb' };
    } catch (err) {
      console.warn('[KinTex DB] MongoDB connection unavailable, using persistent disk store:', err);
    }
  }

  useMongo = false;
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<DiskDatabase>;
      memoryDb = {
        applications:
          parsed.applications && parsed.applications.length >= 2
            ? parsed.applications
            : structuredClone(DEFAULT_APPLICATIONS),
        incidents: parsed.incidents ?? [],
        activities: parsed.activities ?? [],
        cartItems: parsed.cartItems ?? [],
        orders: parsed.orders ?? [],
        idempotencyCache: parsed.idempotencyCache ?? {},
      };
    } catch {
      memoryDb = {
        applications: structuredClone(DEFAULT_APPLICATIONS),
        incidents: [],
        activities: [],
        cartItems: [],
        orders: [],
        idempotencyCache: {},
      };
    }
  } else {
    await persistToDisk();
  }
  console.log(`[KinTex DB] Persistent local store ready (${DB_FILE}).`);
  return { mode: 'disk' };
}

export function getStorageMode(): 'mongodb' | 'disk' {
  return useMongo ? 'mongodb' : 'disk';
}

export async function getApplications(): Promise<ApplicationRecord[]> {
  if (useMongo) {
    return (await ApplicationModel.find().sort({ createdAt: 1 }).lean()) as ApplicationRecord[];
  }
  return structuredClone(memoryDb.applications);
}

export async function getApplicationById(appId: string): Promise<ApplicationRecord | null> {
  if (useMongo) {
    return (await ApplicationModel.findOne({ appId }).lean()) as ApplicationRecord | null;
  }
  const found = memoryDb.applications.find((a) => a.appId === appId);
  return found ? structuredClone(found) : null;
}

export async function verifyApplicationCredentials(
  appId: string,
  apiKey: string
): Promise<ApplicationRecord | null> {
  const app = await getApplicationById(appId);
  if (!app || app.apiKey !== apiKey) return null;
  return app;
}

export async function updateApplication(
  appId: string,
  patch: Partial<ApplicationRecord>
): Promise<ApplicationRecord | null> {
  if (useMongo) {
    const updated = (await ApplicationModel.findOneAndUpdate(
      { appId },
      { $set: patch },
      { new: true }
    ).lean()) as ApplicationRecord | null;
    return updated;
  }
  const idx = memoryDb.applications.findIndex((a) => a.appId === appId);
  if (idx === -1) return null;
  memoryDb.applications[idx] = { ...memoryDb.applications[idx], ...patch };
  await persistToDisk();
  return structuredClone(memoryDb.applications[idx]);
}

export async function createIncident(record: IncidentRecord): Promise<IncidentRecord> {
  if (useMongo) {
    await IncidentModel.findOneAndUpdate(
      { incidentId: record.incidentId },
      { $set: record },
      { upsert: true, new: true }
    );
    return record;
  }
  const idx = memoryDb.incidents.findIndex((i) => i.incidentId === record.incidentId);
  if (idx >= 0) {
    memoryDb.incidents[idx] = record;
  } else {
    memoryDb.incidents.unshift(record);
  }
  if (memoryDb.incidents.length > 500) {
    memoryDb.incidents = memoryDb.incidents.slice(0, 500);
  }
  await persistToDisk();
  return record;
}

export async function getIncidents(filters?: {
  appId?: string;
  status?: string;
  errorType?: string;
}): Promise<IncidentRecord[]> {
  if (useMongo) {
    const query: Record<string, unknown> = {};
    if (filters?.appId && filters.appId !== 'all') query.appId = filters.appId;
    if (filters?.status && filters.status !== 'all') query.recoveryStatus = filters.status;
    if (filters?.errorType && filters.errorType !== 'all') query.errorType = filters.errorType;
    return (await IncidentModel.find(query).sort({ timestamp: -1 }).limit(300).lean()) as IncidentRecord[];
  }
  return memoryDb.incidents
    .filter((i) => {
      if (filters?.appId && filters.appId !== 'all' && i.appId !== filters.appId) return false;
      if (filters?.status && filters.status !== 'all' && i.recoveryStatus !== filters.status) return false;
      if (filters?.errorType && filters.errorType !== 'all' && i.errorType !== filters.errorType) return false;
      return true;
    })
    .slice()
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
}

export async function markManualRestoreForApp(appId: string): Promise<number> {
  if (useMongo) {
    const res = await IncidentModel.updateMany(
      { appId, recoveryStatus: { $in: ['unresolved', 'failed_recovery'] } },
      {
        $set: {
          recoveryStatus: 'manually_restored',
          notes: 'Operator manually restored normal service operation.',
        },
      }
    );
    return res.modifiedCount ?? 0;
  }
  let count = 0;
  memoryDb.incidents = memoryDb.incidents.map((inc) => {
    if (inc.appId === appId && (inc.recoveryStatus === 'unresolved' || inc.recoveryStatus === 'failed_recovery')) {
      count += 1;
      return {
        ...inc,
        recoveryStatus: 'manually_restored',
        notes: 'Operator manually restored normal service operation.',
      };
    }
    return inc;
  });
  if (count > 0) {
    await persistToDisk();
  }
  return count;
}

export async function createActivity(record: ActivityRecord): Promise<ActivityRecord> {
  if (useMongo) {
    await ActivityModel.create(record);
    return record;
  }
  memoryDb.activities.unshift(record);
  if (memoryDb.activities.length > 500) {
    memoryDb.activities = memoryDb.activities.slice(0, 500);
  }
  await persistToDisk();
  return record;
}

export async function getActivities(appId?: string, limit = 80): Promise<ActivityRecord[]> {
  if (useMongo) {
    const query = appId && appId !== 'all' ? { appId } : {};
    return (await ActivityModel.find(query).sort({ timestamp: -1 }).limit(limit).lean()) as ActivityRecord[];
  }
  return memoryDb.activities
    .filter((a) => (!appId || appId === 'all' ? true : a.appId === appId))
    .slice()
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, limit);
}

export async function getCart(appId: string): Promise<CartItemRecord[]> {
  if (useMongo) {
    return (await CartItemModel.find({ appId }).lean()) as CartItemRecord[];
  }
  return memoryDb.cartItems.filter((item) => item.appId === appId);
}

export async function upsertCartItem(item: CartItemRecord): Promise<CartItemRecord[]> {
  if (useMongo) {
    const existing = await CartItemModel.findOne({
      appId: item.appId,
      productId: item.productId,
      variant: item.variant,
    });
    if (existing) {
      existing.quantity += item.quantity;
      await existing.save();
    } else {
      await CartItemModel.create(item);
    }
    return getCart(item.appId);
  }
  const existing = memoryDb.cartItems.find(
    (c) => c.appId === item.appId && c.productId === item.productId && c.variant === item.variant
  );
  if (existing) {
    existing.quantity += item.quantity;
  } else {
    memoryDb.cartItems.push(item);
  }
  await persistToDisk();
  return getCart(item.appId);
}

export async function updateCartItemQty(
  appId: string,
  itemId: string,
  quantity: number
): Promise<CartItemRecord[]> {
  if (quantity <= 0) {
    return removeCartItem(appId, itemId);
  }
  if (useMongo) {
    await CartItemModel.updateOne({ appId, id: itemId }, { $set: { quantity } });
    return getCart(appId);
  }
  const item = memoryDb.cartItems.find((c) => c.appId === appId && c.id === itemId);
  if (item) {
    item.quantity = quantity;
    await persistToDisk();
  }
  return getCart(appId);
}

export async function removeCartItem(appId: string, itemId: string): Promise<CartItemRecord[]> {
  if (useMongo) {
    await CartItemModel.deleteOne({ appId, id: itemId });
    return getCart(appId);
  }
  memoryDb.cartItems = memoryDb.cartItems.filter((c) => !(c.appId === appId && c.id === itemId));
  await persistToDisk();
  return getCart(appId);
}

export async function clearCart(appId: string): Promise<void> {
  if (useMongo) {
    await CartItemModel.deleteMany({ appId });
    return;
  }
  memoryDb.cartItems = memoryDb.cartItems.filter((c) => c.appId !== appId);
  await persistToDisk();
}

export async function createOrder(order: OrderRecord): Promise<OrderRecord> {
  if (useMongo) {
    await OrderModel.create(order);
    return order;
  }
  memoryDb.orders.unshift(order);
  await persistToDisk();
  return order;
}

export async function getOrders(appId: string): Promise<OrderRecord[]> {
  if (useMongo) {
    return (await OrderModel.find({ appId }).sort({ createdAt: -1 }).lean()) as OrderRecord[];
  }
  return memoryDb.orders.filter((o) => o.appId === appId);
}

export function getIdempotentResponse(key: string): { status: number; body: unknown } | null {
  const entry = memoryDb.idempotencyCache[key];
  if (!entry) return null;
  if (Date.now() - entry.createdAt > 10 * 60 * 1000) {
    delete memoryDb.idempotencyCache[key];
    return null;
  }
  return { status: entry.status, body: entry.body };
}

export async function saveIdempotentResponse(
  key: string,
  status: number,
  body: unknown
): Promise<void> {
  memoryDb.idempotencyCache[key] = { status, body, createdAt: Date.now() };
  await persistToDisk();
}

export async function clearTelemetryHistory(): Promise<void> {
  if (useMongo) {
    await IncidentModel.deleteMany({});
    await ActivityModel.deleteMany({});
    return;
  }
  memoryDb.incidents = [];
  memoryDb.activities = [];
  await persistToDisk();
}
