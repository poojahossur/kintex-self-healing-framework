import type { NextFunction, Request, Response } from 'express';
import { analyzeFailure } from './analyzer';
import type { IncidentTelemetryPayload, RecoveryPolicyConfig } from './types';

export interface KinTexMiddlewareOptions {
  appId: string;
  apiKey: string;
  appName?: string;
  isConnected: () => boolean;
  getPolicy?: () => Partial<RecoveryPolicyConfig>;
  onServerIncident?: (incident: IncidentTelemetryPayload) => void;
}

const DEFAULT_SERVER_POLICY: RecoveryPolicyConfig = {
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

/**
 * Reusable Express request instrumentation middleware.
 * Captures 5xx / timeout anomalies without blocking or crashing the host route.
 */
export function createKinTexExpressMiddleware(options: KinTexMiddlewareOptions) {
  return function kinTexMiddleware(req: Request, res: Response, next: NextFunction): void {
    const start = Date.now();
    res.on('finish', () => {
      try {
        if (res.statusCode >= 500) {
          const policy = { ...DEFAULT_SERVER_POLICY, ...(options.getPolicy?.() ?? {}) };
          const analysis = analyzeFailure({
            endpoint: req.originalUrl.split('?')[0],
            method: req.method,
            statusCode: res.statusCode,
            hasIdempotencyKey: Boolean(req.headers['idempotency-key']),
            policy,
          });
          options.onServerIncident?.({
            incidentId: `srv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
            appId: options.appId,
            appName: options.appName,
            errorType: analysis.errorType,
            endpoint: req.originalUrl.split('?')[0],
            method: req.method,
            statusCode: res.statusCode,
            probableCause: analysis.probableCause,
            strategyUsed: 'none',
            recoveryStatus: options.isConnected() ? 'failed_recovery' : 'unresolved',
            stageReached: 'detected',
            attempts: 1,
            kintexConnected: options.isConnected(),
            durationMs: Date.now() - start,
            timestamp: new Date().toISOString(),
          });
        }
      } catch {
        // Monitoring failures never crash monitored applications
      }
    });
    next();
  };
}
