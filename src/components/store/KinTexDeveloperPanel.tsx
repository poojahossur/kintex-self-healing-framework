import React from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Link2,
  Link2Off,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Wrench,
} from 'lucide-react';
import type { RecoveryStage, RecoveryStageEvent } from '@kintex/self-healing-agent';
import type { StoreFaultType } from '../../types/kintex';

interface KinTexDeveloperPanelProps {
  appId: string;
  storeName: string;
  connected: boolean;
  connecting: boolean;
  activeFault: StoreFaultType;
  persistentFault: boolean;
  latestStageEvent: RecoveryStageEvent | null;
  lastErrorBanner: string | null;
  onConnectToggle: () => void;
  onTriggerFault: (fault: StoreFaultType | 'restore') => void;
  busyFault: string | null;
}

const STAGES: Array<{ key: RecoveryStage; label: string }> = [
  { key: 'detected', label: 'Detected' },
  { key: 'analysing', label: 'Analysing' },
  { key: 'recovering', label: 'Recovering' },
  { key: 'verified', label: 'Verified' },
];

const FAULT_ACTIONS: Array<{
  id: StoreFaultType;
  label: string;
  hint: string;
}> = [
  { id: 'http_500', label: 'HTTP 500', hint: 'Catalog API internal error' },
  { id: 'network_timeout', label: 'Network Timeout', hint: 'Temporary network timeout (408)' },
  { id: 'timeout', label: 'API Timeout', hint: '3.6s stall > 2.5s SLA' },
  { id: 'missing_image', label: 'Missing Image', hint: '404 product media asset' },
  { id: 'cart_failure', label: 'Cart Failure', hint: 'Idempotent cart mutation 500' },
  { id: 'repeated_failure', label: 'Persistent Failure', hint: 'Exhausts retries honestly' },
];

function getStageIndex(stage?: RecoveryStage): number {
  if (!stage || stage === 'idle') return -1;
  if (stage === 'failed') return 2;
  return STAGES.findIndex((s) => s.key === stage);
}

