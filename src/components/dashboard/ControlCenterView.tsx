import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Layers,
  LayoutDashboard,
  Menu,
  RefreshCw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  Trash2,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  ActivityDTO,
  AnalyticsDTO,
  ApplicationDTO,
  DashboardSummaryDTO,
  DiagnosticsDTO,
  IncidentDTO,
} from '../../types/kintex';
import { downloadKinTexPdfReport } from '../../utils/pdfReport';

type DashboardTab =
  | 'overview'
  | 'applications'
  | 'incidents'
  | 'activity'
  | 'diagnostics'
  | 'analytics'
  | 'reports'
  | 'settings';

interface ControlCenterViewProps {
  summary: DashboardSummaryDTO | null;
  applications: ApplicationDTO[];
  incidents: IncidentDTO[];
  activities: ActivityDTO[];
  diagnostics: DiagnosticsDTO | null;
  analytics: AnalyticsDTO | null;
  onRefresh: () => void;
  onOpenStore: (appId: 'app_kintex_store' | 'app_vespera_home') => void;
}

const NAV_ITEMS: Array<{ id: DashboardTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'applications', label: 'Applications', icon: Layers },
  { id: 'incidents', label: 'Incidents', icon: ShieldAlert },
  { id: 'activity', label: 'Recovery Activity', icon: Activity },
  { id: 'diagnostics', label: 'Diagnostics', icon: Stethoscope },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'reports', label: 'Reports', icon: FileSpreadsheet },
  { id: 'settings', label: 'Integration & Settings', icon: Settings },
];

function formatStatusLabel(status: IncidentDTO['recoveryStatus']): {
  label: string;
  colorClass: string;
} {
  switch (status) {
    case 'kintex_recovered':
      return { label: 'KinTex Recovered', colorClass: 'text-[#84B396]' };
    case 'unresolved':
      return { label: 'Unresolved', colorClass: 'text-[#C95D5D]' };
    case 'failed_recovery':
      return { label: 'Failed Recovery', colorClass: 'text-[#D97777]' };
    case 'manually_restored':
      return { label: 'Manually Restored', colorClass: 'text-[#D49A45]' };
  }
}

