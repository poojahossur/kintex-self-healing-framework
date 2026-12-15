import mongoose, { Schema } from 'mongoose';
import type {
  FaultCategory,
  IncidentStatus,
  RecoveryPolicyConfig,
  RecoveryStage,
  RecoveryStrategy,
} from '@kintex/self-healing-agent';

export type StoreFaultType =
  | 'none'
  | 'http_500'
  | 'network_timeout'
  | 'timeout'
  | 'missing_image'
  | 'cart_failure'
  | 'repeated_failure';

export interface FaultSimulationState {
  activeFault: StoreFaultType;
  persistent: boolean;
  triggeredAt: string | null;
}

export interface ApplicationRecord {
  appId: string;
  name: string;
  subtitle: string;
  domain: string;
  apiKey: string;
  connected: boolean;
  connectedAt: string | null;
  disconnectedAt: string | null;
  lastHeartbeatAt: string | null;
  sdkVersion: string;
  policy: RecoveryPolicyConfig;
  faultState: FaultSimulationState;
  createdAt: string;
}

export interface IncidentRecord {
  incidentId: string;
  appId: string;
  appName: string;
  errorType: FaultCategory;
  endpoint: string;
  method: string;
  statusCode: number;
  probableCause: string;
  strategyUsed: RecoveryStrategy;
  recoveryStatus: IncidentStatus;
  stageReached: RecoveryStage;
  attempts: number;
  kintexConnected: boolean;
  durationMs: number;
  timestamp: string;
  notes?: string;
}

export interface ActivityRecord {
  activityId: string;
  incidentId: string;
  appId: string;
  stage: RecoveryStage | 'manually_restored';
  strategy: RecoveryStrategy;
  attempt: number;
  endpoint: string;
  message: string;
  timestamp: string;
}

export interface CartItemRecord {
  id: string;
  appId: string;
  productId: string;
  title: string;
  variant: string;
  price: number;
  quantity: number;
  imageUrl: string;
}

export interface OrderRecord {
  orderId: string;
  orderNumber: string;
  appId: string;
  customerName: string;
  customerEmail: string;
  shippingAddress: string;
  items: CartItemRecord[];
  subtotal: number;
  shipping: number;
  total: number;
  createdAt: string;
}

const ApplicationSchema = new Schema<ApplicationRecord>(
  {
    appId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    subtitle: { type: String, required: true },
    domain: { type: String, required: true },
    apiKey: { type: String, required: true },
    connected: { type: Boolean, default: false },
    connectedAt: { type: String, default: null },
    disconnectedAt: { type: String, default: null },
    lastHeartbeatAt: { type: String, default: null },
    sdkVersion: { type: String, default: '1.0.0' },
    policy: { type: Schema.Types.Mixed, required: true },
    faultState: { type: Schema.Types.Mixed, required: true },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

const IncidentSchema = new Schema<IncidentRecord>(
  {
    incidentId: { type: String, required: true, unique: true, index: true },
    appId: { type: String, required: true, index: true },
    appName: { type: String, required: true },
    errorType: { type: String, required: true, index: true },
    endpoint: { type: String, required: true },
    method: { type: String, required: true },
    statusCode: { type: Number, required: true },
    probableCause: { type: String, required: true },
    strategyUsed: { type: String, required: true },
    recoveryStatus: { type: String, required: true, index: true },
    stageReached: { type: String, required: true },
    attempts: { type: Number, required: true },
    kintexConnected: { type: Boolean, required: true },
    durationMs: { type: Number, required: true },
    timestamp: { type: String, required: true, index: true },
    notes: { type: String },
  },
  { versionKey: false }
);

const ActivitySchema = new Schema<ActivityRecord>(
  {
    activityId: { type: String, required: true, unique: true },
    incidentId: { type: String, required: true, index: true },
    appId: { type: String, required: true, index: true },
    stage: { type: String, required: true },
    strategy: { type: String, required: true },
    attempt: { type: Number, required: true },
    endpoint: { type: String, required: true },
    message: { type: String, required: true },
    timestamp: { type: String, required: true, index: true },
  },
  { versionKey: false }
);

const CartItemSchema = new Schema<CartItemRecord>(
  {
    id: { type: String, required: true, unique: true },
    appId: { type: String, required: true, index: true },
    productId: { type: String, required: true },
    title: { type: String, required: true },
    variant: { type: String, required: true },
    price: { type: Number, required: true },
    quantity: { type: Number, required: true },
    imageUrl: { type: String, required: true },
  },
  { versionKey: false }
);

const OrderSchema = new Schema<OrderRecord>(
  {
    orderId: { type: String, required: true, unique: true },
    orderNumber: { type: String, required: true },
    appId: { type: String, required: true, index: true },
    customerName: { type: String, required: true },
    customerEmail: { type: String, required: true },
    shippingAddress: { type: String, required: true },
    items: { type: Schema.Types.Mixed, required: true },
    subtotal: { type: Number, required: true },
    shipping: { type: Number, required: true },
    total: { type: Number, required: true },
    createdAt: { type: String, required: true },
  },
  { versionKey: false }
);

export const ApplicationModel =
  mongoose.models.Application || mongoose.model<ApplicationRecord>('Application', ApplicationSchema);
export const IncidentModel =
  mongoose.models.Incident || mongoose.model<IncidentRecord>('Incident', IncidentSchema);
export const ActivityModel =
  mongoose.models.Activity || mongoose.model<ActivityRecord>('Activity', ActivitySchema);
export const CartItemModel =
  mongoose.models.CartItem || mongoose.model<CartItemRecord>('CartItem', CartItemSchema);
export const OrderModel =
  mongoose.models.Order || mongoose.model<OrderRecord>('Order', OrderSchema);
