import { CircuitState } from './types';

interface EndpointCircuit {
  state: CircuitState;
  consecutiveFailures: number;
  openedAt: number | null;
}

export class CircuitBreakerRegistry {
  private readonly circuits = new Map<string, EndpointCircuit>();
  private threshold: number;
  private cooldownMs: number;

  constructor(threshold = 3, cooldownMs = 15000) {
    this.threshold = threshold;
    this.cooldownMs = cooldownMs;
  }

  public updateSettings(threshold: number, cooldownMs: number): void {
    this.threshold = Math.max(1, threshold);
    this.cooldownMs = Math.max(1000, cooldownMs);
  }

  public getState(endpoint: string): CircuitState {
    const entry = this.circuits.get(endpoint);
    if (!entry) return 'CLOSED';
    if (entry.state === 'OPEN' && entry.openedAt !== null) {
      if (Date.now() - entry.openedAt >= this.cooldownMs) {
        entry.state = 'HALF_OPEN';
        return 'HALF_OPEN';
      }
    }
    return entry.state;
  }

  public canRequest(endpoint: string): boolean {
    const state = this.getState(endpoint);
    return state === 'CLOSED' || state === 'HALF_OPEN';
  }

  public recordSuccess(endpoint: string): void {
    this.circuits.set(endpoint, {
      state: 'CLOSED',
      consecutiveFailures: 0,
      openedAt: null,
    });
  }

  public recordFailure(endpoint: string): CircuitState {
    const current = this.circuits.get(endpoint) ?? {
      state: 'CLOSED' as CircuitState,
      consecutiveFailures: 0,
      openedAt: null,
    };
    const nextFailures = current.consecutiveFailures + 1;
    if (nextFailures >= this.threshold || current.state === 'HALF_OPEN') {
      const next: EndpointCircuit = {
        state: 'OPEN',
        consecutiveFailures: nextFailures,
        openedAt: Date.now(),
      };
      this.circuits.set(endpoint, next);
      return 'OPEN';
    }
    const updated: EndpointCircuit = {
      state: 'CLOSED',
      consecutiveFailures: nextFailures,
      openedAt: null,
    };
    this.circuits.set(endpoint, updated);
    return 'CLOSED';
  }

  public reset(endpoint?: string): void {
    if (endpoint) {
      this.circuits.delete(endpoint);
    } else {
      this.circuits.clear();
    }
  }
}
