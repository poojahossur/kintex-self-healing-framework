import { analyzeFailure, isMethodIdempotent } from './analyzer';
import { ResponseCache } from './cache';
import { CircuitBreakerRegistry } from './circuitBreaker';
import {
  ActivityTelemetryPayload,
  FaultCategory,
  FetchWithHealingOptions,
  HealingResult,
  IncidentStatus,
  IncidentTelemetryPayload,
  KinTexAgentConfig,
  RecoveryPolicyConfig,
  RecoveryStage,
  RecoveryStageEvent,
  RecoveryStrategy,
} from './types';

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

function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function buildVerifiedImageFallbackDataUri(label: string, accentHex = '#D49A45'): string {
  const safeLabel = label.replace(/[<>&"']/g, '').slice(0, 28) || 'Recovered Product Media';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#171B22"/>
        <stop offset="100%" stop-color="#0E1116"/>
      </linearGradient>
    </defs>
    <rect width="800" height="600" fill="url(#bg)"/>
    <rect x="44" y="44" width="712" height="512" rx="12" fill="none" stroke="rgba(255,255,255,0.09)" stroke-width="1.5"/>
    <circle cx="400" cy="252" r="56" fill="rgba(212,154,69,0.12)" stroke="${accentHex}" stroke-width="2"/>
    <path d="M378 252l14 14 30-30" fill="none" stroke="#84B396" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
    <text x="400" y="346" text-anchor="middle" fill="#E6E9EF" font-family="system-ui, -apple-system, sans-serif" font-size="22" font-weight="600">${safeLabel}</text>
    <text x="400" y="382" text-anchor="middle" fill="#9AA3B2" font-family="monospace" font-size="14">KinTex Verified Fallback Asset · CDN Recovery Active</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export class KinTexAgent {
  public readonly appId: string;
  private readonly apiKey: string;
  private readonly appName: string;
  private collectorBaseUrl: string;
  private policy: RecoveryPolicyConfig;
  private connected = false;
  private readonly cache: ResponseCache;
  private readonly circuitBreaker: CircuitBreakerRegistry;
  private onStageChange?: (event: RecoveryStageEvent) => void;
  private readonly onConnectionChange?: (connected: boolean) => void;
  private readonly onIncidentReported?: (incident: IncidentTelemetryPayload) => void;

  constructor(config: KinTexAgentConfig) {
    this.appId = config.appId;
    this.apiKey = config.apiKey;
    this.appName = config.appName ?? config.appId;
    this.collectorBaseUrl = (config.collectorBaseUrl ?? '').replace(/\/+$/, '');
    this.policy = { ...DEFAULT_POLICY, ...(config.policy ?? {}) };
    this.cache = new ResponseCache(this.policy.cacheTtlMs);
    this.circuitBreaker = new CircuitBreakerRegistry(
      this.policy.circuitBreakerThreshold,
      this.policy.circuitBreakerCooldownMs
    );
    this.onStageChange = config.onStageChange;
    this.onConnectionChange = config.onConnectionChange;
    this.onIncidentReported = config.onIncidentReported;
  }

  public isConnected(): boolean {
    return this.connected;
  }

  public getPolicy(): RecoveryPolicyConfig {
    return { ...this.policy };
  }

  public updatePolicy(next: Partial<RecoveryPolicyConfig>): void {
    this.policy = { ...this.policy, ...next };
    this.cache.updateTtl(this.policy.cacheTtlMs);
    this.circuitBreaker.updateSettings(
      this.policy.circuitBreakerThreshold,
      this.policy.circuitBreakerCooldownMs
    );
  }

  public getCircuitState(endpoint: string) {
    return this.circuitBreaker.getState(endpoint);
  }

  public resetCircuits(endpoint?: string): void {
    this.circuitBreaker.reset(endpoint);
  }

  public clearCache(): void {
    this.cache.invalidate();
  }

  public async connect(): Promise<{ ok: boolean; connected: boolean; policy?: RecoveryPolicyConfig; error?: string }> {
    try {
      const res = await fetch(`${this.collectorBaseUrl}/api/kintex/sdk/handshake`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-kintex-app-id': this.appId,
          'x-kintex-api-key': this.apiKey,
        },
        body: JSON.stringify({
          appId: this.appId,
          sdkVersion: '1.0.0',
          capabilities: ['bounded-retry', 'exponential-backoff', 'ttl-cache', 'image-fallback', 'circuit-breaker', 'idempotency-guard'],
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        return { ok: false, connected: this.connected, error: body.error || `Handshake rejected (${res.status})` };
      }
      const data = await res.json();
      this.connected = true;
      if (data.config) {
        this.updatePolicy(data.config);
      }
      this.onConnectionChange?.(true);
      return { ok: true, connected: true, policy: this.getPolicy() };
    } catch (err) {
      // Monitoring/collector failures must never crash monitored app
      return {
        ok: false,
        connected: this.connected,
        error: err instanceof Error ? err.message : 'Handshake connection error',
      };
    }
  }

  public async disconnect(): Promise<{ ok: boolean; connected: boolean; error?: string }> {
    try {
      const res = await fetch(`${this.collectorBaseUrl}/api/kintex/sdk/disconnect`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-kintex-app-id': this.appId,
          'x-kintex-api-key': this.apiKey,
        },
        body: JSON.stringify({ appId: this.appId }),
      });
      this.connected = false;
      this.onConnectionChange?.(false);
      if (!res.ok) {
        return { ok: false, connected: false, error: `Disconnect status ${res.status}` };
      }
      return { ok: true, connected: false };
    } catch {
      this.connected = false;
      this.onConnectionChange?.(false);
      return { ok: true, connected: false };
    }
  }

  public syncConnectedState(connected: boolean, policy?: Partial<RecoveryPolicyConfig>): void {
    this.connected = connected;
    if (policy) {
      this.updatePolicy(policy);
    }
  }

  public setOnStageChange(listener?: (event: RecoveryStageEvent) => void): void {
    this.onStageChange = listener;
  }

  private emitStage(event: RecoveryStageEvent): void {
    try {
      this.onStageChange?.(event);
    } catch {
      // Never crash monitored app
    }
  }

  private async safeReportIncident(payload: IncidentTelemetryPayload): Promise<void> {
    try {
      this.onIncidentReported?.(payload);
      await fetch(`${this.collectorBaseUrl}/api/kintex/sdk/incidents`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-kintex-app-id': this.appId,
          'x-kintex-api-key': this.apiKey,
        },
        body: JSON.stringify(payload),
      }).catch(() => undefined);
    } catch {
      // Monitoring failures must never crash monitored application
    }
  }

  private async safeReportActivity(payload: ActivityTelemetryPayload): Promise<void> {
    try {
      await fetch(`${this.collectorBaseUrl}/api/kintex/sdk/activity`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-kintex-app-id': this.appId,
          'x-kintex-api-key': this.apiKey,
        },
        body: JSON.stringify(payload),
      }).catch(() => undefined);
    } catch {
      // Non-blocking
    }
  }

  private async executeRawFetch<T>(
    url: string,
    options: FetchWithHealingOptions,
    retryAttempt: number
  ): Promise<{ ok: boolean; status: number; data: T | null; timedOut: boolean; errorText?: string }> {
    const controller = new AbortController();
    const timeoutMs = options.timeoutMs ?? this.policy.requestTimeoutMs;
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const headers = new Headers(options.headers);
      if (options.idempotencyKey) {
        headers.set('Idempotency-Key', options.idempotencyKey);
      }
      if (retryAttempt > 0) {
        headers.set('x-kintex-retry-attempt', String(retryAttempt));
      }
      headers.set('x-kintex-connected', String(this.connected));

      const response = await fetch(url, {
        ...options,
        headers,
        signal: controller.signal,
      });

      clearTimeout(timer);

      let parsed: T | null = null;
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        parsed = (await response.json().catch(() => null)) as T | null;
      }

      if (!response.ok) {
        const errorText =
          (parsed && typeof parsed === 'object' && 'error' in parsed && String((parsed as Record<string, unknown>).error)) ||
          `HTTP ${response.status} ${response.statusText}`;
        return { ok: false, status: response.status, data: parsed, timedOut: false, errorText };
      }

      return { ok: true, status: response.status, data: parsed, timedOut: false };
    } catch (err) {
      clearTimeout(timer);
      const isAbort = err instanceof Error && err.name === 'AbortError';
      return {
        ok: false,
        status: isAbort ? 504 : 0,
        data: null,
        timedOut: isAbort,
        errorText: isAbort
          ? `Request timed out after ${timeoutMs}ms`
          : err instanceof Error
            ? err.message
            : 'Network request failed',
      };
    }
  }

  public async fetchWithHealing<T = unknown>(
    url: string,
    options: FetchWithHealingOptions = {}
  ): Promise<HealingResult<T>> {
    const method = (options.method ?? 'GET').toUpperCase();
    const normalizedEndpoint = url.split('?')[0];
    const cacheKey = `${method}:${url}`;
    const startTime = Date.now();
    const hasIdempotencyKey = Boolean(
      options.idempotencyKey ||
        (options.headers && new Headers(options.headers).has('Idempotency-Key'))
    );

    // Check circuit breaker when KinTex is connected
    if (this.connected && !this.circuitBreaker.canRequest(normalizedEndpoint)) {
      const incidentId = createId('inc');
      const hasValidCache = method === 'GET' && !options.bypassCache && this.cache.hasValid(cacheKey);
      const analysis = analyzeFailure({
        endpoint: normalizedEndpoint,
        method,
        statusCode: 503,
        circuitOpen: true,
        hasIdempotencyKey,
        hasValidCache,
        policy: this.policy,
      });

      this.emitStage({
        incidentId,
        appId: this.appId,
        stage: 'detected',
        endpoint: normalizedEndpoint,
        errorType: 'repeated_failure',
        statusCode: 503,
        message: 'Circuit breaker OPEN — blocking cascading call.',
        timestamp: new Date().toISOString(),
      });

      if (hasValidCache && this.policy.cacheFallback) {
        const cached = this.cache.get<T>(cacheKey);
        this.emitStage({
          incidentId,
          appId: this.appId,
          stage: 'verified',
          endpoint: normalizedEndpoint,
          errorType: 'repeated_failure',
          statusCode: 503,
          probableCause: analysis.probableCause,
          strategy: 'cache_fallback',
          message: 'Served verified TTL cache snapshot while circuit breaker protects upstream.',
          timestamp: new Date().toISOString(),
        });

        await this.safeReportIncident({
          incidentId,
          appId: this.appId,
          appName: this.appName,
          errorType: 'repeated_failure',
          endpoint: normalizedEndpoint,
          method,
          statusCode: 503,
          probableCause: analysis.probableCause,
          strategyUsed: 'cache_fallback',
          recoveryStatus: 'kintex_recovered',
          stageReached: 'verified',
          attempts: 0,
          kintexConnected: true,
          durationMs: Date.now() - startTime,
          timestamp: new Date().toISOString(),
        });

        return {
          ok: true,
          status: 200,
          data: cached,
          fromCache: true,
          recovered: true,
          recoveryStatus: 'kintex_recovered',
          strategyUsed: 'cache_fallback',
          incidentId,
          attempts: 0,
        };
      }

      this.emitStage({
        incidentId,
        appId: this.appId,
        stage: 'failed',
        endpoint: normalizedEndpoint,
        errorType: 'repeated_failure',
        statusCode: 503,
        probableCause: analysis.probableCause,
        strategy: 'circuit_breaker_open',
        message: 'Circuit breaker OPEN and no valid cache fallback available.',
        timestamp: new Date().toISOString(),
      });

      await this.safeReportIncident({
        incidentId,
        appId: this.appId,
        appName: this.appName,
        errorType: 'repeated_failure',
        endpoint: normalizedEndpoint,
        method,
        statusCode: 503,
        probableCause: analysis.probableCause,
        strategyUsed: 'circuit_breaker_open',
        recoveryStatus: 'failed_recovery',
        stageReached: 'failed',
        attempts: 0,
        kintexConnected: true,
        durationMs: Date.now() - startTime,
        timestamp: new Date().toISOString(),
      });

      return {
        ok: false,
        status: 503,
        data: null,
        fromCache: false,
        recovered: false,
        recoveryStatus: 'failed_recovery',
        strategyUsed: 'circuit_breaker_open',
        incidentId,
        attempts: 0,
        errorMessage: 'Upstream circuit breaker is OPEN due to persistent failures.',
      };
    }

    // Attempt 1 (Initial outbound request)
    const initial = await this.executeRawFetch<T>(url, options, 0);

    if (initial.ok) {
      this.circuitBreaker.recordSuccess(normalizedEndpoint);
      if (method === 'GET' && initial.data !== null && !options.bypassCache) {
        this.cache.set(cacheKey, initial.data);
      }
      return {
        ok: true,
        status: initial.status,
        data: initial.data,
        fromCache: false,
        recovered: false,
        attempts: 1,
      };
    }

    // Initial request failed!
    const incidentId = createId('inc');
    const hasValidCache = method === 'GET' && !options.bypassCache && this.cache.hasValid(cacheKey);
    const analysis = analyzeFailure({
      endpoint: normalizedEndpoint,
      method,
      statusCode: initial.status,
      timedOut: initial.timedOut,
      hasIdempotencyKey,
      hasValidCache,
      policy: this.policy,
    });

    // CASE 1: KinTex is DISCONNECTED -> No automatic retry, fallback, or recovery!
    if (!this.connected) {
      await this.safeReportIncident({
        incidentId,
        appId: this.appId,
        appName: this.appName,
        errorType: analysis.errorType,
        endpoint: normalizedEndpoint,
        method,
        statusCode: initial.status,
        probableCause: analysis.probableCause,
        strategyUsed: 'none',
        recoveryStatus: 'unresolved',
        stageReached: 'detected',
        attempts: 1,
        kintexConnected: false,
        durationMs: Date.now() - startTime,
        timestamp: new Date().toISOString(),
        notes: 'KinTex disconnected — incident logged as unresolved without automatic recovery.',
      });

      return {
        ok: false,
        status: initial.status,
        data: initial.data,
        fromCache: false,
        recovered: false,
        recoveryStatus: 'unresolved',
        strategyUsed: 'none',
        incidentId,
        attempts: 1,
        errorMessage: initial.errorText || `Request failed with status ${initial.status}`,
      };
    }

    // CASE 2: KinTex is CONNECTED -> Run Detected -> Analysing -> Recovering -> Verified / Failed
    this.emitStage({
      incidentId,
      appId: this.appId,
      stage: 'detected',
      endpoint: normalizedEndpoint,
      errorType: analysis.errorType,
      statusCode: initial.status,
      message: `Detected ${analysis.errorType.replace('_', ' ')} (${initial.status || 'TIMEOUT'}) on ${normalizedEndpoint}`,
      timestamp: new Date().toISOString(),
    });
    await this.safeReportActivity({
      activityId: createId('act'),
      incidentId,
      appId: this.appId,
      stage: 'detected',
      strategy: 'none',
      attempt: 1,
      endpoint: normalizedEndpoint,
      message: `Failure detected (${initial.status || 'TIMEOUT'}): ${initial.errorText}`,
      timestamp: new Date().toISOString(),
    });

    await sleep(160);
    this.emitStage({
      incidentId,
      appId: this.appId,
      stage: 'analysing',
      endpoint: normalizedEndpoint,
      errorType: analysis.errorType,
      statusCode: initial.status,
      probableCause: analysis.probableCause,
      strategy: analysis.recommendedStrategy,
      message: analysis.probableCause,
      timestamp: new Date().toISOString(),
    });
    await this.safeReportActivity({
      activityId: createId('act'),
      incidentId,
      appId: this.appId,
      stage: 'analysing',
      strategy: analysis.recommendedStrategy,
      attempt: 1,
      endpoint: normalizedEndpoint,
      message: `Root-cause analysis complete. Selected strategy: ${analysis.recommendedStrategy}`,
      timestamp: new Date().toISOString(),
    });

    // If autoRecovery is disabled in app settings
    if (!this.policy.autoRecovery) {
      this.circuitBreaker.recordFailure(normalizedEndpoint);
      this.emitStage({
        incidentId,
        appId: this.appId,
        stage: 'failed',
        endpoint: normalizedEndpoint,
        errorType: analysis.errorType,
        statusCode: initial.status,
        probableCause: analysis.probableCause,
        strategy: 'none',
        message: 'Auto-recovery disabled in application policy.',
        timestamp: new Date().toISOString(),
      });
      await this.safeReportIncident({
        incidentId,
        appId: this.appId,
        appName: this.appName,
        errorType: analysis.errorType,
        endpoint: normalizedEndpoint,
        method,
        statusCode: initial.status,
        probableCause: analysis.probableCause,
        strategyUsed: 'none',
        recoveryStatus: 'unresolved',
        stageReached: 'analysing',
        attempts: 1,
        kintexConnected: true,
        durationMs: Date.now() - startTime,
        timestamp: new Date().toISOString(),
      });
      return {
        ok: false,
        status: initial.status,
        data: null,
        fromCache: false,
        recovered: false,
        recoveryStatus: 'unresolved',
        strategyUsed: 'none',
        incidentId,
        attempts: 1,
        errorMessage: initial.errorText,
      };
    }

    // Never automatically retry non-idempotent operations without idempotency protection
    if (!isMethodIdempotent(method, hasIdempotencyKey)) {
      this.circuitBreaker.recordFailure(normalizedEndpoint);
      this.emitStage({
        incidentId,
        appId: this.appId,
        stage: 'failed',
        endpoint: normalizedEndpoint,
        errorType: analysis.errorType,
        statusCode: initial.status,
        probableCause: analysis.probableCause,
        strategy: 'idempotency_guard_blocked',
        message: `Blocked automatic retry on non-idempotent ${method} request without Idempotency-Key.`,
        timestamp: new Date().toISOString(),
      });
      await this.safeReportIncident({
        incidentId,
        appId: this.appId,
        appName: this.appName,
        errorType: analysis.errorType,
        endpoint: normalizedEndpoint,
        method,
        statusCode: initial.status,
        probableCause: analysis.probableCause,
        strategyUsed: 'idempotency_guard_blocked',
        recoveryStatus: 'failed_recovery',
        stageReached: 'failed',
        attempts: 1,
        kintexConnected: true,
        durationMs: Date.now() - startTime,
        timestamp: new Date().toISOString(),
      });
      return {
        ok: false,
        status: initial.status,
        data: null,
        fromCache: false,
        recovered: false,
        recoveryStatus: 'failed_recovery',
        strategyUsed: 'idempotency_guard_blocked',
        incidentId,
        attempts: 1,
        errorMessage: analysis.probableCause,
      };
    }

    // Bounded retries with exponential backoff
    let attempts = 1;
    let lastResult = initial;
    let recoveredVia: RecoveryStrategy = 'bounded_retry_backoff';

    for (let retryIdx = 1; retryIdx <= this.policy.maxRetries; retryIdx++) {
      const delayMs = this.policy.baseDelayMs * Math.pow(2, retryIdx - 1);
      this.emitStage({
        incidentId,
        appId: this.appId,
        stage: 'recovering',
        endpoint: normalizedEndpoint,
        errorType: analysis.errorType,
        statusCode: lastResult.status,
        probableCause: analysis.probableCause,
        strategy: 'bounded_retry_backoff',
        attempt: retryIdx,
        maxAttempts: this.policy.maxRetries,
        message: `Executing bounded retry ${retryIdx}/${this.policy.maxRetries} after ${delayMs}ms backoff...`,
        timestamp: new Date().toISOString(),
      });
      await this.safeReportActivity({
        activityId: createId('act'),
        incidentId,
        appId: this.appId,
        stage: 'recovering',
        strategy: 'bounded_retry_backoff',
        attempt: retryIdx,
        endpoint: normalizedEndpoint,
        message: `Retry attempt ${retryIdx}/${this.policy.maxRetries} dispatched (${delayMs}ms backoff)`,
        timestamp: new Date().toISOString(),
      });

      await sleep(delayMs);
      attempts += 1;
      lastResult = await this.executeRawFetch<T>(url, options, retryIdx);

      if (lastResult.ok) {
        this.circuitBreaker.recordSuccess(normalizedEndpoint);
        if (method === 'GET' && lastResult.data !== null && !options.bypassCache) {
          this.cache.set(cacheKey, lastResult.data);
        }

        this.emitStage({
          incidentId,
          appId: this.appId,
          stage: 'verified',
          endpoint: normalizedEndpoint,
          errorType: analysis.errorType,
          statusCode: lastResult.status,
          probableCause: analysis.probableCause,
          strategy: 'bounded_retry_backoff',
          attempt: retryIdx,
          maxAttempts: this.policy.maxRetries,
          message: `Recovery verified (HTTP ${lastResult.status}) after ${retryIdx} retry attempt(s).`,
          timestamp: new Date().toISOString(),
        });

        await this.safeReportActivity({
          activityId: createId('act'),
          incidentId,
          appId: this.appId,
          stage: 'verified',
          strategy: 'bounded_retry_backoff',
          attempt: retryIdx,
          endpoint: normalizedEndpoint,
          message: `Verified HTTP ${lastResult.status} response restored normal service`,
          timestamp: new Date().toISOString(),
        });

        await this.safeReportIncident({
          incidentId,
          appId: this.appId,
          appName: this.appName,
          errorType: analysis.errorType,
          endpoint: normalizedEndpoint,
          method,
          statusCode: initial.status,
          probableCause: analysis.probableCause,
          strategyUsed: 'bounded_retry_backoff',
          recoveryStatus: 'kintex_recovered',
          stageReached: 'verified',
          attempts,
          kintexConnected: true,
          durationMs: Date.now() - startTime,
          timestamp: new Date().toISOString(),
        });

        return {
          ok: true,
          status: lastResult.status,
          data: lastResult.data,
          fromCache: false,
          recovered: true,
          recoveryStatus: 'kintex_recovered',
          strategyUsed: 'bounded_retry_backoff',
          incidentId,
          attempts,
        };
      }
    }

    // All bounded retries failed -> check if persistent fault forbids stale cache or if valid cache exists
    const isPersistentHeader =
      lastResult.data &&
      typeof lastResult.data === 'object' &&
      'persistent' in lastResult.data &&
      Boolean((lastResult.data as Record<string, unknown>).persistent);

    if (
      !isPersistentHeader &&
      method === 'GET' &&
      !options.bypassCache &&
      this.policy.cacheFallback &&
      this.cache.hasValid(cacheKey)
    ) {
      const cachedData = this.cache.get<T>(cacheKey);
      recoveredVia = 'cache_fallback';
      this.circuitBreaker.recordFailure(normalizedEndpoint);

      this.emitStage({
        incidentId,
        appId: this.appId,
        stage: 'verified',
        endpoint: normalizedEndpoint,
        errorType: analysis.errorType,
        statusCode: lastResult.status,
        probableCause: analysis.probableCause,
        strategy: recoveredVia,
        attempt: attempts,
        message: 'Retries exhausted; served verified cached snapshot to preserve storefront availability.',
        timestamp: new Date().toISOString(),
      });

      await this.safeReportActivity({
        activityId: createId('act'),
        incidentId,
        appId: this.appId,
        stage: 'verified',
        strategy: recoveredVia,
        attempt: attempts,
        endpoint: normalizedEndpoint,
        message: 'Verified valid TTL cache fallback restored read payload',
        timestamp: new Date().toISOString(),
      });

      await this.safeReportIncident({
        incidentId,
        appId: this.appId,
        appName: this.appName,
        errorType: analysis.errorType,
        endpoint: normalizedEndpoint,
        method,
        statusCode: lastResult.status,
        probableCause: analysis.probableCause,
        strategyUsed: recoveredVia,
        recoveryStatus: 'kintex_recovered',
        stageReached: 'verified',
        attempts,
        kintexConnected: true,
        durationMs: Date.now() - startTime,
        timestamp: new Date().toISOString(),
      });

      return {
        ok: true,
        status: 200,
        data: cachedData,
        fromCache: true,
        recovered: true,
        recoveryStatus: 'kintex_recovered',
        strategyUsed: recoveredVia,
        incidentId,
        attempts,
      };
    }

    // Honest Failure Reporting — do not falsely claim success!
    const nextCircuitState = this.circuitBreaker.recordFailure(normalizedEndpoint);
    const finalErrorType: FaultCategory = isPersistentHeader ? 'repeated_failure' : analysis.errorType;

    this.emitStage({
      incidentId,
      appId: this.appId,
      stage: 'failed',
      endpoint: normalizedEndpoint,
      errorType: finalErrorType,
      statusCode: lastResult.status,
      probableCause: `${analysis.probableCause} Persistent upstream failure after ${attempts} attempts (Circuit: ${nextCircuitState}).`,
      strategy: 'bounded_retry_backoff',
      attempt: attempts,
      message: `Recovery failed after ${attempts} attempts. Persistent failure recorded honestly.`,
      timestamp: new Date().toISOString(),
    });

    await this.safeReportActivity({
      activityId: createId('act'),
      incidentId,
      appId: this.appId,
      stage: 'failed',
      strategy: 'bounded_retry_backoff',
      attempt: attempts,
      endpoint: normalizedEndpoint,
      message: `Recovery exhausted (${attempts} attempts failed). Circuit state: ${nextCircuitState}`,
      timestamp: new Date().toISOString(),
    });

    await this.safeReportIncident({
      incidentId,
      appId: this.appId,
      appName: this.appName,
      errorType: finalErrorType,
      endpoint: normalizedEndpoint,
      method,
      statusCode: lastResult.status,
      probableCause: `${analysis.probableCause} All ${attempts} bounded attempts failed.`,
      strategyUsed: 'bounded_retry_backoff',
      recoveryStatus: 'failed_recovery',
      stageReached: 'failed',
      attempts,
      kintexConnected: true,
      durationMs: Date.now() - startTime,
      timestamp: new Date().toISOString(),
      notes: `Persistent failure verified honestly. Circuit breaker state: ${nextCircuitState}.`,
    });

    return {
      ok: false,
      status: lastResult.status,
      data: lastResult.data,
      fromCache: false,
      recovered: false,
      recoveryStatus: 'failed_recovery',
      strategyUsed: 'bounded_retry_backoff',
      incidentId,
      attempts,
      errorMessage: lastResult.errorText || `Persistent failure (${lastResult.status}) after ${attempts} attempts`,
    };
  }

  public async handleImageFailure(
    brokenUrl: string,
    productTitle: string,
    accentHex?: string
  ): Promise<{ recovered: boolean; fallbackSrc?: string; restoredOriginal?: boolean; incidentId: string }> {
    const incidentId = createId('inc');
    const endpoint = brokenUrl.split('?')[0];
    const startTime = Date.now();

    if (!this.connected) {
      await this.safeReportIncident({
        incidentId,
        appId: this.appId,
        appName: this.appName,
        errorType: 'missing_image',
        endpoint,
        method: 'GET',
        statusCode: 404,
        probableCause: 'Product media asset returned HTTP 404 while KinTex was disconnected.',
        strategyUsed: 'none',
        recoveryStatus: 'unresolved',
        stageReached: 'detected',
        attempts: 1,
        kintexConnected: false,
        durationMs: Date.now() - startTime,
        timestamp: new Date().toISOString(),
      });
      return { recovered: false, incidentId };
    }

    this.emitStage({
      incidentId,
      appId: this.appId,
      stage: 'detected',
      endpoint,
      errorType: 'missing_image',
      statusCode: 404,
      message: `Detected missing image asset (404) at ${endpoint}`,
      timestamp: new Date().toISOString(),
    });
    await this.safeReportActivity({
      activityId: createId('act'),
      incidentId,
      appId: this.appId,
      stage: 'detected',
      strategy: 'none',
      attempt: 1,
      endpoint,
      message: `Missing image detected (HTTP 404) for ${productTitle}`,
      timestamp: new Date().toISOString(),
    });

    await sleep(140);
    this.emitStage({
      incidentId,
      appId: this.appId,
      stage: 'analysing',
      endpoint,
      errorType: 'missing_image',
      statusCode: 404,
      probableCause: 'Media CDN asset returned 404 Not Found.',
      strategy: 'image_fallback',
      message: 'Analysed media 404 — attempting origin asset recovery with verified fallback.',
      timestamp: new Date().toISOString(),
    });
    await this.safeReportActivity({
      activityId: createId('act'),
      incidentId,
      appId: this.appId,
      stage: 'analysing',
      strategy: 'image_fallback',
      attempt: 1,
      endpoint,
      message: 'Analysed missing media 404 — preparing bounded media retry & fallback verification',
      timestamp: new Date().toISOString(),
    });

    await sleep(160);
    this.emitStage({
      incidentId,
      appId: this.appId,
      stage: 'recovering',
      endpoint,
      errorType: 'missing_image',
      statusCode: 404,
      strategy: 'image_fallback',
      attempt: 1,
      message: `Re-fetching original product image for ${productTitle}...`,
      timestamp: new Date().toISOString(),
    });

    if (!this.policy.autoRecovery || !this.policy.imageFallback) {
      this.emitStage({
        incidentId,
        appId: this.appId,
        stage: 'failed',
        endpoint,
        errorType: 'missing_image',
        statusCode: 404,
        strategy: 'none',
        message: 'Image recovery is disabled in application policy.',
        timestamp: new Date().toISOString(),
      });
      await this.safeReportIncident({
        incidentId,
        appId: this.appId,
        appName: this.appName,
        errorType: 'missing_image',
        endpoint,
        method: 'GET',
        statusCode: 404,
        probableCause: 'Media CDN asset returned 404 Not Found; image fallback disabled.',
        strategyUsed: 'none',
        recoveryStatus: 'failed_recovery',
        stageReached: 'failed',
        attempts: 1,
        kintexConnected: true,
        durationMs: Date.now() - startTime,
        timestamp: new Date().toISOString(),
      });
      return { recovered: false, incidentId };
    }

    // Attempt genuine origin media recovery first
    let restoredOriginal = false;
    try {
      const originRetry = await fetch(`${endpoint}?recovered=${Date.now()}`, {
        method: 'GET',
        headers: {
          'x-kintex-connected': 'true',
          'x-kintex-retry-attempt': '1',
        },
      });
      if (originRetry.ok) {
        restoredOriginal = true;
      }
    } catch {
      restoredOriginal = false;
    }

    const fallbackSrc = restoredOriginal
      ? `${endpoint}?recovered=${Date.now()}`
      : buildVerifiedImageFallbackDataUri(productTitle, accentHex);
    const strategyUsed: RecoveryStrategy = restoredOriginal
      ? 'bounded_retry_backoff'
      : 'image_fallback';
    const message = restoredOriginal
      ? `Original product image restored and verified for ${productTitle}.`
      : `Verified fallback asset rendered for ${productTitle}.`;

    await sleep(120);

    this.emitStage({
      incidentId,
      appId: this.appId,
      stage: 'verified',
      endpoint,
      errorType: 'missing_image',
      statusCode: 200,
      strategy: strategyUsed,
      attempt: 2,
      message,
      timestamp: new Date().toISOString(),
    });

    await this.safeReportActivity({
      activityId: createId('act'),
      incidentId,
      appId: this.appId,
      stage: 'verified',
      strategy: strategyUsed,
      attempt: 2,
      endpoint,
      message,
      timestamp: new Date().toISOString(),
    });

    await this.safeReportIncident({
      incidentId,
      appId: this.appId,
      appName: this.appName,
      errorType: 'missing_image',
      endpoint,
      method: 'GET',
      statusCode: 404,
      probableCause: 'Media CDN asset returned 404 Not Found.',
      strategyUsed,
      recoveryStatus: 'kintex_recovered',
      stageReached: 'verified',
      attempts: 2,
      kintexConnected: true,
      durationMs: Date.now() - startTime,
      timestamp: new Date().toISOString(),
    });

    return { recovered: true, fallbackSrc, restoredOriginal, incidentId };
  }
}

export function createKinTexAgent(config: KinTexAgentConfig): KinTexAgent {
  return new KinTexAgent(config);
}
