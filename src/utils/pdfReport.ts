import { jsPDF } from 'jspdf';
import type { ApplicationDTO, IncidentDTO } from '../types/kintex';

export function downloadKinTexPdfReport(params: {
  scopeLabel: string;
  generatedAt: string;
  applications: ApplicationDTO[];
  incidents: IncidentDTO[];
  frequentErrors?: Array<{
    errorType: string;
    primaryFeature: string;
    count: number;
    recovered: number;
    unresolved: number;
    failed: number;
  }>;
  aiInsights?: {
    summary: string;
    suggestions: Array<{
      errorType: string;
      affectedFeature: string;
      likelyRootCause: string;
      whyItKeepsHappening: string;
      stepByStepFixes: string[];
      preventiveMeasures: string[];
    }>;
  } | null;
}): void {
  const { scopeLabel, generatedAt, applications, incidents, frequentErrors, aiInsights } = params;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  let y = 48;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      y = 48;
    }
  };

  // Header
  doc.setFillColor(17, 20, 25);
  doc.rect(0, 0, pageWidth, 88, 'F');
  doc.setTextColor(238, 241, 245);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('KinTex — Break. Repair. Rise.', 40, 38);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(180, 188, 200);
  doc.text(
    `Resilience & Incident Report · Scope: ${scopeLabel} · Generated: ${new Date(generatedAt).toLocaleString()}`,
    40,
    58
  );

  y = 112;
  doc.setTextColor(20, 24, 31);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Executive Summary', 40, y);
  y += 18;

  const recovered = incidents.filter((i) => i.recoveryStatus === 'kintex_recovered').length;
  const unresolved = incidents.filter((i) => i.recoveryStatus === 'unresolved').length;
  const failed = incidents.filter((i) => i.recoveryStatus === 'failed_recovery').length;
  const manual = incidents.filter((i) => i.recoveryStatus === 'manually_restored').length;
  const attempted = recovered + failed;
  const successRate = attempted > 0 ? Math.round((recovered / attempted) * 100) : 100;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(
    `Applications: ${applications.length}   |   Total Incidents: ${incidents.length}   |   Recovery Success Rate: ${successRate}%`,
    40,
    y
  );
  y += 14;
  doc.text(
    `KinTex Recovered: ${recovered}   |   Unresolved: ${unresolved}   |   Failed Recovery: ${failed}   |   Manual Restore: ${manual}`,
    40,
    y
  );
  y += 24;

  // Monitored Applications
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Monitored Applications', 40, y);
  y += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  for (const app of applications) {
    ensureSpace(24);
    const appInc = incidents.filter((i) => i.appId === app.appId);
    const appRec = appInc.filter((i) => i.recoveryStatus === 'kintex_recovered').length;
    doc.text(
      `• ${app.name} (${app.appId}) — SDK: ${app.connected ? 'Connected' : 'Disconnected'} | Incidents: ${appInc.length} | Recovered: ${appRec}`,
      44,
      y
    );
    y += 16;
  }

  if (frequentErrors && frequentErrors.length > 0) {
    y += 10;
    ensureSpace(40);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('Frequent Error Analysis', 40, y);
    y += 16;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    for (const fe of frequentErrors) {
      ensureSpace(20);
      doc.text(
        `• ${fe.errorType} (${fe.primaryFeature}) — ${fe.count} occurrences (Recovered: ${fe.recovered}, Unresolved: ${fe.unresolved}, Failed: ${fe.failed})`,
        44,
        y
      );
      y += 15;
    }
  }

  if (aiInsights && aiInsights.suggestions.length > 0) {
    y += 10;
    ensureSpace(44);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('AI Error Analysis & Remediation Suggestions', 40, y);
    y += 16;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    const summaryLines = doc.splitTextToSize(aiInsights.summary, pageWidth - 80);
    doc.text(summaryLines, 40, y);
    y += summaryLines.length * 12 + 8;

    for (const s of aiInsights.suggestions) {
      ensureSpace(64);
      doc.setFont('helvetica', 'bold');
      doc.text(`${s.errorType} · ${s.affectedFeature}`, 40, y);
      y += 13;
      doc.setFont('helvetica', 'normal');
      if (s.likelyRootCause) {
        const cLines = doc.splitTextToSize(`Root Cause: ${s.likelyRootCause}`, pageWidth - 80);
        doc.text(cLines, 44, y);
        y += cLines.length * 11 + 4;
      }
      if (s.whyItKeepsHappening) {
        const wLines = doc.splitTextToSize(`Why It Recurs: ${s.whyItKeepsHappening}`, pageWidth - 80);
        doc.text(wLines, 44, y);
        y += wLines.length * 11 + 4;
      }
      if (s.stepByStepFixes.length > 0) {
        const fLines = doc.splitTextToSize(`Step-by-Step Fix: ${s.stepByStepFixes.join('; ')}`, pageWidth - 80);
        doc.text(fLines, 44, y);
        y += fLines.length * 11 + 4;
      }
      if (s.preventiveMeasures.length > 0) {
        const pLines = doc.splitTextToSize(`Prevention: ${s.preventiveMeasures.join('; ')}`, pageWidth - 80);
        doc.text(pLines, 44, y);
        y += pLines.length * 11 + 8;
      }
    }
  }

  y += 14;
  ensureSpace(40);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('Incident Ledger', 40, y);
  y += 18;

  if (incidents.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text('No incident records recorded for this scope.', 40, y);
  } else {
    for (const inc of incidents.slice(0, 60)) {
      ensureSpace(46);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.text(
        `[${inc.recoveryStatus.toUpperCase()}] ${inc.errorType} · HTTP ${inc.statusCode} · ${inc.appName}`,
        40,
        y
      );
      y += 13;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(75, 85, 99);
      doc.text(
        `${inc.method} ${inc.endpoint} · Strategy: ${inc.strategyUsed} · Attempts: ${inc.attempts} · ${new Date(inc.timestamp).toLocaleString()}`,
        40,
        y
      );
      y += 12;
      const causeLines = doc.splitTextToSize(`Cause: ${inc.probableCause}`, pageWidth - 80);
      doc.text(causeLines, 40, y);
      y += causeLines.length * 11 + 8;
      doc.setTextColor(20, 24, 31);
    }
  }

  const slug = scopeLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  doc.save(`kintex-report-${slug}-${new Date().toISOString().slice(0, 10)}.pdf`);
}
