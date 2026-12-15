import { Router } from 'express';
import type { Server as SocketIOServer } from 'socket.io';
import type {
  ActivityTelemetryPayload,
  IncidentTelemetryPayload,
  RecoveryPolicyConfig,
} from '@kintex/self-healing-agent';
import {
  clearTelemetryHistory,
  createActivity,
  createIncident,
  getActivities,
  getApplicationById,
  getApplications,
  getIncidents,
  getStorageMode,
  updateApplication,
  verifyApplicationCredentials,
} from './db';
import {
  FrequentErrorSummaryInput,
  generateAppErrorSuggestions,
} from './aiInsights';
import type { IncidentRecord } from './models';

function maskApiKey(key: string): string {
  if (key.length <= 12) return '••••••••';
  return `${key.slice(0, 10)}••••${key.slice(-4)}`;
}

function deriveAffectedFeature(endpoint: string): string {
  const path = endpoint.toLowerCase();
  if (path.includes('/media')) return 'Product Media & Images';
  if (path.includes('/search')) return 'Product Search';
  if (path.includes('/cart')) return 'Shopping Bag';
  if (path.includes('/checkout') || path.includes('/orders')) return 'Checkout & Orders';
  if (path.includes('/products')) return 'Product Catalog';
  if (path.includes('/sdk/')) return 'KinTex SDK Telemetry';
  return 'Store API';
}

function buildAppFrequentErrors(incidents: IncidentRecord[]) {
  const map = new Map<
    string,
    {
      errorType: string;
      featureCounts: Map<string, number>;
      endpoints: Set<string>;
      statusCodes: Set<number>;
      sampleCauses: Set<string>;
      count: number;
      recovered: number;
      unresolved: number;
      failed: number;
      manuallyRestored: number;
      latestTimestamp: string;
      probableCause: string;
    }
  >();

  for (const inc of incidents) {
    const feature = deriveAffectedFeature(inc.endpoint);
    const existing = map.get(inc.errorType) ?? {
      errorType: inc.errorType,
      featureCounts: new Map<string, number>(),
      endpoints: new Set<string>(),
      statusCodes: new Set<number>(),
      sampleCauses: new Set<string>(),
      count: 0,
      recovered: 0,
      unresolved: 0,
      failed: 0,
      manuallyRestored: 0,
      latestTimestamp: inc.timestamp,
      probableCause: inc.probableCause,
    };

    existing.count += 1;
    existing.featureCounts.set(feature, (existing.featureCounts.get(feature) ?? 0) + 1);
    existing.endpoints.add(`${inc.method} ${inc.endpoint}`);
    if (inc.statusCode) existing.statusCodes.add(inc.statusCode);
    if (inc.probableCause) existing.sampleCauses.add(inc.probableCause);
    if (inc.recoveryStatus === 'kintex_recovered') existing.recovered += 1;
    else if (inc.recoveryStatus === 'unresolved') existing.unresolved += 1;
    else if (inc.recoveryStatus === 'failed_recovery') existing.failed += 1;
    else if (inc.recoveryStatus === 'manually_restored') existing.manuallyRestored += 1;

    if (new Date(inc.timestamp).getTime() >= new Date(existing.latestTimestamp).getTime()) {
      existing.latestTimestamp = inc.timestamp;
      existing.probableCause = inc.probableCause;
    }

    map.set(inc.errorType, existing);
  }

  return Array.from(map.values())
    .map((entry) => {
      const sortedFeatures = Array.from(entry.featureCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([f]) => f);
      return {
        errorType: entry.errorType,
        primaryFeature: sortedFeatures[0] || 'Store API',
        affectedFeatures: sortedFeatures,
        endpoints: Array.from(entry.endpoints),
        statusCodes: Array.from(entry.statusCodes),
        sampleCauses: Array.from(entry.sampleCauses).slice(0, 3),
        count: entry.count,
        recovered: entry.recovered,
        unresolved: entry.unresolved,
        failed: entry.failed,
        manuallyRestored: entry.manuallyRestored,
        latestTimestamp: entry.latestTimestamp,
        probableCause: entry.probableCause,
      };
    })
    .sort((a, b) => b.count - a.count);
}

