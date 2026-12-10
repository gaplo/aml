import { useRef, useState } from 'react';
import { APP_VERSION } from '../changelog';
import type { CrExtractionProgress } from '../lib/crFilingExtractor';
import type { CrExtractedSubject, CrFilingData } from '../lib/crFilingParser';
import type { SanctionsIndex } from '../lib/matcher';
import type {
  EntityType,
  SanctionsDataset,
  SanctionsSource,
  SearchHit,
} from '../types';
import AuditWorkingPaperModal, { isValidIsoDate } from './AuditWorkingPaperModal';

interface CrFilingPanelProps {
  index: SanctionsIndex | null;
  dataset: SanctionsDataset | null;
  selectedSources: SanctionsSource[];
  sourceLabels: Record<SanctionsSource, string>;
  threshold: number;
  onThresholdChange: (next: number) => void;
}

interface CrScreenedSubject {
  subject: CrExtractedSubject;
  hits: SearchHit[];
  screenedAt: string;
}

function scoreClass(score: number): string {
  if (score >= 90) return 'badge-score-high';
  if (score >= 80) return 'badge-score-medium';
  return 'badge-score-low';
}

function defaultHitRationale(hit: SearchHit): string {
  const parts: string[] = [hit.reason];
  if (hit.isAlias) parts.push(`Matched profile alias: "${hit.matchedName}"`);
  if (hit.record.programs?.length) parts.push(`Programs: ${hit.record.programs.slice(0, 3).join(', ')}`);
  if (hit.idStatus === 'matched') parts.push('ID/Registration No. corroborated');
  if (hit.dobStatus === 'matched') parts.push('DOB corroborated');
  if (hit.dobStatus === 'conflict') parts.push('DOB differs from client');
  if (hit.countryStatus === 'matched') parts.push('Country corroborated');
  if (hit.countryStatus === 'conflict') parts.push('Country differs from client');
  return parts.join('; ');
}

