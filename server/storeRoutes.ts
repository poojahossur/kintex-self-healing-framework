import fs from 'fs';
import path from 'path';
import { Router } from 'express';
import type { Server as SocketIOServer } from 'socket.io';
import { renderProductSvgFallback, STORE_CATALOGS } from './catalog';
import {
  clearCart,
  createActivity,
  createOrder,
  getApplicationById,
  getCart,
  getIdempotentResponse,
  getOrders,
  markManualRestoreForApp,
  removeCartItem,
  saveIdempotentResponse,
  updateApplication,
  updateCartItemQty,
  upsertCartItem,
} from './db';
import type { StoreFaultType } from './models';

const VALID_FAULTS: StoreFaultType[] = [
  'none',
  'http_500',
  'network_timeout',
  'timeout',
  'missing_image',
  'cart_failure',
  'repeated_failure',
];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createStoreRouter(io: SocketIOServer): Router {
  const router = Router();

  // Helper: inspect active fault for store and decide if request fails or self-clears on KinTex retry
  async function evaluateFault(
    appId: string,
    targetFaults: StoreFaultType[],
    req: { headers: Record<string, string | string[] | undefined> }
  ): Promise<{ fail: boolean; status: number; message: string; persistent: boolean }> {
    const app = await getApplicationById(appId);
    if (!app) {
      return { fail: true, status: 404, message: 'Store application not found', persistent: true };
    }

    const { activeFault, persistent } = app.faultState;
    if (activeFault === 'none') {
      return { fail: false, status: 200, message: '', persistent: false };
    }

    const matchesEndpoint =
      activeFault === 'repeated_failure' || targetFaults.includes(activeFault);
    if (!matchesEndpoint) {
      return { fail: false, status: 200, message: '', persistent: false };
    }

    const retryAttempt = Number(req.headers['x-kintex-retry-attempt'] || 0);
    const kintexConnected = req.headers['x-kintex-connected'] === 'true';

    // Persistent / repeated failure ALWAYS fails regardless of retry attempts
    if (persistent || activeFault === 'repeated_failure') {
      return {
        fail: true,
        status: 500,
        message: 'Persistent upstream cluster failure (non-transient fault)',
        persistent: true,
      };
    }

    // Transient fault: if KinTex is connected and this is a bounded retry attempt, upstream recovers!
    if ((app.connected || kintexConnected) && retryAttempt >= 1) {
      const updated = await updateApplication(appId, {
        faultState: { activeFault: 'none', persistent: false, triggeredAt: null },
      });
      io.emit('fault:updated', { appId, faultState: updated?.faultState });
      io.emit('app:updated', { appId, application: updated });
      return { fail: false, status: 200, message: '', persistent: false };
    }

    // Otherwise simulate the actual failure
    if (activeFault === 'timeout') {
      await sleep(3600);
      return {
        fail: true,
        status: 504,
        message: 'Upstream gateway timeout after 3600ms',
        persistent: false,
      };
    }

    if (activeFault === 'network_timeout') {
      await sleep(180);
      return {
        fail: true,
        status: 408,
        message: 'Temporary network timeout (HTTP 408): upstream connection reset',
        persistent: false,
      };
    }

    if (activeFault === 'cart_failure') {
      return {
        fail: true,
        status: 500,
        message: 'Cart reservation service failed (HTTP 500)',
        persistent: false,
      };
    }

    return {
      fail: true,
      status: 500,
      message: 'Internal Server Error (HTTP 500)',
      persistent: false,
    };
  }

  // Get Store Fault State + Application Info
  router.get('/:appId/faults', async (req, res) => {
    const app = await getApplicationById(req.params.appId);
    if (!app) {
      res.status(404).json({ error: 'Application not found' });
      return;
    }
    res.json({
      appId: app.appId,
      name: app.name,
      connected: app.connected,
      faultState: app.faultState,
      policy: app.policy,
    });
  });

  // Trigger or Restore Controlled Fault Simulation for a specific store
  router.post('/:appId/faults', async (req, res) => {
    const { appId } = req.params;
    const app = await getApplicationById(appId);
    if (!app) {
      res.status(404).json({ error: 'Application not found' });
      return;
    }

    const requested = String(req.body?.fault || 'none') as StoreFaultType | 'restore';
    const fault: StoreFaultType = requested === 'restore' ? 'none' : (requested as StoreFaultType);

    if (!VALID_FAULTS.includes(fault)) {
      res.status(400).json({ error: `Unsupported fault type: ${requested}` });
      return;
    }

    const persistent = fault === 'repeated_failure' || Boolean(req.body?.persistent);
    const now = new Date().toISOString();

    const updated = await updateApplication(appId, {
      faultState: {
        activeFault: fault,
        persistent: fault === 'none' ? false : persistent,
        triggeredAt: fault === 'none' ? null : now,
      },
    });

    if (fault === 'none') {
      const restoredCount = await markManualRestoreForApp(appId);
      await createActivity({
        activityId: `act_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        incidentId: 'manual_restore',
        appId,
        stage: 'manually_restored',
        strategy: 'none',
        attempt: 0,
        endpoint: `/api/stores/${appId}/faults`,
        message: `Manual restore executed on ${app.name}${restoredCount > 0 ? ` (${restoredCount} unresolved incident(s) marked manually restored)` : ''}.`,
        timestamp: now,
      });
    }

    io.emit('fault:updated', { appId, faultState: updated?.faultState });
    io.emit('app:updated', { appId, application: updated });
    io.emit('dashboard:refresh');

    res.json({ ok: true, appId, faultState: updated?.faultState });
  });

  // GET Products Catalog
  router.get('/:appId/products', async (req, res) => {
    const { appId } = req.params;
    const catalog = STORE_CATALOGS[appId];
    if (!catalog) {
      res.status(404).json({ error: 'Store catalog not found' });
      return;
    }

    const faultEval = await evaluateFault(appId, ['http_500', 'network_timeout', 'timeout'], req);
    if (faultEval.fail) {
      res.status(faultEval.status).json({
        error: faultEval.message,
        persistent: faultEval.persistent,
      });
      return;
    }

    const category = typeof req.query.category === 'string' ? req.query.category : 'All';
    const items =
      category === 'All' ? catalog : catalog.filter((p) => p.category === category);

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      products: items.map((p) => ({
        ...p,
        imageUrl: `/api/stores/${appId}/media/${p.id}`,
      })),
    });
  });

  // GET Single Product Detail
  router.get('/:appId/products/:productId', async (req, res) => {
    const { appId, productId } = req.params;
    const catalog = STORE_CATALOGS[appId];
    if (!catalog) {
      res.status(404).json({ error: 'Store catalog not found' });
      return;
    }

    const faultEval = await evaluateFault(appId, ['http_500', 'network_timeout', 'timeout'], req);
    if (faultEval.fail) {
      res.status(faultEval.status).json({
        error: faultEval.message,
        persistent: faultEval.persistent,
      });
      return;
    }

    const product = catalog.find((p) => p.id === productId);
    if (!product) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      product: {
        ...product,
        imageUrl: `/api/stores/${appId}/media/${product.id}`,
      },
    });
  });

  // GET Product Media (returns genuine 404 when missing_image fault is active!)
  router.get('/:appId/media/:productId', async (req, res) => {
    const { appId, productId } = req.params;
    const app = await getApplicationById(appId);
    if (!app) {
      res.status(404).json({ error: 'Application not found' });
      return;
    }

    if (app.faultState.activeFault === 'missing_image') {
      const retryAttempt = Number(req.headers['x-kintex-retry-attempt'] || 0);
      const kintexConnected = req.headers['x-kintex-connected'] === 'true';
      if ((app.connected || kintexConnected) && retryAttempt >= 1) {
        const updated = await updateApplication(appId, {
          faultState: { activeFault: 'none', persistent: false, triggeredAt: null },
        });
        io.emit('fault:updated', { appId, faultState: updated?.faultState });
        io.emit('app:updated', { appId, application: updated });
      } else {
        res.status(404).json({ error: `Media asset not found for ${productId}` });
        return;
      }
    }

    const catalog = STORE_CATALOGS[appId] || [];
    const product = catalog.find((p) => p.id === productId);
    if (!product) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    if (product.imageAssetFile) {
      const imgPath = path.resolve(process.cwd(), 'src/assets/images', product.imageAssetFile);
      if (fs.existsSync(imgPath)) {
        res.setHeader('Cache-Control', 'no-store');
        res.sendFile(imgPath);
        return;
      }
    }

    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Cache-Control', 'no-store');
    res.send(renderProductSvgFallback(product));
  });

  // GET Search Products
  router.get('/:appId/search', async (req, res) => {
    const { appId } = req.params;
    const catalog = STORE_CATALOGS[appId];
    if (!catalog) {
      res.status(404).json({ error: 'Store catalog not found' });
      return;
    }

    const faultEval = await evaluateFault(
      appId,
      ['http_500', 'network_timeout', 'timeout'],
      req
    );
    if (faultEval.fail) {
      res.status(faultEval.status).json({
        error: faultEval.message,
        persistent: faultEval.persistent,
      });
      return;
    }

    const q = String(req.query.q || '').trim().toLowerCase();
    const matches = !q
      ? catalog
      : catalog.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q) ||
            p.description.toLowerCase().includes(q) ||
            p.sku.toLowerCase().includes(q)
        );

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      query: q,
      products: matches.map((p) => ({
        ...p,
        imageUrl: `/api/stores/${appId}/media/${p.id}`,
      })),
    });
  });

  // GET Cart
  router.get('/:appId/cart', async (req, res) => {
    const items = await getCart(req.params.appId);
    const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
    res.setHeader('Cache-Control', 'no-store');
    res.json({ items, subtotal });
  });

  // POST Add Cart Item (idempotency-key protected!)
  router.post('/:appId/cart/items', async (req, res) => {
    const { appId } = req.params;
    const idempotencyKey = req.headers['idempotency-key']
      ? `${appId}:cart:${String(req.headers['idempotency-key'])}`
      : null;

    if (idempotencyKey) {
      const cached = getIdempotentResponse(idempotencyKey);
      if (cached) {
        res.status(cached.status).json(cached.body);
        return;
      }
    }

    const faultEval = await evaluateFault(
      appId,
      ['cart_failure', 'http_500', 'network_timeout', 'timeout'],
      req
    );
    if (faultEval.fail) {
      res.status(faultEval.status).json({
        error: faultEval.message,
        persistent: faultEval.persistent,
      });
      return;
    }

    const catalog = STORE_CATALOGS[appId];
    if (!catalog) {
      res.status(404).json({ error: 'Store catalog not found' });
      return;
    }

    const productId = String(req.body?.productId || '');
    const product = catalog.find((p) => p.id === productId);
    if (!product) {
      res.status(404).json({ error: 'Product not found' });
      return;
    }

    const variant = String(req.body?.variant || product.variants[0]);
    const quantity = Math.max(1, Math.min(20, Number(req.body?.quantity || 1)));

    const items = await upsertCartItem({
      id: `ci_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      appId,
      productId: product.id,
      title: product.name,
      variant,
      price: product.price,
      quantity,
      imageUrl: `/api/stores/${appId}/media/${product.id}`,
    });

    const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const body = { items, subtotal };
    if (idempotencyKey) {
      await saveIdempotentResponse(idempotencyKey, 200, body);
    }
    res.json(body);
  });

  // PATCH Cart Item Quantity
  router.patch('/:appId/cart/items/:itemId', async (req, res) => {
    const { appId, itemId } = req.params;
    const faultEval = await evaluateFault(appId, ['cart_failure', 'http_500', 'network_timeout'], req);
    if (faultEval.fail) {
      res.status(faultEval.status).json({
        error: faultEval.message,
        persistent: faultEval.persistent,
      });
      return;
    }

    const quantity = Number(req.body?.quantity ?? 1);
    const items = await updateCartItemQty(appId, itemId, quantity);
    const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
    res.json({ items, subtotal });
  });

  // DELETE Cart Item
  router.delete('/:appId/cart/items/:itemId', async (req, res) => {
    const { appId, itemId } = req.params;
    const items = await removeCartItem(appId, itemId);
    const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
    res.json({ items, subtotal });
  });

  // POST Checkout (idempotency-key protected!)
  router.post('/:appId/checkout', async (req, res) => {
    const { appId } = req.params;
    const idempotencyKey = req.headers['idempotency-key']
      ? `${appId}:checkout:${String(req.headers['idempotency-key'])}`
      : null;

    if (idempotencyKey) {
      const cached = getIdempotentResponse(idempotencyKey);
      if (cached) {
        res.status(cached.status).json(cached.body);
        return;
      }
    }

    const faultEval = await evaluateFault(
      appId,
      ['cart_failure', 'http_500', 'network_timeout', 'timeout'],
      req
    );
    if (faultEval.fail) {
      res.status(faultEval.status).json({
        error: faultEval.message,
        persistent: faultEval.persistent,
      });
      return;
    }

    const items = await getCart(appId);
    if (items.length === 0) {
      res.status(400).json({ error: 'Cannot checkout with an empty cart' });
      return;
    }

    const customerName = String(req.body?.customerName || '').trim();
    const customerEmail = String(req.body?.customerEmail || '').trim();
    const shippingAddress = String(req.body?.shippingAddress || '').trim();

    if (!customerName || !customerEmail || !shippingAddress) {
      res.status(400).json({ error: 'Customer name, email, and shipping address are required' });
      return;
    }

    const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const shipping = subtotal >= 250 ? 0 : 18;
    const total = subtotal + shipping;

    const order = await createOrder({
      orderId: `ord_${Date.now().toString(36)}`,
      orderNumber: `KT-${Math.floor(100000 + Math.random() * 900000)}`,
      appId,
      customerName,
      customerEmail,
      shippingAddress,
      items,
      subtotal,
      shipping,
      total,
      createdAt: new Date().toISOString(),
    });

    await clearCart(appId);
    const body = { ok: true, order };
    if (idempotencyKey) {
      await saveIdempotentResponse(idempotencyKey, 201, body);
    }
    res.status(201).json(body);
  });

  // GET Orders
  router.get('/:appId/orders', async (req, res) => {
    const orders = await getOrders(req.params.appId);
    res.json({ orders });
  });

  return router;
}