export const KinTexDeveloperPanel: React.FC<KinTexDeveloperPanelProps> = ({
  appId,
  storeName,
  connected,
  connecting,
  activeFault,
  persistentFault,
  latestStageEvent,
  lastErrorBanner,
  onConnectToggle,
  onTriggerFault,
  busyFault,
}) => {
  const stageIdx = getStageIndex(latestStageEvent?.stage);
  const isFailed = latestStageEvent?.stage === 'failed';
  const isVerified = latestStageEvent?.stage === 'verified';

  return (
    <section
      aria-label={`${storeName} KinTex Developer Controls`}
      className="kx-glass rounded-xl p-5 mb-8"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-lg bg-[#1E232C] border border-white/[0.08] text-[#D49A45] shrink-0">
            <Terminal className="w-4 h-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 className="text-sm font-semibold text-[#EEF1F5]">
                Developer Fault & Self-Healing Controls
              </h2>
              <span className="text-xs text-[#98A2B3]">·</span>
              <span className="font-mono-tabular text-xs text-[#98A2B3]">{appId}</span>
            </div>
            <p className="text-xs text-[#98A2B3] mt-0.5">
              Independent SDK session for {storeName}. Toggling or breaking this store never affects the other application.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#111419] border border-white/[0.08] text-xs">
            {connected ? (
              <>
                <ShieldCheck className="w-3.5 h-3.5 text-[#84B396]" />
                <span className="text-[#84B396] font-medium">KinTex Connected</span>
              </>
            ) : (
              <>
                <ShieldAlert className="w-3.5 h-3.5 text-[#D49A45]" />
                <span className="text-[#D49A45] font-medium">KinTex Disconnected</span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onConnectToggle}
            disabled={connecting}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
              connected
                ? 'bg-[#1D222B] hover:bg-[#262C37] text-[#EEF1F5] border border-white/[0.12]'
                : 'bg-[#D49A45] hover:bg-[#DFAA5B] text-[#0B0D10]'
            }`}
          >
            {connected ? (
              <>
                <Link2Off className="w-3.5 h-3.5" />
                Disconnect KinTex
              </>
            ) : (
              <>
                <Link2 className="w-3.5 h-3.5" />
                Connect KinTex
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => onTriggerFault('restore')}
            disabled={busyFault !== null}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-[#18241E] hover:bg-[#203028] text-[#84B396] border border-[#84B396]/25 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restore Normal
          </button>
        </div>
      </div>

      {/* Fault Injection Buttons */}
      <div className="pt-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {FAULT_ACTIONS.map((action) => {
          const isActive = activeFault === action.id;
          const isBusy = busyFault === action.id;
          return (
            <button
              key={action.id}
              type="button"
              onClick={() => onTriggerFault(action.id)}
              disabled={busyFault !== null}
              title={action.hint}
              className={`text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer disabled:opacity-60 ${
                isActive
                  ? 'bg-[#2A191B] border-[#C95D5D]/60 text-[#F3D2D2]'
                  : 'bg-[#111419] hover:bg-[#191E26] border-white/[0.08] text-[#EEF1F5]'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold truncate">{action.label}</span>
                {isBusy && <Activity className="w-3 h-3 animate-spin text-[#D49A45] shrink-0" />}
              </div>
              <p className="text-[11px] text-[#98A2B3] truncate mt-0.5">{action.hint}</p>
            </button>
          );
        })}
      </div>

      {/* Live 4-Stage Self-Healing Pipeline + Honest Status */}
      {(latestStageEvent || lastErrorBanner || activeFault !== 'none') && (
        <div className="mt-4 pt-4 border-t border-white/[0.08] grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <div className="lg:col-span-7">
            <div className="flex items-center gap-2 mb-2">
              <Wrench className="w-3.5 h-3.5 text-[#98A2B3]" />
              <span className="text-xs font-medium text-[#98A2B3]">
                Recovery Execution Pipeline
              </span>
              {latestStageEvent?.strategy && latestStageEvent.strategy !== 'none' && (
                <span className="font-mono-tabular text-[11px] text-[#D49A45]">
                  · Strategy: {latestStageEvent.strategy}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {STAGES.map((step, idx) => {
                const reached = stageIdx >= idx;
                const isLastFailed = isFailed && idx === 3;
                const label = isLastFailed ? 'Failed' : step.label;

                let cellStyle =
                  'bg-[#111419] border-white/[0.07] text-[#6B7485]';
                if (isLastFailed) {
                  cellStyle = 'bg-[#2A1719] border-[#C95D5D]/50 text-[#E59898]';
                } else if (reached && isVerified) {
                  cellStyle = 'bg-[#16231C] border-[#84B396]/45 text-[#9FD0B2]';
                } else if (reached) {
                  cellStyle = 'bg-[#261E14] border-[#D49A45]/45 text-[#E8BC77]';
                }

                return (
                  <div
                    key={step.key}
                    className={`px-3 py-2 rounded-lg border text-xs font-medium flex items-center justify-between ${cellStyle}`}
                  >
                    <span className="truncate">{label}</span>
                    {reached && !isLastFailed && isVerified && idx === 3 && (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#84B396]" />
                    )}
                    {isLastFailed && (
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-[#C95D5D]" />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5">
            <div
              className={`rounded-lg px-3.5 py-2.5 border text-xs ${
                lastErrorBanner
                  ? 'bg-[#271618] border-[#C95D5D]/40 text-[#F2C6C6]'
                  : isVerified
                    ? 'bg-[#15221B] border-[#84B396]/35 text-[#BFE3CD]'
                    : 'bg-[#111419] border-white/[0.08] text-[#C5CCD9]'
              }`}
            >
              <div className="font-semibold mb-0.5">
                {lastErrorBanner
                  ? persistentFault
                    ? 'Unresolved Persistent Failure'
                    : 'Unresolved Store Failure (KinTex Off)'
                  : latestStageEvent?.stage === 'verified'
                    ? 'Functionality Verified & Restored'
                    : latestStageEvent
                      ? `Stage: ${latestStageEvent.stage}`
                      : `Active Fault: ${activeFault}`}
              </div>
              <p className="text-[11px] opacity-90 leading-relaxed">
                {lastErrorBanner ||
                  latestStageEvent?.message ||
                  `Fault ${activeFault} armed on ${storeName}.`}
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
