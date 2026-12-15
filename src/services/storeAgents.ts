import { createKinTexAgent, KinTexAgent } from '@kintex/self-healing-agent';

export const STORE_CREDENTIALS = {
  app_kintex_store: {
    appId: 'app_kintex_store',
    appName: 'KinTex Flagship Store',
    apiKey: 'ktx_live_flagship_9a4e7c21b80f',
  },
  app_vespera_home: {
    appId: 'app_vespera_home',
    appName: 'Vespera Home & Living',
    apiKey: 'ktx_live_vespera_3f8d12c6e54a',
  },
} as const;

export type ManagedAppId = keyof typeof STORE_CREDENTIALS;

const agentRegistry: Record<ManagedAppId, KinTexAgent> = {
  app_kintex_store: createKinTexAgent({
    appId: STORE_CREDENTIALS.app_kintex_store.appId,
    appName: STORE_CREDENTIALS.app_kintex_store.appName,
    apiKey: STORE_CREDENTIALS.app_kintex_store.apiKey,
    collectorBaseUrl: '',
  }),
  app_vespera_home: createKinTexAgent({
    appId: STORE_CREDENTIALS.app_vespera_home.appId,
    appName: STORE_CREDENTIALS.app_vespera_home.appName,
    apiKey: STORE_CREDENTIALS.app_vespera_home.apiKey,
    collectorBaseUrl: '',
  }),
};

export function getStoreAgent(appId: ManagedAppId): KinTexAgent {
  return agentRegistry[appId];
}
