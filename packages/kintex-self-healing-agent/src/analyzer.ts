import { FailureAnalysis, FaultCategory, RecoveryPolicyConfig } from './types';

export interface AnalyzeFailureInput {
  endpoint: string;
  method: string;
  statusCode: number;
  timedOut?: boolean;
  isImage?: boolean;
  hasIdempotencyKey?: boolean;
  circuitOpen?: boolean;
  hasValidCache?: boolean;
  policy: RecoveryPolicyConfig;
}

export function classifyErrorType(input: AnalyzeFailureInput): FaultCategory {
  if (input.isImage || input.endpoint.includes('/media/')) {
    return 'missing_image';
  }
  if (input.timedOut || input.statusCode === 408 || input.statusCode === 504) {
    return 'timeout';
  }
  if (input.endpoint.includes('/search')) {
    return 'search_failure';
  }
  if (input.endpoint.includes('/cart') || input.endpoint.includes('/checkout')) {
    return 'cart_failure';
  }
  if (input.statusCode === 503) {
    return 'http_503';
  }
  if (input.statusCode >= 500) {
    return 'http_500';
  }
  return 'network_error';
}

export function isMethodIdempotent(method: string, hasIdempotencyKey?: boolean): boolean {
  const normalized = method.toUpperCase();
  if (normalized === 'GET' || normalized === 'HEAD' || normalized === 'OPTIONS' || normalized === 'PUT') {
    return true;
  }
  if ((normalized === 'POST' || normalized === 'PATCH' || normalized === 'DELETE') && Boolean(hasIdempotencyKey)) {
    return true;
  }
  return false;
}

export function analyzeFailure(input: AnalyzeFailureInput): FailureAnalysis {
  const errorType = classifyErrorType(input);
  const method = input.method.toUpperCase();
  const idempotentSafe = isMethodIdempotent(method, input.hasIdempotencyKey);
  const cacheEligible = method === 'GET' && input.policy.cacheFallback && Boolean(input.hasValidCache);

  if (input.circuitOpen) {
    return {
      errorType: 'repeated_failure',
      probableCause: `Circuit breaker is OPEN for ${input.endpoint} due to consecutive upstream failures.`,
      recommendedStrategy: cacheEligible ? 'cache_fallback' : 'circuit_breaker_open',
      idempotentSafe,
      cacheEligible,
    };
  }

  if (errorType === 'missing_image') {
    return {
      errorType,
      probableCause: 'Product media asset returned HTTP 404 or failed CDN lookup.',
      recommendedStrategy: input.policy.imageFallback ? 'image_fallback' : 'none',
      idempotentSafe: true,
      cacheEligible: false,
    };
  }

  if (!idempotentSafe) {
    return {
      errorType,
      probableCause: `Non-idempotent ${method} request failed with HTTP ${input.statusCode}; auto-retry blocked without Idempotency-Key.`,
      recommendedStrategy: 'idempotency_guard_blocked',
      idempotentSafe: false,
      cacheEligible: false,
    };
  }

  if (errorType === 'timeout') {
    return {
      errorType,
      probableCause: `Upstream request exceeded ${input.policy.requestTimeoutMs}ms SLA threshold (latency spike or stalled worker).`,
      recommendedStrategy: 'bounded_retry_backoff',
      idempotentSafe,
      cacheEligible,
    };
  }

  if (errorType === 'http_503') {
    return {
      errorType,
      probableCause: 'Service temporarily unavailable (HTTP 503): upstream pool saturated or restarting.',
      recommendedStrategy: 'bounded_retry_backoff',
      idempotentSafe,
      cacheEligible,
    };
  }

  if (errorType === 'search_failure') {
    return {
      errorType,
      probableCause: 'Search index query failed (HTTP ' + (input.statusCode || 500) + '); transient index shard lock or timeout.',
      recommendedStrategy: cacheEligible ? 'bounded_retry_backoff' : 'bounded_retry_backoff',
      idempotentSafe,
      cacheEligible,
    };
  }

  if (errorType === 'cart_failure') {
    return {
      errorType,
      probableCause: `Cart/checkout mutation failed (HTTP ${input.statusCode}); verified Idempotency-Key allows safe bounded retry.`,
      recommendedStrategy: 'bounded_retry_backoff',
      idempotentSafe,
      cacheEligible: false,
    };
  }

  return {
    errorType,
    probableCause: `Internal server error (HTTP ${input.statusCode || 500}) on ${input.endpoint}.`,
    recommendedStrategy: 'bounded_retry_backoff',
    idempotentSafe,
    cacheEligible,
  };
}