export function createKinTexRouter(io: SocketIOServer): Router {
  const router = Router();

  // SDK Handshake — authenticates appId + apiKey and marks app connected in DB
  router.post('/sdk/handshake', async (req, res) => {
    const appId = String(req.headers['x-kintex-app-id'] || req.body?.appId || '');
    const apiKey = String(req.headers['x-kintex-api-key'] || req.body?.apiKey || '');
    const app = await verifyApplicationCredentials(appId, apiKey);

    if (!app) {
      res.status(401).json({ error: 'Invalid KinTex Application ID or API Key' });
      return;
    }

    const now = new Date().toISOString();
    const updated = await updateApplication(appId, {
      connected: true,
      connectedAt: now,
      lastHeartbeatAt: now,
      sdkVersion: String(req.body?.sdkVersion || '1.0.0'),
    });

    await createActivity({
      activityId: `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      incidentId: 'handshake',
      appId,
      stage: 'verified',
      strategy: 'none',
      attempt: 1,
      endpoint: '/api/kintex/sdk/handshake',
      message: `${app.name} connected via @kintex/self-healing-agent SDK v${updated?.sdkVersion || '1.0.0'}`,
      timestamp: now,
    });

    io.emit('app:updated', { appId, connected: true, application: updated });
    io.emit('dashboard:refresh');

    res.json({
      ok: true,
      appId,
      connected: true,
      config: updated?.policy,
      serverTime: now,
    });
  });

  // SDK Disconnect — disconnects ONLY the specified application
  router.post('/sdk/disconnect', async (req, res) => {
    const appId = String(req.headers['x-kintex-app-id'] || req.body?.appId || '');
    const apiKey = String(req.headers['x-kintex-api-key'] || req.body?.apiKey || '');
    const app = await verifyApplicationCredentials(appId, apiKey);

    if (!app) {
      res.status(401).json({ error: 'Invalid KinTex Application ID or API Key' });
      return;
    }

    const now = new Date().toISOString();
    const updated = await updateApplication(appId, {
      connected: false,
      disconnectedAt: now,
    });

    await createActivity({
      activityId: `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      incidentId: 'disconnect',
      appId,
      stage: 'idle',
      strategy: 'none',
      attempt: 0,
      endpoint: '/api/kintex/sdk/disconnect',
      message: `${app.name} disconnected from KinTex self-healing agent`,
      timestamp: now,
    });

    io.emit('app:updated', { appId, connected: false, application: updated });
    io.emit('dashboard:refresh');

    res.json({ ok: true, appId, connected: false });
  });

  // SDK Incident Collector
  router.post('/sdk/incidents', async (req, res) => {
    const appId = String(req.headers['x-kintex-app-id'] || req.body?.appId || '');
    const apiKey = String(req.headers['x-kintex-api-key'] || '');
    const app = await verifyApplicationCredentials(appId, apiKey);
    if (!app) {
      res.status(401).json({ error: 'Unauthorized SDK telemetry' });
      return;
    }

    const payload = req.body as IncidentTelemetryPayload;
    if (!payload || !payload.incidentId || !payload.endpoint) {
      res.status(400).json({ error: 'Invalid incident payload' });
      return;
    }

    const record = await createIncident({
      ...payload,
      appId: app.appId,
      appName: app.name,
      timestamp: payload.timestamp || new Date().toISOString(),
    });

    io.emit('incident:created', record);
    io.emit('dashboard:refresh');
    res.status(201).json({ ok: true, incident: record });
  });

  // SDK Recovery Activity Collector
  router.post('/sdk/activity', async (req, res) => {
    const appId = String(req.headers['x-kintex-app-id'] || req.body?.appId || '');
    const apiKey = String(req.headers['x-kintex-api-key'] || '');
    const app = await verifyApplicationCredentials(appId, apiKey);
    if (!app) {
      res.status(401).json({ error: 'Unauthorized SDK activity' });
      return;
    }

    const payload = req.body as ActivityTelemetryPayload;
    const record = await createActivity({
      ...payload,
      appId: app.appId,
      timestamp: payload.timestamp || new Date().toISOString(),
    });

    io.emit('activity:created', record);
    res.status(201).json({ ok: true, activity: record });
  });

  // Dashboard Overview Summary — purely derived from DB records
  router.get('/dashboard/summary', async (_req, res) => {
    const [apps, incidents] = await Promise.all([getApplications(), getIncidents()]);

    const recoveredCount = incidents.filter((i) => i.recoveryStatus === 'kintex_recovered').length;
    const unresolvedCount = incidents.filter((i) => i.recoveryStatus === 'unresolved').length;
    const failedRecoveryCount = incidents.filter((i) => i.recoveryStatus === 'failed_recovery').length;
    const manuallyRestoredCount = incidents.filter((i) => i.recoveryStatus === 'manually_restored').length;
    const totalIncidents = incidents.length;

    const kintexAttempted = recoveredCount + failedRecoveryCount;
    const recoverySuccessRate =
      kintexAttempted > 0 ? Math.round((recoveredCount / kintexAttempted) * 100) : 100;

    const appHealth = apps.map((app) => {
      const appIncidents = incidents.filter((i) => i.appId === app.appId);
      const activeUnresolved = appIncidents.filter(
        (i) => i.recoveryStatus === 'unresolved' || i.recoveryStatus === 'failed_recovery'
      ).length;
      const appRecovered = appIncidents.filter((i) => i.recoveryStatus === 'kintex_recovered').length;
      const hasActiveFault = app.faultState.activeFault !== 'none';

      let healthStatus: 'healthy' | 'degraded' | 'critical' = 'healthy';
      if (hasActiveFault && !app.connected) {
        healthStatus = 'critical';
      } else if (hasActiveFault && app.faultState.persistent) {
        healthStatus = 'critical';
      } else if (hasActiveFault || activeUnresolved > 0) {
        healthStatus = 'degraded';
      }

      const healthScore = Math.max(
        15,
        100 - activeUnresolved * 22 - (hasActiveFault ? 18 : 0)
      );

      return {
        appId: app.appId,
        name: app.name,
        subtitle: app.subtitle,
        connected: app.connected,
        activeFault: app.faultState.activeFault,
        totalIncidents: appIncidents.length,
        recoveredCount: appRecovered,
        unresolvedCount: appIncidents.filter((i) => i.recoveryStatus === 'unresolved').length,
        failedRecoveryCount: appIncidents.filter((i) => i.recoveryStatus === 'failed_recovery').length,
        manuallyRestoredCount: appIncidents.filter((i) => i.recoveryStatus === 'manually_restored').length,
        healthStatus,
        healthScore,
      };
    });

    res.json({
      storageMode: getStorageMode(),
      totalApplications: apps.length,
      connectedApplications: apps.filter((a) => a.connected).length,
      totalIncidents,
      recoveredCount,
      unresolvedCount,
      failedRecoveryCount,
      manuallyRestoredCount,
      recoverySuccessRate,
      appHealth,
    });
  });

  // List Applications with masked keys & full stats
  router.get('/applications', async (req, res) => {
    const includeFullKeys = req.query.includeKeys === 'true';
    const [apps, incidents] = await Promise.all([getApplications(), getIncidents()]);

    const enriched = apps.map((app) => {
      const appIncidents = incidents.filter((i) => i.appId === app.appId);
      const recovered = appIncidents.filter((i) => i.recoveryStatus === 'kintex_recovered').length;
      const failed = appIncidents.filter((i) => i.recoveryStatus === 'failed_recovery').length;
      const attempted = recovered + failed;

      return {
        ...app,
        apiKeyMasked: maskApiKey(app.apiKey),
        apiKey: includeFullKeys ? app.apiKey : maskApiKey(app.apiKey),
        stats: {
          totalIncidents: appIncidents.length,
          recoveredCount: recovered,
          unresolvedCount: appIncidents.filter((i) => i.recoveryStatus === 'unresolved').length,
          failedRecoveryCount: failed,
          manuallyRestoredCount: appIncidents.filter((i) => i.recoveryStatus === 'manually_restored').length,
          recoveryRate: attempted > 0 ? Math.round((recovered / attempted) * 100) : 100,
        },
      };
    });

    res.json({ applications: enriched });
  });

  // Update per-app recovery policy settings
  router.patch('/applications/:appId/config', async (req, res) => {
    const { appId } = req.params;
    const app = await getApplicationById(appId);
    if (!app) {
      res.status(404).json({ error: 'Application not found' });
      return;
    }

    const incoming = req.body as Partial<RecoveryPolicyConfig>;
    const updatedPolicy: RecoveryPolicyConfig = {
      ...app.policy,
      maxRetries:
        typeof incoming.maxRetries === 'number'
          ? Math.min(5, Math.max(0, Math.round(incoming.maxRetries)))
          : app.policy.maxRetries,
      baseDelayMs:
        typeof incoming.baseDelayMs === 'number'
          ? Math.min(2000, Math.max(50, Math.round(incoming.baseDelayMs)))
          : app.policy.baseDelayMs,
      requestTimeoutMs:
        typeof incoming.requestTimeoutMs === 'number'
          ? Math.min(10000, Math.max(500, Math.round(incoming.requestTimeoutMs)))
          : app.policy.requestTimeoutMs,
      autoRecovery:
        typeof incoming.autoRecovery === 'boolean' ? incoming.autoRecovery : app.policy.autoRecovery,
      cacheFallback:
        typeof incoming.cacheFallback === 'boolean' ? incoming.cacheFallback : app.policy.cacheFallback,
      imageFallback:
        typeof incoming.imageFallback === 'boolean' ? incoming.imageFallback : app.policy.imageFallback,
      circuitBreakerThreshold:
        typeof incoming.circuitBreakerThreshold === 'number'
          ? Math.min(10, Math.max(1, Math.round(incoming.circuitBreakerThreshold)))
          : app.policy.circuitBreakerThreshold,
    };

    const updated = await updateApplication(appId, { policy: updatedPolicy });
    io.emit('app:updated', { appId, application: updated });
    io.emit('dashboard:refresh');
    res.json({ ok: true, application: updated });
  });

  // Application-Specific Developer Dashboard (analytics, frequent errors, incidents, activity strictly for :appId)
  router.get('/applications/:appId/dashboard', async (req, res) => {
    const { appId } = req.params;
    const app = await getApplicationById(appId);
    if (!app) {
      res.status(404).json({ error: 'Application not found' });
      return;
    }

    const [incidents, activities] = await Promise.all([
      getIncidents({ appId }),
      getActivities(appId, 100),
    ]);

    const recoveredCount = incidents.filter((i) => i.recoveryStatus === 'kintex_recovered').length;
    const unresolvedCount = incidents.filter((i) => i.recoveryStatus === 'unresolved').length;
    const failedRecoveryCount = incidents.filter((i) => i.recoveryStatus === 'failed_recovery').length;
    const manuallyRestoredCount = incidents.filter((i) => i.recoveryStatus === 'manually_restored').length;
    const attempted = recoveredCount + failedRecoveryCount;
    const recoverySuccessRate =
      attempted > 0 ? Math.round((recoveredCount / attempted) * 100) : 100;
    const avgDurationMs =
      incidents.length > 0
        ? Math.round(incidents.reduce((sum, i) => sum + (i.durationMs || 0), 0) / incidents.length)
        : 0;

    const byCategoryMap = new Map<
      string,
      { category: string; total: number; recovered: number; unresolved: number; failed: number }
    >();
    const timeBuckets = new Map<
      string,
      {
        time: string;
        kintex_recovered: number;
        unresolved: number;
        failed_recovery: number;
        manually_restored: number;
      }
    >();

    for (const inc of incidents) {
      const cat = byCategoryMap.get(inc.errorType) ?? {
        category: inc.errorType,
        total: 0,
        recovered: 0,
        unresolved: 0,
        failed: 0,
      };
      cat.total += 1;
      if (inc.recoveryStatus === 'kintex_recovered') cat.recovered += 1;
      else if (inc.recoveryStatus === 'unresolved') cat.unresolved += 1;
      else if (inc.recoveryStatus === 'failed_recovery') cat.failed += 1;
      byCategoryMap.set(inc.errorType, cat);

      const d = new Date(inc.timestamp);
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(Math.floor(d.getMinutes() / 5) * 5).padStart(2, '0');
      const bucketKey = `${hh}:${mm}`;
      const bucket = timeBuckets.get(bucketKey) ?? {
        time: bucketKey,
        kintex_recovered: 0,
        unresolved: 0,
        failed_recovery: 0,
        manually_restored: 0,
      };
      bucket[inc.recoveryStatus] += 1;
      timeBuckets.set(bucketKey, bucket);
    }

    const frequentErrors = buildAppFrequentErrors(incidents).map(
      ({ sampleCauses: _sampleCauses, ...rest }) => rest
    );

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      application: {
        ...app,
        apiKeyMasked: maskApiKey(app.apiKey),
        apiKey: maskApiKey(app.apiKey),
        stats: {
          totalIncidents: incidents.length,
          recoveredCount,
          unresolvedCount,
          failedRecoveryCount,
          manuallyRestoredCount,
          recoveryRate: recoverySuccessRate,
        },
      },
      stats: {
        totalIncidents: incidents.length,
        recoveredCount,
        unresolvedCount,
        failedRecoveryCount,
        manuallyRestoredCount,
        recoverySuccessRate,
        avgDurationMs,
      },
      byCategory: Array.from(byCategoryMap.values()).sort((a, b) => b.total - a.total),
      timeline: Array.from(timeBuckets.values()).sort((a, b) => a.time.localeCompare(b.time)),
      frequentErrors,
      incidents,
      activities,
    });
  });

  // Application-Specific AI-Powered Error Analysis & Remediation Suggestions (Top 3 Most Frequent Errors)
  router.post('/applications/:appId/ai-suggestions', async (req, res) => {
    const { appId } = req.params;
    const app = await getApplicationById(appId);
    if (!app) {
      res.status(404).json({ error: 'Application not found' });
      return;
    }

    const [incidents, activities] = await Promise.all([
      getIncidents({ appId }),
      getActivities(appId, 120),
    ]);
    const now = new Date().toISOString();

    if (incidents.length === 0) {
      res.json({
        appId: app.appId,
        appName: app.name,
        generatedAt: now,
        hasData: false,
        analyzedIncidentCount: 0,
        analyzedTopErrorCount: 0,
        latestIncidentId: null,
        message:
          'No error incidents have been recorded for this application yet. Trigger or capture at least one incident to generate AI diagnostics.',
        summary: '',
        suggestions: [],
      });
      return;
    }

    const recoveredCount = incidents.filter((i) => i.recoveryStatus === 'kintex_recovered').length;
    const failedCount = incidents.filter((i) => i.recoveryStatus === 'failed_recovery').length;
    const attempted = recoveredCount + failedCount;
    const recoverySuccessRate =
      attempted > 0 ? Math.round((recoveredCount / attempted) * 100) : 100;

    const top3Errors: FrequentErrorSummaryInput[] = buildAppFrequentErrors(incidents)
      .slice(0, 3)
      .map((item, idx) => {
        const matchingIncidents = incidents
          .filter((inc) => inc.errorType === item.errorType)
          .slice(0, 5);
        const matchingIncidentIds = new Set(matchingIncidents.map((i) => i.incidentId));
        const matchingEndpoints = new Set(matchingIncidents.map((i) => i.endpoint));

        const matchingLogs = activities
          .filter(
            (act) =>
              matchingIncidentIds.has(act.incidentId) ||
              matchingEndpoints.has(act.endpoint)
          )
          .slice(0, 8)
          .map((act) => ({
            timestamp: act.timestamp,
            incidentId: act.incidentId,
            stage: act.stage,
            strategy: act.strategy,
            attempt: act.attempt,
            endpoint: act.endpoint,
            message: act.message,
          }));

        return {
          rank: idx + 1,
          errorType: item.errorType,
          primaryFeature: item.primaryFeature,
          affectedFeatures: item.affectedFeatures,
          endpoints: item.endpoints.slice(0, 5),
          statusCodes: item.statusCodes,
          count: item.count,
          recovered: item.recovered,
          unresolved: item.unresolved,
          failed: item.failed,
          manuallyRestored: item.manuallyRestored,
          sampleCauses: item.sampleCauses,
          recentIncidents: matchingIncidents.map((inc) => ({
            incidentId: inc.incidentId,
            timestamp: inc.timestamp,
            method: inc.method,
            endpoint: inc.endpoint,
            statusCode: inc.statusCode,
            recoveryStatus: inc.recoveryStatus,
            strategyUsed: inc.strategyUsed,
            attempts: inc.attempts,
            durationMs: inc.durationMs,
            kintexConnected: inc.kintexConnected,
            probableCause: inc.probableCause,
          })),
          recentLogs: matchingLogs,
        };
      });

    try {
      const analysis = await generateAppErrorSuggestions({
        appId: app.appId,
        appName: app.name,
        connected: app.connected,
        policy: {
          maxRetries: app.policy.maxRetries,
          baseDelayMs: app.policy.baseDelayMs,
          requestTimeoutMs: app.policy.requestTimeoutMs,
          autoRecovery: app.policy.autoRecovery,
          cacheFallback: app.policy.cacheFallback,
          imageFallback: app.policy.imageFallback,
          circuitBreakerThreshold: app.policy.circuitBreakerThreshold,
        },
        totalIncidents: incidents.length,
        recoverySuccessRate,
        topErrors: top3Errors,
      });

      res.json({
        appId: app.appId,
        appName: app.name,
        generatedAt: now,
        hasData: true,
        analyzedIncidentCount: incidents.length,
        analyzedTopErrorCount: top3Errors.length,
        latestIncidentId: incidents[0]?.incidentId ?? null,
        summary: analysis.summary,
        suggestions: analysis.suggestions,
      });
    } catch (err) {
      const e = err as Error & { statusCode?: number; status?: number };
      const status = e.statusCode || e.status || 500;
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: e.message || 'Unable to generate AI error suggestions right now.',
      });
    }
  });

  // Incidents list
  router.get('/incidents', async (req, res) => {
    const appId = typeof req.query.appId === 'string' ? req.query.appId : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const errorType = typeof req.query.errorType === 'string' ? req.query.errorType : undefined;
    const incidents = await getIncidents({ appId, status, errorType });
    res.json({ incidents });
  });

  // Activity timeline
  router.get('/activity', async (req, res) => {
    const appId = typeof req.query.appId === 'string' ? req.query.appId : undefined;
    const activities = await getActivities(appId, 100);
    res.json({ activities });
  });

  // Diagnostics — frequent errors, affected endpoints, probable causes
  router.get('/diagnostics', async (req, res) => {
    const appId = typeof req.query.appId === 'string' ? req.query.appId : 'all';
    const incidents = await getIncidents({ appId });

    const errorFreqMap = new Map<string, { errorType: string; count: number; recovered: number; unresolved: number; failed: number }>();
    const endpointMap = new Map<string, { endpoint: string; appName: string; count: number; lastStatus: number; lastSeen: string }>();
    const causeMap = new Map<string, { probableCause: string; errorType: string; occurrences: number }>();

    for (const inc of incidents) {
      const eEntry = errorFreqMap.get(inc.errorType) ?? {
        errorType: inc.errorType,
        count: 0,
        recovered: 0,
        unresolved: 0,
        failed: 0,
      };
      eEntry.count += 1;
      if (inc.recoveryStatus === 'kintex_recovered') eEntry.recovered += 1;
      if (inc.recoveryStatus === 'unresolved') eEntry.unresolved += 1;
      if (inc.recoveryStatus === 'failed_recovery') eEntry.failed += 1;
      errorFreqMap.set(inc.errorType, eEntry);

      const epKey = `${inc.appId}:${inc.endpoint}`;
      const epEntry = endpointMap.get(epKey) ?? {
        endpoint: inc.endpoint,
        appName: inc.appName,
        count: 0,
        lastStatus: inc.statusCode,
        lastSeen: inc.timestamp,
      };
      epEntry.count += 1;
      endpointMap.set(epKey, epEntry);

      const causeEntry = causeMap.get(inc.probableCause) ?? {
        probableCause: inc.probableCause,
        errorType: inc.errorType,
        occurrences: 0,
      };
      causeEntry.occurrences += 1;
      causeMap.set(inc.probableCause, causeEntry);
    }

    res.json({
      frequentErrors: Array.from(errorFreqMap.values()).sort((a, b) => b.count - a.count),
      affectedEndpoints: Array.from(endpointMap.values()).sort((a, b) => b.count - a.count),
      probableCauses: Array.from(causeMap.values()).sort((a, b) => b.occurrences - a.occurrences),
    });
  });

  // Analytics — breakdown by category, application comparison, and time buckets
  router.get('/analytics', async (_req, res) => {
    const [apps, incidents] = await Promise.all([getApplications(), getIncidents()]);

    const byCategoryMap = new Map<string, { category: string; total: number; recovered: number; unresolved: number; failed: number }>();
    const timeBuckets = new Map<string, { time: string; kintex_recovered: number; unresolved: number; failed_recovery: number; manually_restored: number }>();

    for (const inc of incidents) {
      const cat = byCategoryMap.get(inc.errorType) ?? {
        category: inc.errorType,
        total: 0,
        recovered: 0,
        unresolved: 0,
        failed: 0,
      };
      cat.total += 1;
      if (inc.recoveryStatus === 'kintex_recovered') cat.recovered += 1;
      else if (inc.recoveryStatus === 'unresolved') cat.unresolved += 1;
      else if (inc.recoveryStatus === 'failed_recovery') cat.failed += 1;
      byCategoryMap.set(inc.errorType, cat);

      const d = new Date(inc.timestamp);
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(Math.floor(d.getMinutes() / 5) * 5).padStart(2, '0');
      const bucketKey = `${hh}:${mm}`;
      const bucket = timeBuckets.get(bucketKey) ?? {
        time: bucketKey,
        kintex_recovered: 0,
        unresolved: 0,
        failed_recovery: 0,
        manually_restored: 0,
      };
      bucket[inc.recoveryStatus] += 1;
      timeBuckets.set(bucketKey, bucket);
    }

    const storeComparison = apps.map((app) => {
      const list = incidents.filter((i) => i.appId === app.appId);
      return {
        appId: app.appId,
        name: app.name,
        total: list.length,
        recovered: list.filter((i) => i.recoveryStatus === 'kintex_recovered').length,
        unresolved: list.filter((i) => i.recoveryStatus === 'unresolved').length,
        failed: list.filter((i) => i.recoveryStatus === 'failed_recovery').length,
        manuallyRestored: list.filter((i) => i.recoveryStatus === 'manually_restored').length,
      };
    });

    res.json({
      byCategory: Array.from(byCategoryMap.values()).sort((a, b) => b.total - a.total),
      storeComparison,
      timeline: Array.from(timeBuckets.values()).sort((a, b) => a.time.localeCompare(b.time)),
    });
  });

  // Export CSV or structured JSON report
  router.get('/reports/export', async (req, res) => {
    const appId = typeof req.query.appId === 'string' ? req.query.appId : 'all';
    const format = typeof req.query.format === 'string' ? req.query.format : 'csv';
    const [apps, incidents] = await Promise.all([getApplications(), getIncidents({ appId })]);

    if (format === 'json') {
      res.json({
        generatedAt: new Date().toISOString(),
        scope: appId,
        applications: apps.filter((a) => appId === 'all' || a.appId === appId),
        incidents,
      });
      return;
    }

    const escapeCsv = (val: unknown): string => {
      const str = String(val ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const headers = [
      'Incident ID',
      'Timestamp',
      'Application ID',
      'Application Name',
      'Error Type',
      'Method',
      'Endpoint',
      'Status Code',
      'Recovery Status',
      'Strategy Used',
      'Attempts',
      'KinTex Connected',
      'Duration (ms)',
      'Probable Cause',
    ];

    const rows = incidents.map((inc) =>
      [
        inc.incidentId,
        inc.timestamp,
        inc.appId,
        inc.appName,
        inc.errorType,
        inc.method,
        inc.endpoint,
        inc.statusCode,
        inc.recoveryStatus,
        inc.strategyUsed,
        inc.attempts,
        inc.kintexConnected ? 'Yes' : 'No',
        inc.durationMs,
        inc.probableCause,
      ]
        .map(escapeCsv)
        .join(',')
    );

    const csv = [headers.join(','), ...rows].join('\n');
    const filename = `kintex-report-${appId}-${new Date().toISOString().slice(0, 10)}.csv`;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  });

  // Clear telemetry logs (utility for testing / clean demo reset)
  router.post('/telemetry/clear', async (_req, res) => {
    await clearTelemetryHistory();
    io.emit('dashboard:refresh');
    res.json({ ok: true });
  });

  return router;
}
