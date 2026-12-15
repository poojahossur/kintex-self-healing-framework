import React, { useCallback, useEffect, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { Shield } from 'lucide-react';
import { ControlCenterView } from './components/dashboard/ControlCenterView';
import { StorefrontView } from './components/store/StorefrontView';
import type { ManagedAppId } from './services/storeAgents';
import type {
  ActivityDTO,
  AnalyticsDTO,
  ApplicationDTO,
  DashboardSummaryDTO,
  DiagnosticsDTO,
  IncidentDTO,
} from './types/kintex';

type WorkspaceTab = 'dashboard' | 'app_kintex_store' | 'app_vespera_home';

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('dashboard');
  const [socketConnected, setSocketConnected] = useState(false);

  const [summary, setSummary] = useState<DashboardSummaryDTO | null>(null);
  const [applications, setApplications] = useState<ApplicationDTO[]>([]);
  const [incidents, setIncidents] = useState<IncidentDTO[]>([]);
  const [activities, setActivities] = useState<ActivityDTO[]>([]);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsDTO | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsDTO | null>(null);

  const refreshSeqRef = React.useRef(0);

  const refreshAllData = useCallback(async () => {
    const seq = ++refreshSeqRef.current;
    try {
      const [sumRes, appRes, incRes, actRes, diagRes, anaRes] = await Promise.all([
        fetch('/api/kintex/dashboard/summary', { cache: 'no-store' }),
        fetch('/api/kintex/applications?includeKeys=true', { cache: 'no-store' }),
        fetch('/api/kintex/incidents', { cache: 'no-store' }),
        fetch('/api/kintex/activity', { cache: 'no-store' }),
        fetch('/api/kintex/diagnostics', { cache: 'no-store' }),
        fetch('/api/kintex/analytics', { cache: 'no-store' }),
      ]);

      if (seq !== refreshSeqRef.current) return;

      const [sumData, appData, incData, actData, diagData, anaData] = await Promise.all([
        sumRes.ok ? sumRes.json() : null,
        appRes.ok ? appRes.json() : null,
        incRes.ok ? incRes.json() : null,
        actRes.ok ? actRes.json() : null,
        diagRes.ok ? diagRes.json() : null,
        anaRes.ok ? anaRes.json() : null,
      ]);

      if (seq !== refreshSeqRef.current) return;

      if (sumData) setSummary(sumData);
      if (appData) setApplications(appData.applications || []);
      if (incData) setIncidents(incData.incidents || []);
      if (actData) setActivities(actData.activities || []);
      if (diagData) setDiagnostics(diagData);
      if (anaData) setAnalytics(anaData);
    } catch {
      // Non-blocking UI refresh
    }
  }, []);

  useEffect(() => {
    refreshAllData();

    const socket: Socket = io({
      transports: ['websocket', 'polling'],
    });

    socket.on('connect', () => setSocketConnected(true));
    socket.on('disconnect', () => setSocketConnected(false));

    socket.on('app:updated', () => refreshAllData());
    socket.on('incident:created', () => refreshAllData());
    socket.on('activity:created', () => refreshAllData());
    socket.on('fault:updated', () => refreshAllData());
    socket.on('dashboard:refresh', () => refreshAllData());

    return () => {
      socket.disconnect();
    };
  }, [refreshAllData]);

  const getAppMeta = (id: ManagedAppId) => applications.find((a) => a.appId === id);

  return (
    <div className="min-h-screen bg-[#0B0D10] text-[#EEF1F5] flex flex-col">
      {/* 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 bg-[#0B0D10]/90 backdrop-blur-md border-b border-white/[0.08]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3 sm:gap-6 lg:gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className="text-lg font-semibold tracking-tight text-[#EEF1F5] whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2"
          >
            <Shield className="w-4 h-4 text-[#D49A45]" />
            <span>KinTex</span>
          </button>

          {/* Zone 2: Concise Single-Line Workspace Links */}
          <nav className="flex items-center gap-4 sm:gap-6 text-xs sm:text-sm font-medium overflow-x-auto min-w-0">
            {[
              { id: 'dashboard' as WorkspaceTab, label: 'Control Center' },
              { id: 'app_kintex_store' as WorkspaceTab, label: 'KinTex Store' },
              { id: 'app_vespera_home' as WorkspaceTab, label: 'Vespera Home' },
            ].map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'border-[#D49A45] text-[#EEF1F5]'
                      : 'border-transparent text-[#98A2B3] hover:text-[#EEF1F5]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Real WebSocket Telemetry & Action */}
          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            <span className="hidden md:inline-flex items-center gap-2 text-xs text-[#98A2B3] whitespace-nowrap">
              <span
                className={`w-2 h-2 rounded-full ${
                  socketConnected ? 'bg-[#84B396]' : 'bg-[#D49A45]'
                }`}
              />
              {socketConnected ? 'Live Stream' : 'Reconnecting'}
            </span>
            <button
              type="button"
              onClick={() =>
                setActiveTab(activeTab === 'dashboard' ? 'app_vespera_home' : 'dashboard')
              }
              className="px-3 sm:px-4 py-2 rounded-lg text-xs font-semibold bg-[#181D25] hover:bg-[#222833] border border-white/[0.1] text-[#EEF1F5] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {activeTab === 'dashboard' ? 'Inspect Stores' : 'Control Center'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Active Workspace */}
      <div className="flex-1 w-full">
        {activeTab === 'dashboard' && (
          <ControlCenterView
            summary={summary}
            applications={applications}
            incidents={incidents}
            activities={activities}
            diagnostics={diagnostics}
            analytics={analytics}
            onRefresh={refreshAllData}
            onOpenStore={(appId) => setActiveTab(appId)}
          />
        )}

        {activeTab === 'app_kintex_store' && (
          <StorefrontView
            key="app_kintex_store"
            appId="app_kintex_store"
            appMeta={getAppMeta('app_kintex_store')}
            onRefreshDashboard={refreshAllData}
          />
        )}

        {activeTab === 'app_vespera_home' && (
          <StorefrontView
            key="app_vespera_home"
            appId="app_vespera_home"
            appMeta={getAppMeta('app_vespera_home')}
            onRefreshDashboard={refreshAllData}
          />
        )}
      </div>

      {/* Quiet Footer */}
      <footer className="border-t border-white/[0.06] py-5 px-4 sm:px-6 lg:px-8 mt-12">
        <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#6B7485] text-center sm:text-left">
          <span>KinTex — Break. Repair. Rise.</span>
          <span>Multi-Application Self-Healing Resilience Framework</span>
        </div>
      </footer>
    </div>
  );
}
