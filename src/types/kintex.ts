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

export interface ApplicationDTO {
  appId: string;
  name: string;
  subtitle: string;
  domain: string;
  apiKey: string;
  apiKeyMasked?: string;
  connected: boolean;
  connectedAt: string | null;
  disconnectedAt: string | null;
  lastHeartbeatAt: string | null;
  sdkVersion: string;
  policy: RecoveryPolicyConfig;
  faultState: {
    activeFault: StoreFaultType;
    persistent: boolean;
    triggeredAt: string | null;
  };
  stats?: {
    totalIncidents: number;
    recoveredCount: number;
    unresolvedCount: number;
    failedRecoveryCount: number;
    manuallyRestoredCount: number;
    recoveryRate: number;
  };
}

export interface IncidentDTO {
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

export interface ActivityDTO {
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

export interface DashboardSummaryDTO {
  storageMode: 'mongodb' | 'disk';
  totalApplications: number;
  connectedApplications: number;
  totalIncidents: number;
  recoveredCount: number;
  unresolvedCount: number;
  failedRecoveryCount: number;
  manuallyRestoredCount: number;
  recoverySuccessRate: number;
  appHealth: Array<{
    appId: string;
    name: string;
    subtitle: string;
    connected: boolean;
    activeFault: StoreFaultType;
    totalIncidents: number;
    recoveredCount: number;
    unresolvedCount: number;
    failedRecoveryCount: number;
    manuallyRestoredCount: number;
    healthStatus: 'healthy' | 'degraded' | 'critical';
    healthScore: number;
  }>;
}

export interface DiagnosticsDTO {
  frequentErrors: Array<{
    errorType: string;
    count: number;
    recovered: number;
    unresolved: number;
    failed: number;
  }>;
  affectedEndpoints: Array<{
    endpoint: string;
    appName: string;
    count: number;
    lastStatus: number;
    lastSeen: string;
  }>;
  probableCauses: Array<{
    probableCause: string;
    errorType: string;
    occurrences: number;
  }>;
}

export interface AnalyticsDTO {
  byCategory: Array<{
    category: string;
    total: number;
    recovered: number;
    unresolved: number;
    failed: number;
  }>;
  storeComparison: Array<{
    appId: string;
    name: string;
    total: number;
    recovered: number;
    unresolved: number;
    failed: number;
    manuallyRestored: number;
  }>;
  timeline: Array<{
    time: string;
    kintex_recovered: number;
    unresolved: number;
    failed_recovery: number;
    manually_restored: number;
  }>;
}

export interface StoreProductDTO {
  id: string;
  appId: string;
  sku: string;
  name: string;
  category: string;
  price: number;
  stock: number;
  tagline: string;
  description: string;
  variants: string[];
  specs: Array<{ label: string; value: string }>;
  imageUrl: string;
  featured: boolean;
}

export interface CartItemDTO {
  id: string;
  appId: string;
  productId: string;
  title: string;
  variant: string;
  price: number;
  quantity: number;
  imageUrl: string;
}

export interface OrderDTO {
  orderId: string;
  orderNumber: string;
  appId: string;
  customerName: string;
  customerEmail: string;
  shippingAddress: string;
  items: CartItemDTO[];
  subtotal: number;
  shipping: number;
  total: number;
  createdAt: string;
}

export interface AppFrequentErrorDTO {
  errorType: string;
  primaryFeature: string;
  affectedFeatures: string[];
  endpoints: string[];
  statusCodes: number[];
  count: number;
  recovered: number;
  unresolved: number;
  failed: number;
  manuallyRestored: number;
  latestTimestamp: string;
  probableCause: string;
}

export interface AppDashboardDTO {
  application: ApplicationDTO;
  stats: {
    totalIncidents: number;
    recoveredCount: number;
    unresolvedCount: number;
    failedRecoveryCount: number;
    manuallyRestoredCount: number;
    recoverySuccessRate: number;
    avgDurationMs: number;
  };
  byCategory: Array<{
    category: string;
    total: number;
    recovered: number;
    unresolved: number;
    failed: number;
  }>;
  timeline: Array<{
    time: string;
    kintex_recovered: number;
    unresolved: number;
    failed_recovery: number;
    manually_restored: number;
  }>;
  frequentErrors: AppFrequentErrorDTO[];
  incidents: IncidentDTO[];
  activities: ActivityDTO[];
}

export interface AppAiSuggestionDTO {
  rank: number;
  errorType: string;
  affectedFeature: string;
  occurrences: number;
  severity: 'high' | 'medium' | 'low';
  likelyRootCause: string;
  whyItKeepsHappening: string;
  stepByStepFixes: string[];
  preventiveMeasures: string[];
  evidenceNotes: string;
}

export interface AppAiSuggestionsResponseDTO {
  appId: string;
  appName: string;
  generatedAt: string;
  hasData: boolean;
  analyzedIncidentCount: number;
  analyzedTopErrorCount: number;
  latestIncidentId?: string | null;
  message?: string;
  summary: string;
  suggestions: AppAiSuggestionDTO[];
}

