export type RecoveryStage =
  | 'idle'
  | 'detected'
  | 'analysing'
  | 'recovering'
  | 'verified'
  | 'failed';

export type IncidentStatus =
  | 'kintex_recovered'
  | 'unresolved'
  | 'failed_recovery'
  | 'manually_restored';

export type FaultCategory =
  | 'http_500'
  | 'http_503'
  | 'timeout'
  | 'missing_image'
  | 'search_failure'
  | 'cart_failure'
  | 'repeated_failure'
  | 'network_error';

export type RecoveryStrategy =
  | 'bounded_retry_backoff'
  | 'cache_fallback'
  | 'image_fallback'
  | 'circuit_breaker_open'
  | 'idempotency_guard_blocked'
  | 'none';

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface RecoveryPolicyConfig {
  maxRetries: number;
  baseDelayMs: number;
  requestTimeoutMs: number;
  autoRecovery: boolean;
  cacheFallback: boolean;
  cacheTtlMs: number;
  imageFallback: boolean;
  circuitBreakerThreshold: number;
  circuitBreakerCooldownMs: number;
}

export interface KinTexAgentConfig {
  appId: string;
  apiKey: string;
  appName?: string;
  collectorBaseUrl?: string;
  policy?: Partial<RecoveryPolicyConfig>;
  onStageChange?: (event: RecoveryStageEvent) => void;
  onConnectionChange?: (connected: boolean) => void;
  onIncidentReported?: (incident: IncidentTelemetryPayload) => void;
}

export interface RecoveryStageEvent {
  incidentId: string;
  appId: string;
  stage: RecoveryStage;
  endpoint: string;
  errorType: FaultCategory;
  statusCode: number;
  probableCause?: string;
  strategy?: RecoveryStrategy;
  attempt?: number;
  maxAttempts?: number;
  message: string;
  timestamp: string;
}

export interface FailureAnalysis {
  errorType: FaultCategory;
  probableCause: string;
  recommendedStrategy: RecoveryStrategy;
  idempotentSafe: boolean;
  cacheEligible: boolean;
}

export interface IncidentTelemetryPayload {
  incidentId: string;
  appId: string;
  appName?: string;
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

export interface ActivityTelemetryPayload {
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

export interface FetchWithHealingOptions extends RequestInit {
  idempotencyKey?: string;
  timeoutMs?: number;
  bypassCache?: boolean;
  isSearchEndpoint?: boolean;
  isCartEndpoint?: boolean;
}

export interface HealingResult<T = unknown> {
  ok: boolean;
  status: number;
  data: T | null;
  fromCache: boolean;
  recovered: boolean;
  recoveryStatus?: IncidentStatus;
  strategyUsed?: RecoveryStrategy;
  incidentId?: string;
  attempts: number;
  errorMessage?: string;
}
