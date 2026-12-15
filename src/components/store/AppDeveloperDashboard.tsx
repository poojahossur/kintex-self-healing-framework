import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Wrench,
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
  AppAiSuggestionsResponseDTO,
  AppDashboardDTO,
  IncidentDTO,
} from '../../types/kintex';
import { downloadKinTexPdfReport } from '../../utils/pdfReport';

interface AppDeveloperDashboardProps {
  appId: string;
  storeName: string;
  connected: boolean;
  refreshTrigger?: number;
}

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

export const AppDeveloperDashboard: React.FC<AppDeveloperDashboardProps> = ({
  appId,
  storeName,
  connected,
  refreshTrigger = 0,
}) => {
  const [data, setData] = useState<AppDashboardDTO | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<AppAiSuggestionsResponseDTO | null>(null);
  const [pdfBusy, setPdfBusy] = useState<boolean>(false);

  const lastAnalyzedSignatureRef = useRef<string | null>(null);
  const aiInFlightRef = useRef<boolean>(false);

  const incidentSignature =
    data && data.stats.totalIncidents > 0
      ? `${appId}:${data.stats.totalIncidents}:${data.incidents[0]?.incidentId ?? ''}:${data.incidents[0]?.recoveryStatus ?? ''}`
      : null;

  const fetchAppDashboard = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await fetch(`/api/kintex/applications/${encodeURIComponent(appId)}/dashboard`, {
        cache: 'no-store',
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `Failed to load dashboard (${res.status})`);
      }
      const payload = (await res.json()) as AppDashboardDTO;
      setData(payload);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load application dashboard.');
    } finally {
      setLoading(false);
    }
  }, [appId]);

  useEffect(() => {
    setLoading(true);
    setAiResult(null);
    setAiError(null);
    lastAnalyzedSignatureRef.current = null;
    aiInFlightRef.current = false;
    fetchAppDashboard();
  }, [appId, fetchAppDashboard]);

  useEffect(() => {
    if (refreshTrigger > 0) {
      fetchAppDashboard();
    }
  }, [refreshTrigger, fetchAppDashboard]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      fetchAppDashboard();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [fetchAppDashboard]);

  const handleAnalyzeWithAi = useCallback(
    async (targetSignature?: string) => {
      if (aiInFlightRef.current) return;
      aiInFlightRef.current = true;
      setAiLoading(true);
      setAiError(null);
      const signatureAtStart = targetSignature ?? incidentSignature;
      try {
        const res = await fetch(
          `/api/kintex/applications/${encodeURIComponent(appId)}/ai-suggestions`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
          }
        );
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(body.error || `AI analysis failed (HTTP ${res.status})`);
        }
        setAiResult(body as AppAiSuggestionsResponseDTO);
        lastAnalyzedSignatureRef.current = signatureAtStart;
      } catch (err) {
        setAiError(err instanceof Error ? err.message : 'Failed to generate AI suggestions.');
        lastAnalyzedSignatureRef.current = signatureAtStart;
      } finally {
        aiInFlightRef.current = false;
        setAiLoading(false);
      }
    },
    [appId, incidentSignature]
  );

  // Automatically refresh AI root-cause analysis whenever new incident data becomes available
  useEffect(() => {
    if (!data) return;
    if (data.stats.totalIncidents === 0) {
      lastAnalyzedSignatureRef.current = null;
      setAiResult(null);
      setAiError(null);
      return;
    }
    if (
      incidentSignature &&
      !aiLoading &&
      !aiInFlightRef.current &&
      incidentSignature !== lastAnalyzedSignatureRef.current
    ) {
      handleAnalyzeWithAi(incidentSignature);
    }
  }, [data, incidentSignature, aiLoading, handleAnalyzeWithAi]);

  const handleDownloadCsv = () => {
    window.location.href = `/api/kintex/reports/export?appId=${encodeURIComponent(appId)}&format=csv`;
  };

  const handleDownloadJson = () => {
    window.location.href = `/api/kintex/reports/export?appId=${encodeURIComponent(appId)}&format=json`;
  };

  const handleDownloadPdf = async () => {
    setPdfBusy(true);
    try {
      const res = await fetch(
        `/api/kintex/reports/export?appId=${encodeURIComponent(appId)}&format=json`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const reportData = await res.json();
        downloadKinTexPdfReport({
          scopeLabel: storeName,
          generatedAt: reportData.generatedAt,
          applications: reportData.applications,
          incidents: reportData.incidents,
          frequentErrors: data?.frequentErrors,
          aiInsights:
            aiResult && aiResult.hasData
              ? {
                  summary: aiResult.summary,
                  suggestions: aiResult.suggestions,
                }
              : null,
        });
      }
    } finally {
      setPdfBusy(false);
    }
  };

  const stats = data?.stats;
  const unresolvedAndFailed = (stats?.unresolvedCount ?? 0) + (stats?.failedRecoveryCount ?? 0);

  return (
    <section
      aria-label={`${storeName} Developer Dashboard`}
      className="kx-glass rounded-2xl p-5 sm:p-6 mb-8 space-y-6 border border-white/[0.1]"
    >
      {/* Dashboard Header & Scoped Report Downloads */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-5 border-b border-white/[0.08]">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-lg bg-[#1A2029] border border-white/[0.08] text-[#D49A45] shrink-0">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-[#EEF1F5]">
                {storeName} — Developer Dashboard
              </h2>
              <span className="font-mono-tabular text-[11px] px-2 py-0.5 rounded bg-[#14181F] border border-white/[0.08] text-[#98A2B3]">
                {appId}
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs">
                {connected ? (
                  <>
                    <ShieldCheck className="w-3.5 h-3.5 text-[#84B396]" />
                    <span className="text-[#84B396] font-medium">SDK Connected</span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-3.5 h-3.5 text-[#D49A45]" />
                    <span className="text-[#D49A45] font-medium">SDK Disconnected</span>
                  </>
                )}
              </span>
            </div>
            <p className="text-xs text-[#98A2B3] mt-0.5">
              Isolated analytics, frequent error analysis, downloadable reports, and AI diagnostics strictly for {storeName}.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={fetchAppDashboard}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#14181F] hover:bg-[#1C212B] border border-white/[0.09] text-[#EEF1F5] cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#181D25] hover:bg-[#222833] border border-white/[0.09] text-[#EEF1F5] cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#84B396]" />
            <span>CSV Report</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium bg-[#181D25] hover:bg-[#222833] border border-white/[0.09] text-[#EEF1F5] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#98A2B3]" />
            <span>JSON</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={pdfBusy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#D49A45] hover:bg-[#E0AA5B] text-[#0B0D10] cursor-pointer disabled:opacity-60"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{pdfBusy ? 'Building PDF...' : 'PDF Report'}</span>
          </button>
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="rounded-xl px-4 py-3 bg-[#261517] border border-[#C95D5D]/45 flex items-center gap-2.5 text-xs text-[#F4D0D0]"
        >
          <AlertCircle className="w-4 h-4 text-[#C95D5D] shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* 1. Analytics KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="kx-surface rounded-xl p-4">
          <p className="text-xs text-[#98A2B3]">Application Incidents</p>
          <p className="font-mono-tabular text-2xl font-semibold text-[#EEF1F5] mt-1">
            {stats?.totalIncidents ?? 0}
          </p>
          <p className="text-[11px] text-[#98A2B3] mt-1">
            Avg handling: {stats?.avgDurationMs ?? 0} ms
          </p>
        </div>

        <div className="kx-surface rounded-xl p-4">
          <p className="text-xs text-[#98A2B3]">KinTex Recovered</p>
          <p className="font-mono-tabular text-2xl font-semibold text-[#84B396] mt-1">
            {stats?.recoveredCount ?? 0}
          </p>
          <p className="text-[11px] text-[#98A2B3] mt-1">
            Manual restores: {stats?.manuallyRestoredCount ?? 0}
          </p>
        </div>

        <div className="kx-surface rounded-xl p-4">
          <p className="text-xs text-[#98A2B3]">Unresolved / Failed</p>
          <p className="font-mono-tabular text-2xl font-semibold text-[#C95D5D] mt-1">
            {unresolvedAndFailed}
          </p>
          <p className="text-[11px] text-[#98A2B3] mt-1">
            Unresolved: {stats?.unresolvedCount ?? 0} · Failed: {stats?.failedRecoveryCount ?? 0}
          </p>
        </div>

        <div className="kx-surface rounded-xl p-4">
          <p className="text-xs text-[#98A2B3]">Recovery Success Rate</p>
          <p className="font-mono-tabular text-2xl font-semibold text-[#D49A45] mt-1">
            {stats?.recoverySuccessRate ?? 100}%
          </p>
          <p className="text-[11px] text-[#98A2B3] mt-1">
            Scoped strictly to {storeName}
          </p>
        </div>
      </div>

      {/* Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="kx-surface rounded-xl p-5 min-w-0">
          <h3 className="text-sm font-semibold text-[#EEF1F5] mb-3">
            Incident Trends Over Time
          </h3>
          {(data?.timeline.length ?? 0) === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-[#98A2B3] text-center px-4">
              No incident trend buckets recorded for {storeName} yet. Trigger a fault in Developer Controls to observe live telemetry.
            </div>
          ) : (
            <div className="h-56 min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.timeline ?? []} margin={{ top: 8, right: 10, left: -14, bottom: 0 }}>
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
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="kintex_recovered" name="Recovered" fill="#84B396" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="unresolved" name="Unresolved" fill="#C95D5D" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="failed_recovery" name="Failed" fill="#D49A45" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="kx-surface rounded-xl p-5 min-w-0">
          <h3 className="text-sm font-semibold text-[#EEF1F5] mb-3">
            Error Statistics by Type
          </h3>
          {(data?.byCategory.length ?? 0) === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-[#98A2B3] text-center px-4">
              No error categories recorded for {storeName} yet.
            </div>
          ) : (
            <div className="h-56 min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.byCategory ?? []} margin={{ top: 8, right: 10, left: -14, bottom: 0 }}>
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
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="total" name="Total" fill="#D49A45" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="recovered" name="Recovered" fill="#84B396" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* 2. Frequent Error Analysis */}
      <div className="kx-surface rounded-xl p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Stethoscope className="w-4 h-4 text-[#D49A45]" />
            <h3 className="text-sm font-semibold text-[#EEF1F5]">Frequent Error Analysis</h3>
          </div>
          <span className="text-xs text-[#98A2B3]">
            Ranked by occurrence count for {storeName}
          </span>
        </div>

        {(data?.frequentErrors.length ?? 0) === 0 ? (
          <p className="text-xs text-[#98A2B3] py-6 text-center">
            No error occurrences recorded yet for {storeName}.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.08] text-[#98A2B3]">
                  <th className="py-2.5 pr-4 font-medium">Error Type</th>
                  <th className="py-2.5 pr-4 font-medium">Affected Features</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Occurrences</th>
                  <th className="py-2.5 pr-4 font-medium">Recovery Breakdown</th>
                  <th className="py-2.5 font-medium">Latest Probable Cause</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {data?.frequentErrors.map((err) => (
                  <tr key={err.errorType} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-4 font-mono-tabular font-semibold text-[#D49A45] whitespace-nowrap">
                      {err.errorType}
                    </td>
                    <td className="py-3 pr-4">
                      <span className="font-medium text-[#EEF1F5]">
                        {err.affectedFeatures.join(', ')}
                      </span>
                      <span className="block font-mono-tabular text-[11px] text-[#6B7485] mt-0.5 truncate max-w-xs">
                        {err.endpoints[0]}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-right font-mono-tabular text-sm font-semibold text-[#EEF1F5]">
                      {err.count}
                    </td>
                    <td className="py-3 pr-4 whitespace-nowrap text-[11px] text-[#98A2B3]">
                      <span className="text-[#84B396]">Rec: {err.recovered}</span>
                      {' · '}
                      <span className="text-[#C95D5D]">Unres: {err.unresolved}</span>
                      {' · '}
                      <span className="text-[#D49A45]">Fail: {err.failed}</span>
                    </td>
                    <td className="py-3 text-[#C5CCD9] max-w-sm">
                      {err.probableCause}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 3. AI-Powered Top 3 Frequent Error Diagnostics */}
      <div className="kx-surface rounded-xl p-5 border border-[#D49A45]/25">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
          <div className="flex items-start gap-2.5">
            <div className="p-2 rounded-lg bg-[#231D14] border border-[#D49A45]/30 text-[#D49A45] shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-[#EEF1F5]">
                  AI Diagnostics — Top 3 Most Frequent Errors
                </h3>
                <span className="text-[10px] font-medium px-2 py-0.5 rounded bg-[#14181F] border border-white/[0.08] text-[#84B396]">
                  Auto-refreshes on new incidents
                </span>
              </div>
              <p className="text-xs text-[#98A2B3] mt-0.5">
                Analyzes {storeName}'s top 3 recurring error patterns using actual incident history, endpoints, and monitoring logs.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleAnalyzeWithAi()}
            disabled={aiLoading}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-[#D49A45] hover:bg-[#E0AA5B] text-[#0B0D10] cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            <Sparkles className={`w-3.5 h-3.5 ${aiLoading ? 'animate-pulse' : ''}`} />
            <span>
              {aiLoading
                ? 'Analyzing Top 3 Errors...'
                : aiResult?.hasData
                  ? 'Re-analyze Top 3 Errors'
                  : 'Analyze Top 3 Errors'}
            </span>
          </button>
        </div>

        {aiError && (
          <div
            role="alert"
            className="mt-4 rounded-lg px-4 py-3 bg-[#261517] border border-[#C95D5D]/45 flex items-start gap-2.5 text-xs text-[#F4D0D0]"
          >
            <AlertCircle className="w-4 h-4 text-[#C95D5D] shrink-0 mt-0.5" />
            <span>{aiError}</span>
          </div>
        )}

        {!aiResult && !aiLoading && !aiError && (
          <p className="text-xs text-[#98A2B3] pt-4">
            No error incidents have been recorded for {storeName} yet. Trigger a simulated fault or click{' '}
            <strong className="text-[#EEF1F5]">Analyze Top 3 Errors</strong> once incidents appear.
          </p>
        )}

        {aiLoading && !aiResult && (
          <div className="mt-4 rounded-lg px-4 py-3 bg-[#14181F] border border-white/[0.08] text-xs text-[#98A2B3] flex items-center gap-2">
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#D49A45]" />
            <span>Evaluating {storeName}'s top recurring error patterns and monitoring logs...</span>
          </div>
        )}

        {aiResult && !aiResult.hasData && (
          <div className="mt-4 rounded-lg px-4 py-3 bg-[#14181F] border border-white/[0.08] text-xs text-[#98A2B3]">
            {aiResult.message}
          </div>
        )}

        {aiResult && aiResult.hasData && (
          <div className="mt-4 space-y-4">
            <div className="rounded-xl p-4 bg-[#14181F] border border-white/[0.08]">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#98A2B3] mb-1.5">
                <span className="font-semibold text-[#84B396] inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Analyzed top {aiResult.analyzedTopErrorCount} error pattern(s) across{' '}
                  {aiResult.analyzedIncidentCount} incident record(s)
                </span>
                <span className="font-mono-tabular">
                  Updated {new Date(aiResult.generatedAt).toLocaleTimeString()}
                </span>
              </div>
              <p className="text-xs text-[#EEF1F5] leading-relaxed">{aiResult.summary}</p>
            </div>

            <div className="space-y-4">
              {aiResult.suggestions.map((sug, idx) => (
                <div
                  key={`${sug.errorType}-${sug.rank ?? idx}`}
                  className="rounded-xl p-4 sm:p-5 bg-[#111419] border border-white/[0.08] space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-white/[0.06]">
                    <div className="flex items-start gap-3">
                      <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#231D14] border border-[#D49A45]/35 font-mono-tabular text-xs font-bold text-[#D49A45] shrink-0">
                        #{sug.rank || idx + 1}
                      </span>
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono-tabular text-xs font-semibold text-[#D49A45]">
                            {sug.errorType}
                          </span>
                          <span className="font-mono-tabular text-[11px] text-[#98A2B3]">
                            · {sug.occurrences} occurrence(s)
                          </span>
                        </div>
                        <p className="text-xs font-medium text-[#EEF1F5] mt-0.5">
                          Affected Feature: {sug.affectedFeature}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase shrink-0 ${
                        sug.severity === 'high'
                          ? 'bg-[#2A1719] text-[#E59898]'
                          : sug.severity === 'medium'
                            ? 'bg-[#261E14] text-[#E8BC77]'
                            : 'bg-[#16231C] text-[#9FD0B2]'
                      }`}
                    >
                      {sug.severity} severity
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="rounded-lg p-3.5 bg-[#14181F] border border-white/[0.06]">
                      <p className="text-[11px] font-semibold text-[#D49A45] uppercase tracking-wide mb-1.5 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>1. Likely Root Cause</span>
                      </p>
                      <p className="text-xs text-[#C5CCD9] leading-relaxed">
                        {sug.likelyRootCause}
                      </p>
                    </div>

                    <div className="rounded-lg p-3.5 bg-[#14181F] border border-white/[0.06]">
                      <p className="text-[11px] font-semibold text-[#E8BC77] uppercase tracking-wide mb-1.5 flex items-center gap-1.5">
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>2. Why It Keeps Happening</span>
                      </p>
                      <p className="text-xs text-[#C5CCD9] leading-relaxed">
                        {sug.whyItKeepsHappening}
                      </p>
                    </div>

                    <div className="rounded-lg p-3.5 bg-[#14181F] border border-white/[0.06]">
                      <p className="text-[11px] font-semibold text-[#84B396] uppercase tracking-wide mb-1.5 flex items-center gap-1.5">
                        <Wrench className="w-3.5 h-3.5" />
                        <span>3. Step-by-Step Permanent Fix</span>
                      </p>
                      <ol className="space-y-1.5 text-xs text-[#C5CCD9] list-decimal list-inside leading-relaxed">
                        {sug.stepByStepFixes.map((fix, fIdx) => (
                          <li key={fIdx}>{fix}</li>
                        ))}
                      </ol>
                    </div>

                    <div className="rounded-lg p-3.5 bg-[#14181F] border border-white/[0.06]">
                      <p className="text-[11px] font-semibold text-[#9FD0B2] uppercase tracking-wide mb-1.5 flex items-center gap-1.5">
                        <Shield className="w-3.5 h-3.5" />
                        <span>4. Preventive Measures</span>
                      </p>
                      <ul className="space-y-1.5 text-xs text-[#C5CCD9] list-disc list-inside leading-relaxed">
                        {sug.preventiveMeasures.map((measure, mIdx) => (
                          <li key={mIdx}>{measure}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {sug.evidenceNotes && (
                    <div className="pt-2.5 border-t border-white/[0.06] text-[11px] text-[#98A2B3]">
                      <span className="font-semibold text-[#EEF1F5]">Observed Incident Evidence:</span>{' '}
                      <span className="font-mono-tabular">{sug.evidenceNotes}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 4. Scoped Monitoring Activity & Incident History */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 kx-surface rounded-xl p-5 min-w-0">
          <h3 className="text-sm font-semibold text-[#EEF1F5] mb-3">
            Application Error History ({data?.incidents.length ?? 0})
          </h3>
          {(data?.incidents.length ?? 0) === 0 ? (
            <p className="text-xs text-[#98A2B3] py-6 text-center">
              No incidents recorded for {storeName}.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {data?.incidents.slice(0, 20).map((inc) => {
                const st = formatStatusLabel(inc.recoveryStatus);
                return (
                  <div
                    key={inc.incidentId}
                    className="p-3 rounded-lg bg-[#111419] border border-white/[0.06] text-xs flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono-tabular font-semibold text-[#D49A45]">
                          {inc.errorType}
                        </span>
                        <span className="font-mono-tabular text-[#98A2B3]">
                          HTTP {inc.statusCode || 'TIMEOUT'}
                        </span>
                        <span className="font-mono-tabular text-[11px] text-[#6B7485] truncate">
                          {inc.method} {inc.endpoint}
                        </span>
                      </div>
                      <p className="text-[#C5CCD9] mt-1">{inc.probableCause}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className={`font-semibold ${st.colorClass}`}>{st.label}</span>
                      <span className="block font-mono-tabular text-[11px] text-[#6B7485] mt-0.5">
                        {new Date(inc.timestamp).toLocaleTimeString()}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 kx-surface rounded-xl p-5 min-w-0">
          <div className="flex items-center gap-2 mb-3">
            <Activity className="w-4 h-4 text-[#84B396]" />
            <h3 className="text-sm font-semibold text-[#EEF1F5]">
              Monitoring Activity ({data?.activities.length ?? 0})
            </h3>
          </div>
          {(data?.activities.length ?? 0) === 0 ? (
            <p className="text-xs text-[#98A2B3] py-6 text-center">
              No monitoring activity recorded for {storeName}.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {data?.activities.slice(0, 25).map((act) => (
                <div
                  key={act.activityId}
                  className="p-3 rounded-lg bg-[#111419] border border-white/[0.06] text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tabular font-semibold text-[#D49A45]">
                      {act.stage}
                    </span>
                    <span className="font-mono-tabular text-[11px] text-[#6B7485]">
                      {new Date(act.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="text-[#C5CCD9] mt-1 leading-relaxed">{act.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
