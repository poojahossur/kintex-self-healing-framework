import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  analyzeFailure,
  CircuitBreakerRegistry,
  createKinTexAgent,
} from '../packages/kintex-self-healing-agent/src';

describe('@kintex/self-healing-agent', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('leaves errors unresolved without retries when KinTex is disconnected', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/kintex/sdk/incidents')) {
        return new Response(JSON.stringify({ ok: true }), { status: 201 });
      }
      return new Response(JSON.stringify({ error: 'Internal Server Error' }), {
        status: 500,
        headers: { 'content-type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const agent = createKinTexAgent({
      appId: 'app_kintex_store',
      apiKey: 'ktx_live_flagship_9a4e7c21b80f',
      policy: { maxRetries: 2, baseDelayMs: 10 },
    });

    expect(agent.isConnected()).toBe(false);
    const result = await agent.fetchWithHealing('/api/stores/app_kintex_store/products');

    expect(result.ok).toBe(false);
    expect(result.recovered).toBe(false);
    expect(result.recoveryStatus).toBe('unresolved');
    expect(result.attempts).toBe(1);
  });

  it('detects, analyses, recovers, and verifies transient 500 errors when connected', async () => {
    const stages: string[] = [];
    let storeCalls = 0;

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/kintex/sdk/handshake')) {
        return new Response(JSON.stringify({ ok: true, connected: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('/api/kintex/sdk/')) {
        return new Response(JSON.stringify({ ok: true }), { status: 201 });
      }
      storeCalls += 1;
      if (storeCalls === 1) {
        return new Response(JSON.stringify({ error: 'Transient HTTP 500' }), {
          status: 500,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ products: [{ id: 'ktx-kbd-01' }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const agent = createKinTexAgent({
      appId: 'app_vespera_home',
      apiKey: 'ktx_live_vespera_3f8d12c6e54a',
      policy: { maxRetries: 2, baseDelayMs: 10 },
      onStageChange: (ev) => stages.push(ev.stage),
    });

    await agent.connect();
    expect(agent.isConnected()).toBe(true);

    const result = await agent.fetchWithHealing<{ products: Array<{ id: string }> }>(
      '/api/stores/app_vespera_home/products'
    );

    expect(result.ok).toBe(true);
    expect(result.recovered).toBe(true);
    expect(result.recoveryStatus).toBe('kintex_recovered');
    expect(result.attempts).toBe(2);
    expect(stages).toEqual(['detected', 'analysing', 'recovering', 'verified']);
  });

  it('honestly records failed_recovery for persistent failures without faking success', async () => {
    const stages: string[] = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/kintex/sdk/handshake')) {
        return new Response(JSON.stringify({ ok: true, connected: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('/api/kintex/sdk/')) {
        return new Response(JSON.stringify({ ok: true }), { status: 201 });
      }
      return new Response(
        JSON.stringify({ error: 'Persistent DB failure', persistent: true }),
        { status: 500, headers: { 'content-type': 'application/json' } }
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    const agent = createKinTexAgent({
      appId: 'app_kintex_store',
      apiKey: 'ktx_live_flagship_9a4e7c21b80f',
      policy: { maxRetries: 2, baseDelayMs: 10 },
      onStageChange: (ev) => stages.push(ev.stage),
    });

    await agent.connect();
    const result = await agent.fetchWithHealing('/api/stores/app_kintex_store/products');

    expect(result.ok).toBe(false);
    expect(result.recovered).toBe(false);
    expect(result.recoveryStatus).toBe('failed_recovery');
    expect(result.attempts).toBe(3);
    expect(stages[stages.length - 1]).toBe('failed');
  });

  it('blocks automatic retry on non-idempotent POST without Idempotency-Key', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/kintex/sdk/handshake')) {
        return new Response(JSON.stringify({ ok: true, connected: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('/api/kintex/sdk/')) {
        return new Response(JSON.stringify({ ok: true }), { status: 201 });
      }
      return new Response(JSON.stringify({ error: 'Cart error' }), {
        status: 500,
        headers: { 'content-type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const agent = createKinTexAgent({
      appId: 'app_vespera_home',
      apiKey: 'ktx_live_vespera_3f8d12c6e54a',
      policy: { maxRetries: 2, baseDelayMs: 10 },
    });

    await agent.connect();
    const result = await agent.fetchWithHealing('/api/stores/app_vespera_home/checkout', {
      method: 'POST',
      body: JSON.stringify({}),
    });

    expect(result.ok).toBe(false);
    expect(result.strategyUsed).toBe('idempotency_guard_blocked');
    expect(result.attempts).toBe(1);
  });

  it('keeps store connections independent and opens circuit breaker after threshold', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/kintex/sdk/handshake') || url.includes('/api/kintex/sdk/disconnect')) {
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const store1 = createKinTexAgent({ appId: 'app_kintex_store', apiKey: 'key1' });
    const store2 = createKinTexAgent({ appId: 'app_vespera_home', apiKey: 'key2' });

    await store1.connect();
    await store2.connect();
    expect(store1.isConnected()).toBe(true);
    expect(store2.isConnected()).toBe(true);

    await store1.disconnect();
    expect(store1.isConnected()).toBe(false);
    expect(store2.isConnected()).toBe(true);

    const cb = new CircuitBreakerRegistry(2, 5000);
    expect(cb.canRequest('/products')).toBe(true);
    cb.recordFailure('/products');
    expect(cb.recordFailure('/products')).toBe('OPEN');
    expect(cb.canRequest('/products')).toBe(false);

    const analysis = analyzeFailure({
      endpoint: '/api/stores/app_vespera_home/search',
      method: 'GET',
      statusCode: 502,
      policy: store2.getPolicy(),
    });
    expect(analysis.errorType).toBe('search_failure');
  });

  it('automatically detects, analyses, retries, and verifies temporary network timeout (HTTP 408) errors when connected', async () => {
    const stages: string[] = [];
    let catalogCalls = 0;

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/kintex/sdk/handshake')) {
        return new Response(JSON.stringify({ ok: true, connected: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('/api/kintex/sdk/')) {
        return new Response(JSON.stringify({ ok: true }), { status: 201 });
      }
      catalogCalls += 1;
      if (catalogCalls === 1) {
        return new Response(JSON.stringify({ error: 'Temporary network timeout (HTTP 408)' }), {
          status: 408,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ products: [{ id: 'vsp-ser-01' }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const agent = createKinTexAgent({
      appId: 'app_vespera_home',
      apiKey: 'ktx_live_vespera_3f8d12c6e54a',
      policy: { maxRetries: 2, baseDelayMs: 10 },
      onStageChange: (ev) => stages.push(ev.stage),
    });

    // Disconnected -> stays unresolved
    const disconnectedRes = await agent.fetchWithHealing<{ products: Array<{ id: string }> }>(
      '/api/stores/app_vespera_home/products'
    );
    expect(disconnectedRes.ok).toBe(false);
    expect(disconnectedRes.recoveryStatus).toBe('unresolved');
    expect(disconnectedRes.attempts).toBe(1);

    // Connected -> detects, analyses, retries, verifies
    catalogCalls = 0;
    await agent.connect();
    const res = await agent.fetchWithHealing<{ products: Array<{ id: string }> }>(
      '/api/stores/app_vespera_home/products'
    );

    expect(res.ok).toBe(true);
    expect(res.recovered).toBe(true);
    expect(res.recoveryStatus).toBe('kintex_recovered');
    expect(res.attempts).toBe(2);
    expect(stages).toEqual(['detected', 'analysing', 'recovering', 'verified']);
  });

  it('leaves missing images unresolved when disconnected and restores original or fallback image when connected', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/kintex/sdk/handshake')) {
        return new Response(JSON.stringify({ ok: true, connected: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('/api/kintex/sdk/')) {
        return new Response(JSON.stringify({ ok: true }), { status: 201 });
      }
      const headers = new Headers(init?.headers);
      if (headers.get('x-kintex-connected') === 'true' && url.includes('ktx-kbd-01')) {
        return new Response('fake-jpeg-bytes', {
          status: 200,
          headers: { 'content-type': 'image/jpeg' },
        });
      }
      return new Response(JSON.stringify({ error: 'Not Found' }), { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const agent = createKinTexAgent({
      appId: 'app_kintex_store',
      apiKey: 'ktx_live_flagship_9a4e7c21b80f',
      policy: { maxRetries: 2, baseDelayMs: 10, imageFallback: true },
    });

    // Disconnected -> stays unresolved
    const disconnectedOutcome = await agent.handleImageFailure(
      '/api/stores/app_kintex_store/media/ktx-kbd-01',
      'KINTEX K1'
    );
    expect(disconnectedOutcome.recovered).toBe(false);
    expect(disconnectedOutcome.fallbackSrc).toBeUndefined();

    // Connected -> origin recovers to 200 -> restores original photo
    await agent.connect();
    const restoredOrigin = await agent.handleImageFailure(
      '/api/stores/app_kintex_store/media/ktx-kbd-01',
      'KINTEX K1'
    );
    expect(restoredOrigin.recovered).toBe(true);
    expect(restoredOrigin.restoredOriginal).toBe(true);
    expect(restoredOrigin.fallbackSrc).toContain('/api/stores/app_kintex_store/media/ktx-kbd-01?recovered=');

    // Connected + origin still 404 -> returns verified fallback image URI
    const fallbackOutcome = await agent.handleImageFailure(
      '/api/stores/app_kintex_store/media/missing-other',
      'Other Item'
    );
    expect(fallbackOutcome.recovered).toBe(true);
    expect(fallbackOutcome.restoredOriginal).toBe(false);
    expect(fallbackOutcome.fallbackSrc).toContain('data:image/svg+xml');
  });
});