export const ControlCenterView: React.FC<ControlCenterViewProps> = ({
  summary,
  applications,
  incidents,
  activities,
  diagnostics,
  analytics,
  onRefresh,
  onOpenStore,
}) => {
  const [activeTab, setActiveTab] = useState<DashboardTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(false);
  const [incidentAppFilter, setIncidentAppFilter] = useState<string>('all');
  const [incidentStatusFilter, setIncidentStatusFilter] = useState<string>('all');
  const [incidentSearch, setIncidentSearch] = useState<string>('');
  const [reportScope, setReportScope] = useState<string>('all');
  const [savingAppId, setSavingAppId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [pdfBusy, setPdfBusy] = useState(false);

  useEffect(() => {
    if (!sidebarOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSidebarOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [sidebarOpen]);

  const filteredIncidents = incidents.filter((inc) => {
    if (incidentAppFilter !== 'all' && inc.appId !== incidentAppFilter) return false;
    if (incidentStatusFilter !== 'all' && inc.recoveryStatus !== incidentStatusFilter) return false;
    if (incidentSearch.trim()) {
      const q = incidentSearch.toLowerCase();
      return (
        inc.endpoint.toLowerCase().includes(q) ||
        inc.errorType.toLowerCase().includes(q) ||
        inc.probableCause.toLowerCase().includes(q) ||
        inc.appName.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleSavePolicy = async (app: ApplicationDTO, patch: Partial<ApplicationDTO['policy']>) => {
    setSavingAppId(app.appId);
    await fetch(`/api/kintex/applications/${app.appId}/config`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    setSavingAppId(null);
    onRefresh();
  };

  const handleDownloadCsv = (scope: string) => {
    window.location.href = `/api/kintex/reports/export?appId=${encodeURIComponent(scope)}&format=csv`;
  };

  const handleDownloadPdf = async (scope: string) => {
    setPdfBusy(true);
    try {
      const res = await fetch(
        `/api/kintex/reports/export?appId=${encodeURIComponent(scope)}&format=json`
      );
      if (res.ok) {
        const data = await res.json();
        const scopeName =
          scope === 'all'
            ? 'All Monitored Applications'
            : applications.find((a) => a.appId === scope)?.name || scope;
        downloadKinTexPdfReport({
          scopeLabel: scopeName,
          generatedAt: data.generatedAt,
          applications: data.applications,
          incidents: data.incidents,
        });
      }
    } finally {
      setPdfBusy(false);
    }
  };

  const handleClearTelemetry = async () => {
    await fetch('/api/kintex/telemetry/clear', { method: 'POST' });
    onRefresh();
  };

  const copyText = (id: string, value: string) => {
    navigator.clipboard?.writeText(value);
    setCopiedKey(id);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const activeNavItem = NAV_ITEMS.find((item) => item.id === activeTab) ?? NAV_ITEMS[0];

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 w-full">
      {/* Control Center Sub-Header Bar with Hamburger Menu Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 mb-6 border-b border-white/[0.08]">
        <div className="flex items-center gap-3.5 min-w-0">
          <button
            type="button"
            onClick={() => setSidebarOpen((open) => !open)}
            aria-label={sidebarOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={sidebarOpen}
            aria-controls="kintex-control-sidebar"
            className="h-10 w-10 inline-flex items-center justify-center rounded-lg bg-[#14181F] hover:bg-[#1C212B] border border-white/[0.1] text-[#EEF1F5] shrink-0 cursor-pointer transition-colors"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-[#98A2B3]">
              <span>Control Center</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#D49A45] font-medium truncate">{activeNavItem.label}</span>
            </div>
            <p className="text-sm sm:text-base font-semibold text-[#EEF1F5] truncate mt-0.5">
              Multi-Application Self-Healing Operations
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <span className="text-xs text-[#98A2B3] mr-1 whitespace-nowrap">
            Storage: {summary?.storageMode === 'mongodb' ? 'MongoDB' : 'Persistent Disk'}
          </span>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-xs font-medium bg-[#14181F] hover:bg-[#1C212B] border border-white/[0.09] text-[#EEF1F5] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#98A2B3]" />
            <span>Refresh Data</span>
          </button>
          <button
            type="button"
            onClick={() => handleDownloadCsv('all')}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-xs font-medium bg-[#14181F] hover:bg-[#1C212B] border border-white/[0.09] text-[#EEF1F5] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-[#D49A45]" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Slide-Over Navigation Sidebar Drawer (Hidden by default) */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex"
          onClick={() => setSidebarOpen(false)}
          role="presentation"
        >
          <aside
            id="kintex-control-sidebar"
            aria-label="Control Center Navigation"
            onClick={(e) => e.stopPropagation()}
            className="w-72 max-w-[85vw] h-full bg-[#12151B] border-r border-white/[0.1] flex flex-col p-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 px-2 pb-4 mb-3 border-b border-white/[0.08]">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#EEF1F5]">Control Center</p>
                <p className="text-[11px] text-[#98A2B3] mt-0.5">
                  Storage: {summary?.storageMode === 'mongodb' ? 'MongoDB' : 'Persistent Disk'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label="Close navigation menu"
                className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#98A2B3] hover:text-[#EEF1F5] hover:bg-white/[0.06] cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <nav className="flex-1 space-y-1 overflow-y-auto pr-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setSidebarOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer text-left ${
                      active
                        ? 'bg-[#212732] text-[#EEF1F5]'
                        : 'text-[#98A2B3] hover:text-[#EEF1F5] hover:bg-white/[0.04]'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#D49A45]' : ''}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="mt-4 pt-4 border-t border-white/[0.08] space-y-2">
              <button
                type="button"
                onClick={() => {
                  onRefresh();
                  setSidebarOpen(false);
                }}
                className="w-full h-10 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-[#171B22] hover:bg-[#1E242E] border border-white/[0.08] text-[#C5CCD9] cursor-pointer transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                <span>Refresh Data</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  handleClearTelemetry();
                  setSidebarOpen(false);
                }}
                className="w-full h-10 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium bg-[#171B22] hover:bg-[#241618] border border-white/[0.08] text-[#98A2B3] hover:text-[#E59898] cursor-pointer transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>Reset Logs</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Viewport */}
      <main className="w-full min-w-0 space-y-6">
        {/* OVERVIEW TAB */}
        {activeTab === 'overview' && (
          <>
            <div>
              <h1 className="text-xl sm:text-2xl font-semibold text-[#EEF1F5] tracking-tight">
                Resilience Operations Overview
              </h1>
              <p className="text-xs sm:text-sm text-[#98A2B3] mt-1">
                Live database telemetry across both independent e-commerce applications.
              </p>
            </div>

            {/* KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                {[
                  {
                    label: 'Applications',
                    value: `${summary?.connectedApplications ?? 0} / ${summary?.totalApplications ?? 2}`,
                    sub: 'SDK Connected',
                  },
                  {
                    label: 'Total Incidents',
                    value: summary?.totalIncidents ?? 0,
                    sub: 'Logged in DB',
                  },
                  {
                    label: 'KinTex Recovered',
                    value: summary?.recoveredCount ?? 0,
                    sub: 'Verified Automated',
                    tone: 'text-[#84B396]',
                  },
                  {
                    label: 'Unresolved',
                    value: summary?.unresolvedCount ?? 0,
                    sub: 'Disconnected / Open',
                    tone: 'text-[#C95D5D]',
                  },
                  {
                    label: 'Failed Recovery',
                    value: summary?.failedRecoveryCount ?? 0,
                    sub: 'Persistent Faults',
                    tone: 'text-[#D49A45]',
                  },
                  {
                    label: 'Success Rate',
                    value: `${summary?.recoverySuccessRate ?? 100}%`,
                    sub: 'Attempted Healing',
                    tone: 'text-[#84B396]',
                  },
                ].map((kpi) => (
                  <div key={kpi.label} className="kx-surface rounded-xl p-4">
                    <p className="text-xs text-[#98A2B3]">{kpi.label}</p>
                    <p
                      className={`font-mono-tabular text-2xl font-semibold mt-1.5 ${kpi.tone || 'text-[#EEF1F5]'}`}
                    >
                      {kpi.value}
                    </p>
                    <p className="text-[11px] text-[#6B7485] mt-1">{kpi.sub}</p>
                  </div>
                ))}
              </div>

              {/* Application Health Cards */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {(summary?.appHealth ?? []).map((app) => (
                  <div key={app.appId} className="kx-glass rounded-xl p-5 sm:p-6 min-w-0 flex flex-col justify-between">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <h2 className="text-base font-semibold text-[#EEF1F5]">{app.name}</h2>
                          <span className="text-xs text-[#6B7485]">·</span>
                          <span className="font-mono-tabular text-xs text-[#98A2B3] truncate">
                            {app.appId}
                          </span>
                        </div>
                        <p className="text-xs text-[#98A2B3] mt-0.5">{app.subtitle}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenStore(app.appId as 'app_kintex_store' | 'app_vespera_home')
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#1C222B] hover:bg-[#252C37] text-[#EEF1F5] cursor-pointer shrink-0"
                      >
                        <span>Open Store</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-4 border-t border-white/[0.07]">
                      <div>
                        <p className="text-[#98A2B3]">SDK State</p>
                        <p
                          className={`font-semibold mt-1 ${
                            app.connected ? 'text-[#84B396]' : 'text-[#D49A45]'
                          }`}
                        >
                          {app.connected ? 'Connected' : 'Disconnected'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#98A2B3]">Health Score</p>
                        <p className="font-mono-tabular font-semibold text-[#EEF1F5] mt-1">
                          {app.healthScore}%
                        </p>
                      </div>
                      <div>
                        <p className="text-[#98A2B3]">Recovered</p>
                        <p className="font-mono-tabular font-semibold text-[#84B396] mt-1">
                          {app.recoveredCount}
                        </p>
                      </div>
                      <div>
                        <p className="text-[#98A2B3]">Open / Failed</p>
                        <p className="font-mono-tabular font-semibold text-[#C95D5D] mt-1">
                          {app.unresolvedCount + app.failedRecoveryCount}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Recent Incidents & Live Activity Split */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                <div className="lg:col-span-7 kx-surface rounded-xl p-5 sm:p-6 min-w-0">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-sm font-semibold text-[#EEF1F5]">Recent Incidents</h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('incidents')}
                      className="text-xs text-[#D49A45] hover:underline cursor-pointer"
                    >
                      View all
                    </button>
                  </div>
                  {incidents.length === 0 ? (
                    <p className="text-xs text-[#98A2B3] py-8 text-center">
                      No incidents recorded yet. Open either store and trigger a simulated fault to observe live detection and recovery.
                    </p>
                  ) : (
                    <div className="divide-y divide-white/[0.06]">
                      {incidents.slice(0, 6).map((inc) => {
                        const st = formatStatusLabel(inc.recoveryStatus);
                        return (
                          <div key={inc.incidentId} className="py-3 flex flex-col sm:flex-row sm:items-start justify-between gap-2 sm:gap-4">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                                <span className="font-semibold text-[#EEF1F5]">{inc.appName}</span>
                                <span className="text-[#6B7485]">·</span>
                                <span className="font-mono-tabular text-[#D49A45]">{inc.errorType}</span>
                                <span className="text-[#6B7485]">·</span>
                                <span className="font-mono-tabular text-[#98A2B3]">HTTP {inc.statusCode}</span>
                              </div>
                              <p className="text-xs text-[#98A2B3] truncate mt-0.5">
                                {inc.method} {inc.endpoint} — {inc.probableCause}
                              </p>
                            </div>
                            <div className="sm:text-right shrink-0">
                              <span className={`text-xs font-semibold ${st.colorClass}`}>
                                {st.label}
                              </span>
                              <p className="font-mono-tabular text-[11px] text-[#6B7485] mt-0.5">
                                {new Date(inc.timestamp).toLocaleTimeString()}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-5 kx-surface rounded-xl p-5 sm:p-6 min-w-0">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-sm font-semibold text-[#EEF1F5]">Live Recovery Stream</h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('activity')}
                      className="text-xs text-[#D49A45] hover:underline cursor-pointer"
                    >
                      Full timeline
                    </button>
                  </div>
                  {activities.length === 0 ? (
                    <p className="text-xs text-[#98A2B3] py-8 text-center">
                      Waiting for SDK handshakes or recovery events.
                    </p>
                  ) : (
                    <div className="space-y-3 max-h-[300px] overflow-y-auto pr-1">
                      {activities.slice(0, 8).map((act) => (
                        <div key={act.activityId} className="text-xs pb-2.5 border-b border-white/[0.05]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono-tabular font-medium text-[#D49A45]">
                              {act.stage}
                            </span>
                            <span className="font-mono-tabular text-[11px] text-[#6B7485]">
                              {new Date(act.timestamp).toLocaleTimeString()}
                            </span>
                          </div>
                          <p className="text-[#C5CCD9] mt-0.5 leading-relaxed">{act.message}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {/* APPLICATIONS TAB */}
          {activeTab === 'applications' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-xl sm:text-2xl font-semibold text-[#EEF1F5] tracking-tight">
                  Monitored Applications
                </h1>
                <p className="text-xs sm:text-sm text-[#98A2B3] mt-1">
                  Independent credentials, connection states, and recovery metrics per storefront.
                </p>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {applications.map((app) => (
                  <div key={app.appId} className="kx-glass rounded-xl p-5 sm:p-6 space-y-5 min-w-0">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="text-lg font-semibold text-[#EEF1F5]">{app.name}</h2>
                        <p className="text-xs text-[#98A2B3]">{app.subtitle}</p>
                      </div>
                      <div className="flex items-center gap-2 text-xs font-semibold shrink-0">
                        {app.connected ? (
                          <span className="inline-flex items-center gap-1.5 text-[#84B396]">
                            <ShieldCheck className="w-4 h-4" />
                            Connected
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-[#D49A45]">
                            <ShieldAlert className="w-4 h-4" />
                            Disconnected
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-lg bg-[#101318] border border-white/[0.07] text-xs">
                      <div className="min-w-0">
                        <p className="text-[#98A2B3]">Application ID</p>
                        <div className="flex items-center gap-2 mt-1 min-w-0">
                          <code className="font-mono-tabular text-[#EEF1F5] truncate">{app.appId}</code>
                          <button
                            type="button"
                            onClick={() => copyText(app.appId, app.appId)}
                            className="text-[#98A2B3] hover:text-white cursor-pointer shrink-0"
                            aria-label="Copy App ID"
                          >
                            {copiedKey === app.appId ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#84B396]" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[#98A2B3]">API Key</p>
                        <div className="flex items-center gap-2 mt-1 min-w-0">
                          <code className="font-mono-tabular text-[#EEF1F5] truncate">
                            {revealedKeys[app.appId] ? app.apiKey : app.apiKeyMasked || app.apiKey}
                          </code>
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedKeys((p) => ({ ...p, [app.appId]: !p[app.appId] }))
                            }
                            className="text-[11px] text-[#D49A45] hover:underline cursor-pointer shrink-0"
                          >
                            {revealedKeys[app.appId] ? 'Hide' : 'Reveal'}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div className="p-3 rounded-lg bg-[#12161D]">
                        <p className="text-[#98A2B3]">Incidents</p>
                        <p className="font-mono-tabular text-lg font-semibold mt-1">
                          {app.stats?.totalIncidents ?? 0}
                        </p>
                      </div>
                      <div className="p-3 rounded-lg bg-[#12161D]">
                        <p className="text-[#98A2B3]">Recovered</p>
                        <p className="font-mono-tabular text-lg font-semibold text-[#84B396] mt-1">
                          {app.stats?.recoveredCount ?? 0}
                        </p>
                      </div>
                      <div className="p-3 rounded-lg bg-[#12161D]">
                        <p className="text-[#98A2B3]">Unresolved</p>
                        <p className="font-mono-tabular text-lg font-semibold text-[#C95D5D] mt-1">
                          {app.stats?.unresolvedCount ?? 0}
                        </p>
                      </div>
                      <div className="p-3 rounded-lg bg-[#12161D]">
                        <p className="text-[#98A2B3]">Success</p>
                        <p className="font-mono-tabular text-lg font-semibold text-[#EEF1F5] mt-1">
                          {app.stats?.recoveryRate ?? 100}%
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.07]">
                      <span className="text-xs text-[#98A2B3]">
                        Active Fault:{' '}
                        <span className="font-mono-tabular text-[#EEF1F5]">
                          {app.faultState.activeFault}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenStore(app.appId as 'app_kintex_store' | 'app_vespera_home')
                        }
                        className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#D49A45] hover:bg-[#DFAA5B] text-[#0B0D10] cursor-pointer"
                      >
                        Manage & Test Store
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* INCIDENTS TAB */}
          {activeTab === 'incidents' && (
            <div className="space-y-5">
              <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
                <div>
                  <h1 className="text-xl sm:text-2xl font-semibold text-[#EEF1F5] tracking-tight">
                    Incident History Ledger
                  </h1>
                  <p className="text-xs sm:text-sm text-[#98A2B3] mt-1">
                    Every failure captured across monitored stores with honest recovery attribution.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
                  <input
                    type="text"
                    value={incidentSearch}
                    onChange={(e) => setIncidentSearch(e.target.value)}
                    placeholder="Filter endpoint or cause..."
                    className="w-full sm:w-56 h-9 px-3 rounded-lg text-xs bg-[#14181F] border border-white/[0.09] text-[#EEF1F5] placeholder-[#6B7485]"
                  />
                  <select
                    value={incidentAppFilter}
                    onChange={(e) => setIncidentAppFilter(e.target.value)}
                    className="w-full sm:w-auto h-9 px-3 rounded-lg text-xs bg-[#14181F] border border-white/[0.09] text-[#EEF1F5]"
                  >
                    <option value="all">All Applications</option>
                    {applications.map((a) => (
                      <option key={a.appId} value={a.appId}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={incidentStatusFilter}
                    onChange={(e) => setIncidentStatusFilter(e.target.value)}
                    className="w-full sm:w-auto h-9 px-3 rounded-lg text-xs bg-[#14181F] border border-white/[0.09] text-[#EEF1F5]"
                  >
                    <option value="all">All Statuses</option>
                    <option value="kintex_recovered">KinTex Recovered</option>
                    <option value="unresolved">Unresolved</option>
                    <option value="failed_recovery">Failed Recovery</option>
                    <option value="manually_restored">Manually Restored</option>
                  </select>
                </div>
              </div>

              <div className="kx-surface rounded-xl overflow-hidden w-full">
                <div className="overflow-x-auto w-full">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-white/[0.08] text-[#98A2B3] bg-[#101318]">
                        <th className="py-3 px-4 font-medium">Timestamp</th>
                        <th className="py-3 px-4 font-medium">Application</th>
                        <th className="py-3 px-4 font-medium">Error Type</th>
                        <th className="py-3 px-4 font-medium">Endpoint</th>
                        <th className="py-3 px-4 font-medium text-right">Code</th>
                        <th className="py-3 px-4 font-medium">Probable Cause</th>
                        <th className="py-3 px-4 font-medium">Recovery Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {filteredIncidents.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-10 text-center text-[#98A2B3]">
                            No incidents match the current filter.
                          </td>
                        </tr>
                      ) : (
                        filteredIncidents.map((inc) => {
                          const st = formatStatusLabel(inc.recoveryStatus);
                          return (
                            <tr key={inc.incidentId} className="hover:bg-white/[0.02]">
                              <td className="py-3 px-4 font-mono-tabular text-[#98A2B3] whitespace-nowrap">
                                {new Date(inc.timestamp).toLocaleString()}
                              </td>
                              <td className="py-3 px-4 font-medium text-[#EEF1F5] whitespace-nowrap">
                                {inc.appName}
                              </td>
                              <td className="py-3 px-4 font-mono-tabular text-[#D49A45] whitespace-nowrap">
                                {inc.errorType}
                              </td>
                              <td className="py-3 px-4 font-mono-tabular text-[#C5CCD9]">
                                {inc.method} {inc.endpoint}
                              </td>
                              <td className="py-3 px-4 font-mono-tabular text-right text-[#EEF1F5]">
                                {inc.statusCode || 'TIMEOUT'}
                              </td>
                              <td className="py-3 px-4 text-[#98A2B3] max-w-xs">
                                {inc.probableCause}
                              </td>
                              <td className="py-3 px-4 whitespace-nowrap">
                                <span className={`font-semibold ${st.colorClass}`}>{st.label}</span>
                                <span className="block font-mono-tabular text-[11px] text-[#6B7485]">
                                  {inc.strategyUsed} ({inc.attempts} att.)
                                </span>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* RECOVERY ACTIVITY TAB */}
          {activeTab === 'activity' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-xl sm:text-2xl font-semibold text-[#EEF1F5] tracking-tight">
                  Real-Time Recovery Activity
                </h1>
                <p className="text-xs sm:text-sm text-[#98A2B3] mt-1">
                  Chronological SDK handshakes, bounded retry attempts, verification checks, and manual restores.
                </p>
              </div>
              <div className="kx-surface rounded-xl divide-y divide-white/[0.06]">
                {activities.length === 0 ? (
                  <p className="p-10 text-center text-xs text-[#98A2B3]">
                    No activity recorded yet.
                  </p>
                ) : (
                  activities.map((act) => (
                    <div key={act.activityId} className="p-4 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-tabular font-semibold text-[#D49A45]">
                            {act.stage}
                          </span>
                          <span className="text-[#6B7485]">·</span>
                          <span className="font-mono-tabular text-[#EEF1F5]">{act.appId}</span>
                          <span className="text-[#6B7485]">·</span>
                          <span className="font-mono-tabular text-[#98A2B3] break-all">{act.endpoint}</span>
                        </div>
                        <p className="text-[#C5CCD9]">{act.message}</p>
                      </div>
                      <div className="sm:text-right shrink-0 font-mono-tabular text-[11px] text-[#6B7485]">
                        <div>Attempt #{act.attempt}</div>
                        <div>{new Date(act.timestamp).toLocaleTimeString()}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* DIAGNOSTICS TAB */}
          {activeTab === 'diagnostics' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-xl sm:text-2xl font-semibold text-[#EEF1F5] tracking-tight">
                  Root-Cause Diagnostics
                </h1>
                <p className="text-xs sm:text-sm text-[#98A2B3] mt-1">
                  Aggregated frequent error patterns, affected endpoints, and root causes from DB records.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                <div className="kx-surface rounded-xl p-5 sm:p-6 min-w-0">
                  <h2 className="text-sm font-semibold text-[#EEF1F5] mb-3">Frequent Errors</h2>
                  {(diagnostics?.frequentErrors.length ?? 0) === 0 ? (
                    <p className="text-xs text-[#98A2B3] py-6">No error patterns yet.</p>
                  ) : (
                    <div className="space-y-3">
                      {diagnostics?.frequentErrors.map((err) => (
                        <div
                          key={err.errorType}
                          className="pb-3 border-b border-white/[0.06] text-xs flex items-center justify-between"
                        >
                          <div>
                            <p className="font-mono-tabular font-semibold text-[#EEF1F5]">
                              {err.errorType}
                            </p>
                            <p className="text-[11px] text-[#98A2B3] mt-0.5">
                              Recovered: {err.recovered} · Unresolved: {err.unresolved} · Failed:{' '}
                              {err.failed}
                            </p>
                          </div>
                          <span className="font-mono-tabular text-base font-semibold text-[#D49A45]">
                            {err.count}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="kx-surface rounded-xl p-5 sm:p-6 min-w-0">
                  <h2 className="text-sm font-semibold text-[#EEF1F5] mb-3">
                    Most Affected Endpoints
                  </h2>
                  {(diagnostics?.affectedEndpoints.length ?? 0) === 0 ? (
                    <p className="text-xs text-[#98A2B3] py-6">No endpoint hotspots yet.</p>
                  ) : (
                    <div className="space-y-3">
                      {diagnostics?.affectedEndpoints.map((ep, idx) => (
                        <div
                          key={`${ep.appName}-${ep.endpoint}-${idx}`}
                          className="pb-3 border-b border-white/[0.06] text-xs flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-mono-tabular text-[#EEF1F5] truncate">
                              {ep.endpoint}
                            </p>
                            <p className="text-[11px] text-[#98A2B3] mt-0.5">{ep.appName}</p>
                          </div>
                          <span className="font-mono-tabular font-semibold text-[#C95D5D] shrink-0">
                            {ep.count} hits
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="kx-surface rounded-xl p-5 sm:p-6 min-w-0 md:col-span-2 lg:col-span-1">
                  <h2 className="text-sm font-semibold text-[#EEF1F5] mb-3">Probable Causes</h2>
                  {(diagnostics?.probableCauses.length ?? 0) === 0 ? (
                    <p className="text-xs text-[#98A2B3] py-6">No root-cause records yet.</p>
                  ) : (
                    <div className="space-y-3">
                      {diagnostics?.probableCauses.map((c, idx) => (
                        <div key={idx} className="pb-3 border-b border-white/[0.06] text-xs">
                          <div className="flex justify-between gap-2">
                            <span className="font-mono-tabular text-[#D49A45]">{c.errorType}</span>
                            <span className="font-mono-tabular text-[#98A2B3]">
                              {c.occurrences}x
                            </span>
                          </div>
                          <p className="text-[#C5CCD9] mt-1 leading-relaxed">{c.probableCause}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ANALYTICS TAB */}
          {activeTab === 'analytics' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-xl sm:text-2xl font-semibold text-[#EEF1F5] tracking-tight">
                  Multi-Application Analytics
                </h1>
                <p className="text-xs sm:text-sm text-[#98A2B3] mt-1">
                  Side-by-side store resilience comparison and error frequency by category & time.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="kx-surface rounded-xl p-5 sm:p-6 min-w-0">
                  <h2 className="text-sm font-semibold text-[#EEF1F5] mb-4">
                    Store Comparison (Recovered vs Unresolved vs Failed)
                  </h2>
                  <div className="h-72 sm:h-80 min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analytics?.storeComparison ?? []} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                        <XAxis dataKey="name" stroke="#98A2B3" fontSize={11} />
                        <YAxis stroke="#98A2B3" fontSize={11} allowDecimals={false} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#14181F',
                            border: '1px solid rgba(255,255,255,0.1)',
                            borderRadius: '8px',
                            fontSize: '12px',
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                        <Bar dataKey="recovered" name="KinTex Recovered" fill="#84B396" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="unresolved" name="Unresolved" fill="#C95D5D" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="failed" name="Failed Recovery" fill="#D49A45" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="kx-surface rounded-xl p-5 sm:p-6 min-w-0">
                  <h2 className="text-sm font-semibold text-[#EEF1F5] mb-4">
                    Error Frequency by Category
                  </h2>
                  <div className="h-72 sm:h-80 min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analytics?.byCategory ?? []} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                        <XAxis dataKey="category" stroke="#98A2B3" fontSize={11} />
                        <YAxis stroke="#98A2B3" fontSize={11} allowDecimals={false} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#14181F',
                            border: '1px solid rgba(255,255,255,0.1)',
                            borderRadius: '8px',
                            fontSize: '12px',
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                        <Bar dataKey="total" name="Total Incidents" fill="#D49A45" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="recovered" name="Recovered" fill="#84B396" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              <div className="kx-surface rounded-xl p-5 sm:p-6 min-w-0">
                <h2 className="text-sm font-semibold text-[#EEF1F5] mb-4">
                  Incident Frequency Over Time (5-Minute Buckets)
                </h2>
                <div className="h-64 sm:h-72 min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics?.timeline ?? []} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
                      <XAxis dataKey="time" stroke="#98A2B3" fontSize={11} />
                      <YAxis stroke="#98A2B3" fontSize={11} allowDecimals={false} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#14181F',
                          border: '1px solid rgba(255,255,255,0.1)',
                          borderRadius: '8px',
                          fontSize: '12px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar dataKey="kintex_recovered" name="Recovered" stackId="a" fill="#84B396" />
                      <Bar dataKey="unresolved" name="Unresolved" stackId="a" fill="#C95D5D" />
                      <Bar dataKey="failed_recovery" name="Failed" stackId="a" fill="#D49A45" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {/* REPORTS TAB */}
          {activeTab === 'reports' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-xl sm:text-2xl font-semibold text-[#EEF1F5] tracking-tight">
                  Compliance & Incident Reports
                </h1>
                <p className="text-xs sm:text-sm text-[#98A2B3] mt-1">
                  Generate combined or per-application audit exports in CSV and PDF formats from live database records.
                </p>
              </div>

              <div className="kx-glass rounded-xl p-6 w-full">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
                  <div className="md:col-span-6">
                    <label className="block text-xs font-medium text-[#C5CCD9] mb-2">
                      Select Report Scope
                    </label>
                    <select
                      value={reportScope}
                      onChange={(e) => setReportScope(e.target.value)}
                      className="w-full h-11 px-3.5 rounded-lg text-xs bg-[#111419] border border-white/[0.1] text-[#EEF1F5]"
                    >
                      <option value="all">Combined Report — All Monitored Applications</option>
                      {applications.map((app) => (
                        <option key={app.appId} value={app.appId}>
                          {app.name} ({app.appId})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-3">
                    <button
                      type="button"
                      onClick={() => handleDownloadCsv(reportScope)}
                      className="w-full h-11 flex items-center justify-center gap-2 px-4 rounded-lg text-xs font-semibold bg-[#18241E] hover:bg-[#203028] text-[#84B396] border border-[#84B396]/30 cursor-pointer whitespace-nowrap"
                    >
                      <FileSpreadsheet className="w-4 h-4 shrink-0" />
                      <span>Download CSV Report</span>
                    </button>
                  </div>

                  <div className="md:col-span-3">
                    <button
                      type="button"
                      onClick={() => handleDownloadPdf(reportScope)}
                      disabled={pdfBusy}
                      className="w-full h-11 flex items-center justify-center gap-2 px-4 rounded-lg text-xs font-semibold bg-[#D49A45] hover:bg-[#DFAA5B] text-[#0B0D10] cursor-pointer disabled:opacity-60 whitespace-nowrap"
                    >
                      <FileText className="w-4 h-4 shrink-0" />
                      <span>{pdfBusy ? 'Generating PDF...' : 'Download PDF Report'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* INTEGRATION & SETTINGS TAB */}
          {activeTab === 'settings' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-xl sm:text-2xl font-semibold text-[#EEF1F5] tracking-tight">
                  SDK Integration & Recovery Policies
                </h1>
                <p className="text-xs sm:text-sm text-[#98A2B3] mt-1">
                  Configure per-application retry limits, auto-recovery, cache fallback, and integrate external applications with @kintex/self-healing-agent.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {applications.map((app) => (
                  <div key={app.appId} className="kx-surface rounded-xl p-5 sm:p-6 space-y-4 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <h2 className="text-sm font-semibold text-[#EEF1F5]">{app.name}</h2>
                        <p className="font-mono-tabular text-[11px] text-[#98A2B3] truncate">{app.appId}</p>
                      </div>
                      {savingAppId === app.appId && (
                        <span className="text-xs text-[#D49A45] shrink-0">Saving...</span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <label className="block">
                        <span className="text-[#98A2B3]">Max Bounded Retries</span>
                        <input
                          type="number"
                          min={0}
                          max={5}
                          value={app.policy.maxRetries}
                          onChange={(e) =>
                            handleSavePolicy(app, { maxRetries: Number(e.target.value) })
                          }
                          className="mt-1 w-full px-3 py-2 rounded-lg bg-[#101318] border border-white/[0.09] font-mono-tabular text-[#EEF1F5]"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[#98A2B3]">Base Backoff (ms)</span>
                        <input
                          type="number"
                          min={50}
                          max={2000}
                          step={50}
                          value={app.policy.baseDelayMs}
                          onChange={(e) =>
                            handleSavePolicy(app, { baseDelayMs: Number(e.target.value) })
                          }
                          className="mt-1 w-full px-3 py-2 rounded-lg bg-[#101318] border border-white/[0.09] font-mono-tabular text-[#EEF1F5]"
                        />
                      </label>
                    </div>

                    <div className="space-y-2.5 pt-2 border-t border-white/[0.07] text-xs">
                      {[
                        {
                          key: 'autoRecovery' as const,
                          label: 'Automated Self-Healing Execution',
                        },
                        {
                          key: 'cacheFallback' as const,
                          label: 'Valid TTL Cache Fallback (GET Reads)',
                        },
                        {
                          key: 'imageFallback' as const,
                          label: 'Media 404 Asset Fallback',
                        },
                      ].map((toggle) => (
                        <label
                          key={toggle.key}
                          className="flex items-center justify-between cursor-pointer py-1"
                        >
                          <span className="text-[#C5CCD9]">{toggle.label}</span>
                          <input
                            type="checkbox"
                            checked={app.policy[toggle.key]}
                            onChange={(e) =>
                              handleSavePolicy(app, { [toggle.key]: e.target.checked })
                            }
                            className="w-4 h-4 accent-[#D49A45]"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {/* SDK Code Instructions */}
              <div className="kx-glass rounded-xl p-5 sm:p-6 min-w-0">
                <div className="flex items-center gap-2 mb-3">
                  <Code2 className="w-4 h-4 text-[#D49A45] shrink-0" />
                  <h2 className="text-sm font-semibold text-[#EEF1F5]">
                    Integrating External Apps with @kintex/self-healing-agent
                  </h2>
                </div>
                <pre className="p-4 rounded-lg bg-[#0B0D10] border border-white/[0.07] overflow-x-auto max-w-full font-mono-tabular text-xs text-[#C5CCD9] leading-relaxed">
{`import { createKinTexAgent } from '@kintex/self-healing-agent';

const agent = createKinTexAgent({
  appId: 'app_vespera_home',
  apiKey: process.env.KINTEX_API_KEY!,
  collectorBaseUrl: 'https://your-kintex-control-center',
  policy: { maxRetries: 2, baseDelayMs: 250, cacheFallback: true, imageFallback: true },
});

await agent.connect();

// Outbound request wrapper with idempotency protection & bounded exponential backoff
const res = await agent.fetchWithHealing('/api/stores/app_vespera_home/cart/items', {
  method: 'POST',
  idempotencyKey: crypto.randomUUID(),
  body: JSON.stringify({ productId: 'vsp-ser-01', quantity: 1 }),
});`}
                </pre>
              </div>
            </div>
          )}
        </main>
    </div>
  );
};