export default function CrFilingPanel({
  index,
  dataset,
  selectedSources,
  sourceLabels,
  threshold,
  onThresholdChange,
}: CrFilingPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [progress, setProgress] = useState<CrExtractionProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [filingMeta, setFilingMeta] = useState<CrFilingData | null>(null);
  const [engagement, setEngagement] = useState('');
  const [auditPeriod, setAuditPeriod] = useState(() => new Date().toISOString().slice(0, 10));
  const [preparerName, setPreparerName] = useState('');
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportingAll, setExportingAll] = useState(false);

  const [subjects, setSubjects] = useState<CrExtractedSubject[]>([]);
  const [screenedResults, setScreenedResults] = useState<CrScreenedSubject[] | null>(null);
  const [activeWp, setActiveWp] = useState<CrScreenedSubject | null>(null);

  async function handleFileSelected(file: File | undefined) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      setError('Please upload a PDF file (e.g., Hong Kong CR Form NAR1, NNC1, or ND2A).');
      return;
    }

    setError(null);
    setExportError(null);
    setExtracting(true);
    setScreenedResults(null);
    setProgress({
      stage: 'loading',
      currentPage: 0,
      totalPages: 0,
      message: `Opening ${file.name}…`,
    });

    try {
      const { extractCrFilingFromPdf } = await import('../lib/crFilingExtractor');
      const extracted = await extractCrFilingFromPdf(file, setProgress);

      setFilingMeta(extracted);
      setSubjects(extracted.subjects);
      const engLabel = extracted.companyName
        ? extracted.filingRef
          ? `${extracted.companyName} (${extracted.formType} Ref: ${extracted.filingRef})`
          : extracted.companyName
        : file.name.replace(/\.pdf$/i, '');
      setEngagement(engLabel);
      if (extracted.auditPeriod && isValidIsoDate(extracted.auditPeriod)) {
        setAuditPeriod(extracted.auditPeriod);
      }

      if (extracted.subjects.length === 0) {
        setError(
          'No subjects were automatically detected in this PDF. You can add subjects manually below.'
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse PDF filing.');
    } finally {
      setExtracting(false);
      setProgress(null);
    }
  }

  function updateSubject(id: string, patch: Partial<CrExtractedSubject>) {
    setSubjects((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }

  function removeSubject(id: string) {
    setSubjects((prev) => prev.filter((s) => s.id !== id));
  }

  function addManualSubject() {
    const nextNum = String(subjects.length + 1).padStart(2, '0');
    setSubjects((prev) => [
      ...prev,
      {
        id: `cr-subj-${Date.now()}`,
        wpRef: `WP-AML-${nextNum}`,
        name: '',
        aliases: '',
        idNumber: '',
        dob: '',
        country: 'Hong Kong',
        entityType: 'individual',
        role: 'Director (Natural Person)',
        sourcePage: 1,
      },
    ]);
  }

  function handleResetCr() {
    setFilingMeta(null);
    setSubjects([]);
    setScreenedResults(null);
    setEngagement('');
    setError(null);
    setExportError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleScreenAll() {
    if (!index) return;
    const validSubjects = subjects.filter((s) => s.name.trim().length > 0);
    if (validSubjects.length === 0) {
      setError('Add at least one subject name before screening.');
      return;
    }

    setError(null);
    const nowIso = new Date().toISOString();
    const results: CrScreenedSubject[] = validSubjects.map((subject) => {
      const parsedAliases = subject.aliases
        .split(/[,;\n]+/)
        .map((a) => a.trim())
        .filter(Boolean);
      const hits = index.search({
        name: subject.name,
        aliases: parsedAliases,
        idNumber: subject.idNumber.trim() || undefined,
        threshold,
        entityType: subject.entityType,
        sources: selectedSources,
        yearOfBirth: subject.dob || undefined,
        country: subject.country || undefined,
      });
      return { subject, hits, screenedAt: nowIso };
    });

    setScreenedResults(results);
  }

  async function handleDownloadAllWord() {
    if (!screenedResults || !dataset) return;
    if (!preparerName.trim()) {
      setExportError('Please enter Prepared By (Your Name) before downloading all Word workpapers.');
      return;
    }
    if (!isValidIsoDate(auditPeriod)) {
      setExportError('Please enter a valid Audit Period date in YYYY-MM-DD format.');
      return;
    }
    setExportError(null);
    setExportingAll(true);

    try {
      const { exportWorkingPaperDocx } = await import('../lib/exportWorkingPaperDocx');
      const hasUn = selectedSources.includes('UN');
      const hasOfacSdn = selectedSources.includes('OFAC');
      const hasOfacNonSdn = selectedSources.includes('OFAC-NON-SDN');
      const hasOfac = hasOfacSdn || hasOfacNonSdn;
      const hasUk = selectedSources.includes('UK');
      const ofacLabel =
        hasOfacSdn && hasOfacNonSdn
          ? 'OFAC (SDN & Consolidated Sanctions Lists)'
          : hasOfacSdn
            ? 'OFAC (SDN List only)'
            : hasOfacNonSdn
              ? 'OFAC (Consolidated Non-SDN List only)'
              : 'OFAC (SDN & Consolidated Sanctions Lists)';

      for (const item of screenedResults) {
        const { subject, hits, screenedAt } = item;
        const dateStr = screenedAt.slice(0, 10);
        const timestampDisplay = `${screenedAt.slice(0, 16).replace('T', ' ')} UTC`;
        const slug =
          subject.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '')
            .slice(0, 32) || 'client';
        const visibleHits = hits.slice(0, 50);
        const hitRows =
          hits.length === 0
            ? [
                {
                  hitNumber: 1,
                  profileName: 'None',
                  category: 'Sanctions',
                  sourceLabel: selectedSources.map((s) => sourceLabels[s]).join(', '),
                  scoreText: '0%',
                  disposition: 'Cleared',
                  rationale: `No hits returned at ${threshold}% match threshold.`,
                  isPlaceholder: true,
                },
              ]
            : visibleHits.map((h, i) => ({
                hitNumber: i + 1,
                profileName: h.record.name,
                aliasNote: h.isAlias ? `AKA: ${h.matchedName}` : undefined,
                category: `Sanctions (${h.record.type})`,
                sourceLabel: sourceLabels[h.record.source],
                recordId: h.record.id,
                scoreText: `${h.score}%`,
                disposition: 'Pending Review',
                rationale: defaultHitRationale(h),
              }));

        const conclusionAccepted = hits.length === 0;
        await exportWorkingPaperDocx({
          appVersion: APP_VERSION,
          wpRef: subject.wpRef.trim() || 'WP-AML-01',
          engagementName: engagement.trim() || subject.name,
          auditPeriod: auditPeriod.trim(),
          preparerDisplay: `${preparerName.trim()} / ${dateStr}`,
          reviewerDisplay: 'Pending Review',
          clientName: subject.name,
          aliasesDisplay: subject.aliases.trim() || 'None',
          idRegNoDisplay: subject.idNumber.trim() || 'Not Provided',
          dobDisplay: subject.dob.trim() || 'Not Provided',
          nationalityDisplay: subject.country.trim() || 'Not Provided',
          roleDisplay: subject.role.trim() || 'Not Provided',
          databaseToolDisplay: `AML Sanctions Screener v${APP_VERSION} (${dataset.mode.toUpperCase()} — ${dataset.totalCount.toLocaleString()} records, Updated ${dataset.generatedAt.slice(0, 10)})`,
          timestampDisplay,
          thresholdDisplay: `${threshold}% Threshold (Entity Type: ${subject.entityType === 'entity' ? 'Entity / Organization' : 'Individual'})`,
          sourceExportRef: `Ref: ${subject.wpRef.trim() || 'WP-AML-01'}A (aml-screening-${slug}-${dateStr}.csv)`,
          lists: {
            unChecked: hasUn,
            ofacChecked: hasOfac,
            ofacLabel,
            ukChecked: hasUk,
            localRegChecked: false,
            pepChecked: false,
            lawEnfChecked: false,
            adverseMediaChecked: false,
            otherChecked: false,
            otherText: '',
          },
          kpis: {
            total: hits.length,
            falsePositives: 0,
            trueMatches: 0,
            escalationRequired: !conclusionAccepted,
          },
          hitRows,
          hiddenHitCount: Math.max(0, hits.length - visibleHits.length),
          escalatedToDisplay: conclusionAccepted ? 'N/A' : 'Pending Escalation',
          dateEscalatedDisplay: conclusionAccepted ? 'N/A' : 'Pending',
          eddNotesDisplay: conclusionAccepted
            ? 'N/A — No sanctions hits returned.'
            : 'Pending review / escalation for Enhanced Due Diligence.',
          conclusionAccepted,
        });
      }
    } finally {
      setExportingAll(false);
    }
  }

  return (
    <div className={activeWp ? 'printing-working-paper' : ''}>
      <section className="card no-print">
        <div className="cr-upload-header">
          <div>
            <strong>Upload Hong Kong CR Filing PDF (NAR1 / NNC1 / ND2A)</strong>
            <p className="modal-subtitle">
              Automatically extracts Company, Directors, and Company Secretary locally in your
              browser (supports scanned CR PDFs via local OCR — your PDF never leaves your device).
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Threshold: <strong>{threshold}%</strong>
            </span>
            <input
              type="range"
              min={55}
              max={100}
              value={threshold}
              onChange={(e) => onThresholdChange(Number(e.target.value))}
              style={{ width: 110, accentColor: 'var(--primary)' }}
            />
          </div>
        </div>

        <div
          className="cr-dropzone"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleFileSelected(e.dataTransfer.files?.[0]);
          }}
        >
          <input
            ref={fileInputRef}
            id="cr-pdf-upload"
            type="file"
            accept="application/pdf,.pdf"
            style={{ display: 'none' }}
            onChange={(e) => handleFileSelected(e.target.files?.[0])}
          />
          <button
            type="button"
            className="btn btn-primary"
            disabled={extracting}
            onClick={() => fileInputRef.current?.click()}
          >
            {extracting ? 'Extracting CR Filing…' : 'Choose CR Filing PDF'}
          </button>
          <span className="cr-drop-hint">or drag &amp; drop a CR Form NAR1 / NNC1 PDF here</span>
        </div>

        {progress && (
          <div className="cr-progress-box">
            <div className="cr-progress-text">{progress.message}</div>
            {progress.totalPages > 0 && (
              <div className="cr-progress-track">
                <div
                  className="cr-progress-fill"
                  style={{
                    width: `${Math.min(100, Math.round((progress.currentPage / progress.totalPages) * 100))}%`,
                  }}
                />
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="status-bar sample" style={{ marginTop: 12, marginBottom: 0 }}>
            {error}
          </div>
        )}

        {(filingMeta || subjects.length > 0) && (
          <div className="cr-extracted-section">
            <div className="cr-meta-grid">
              <div className="field">
                <label htmlFor="cr-engagement">Client / Engagement</label>
                <input
                  id="cr-engagement"
                  type="text"
                  value={engagement}
                  onChange={(e) => setEngagement(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="cr-audit-period">Audit Period (YYYY-MM-DD)</label>
                <input
                  id="cr-audit-period"
                  type="text"
                  placeholder="YYYY-MM-DD"
                  maxLength={10}
                  value={auditPeriod}
                  onChange={(e) => setAuditPeriod(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="cr-preparer">Prepared By (Your Name)</label>
                <input
                  id="cr-preparer"
                  type="text"
                  placeholder="For batch .docx export…"
                  value={preparerName}
                  onChange={(e) => {
                    setPreparerName(e.target.value);
                    if (exportError && e.target.value.trim()) setExportError(null);
                  }}
                />
              </div>
            </div>

            {filingMeta && (
              <div className="cr-meta-pills">
                <span className="badge">{filingMeta.formType}</span>
                {filingMeta.brn && <span className="badge">BRN: {filingMeta.brn}</span>}
                {filingMeta.filingRef && <span className="badge">Ref: {filingMeta.filingRef}</span>}
                <span className="badge">{filingMeta.pageCount} pages</span>
                {filingMeta.usedOcr && <span className="badge">Local OCR Applied</span>}
              </div>
            )}

            {filingMeta?.rawPageTexts && filingMeta.rawPageTexts.length > 0 && (
              <details className="cr-debug-details">
                <summary>View extracted PDF / OCR text ({filingMeta.pageCount} pages)</summary>
                <pre className="cr-debug-pre">
                  {filingMeta.rawPageTexts
                    .map((txt, idx) => `--- Page ${idx + 1} ---\n${txt || '(empty)'}`)
                    .join('\n\n')}
                </pre>
              </details>
            )}

            <div className="batch-table-wrap" style={{ marginTop: 12 }}>
              <table className="batch-table cr-table">
                <thead>
                  <tr>
                    <th style={{ width: '11%' }}>WP Ref</th>
                    <th style={{ width: '25%' }}>Subject Name</th>
                    <th style={{ width: '20%' }}>Role</th>
                    <th style={{ width: '12%' }}>Type</th>
                    <th style={{ width: '16%' }}>ID / Reg. No.</th>
                    <th style={{ width: '11%' }}>Jurisdiction</th>
                    <th style={{ width: '5%' }} />
                  </tr>
                </thead>
                <tbody>
                  {subjects.map((subj) => (
                    <tr key={subj.id}>
                      <td>
                        <input
                          type="text"
                          className="cr-cell-input"
                          aria-label={`WP Ref for ${subj.name || subj.id}`}
                          value={subj.wpRef}
                          onChange={(e) => updateSubject(subj.id, { wpRef: e.target.value })}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          className="cr-cell-input"
                          aria-label={`Name for ${subj.wpRef}`}
                          value={subj.name}
                          onChange={(e) => updateSubject(subj.id, { name: e.target.value })}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          className="cr-cell-input"
                          aria-label={`Role for ${subj.wpRef}`}
                          value={subj.role}
                          onChange={(e) => updateSubject(subj.id, { role: e.target.value })}
                        />
                      </td>
                      <td>
                        <select
                          className="cr-cell-input"
                          aria-label={`Type for ${subj.wpRef}`}
                          value={subj.entityType}
                          onChange={(e) =>
                            updateSubject(subj.id, { entityType: e.target.value as EntityType })
                          }
                        >
                          <option value="entity">Entity</option>
                          <option value="individual">Individual</option>
                        </select>
                      </td>
                      <td>
                        <input
                          type="text"
                          className="cr-cell-input"
                          aria-label={`ID for ${subj.wpRef}`}
                          value={subj.idNumber}
                          onChange={(e) => updateSubject(subj.id, { idNumber: e.target.value })}
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          className="cr-cell-input"
                          aria-label={`Jurisdiction for ${subj.wpRef}`}
                          value={subj.country}
                          onChange={(e) => updateSubject(subj.id, { country: e.target.value })}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="link-btn"
                          title="Remove subject"
                          onClick={() => removeSubject(subj.id)}
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 14 }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!index || subjects.length === 0}
                onClick={handleScreenAll}
              >
                Screen All Subjects ({subjects.length})
              </button>
              <button type="button" className="btn btn-secondary" onClick={addManualSubject}>
                + Add Subject
              </button>
              <button type="button" className="btn btn-secondary" onClick={handleResetCr}>
                Reset
              </button>
            </div>
          </div>
        )}
      </section>

      {screenedResults && dataset && (
        <section className="card no-print">
          <div className="results-header">
            <div className="results-summary">
              Screened {screenedResults.length} CR filing subject
              {screenedResults.length === 1 ? '' : 's'} at {threshold}% threshold
            </div>
            <div className="results-actions">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={exportingAll}
                onClick={handleDownloadAllWord}
              >
                {exportingAll
                  ? 'Downloading .docx…'
                  : `Download All Word Workpapers (${screenedResults.length})`}
              </button>
            </div>
          </div>

          {exportError && <div className="field-error" style={{ marginBottom: 10 }}>{exportError}</div>}

          <div className="batch-table-wrap">
            <table className="batch-table">
              <thead>
                <tr>
                  <th>WP Ref</th>
                  <th>Subject</th>
                  <th>Status</th>
                  <th>Top Match</th>
                  <th>Audit Working Paper</th>
                </tr>
              </thead>
              <tbody>
                {screenedResults.map((item) => {
                  const top = item.hits[0];
                  return (
                    <tr key={item.subject.id}>
                      <td>
                        <strong>{item.subject.wpRef}</strong>
                      </td>
                      <td>
                        <strong>{item.subject.name}</strong>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-light)' }}>
                          {item.subject.role}
                          {item.subject.idNumber ? ` • ${item.subject.idNumber}` : ''}
                        </div>
                      </td>
                      <td>
                        {item.hits.length > 0 ? (
                          <span className={`badge ${scoreClass(top.score)}`}>
                            {item.hits.length} Match{item.hits.length === 1 ? '' : 'es'} ({top.score}
                            %)
                          </span>
                        ) : (
                          <span className="badge badge-ok">Clear (0)</span>
                        )}
                      </td>
                      <td>
                        {top ? (
                          <>
                            {top.record.name}{' '}
                            <span className="badge">{sourceLabels[top.record.source]}</span>
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setActiveWp(item)}
                        >
                          Open {item.subject.wpRef}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {activeWp && dataset && (
        <AuditWorkingPaperModal
          clientName={activeWp.subject.name}
          aliases={activeWp.subject.aliases}
          idNumber={activeWp.subject.idNumber}
          threshold={threshold}
          entityType={activeWp.subject.entityType}
          selectedSources={selectedSources}
          yearOfBirth={activeWp.subject.dob}
          country={activeWp.subject.country}
          screenedAt={activeWp.screenedAt}
          hits={activeWp.hits}
          dataset={dataset}
          sourceLabels={sourceLabels}
          initialWpRef={activeWp.subject.wpRef}
          initialEngagement={engagement}
          initialAuditPeriod={auditPeriod}
          initialRole={activeWp.subject.role}
          onClose={() => setActiveWp(null)}
        />
      )}
    </div>
  );
}
