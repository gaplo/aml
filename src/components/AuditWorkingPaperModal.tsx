import { useEffect, useMemo, useRef, useState } from 'react';
import { APP_VERSION } from '../changelog';
import type { EntityType, SanctionsDataset, SanctionsSource, SearchHit } from '../types';

export type HitDisposition = 'Pending Review' | 'False Positive' | 'True Match';

const PREPARER_SESSION_KEY = 'aml_wp_preparer_name_v1';
const WP_DEFAULT_HIT_LIMIT = 50;

interface AuditWorkingPaperModalProps {
  clientName: string;
  aliases: string;
  idNumber: string;
  threshold: number;
  entityType: EntityType | 'all';
  selectedSources: SanctionsSource[];
  yearOfBirth: string;
  country: string;
  screenedAt: string;
  hits: SearchHit[];
  dataset: SanctionsDataset;
  sourceLabels: Record<SanctionsSource, string>;
  initialWpRef?: string;
  initialEngagement?: string;
  initialAuditPeriod?: string;
  initialRole?: string;
  onClose: () => void;
}

const ENTITY_TYPE_LABELS: Record<EntityType | 'all', string> = {
  all: 'All Types',
  individual: 'Individual',
  entity: 'Entity / Organization',
  vessel: 'Vessel',
  aircraft: 'Aircraft',
  unknown: 'Unknown',
};

function formatIsoDateOnly(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toISOString().slice(0, 10);
}

export function isValidIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

function formatUtcTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function buildCsvFilename(clientName: string, dateStr: string): string {
  const slug =
    clientName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32) || 'client';
  return `aml-screening-${slug}-${dateStr}.csv`;
}

function readSessionPreparer(): string {
  try {
    return window.sessionStorage?.getItem(PREPARER_SESSION_KEY) ?? '';
  } catch {
    return '';
  }
}

function writeSessionPreparer(name: string): void {
  try {
    window.sessionStorage?.setItem(PREPARER_SESSION_KEY, name);
  } catch {
    // Ignore storage restrictions
  }
}

function defaultRationale(hit: SearchHit): string {
  const parts: string[] = [hit.reason];
  if (hit.isAlias) parts.push(`Matched profile alias: "${hit.matchedName}"`);
  if (hit.matchedQuery) parts.push(`Matched client alias: "${hit.matchedQuery}"`);
  if (hit.record.programs && hit.record.programs.length > 0) {
    parts.push(`Programs: ${hit.record.programs.slice(0, 3).join(', ')}`);
  }
  if (hit.idStatus === 'matched') parts.push('ID/Registration No. corroborated');
  if (hit.dobStatus === 'matched') parts.push('DOB corroborated');
  if (hit.dobStatus === 'conflict') parts.push('DOB differs from client');
  if (hit.countryStatus === 'matched') parts.push('Country corroborated');
  if (hit.countryStatus === 'conflict') parts.push('Country differs from client');
  return parts.join('; ');
}

export default function AuditWorkingPaperModal({
  clientName,
  aliases,
  idNumber,
  threshold,
  entityType,
  selectedSources,
  yearOfBirth,
  country,
  screenedAt,
  hits,
  dataset,
  sourceLabels,
  initialWpRef,
  initialEngagement,
  initialAuditPeriod,
  initialRole,
  onClose,
}: AuditWorkingPaperModalProps) {
  const dateStr = formatIsoDateOnly(screenedAt);
  const timestampStr = formatUtcTimestamp(screenedAt);
  const defaultCsvRef = buildCsvFilename(clientName, dateStr);

  const [wpRef, setWpRef] = useState(initialWpRef || 'WP-AML-01');
  const [engagementName, setEngagementName] = useState(initialEngagement || clientName);
  const [auditPeriod, setAuditPeriod] = useState(
    initialAuditPeriod && isValidIsoDate(initialAuditPeriod) ? initialAuditPeriod : dateStr
  );
  const [auditPeriodError, setAuditPeriodError] = useState<string | null>(null);
  const [preparerName, setPreparerName] = useState(() => readSessionPreparer());
  const [preparerError, setPreparerError] = useState<string | null>(null);
  const [reviewerName, setReviewerName] = useState('');
  const [roleRelation, setRoleRelation] = useState(initialRole || '');

  // Read-only subject screening criteria locked to the executed search
  const lockedAliases = aliases.trim();
  const lockedIdRegNo = idNumber.trim();
  const lockedDob = yearOfBirth.trim();
  const lockedCountry = country.trim();
  const sourceExportRef = `Ref: ${wpRef.trim() || 'WP-AML-01'}A (${defaultCsvRef})`;

  // Supplementary risk category checkboxes (editable by auditor)
  const [checkedLocalReg, setCheckedLocalReg] = useState(false);
  const [checkedPep, setCheckedPep] = useState(false);
  const [checkedLawEnf, setCheckedLawEnf] = useState(false);
  const [checkedAdverseMedia, setCheckedAdverseMedia] = useState(false);
  const [checkedOther, setCheckedOther] = useState(false);
  const [otherSpecify, setOtherSpecify] = useState('');

  // Section 4 Escalation & EDD
  const [escalatedTo, setEscalatedTo] = useState('');
  const [dateEscalated, setDateEscalated] = useState('');
  const [eddNotes, setEddNotes] = useState('');
  const [includeAllHits, setIncludeAllHits] = useState(false);
  const [exportingWord, setExportingWord] = useState(false);

  const [dispositions, setDispositions] = useState<Record<string, HitDisposition>>(() => {
    const init: Record<string, HitDisposition> = {};
    for (const h of hits) {
      init[`${h.record.source}-${h.record.id}`] = 'Pending Review';
    }
    return init;
  });

  const [rationales, setRationales] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const h of hits) {
      init[`${h.record.source}-${h.record.id}`] = defaultRationale(h);
    }
    return init;
  });

  const preparerInputRef = useRef<HTMLInputElement | null>(null);
  const auditPeriodInputRef = useRef<HTMLInputElement | null>(null);
  const auditPeriodPickerRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    preparerInputRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const kpis = useMemo(() => {
    const total = hits.length;
    let falsePositives = 0;
    let trueMatches = 0;
    let pending = 0;

    for (const h of hits) {
      const key = `${h.record.source}-${h.record.id}`;
      const d = dispositions[key] ?? 'Pending Review';
      if (d === 'False Positive') falsePositives++;
      else if (d === 'True Match') trueMatches++;
      else pending++;
    }

    const escalationRequired = trueMatches > 0 || pending > 0;
    return { total, falsePositives, trueMatches, pending, escalationRequired };
  }, [hits, dispositions]);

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

  const visibleHits = useMemo(() => {
    if (includeAllHits || hits.length <= WP_DEFAULT_HIT_LIMIT) return hits;
    return hits.slice(0, WP_DEFAULT_HIT_LIMIT);
  }, [hits, includeAllHits]);

  const hiddenHitCount = hits.length - visibleHits.length;
  const padRowCount = Math.max(0, 3 - visibleHits.length);
  const conclusionAccepted = !kpis.escalationRequired;

  const autoEddFallback =
    hits.length === 0
      ? 'N/A — No sanctions hits returned.'
      : conclusionAccepted
        ? 'N/A — All returned hits cleared as false positives.'
        : 'Pending review / escalation for Enhanced Due Diligence.';

  const effectiveEddNotes = eddNotes.trim() || autoEddFallback;

  function handleWpRefChange(nextRef: string) {
    setWpRef(nextRef);
  }

  function handlePreparerChange(val: string) {
    setPreparerName(val);
    writeSessionPreparer(val);
    if (preparerError && val.trim()) setPreparerError(null);
  }

  function handleDispositionChange(key: string, next: HitDisposition) {
    setDispositions((prev) => ({ ...prev, [key]: next }));
    if (next === 'True Match' && !dateEscalated.trim()) {
      setDateEscalated(dateStr);
    }
  }

  function handleMarkAllFalsePositive() {
    const next: Record<string, HitDisposition> = {};
    for (const h of hits) {
      next[`${h.record.source}-${h.record.id}`] = 'False Positive';
    }
    setDispositions(next);
  }

  function handleAuditPeriodChange(val: string) {
    setAuditPeriod(val);
    if (!val.trim() || !isValidIsoDate(val)) {
      setAuditPeriodError('Please enter a valid date in YYYY-MM-DD format.');
    } else {
      setAuditPeriodError(null);
    }
  }

  function handleOpenDatePicker() {
    const picker = auditPeriodPickerRef.current;
    if (!picker) return;
    if (typeof picker.showPicker === 'function') {
      try {
        picker.showPicker();
        return;
      } catch {
        // Fallback to focus/click below
      }
    }
    picker.focus();
    picker.click();
  }

  function validateBeforeExport(): boolean {
    let valid = true;
    if (!preparerName.trim()) {
      setPreparerError('Please enter your name (Prepared By) before exporting or printing.');
      preparerInputRef.current?.focus();
      valid = false;
    } else {
      setPreparerError(null);
    }

    if (!isValidIsoDate(auditPeriod)) {
      setAuditPeriodError('Please enter a valid date in YYYY-MM-DD format.');
      if (valid) auditPeriodInputRef.current?.focus();
      valid = false;
    } else {
      setAuditPeriodError(null);
    }

    return valid;
  }

  function handlePrint() {
    if (!validateBeforeExport()) return;
    window.print();
  }

  async function handleSaveWord() {
    if (!validateBeforeExport()) return;
    setExportingWord(true);
    try {
      const { exportWorkingPaperDocx } = await import('../lib/exportWorkingPaperDocx');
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
          : visibleHits.map((hit, idx) => {
              const key = `${hit.record.source}-${hit.record.id}`;
              return {
                hitNumber: idx + 1,
                profileName: hit.record.name,
                aliasNote: hit.isAlias ? `AKA: ${hit.matchedName}` : undefined,
                category: `Sanctions (${hit.record.type})`,
                sourceLabel: sourceLabels[hit.record.source],
                recordId: hit.record.id,
                scoreText: `${hit.score}%`,
                disposition: dispositions[key] ?? 'Pending Review',
                rationale: rationales[key] ?? '',
              };
            });

      await exportWorkingPaperDocx({
        appVersion: APP_VERSION,
        wpRef: wpRef.trim() || 'WP-AML-01',
        engagementName: engagementName.trim() || clientName,
        auditPeriod: auditPeriod.trim(),
        preparerDisplay: `${preparerName.trim()} / ${dateStr}`,
        reviewerDisplay: reviewerName.trim() ? `${reviewerName.trim()} / ${dateStr}` : 'Pending Review',
        clientName,
        aliasesDisplay: lockedAliases || 'None',
        idRegNoDisplay: lockedIdRegNo || 'Not Provided',
        dobDisplay: lockedDob || 'Not Provided',
        nationalityDisplay: lockedCountry || 'Not Provided',
        roleDisplay: roleRelation.trim() || 'Not Provided',
        databaseToolDisplay: `AML Sanctions Screener v${APP_VERSION} (${dataset.mode.toUpperCase()} — ${dataset.totalCount.toLocaleString()} records, Updated ${formatIsoDateOnly(dataset.generatedAt)})`,
        timestampDisplay: timestampStr,
        thresholdDisplay: `${threshold}% Threshold (Entity Type: ${ENTITY_TYPE_LABELS[entityType]})`,
        sourceExportRef,
        lists: {
          unChecked: hasUn,
          ofacChecked: hasOfac,
          ofacLabel,
          ukChecked: hasUk,
          localRegChecked: checkedLocalReg,
          pepChecked: checkedPep,
          lawEnfChecked: checkedLawEnf,
          adverseMediaChecked: checkedAdverseMedia,
          otherChecked: checkedOther,
          otherText: otherSpecify.trim(),
        },
        kpis: {
          total: kpis.total,
          falsePositives: kpis.falsePositives,
          trueMatches: kpis.trueMatches,
          escalationRequired: kpis.escalationRequired,
        },
        hitRows,
        hiddenHitCount,
        escalatedToDisplay:
          escalatedTo.trim() || (conclusionAccepted ? 'N/A' : 'Pending Escalation'),
        dateEscalatedDisplay:
          dateEscalated.trim() || (conclusionAccepted ? 'N/A' : 'Pending'),
        eddNotesDisplay: effectiveEddNotes,
        conclusionAccepted,
      });
    } finally {
      setExportingWord(false);
    }
  }

  return (
    <div
      className="modal-backdrop wp-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wp-modal-title"
      onClick={onClose}
    >
      <div className="wp-modal-container" onClick={(e) => e.stopPropagation()}>
        {/* Interactive Top Controls (hidden in print) */}
        <div className="wp-controls no-print">
          <div className="wp-controls-header">
            <div>
              <h2 id="wp-modal-title">Audit Working Paper Report</h2>
              <p className="modal-subtitle">
                Enter your engagement &amp; reviewer details below. Subject search criteria are
                read-only to match the executed search.
              </p>
            </div>
            <div className="wp-controls-actions">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={exportingWord}
                onClick={handleSaveWord}
              >
                {exportingWord ? 'Generating .docx…' : 'Save Word (.docx)'}
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handlePrint}>
                Print / Save PDF
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
                Close
              </button>
            </div>
          </div>

          <div className="wp-controls-grid">
            <div className="wp-field">
              <label htmlFor="wp-preparer">
                Prepared By (Your Name) <span style={{ color: 'var(--danger)' }}>*</span>
              </label>
              <input
                ref={preparerInputRef}
                id="wp-preparer"
                type="text"
                placeholder="Enter your full name…"
                value={preparerName}
                onChange={(e) => handlePreparerChange(e.target.value)}
              />
              {preparerError && <div className="field-error">{preparerError}</div>}
            </div>

            <div className="wp-field">
              <label htmlFor="wp-engagement">Client / Engagement</label>
              <input
                id="wp-engagement"
                type="text"
                placeholder="Client Legal Name / Engagement"
                value={engagementName}
                onChange={(e) => setEngagementName(e.target.value)}
              />
            </div>

            <div className="wp-field">
              <label htmlFor="wp-audit-period">
                Audit Period / As-Of Date <span style={{ color: 'var(--danger)' }}>*</span>
              </label>
              <div className="wp-date-input-wrap">
                <input
                  ref={auditPeriodInputRef}
                  id="wp-audit-period"
                  type="text"
                  inputMode="numeric"
                  placeholder="YYYY-MM-DD"
                  maxLength={10}
                  value={auditPeriod}
                  onChange={(e) => handleAuditPeriodChange(e.target.value)}
                />
                <div className="wp-date-picker-btn" title="Pick date from calendar">
                  <button
                    type="button"
                    className="wp-date-picker-icon"
                    aria-label="Open calendar date picker"
                    onClick={handleOpenDatePicker}
                    tabIndex={-1}
                  >
                    📅
                  </button>
                  <input
                    ref={auditPeriodPickerRef}
                    type="date"
                    className="wp-date-picker-native"
                    aria-label="Pick Audit Period date"
                    value={isValidIsoDate(auditPeriod) ? auditPeriod : ''}
                    onChange={(e) => {
                      if (e.target.value) handleAuditPeriodChange(e.target.value);
                    }}
                  />
                </div>
              </div>
              {auditPeriodError && <div className="field-error">{auditPeriodError}</div>}
            </div>

            <div className="wp-field">
              <label htmlFor="wp-ref">WP Ref</label>
              <input
                id="wp-ref"
                type="text"
                placeholder="WP-AML-01"
                value={wpRef}
                onChange={(e) => handleWpRefChange(e.target.value)}
              />
            </div>

            <div className="wp-field">
              <label htmlFor="wp-reviewer">Reviewed By</label>
              <input
                id="wp-reviewer"
                type="text"
                placeholder="Reviewer Name (optional)"
                value={reviewerName}
                onChange={(e) => setReviewerName(e.target.value)}
              />
            </div>

            <div className="wp-field">
              <label htmlFor="wp-role">Role / Relationship</label>
              <input
                id="wp-role"
                type="text"
                placeholder="UBO / Director / Counterparty"
                value={roleRelation}
                onChange={(e) => setRoleRelation(e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* Printable 2-Page Working Paper Document */}
        <div className="wp-sheets">
          {/* ==================== PAGE 1 ==================== */}
          <div className="wp-sheet">
            <div className="wp-sheet-body">
              {/* Document Header Block */}
              <div className="wp-doc-header">
                <div>
                  <div className="wp-eyebrow">AUDIT &amp; COMPLIANCE ASSURANCE WORKING PAPER</div>
                  <h1 className="wp-doc-title">AML, Sanctions &amp; Adverse Media Screening</h1>
                </div>
                <div className="wp-ref-box">WP Ref: {wpRef.trim() || 'WP-AML-01'}</div>
              </div>

              {/* Engagement Metadata Table */}
              <table className="wp-table wp-kv-table">
                <tbody>
                  <tr>
                    <td className="wp-label">Client / Engagement</td>
                    <td className="wp-val">{engagementName.trim() || clientName}</td>
                    <td className="wp-label">Audit Period / As-Of Date</td>
                    <td className="wp-val">
                      {auditPeriod.trim() || <span className="wp-placeholder">Not Provided</span>}
                    </td>
                  </tr>
                  <tr>
                    <td className="wp-label">Prepared By / Date</td>
                    <td className="wp-val">
                      {preparerName.trim() ? (
                        `${preparerName.trim()} / ${dateStr}`
                      ) : (
                        <span className="wp-placeholder">[Preparer Name / {dateStr}]</span>
                      )}
                    </td>
                    <td className="wp-label">Reviewed By / Date</td>
                    <td className="wp-val">
                      {reviewerName.trim() ? (
                        `${reviewerName.trim()} / ${dateStr}`
                      ) : (
                        <span className="wp-placeholder">Pending Review</span>
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* Section 1 */}
              <h2 className="wp-section-heading">1. OBJECTIVE &amp; SCOPE</h2>
              <p className="wp-scope-text">
                To document the Anti-Money Laundering (AML), Counter-Terrorist Financing (CTF),
                sanctions, Politically Exposed Persons (PEP), and adverse media screening performed
                on the subject entity or individual, and to record the audit evaluation,
                corroborating evidence, and final disposition of any returned alerts.
              </p>

              {/* Section 2 */}
              <h2 className="wp-section-heading">2. SUBJECT &amp; SCREENING PARAMETERS</h2>
              <table className="wp-table wp-kv-table">
                <tbody>
                  <tr>
                    <td className="wp-label">Full Legal / Registered Name</td>
                    <td className="wp-val">{clientName}</td>
                    <td className="wp-label">Aliases / Former Names</td>
                    <td className="wp-val">
                      {lockedAliases ? lockedAliases : <span className="wp-placeholder">None</span>}
                    </td>
                  </tr>
                  <tr>
                    <td className="wp-label">ID / Registration No.</td>
                    <td className="wp-val">
                      {lockedIdRegNo ? (
                        lockedIdRegNo
                      ) : (
                        <span className="wp-placeholder">Not Provided</span>
                      )}
                    </td>
                    <td className="wp-label">DOB / Incorporation Date</td>
                    <td className="wp-val">
                      {lockedDob ? (
                        lockedDob
                      ) : (
                        <span className="wp-placeholder">Not Provided</span>
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td className="wp-label">Nationality / Jurisdiction</td>
                    <td className="wp-val">
                      {lockedCountry ? (
                        lockedCountry
                      ) : (
                        <span className="wp-placeholder">Not Provided</span>
                      )}
                    </td>
                    <td className="wp-label">Role / Relationship</td>
                    <td className="wp-val">
                      {roleRelation.trim() ? (
                        roleRelation.trim()
                      ) : (
                        <span className="wp-placeholder">Not Provided</span>
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td className="wp-label">Screening Database / Tool</td>
                    <td className="wp-val">
                      AML Sanctions Screener v{APP_VERSION} ({dataset.mode.toUpperCase()} —{' '}
                      {dataset.totalCount.toLocaleString()} records, Updated{' '}
                      {formatIsoDateOnly(dataset.generatedAt)})
                    </td>
                    <td className="wp-label">Search Date &amp; Timestamp</td>
                    <td className="wp-val">{timestampStr}</td>
                  </tr>
                  <tr>
                    <td className="wp-label">Fuzzy Match Threshold</td>
                    <td className="wp-val">
                      {threshold}% Threshold (Entity Type: {ENTITY_TYPE_LABELS[entityType]})
                    </td>
                    <td className="wp-label">Source Export Reference</td>
                    <td className="wp-val">{sourceExportRef.trim() || 'N/A'}</td>
                  </tr>
                </tbody>
              </table>

              {/* Table 2B — Lists & Risk Categories Screened */}
              <table className="wp-table wp-lists-table">
                <thead>
                  <tr>
                    <th colSpan={2}>Lists &amp; Risk Categories Screened</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>
                      <span className="wp-check">{hasUn ? '☑' : '☐'}</span> UN Security Council
                      Consolidated Sanctions List
                    </td>
                    <td>
                      <label className="wp-check-toggle no-print">
                        <input
                          type="checkbox"
                          checked={checkedPep}
                          onChange={(e) => setCheckedPep(e.target.checked)}
                        />{' '}
                        Politically Exposed Persons (PEP) &amp; SOEs
                      </label>
                      <span className="print-only-inline">
                        <span className="wp-check">{checkedPep ? '☑' : '☐'}</span> Politically
                        Exposed Persons (PEP) &amp; SOEs
                      </span>
                    </td>
                  </tr>
                  <tr>
                    <td>
                      <span className="wp-check">{hasOfac ? '☑' : '☐'}</span> {ofacLabel}
                    </td>
                    <td>
                      <label className="wp-check-toggle no-print">
                        <input
                          type="checkbox"
                          checked={checkedLawEnf}
                          onChange={(e) => setCheckedLawEnf(e.target.checked)}
                        />{' '}
                        Law Enforcement &amp; Regulatory Enforcement Lists
                      </label>
                      <span className="print-only-inline">
                        <span className="wp-check">{checkedLawEnf ? '☑' : '☐'}</span> Law
                        Enforcement &amp; Regulatory Enforcement Lists
                      </span>
                    </td>
                  </tr>
                  <tr>
                    <td>
                      <span className="wp-check">{hasUk ? '☑' : '☐'}</span> EU / UK HMT Financial
                      Sanctions Lists{' '}
                      {hasUk && (
                        <span className="wp-placeholder">(UK FCDO only — EU not included)</span>
                      )}
                    </td>
                    <td>
                      <label className="wp-check-toggle no-print">
                        <input
                          type="checkbox"
                          checked={checkedAdverseMedia}
                          onChange={(e) => setCheckedAdverseMedia(e.target.checked)}
                        />{' '}
                        Adverse Media (Financial Crime, Fraud, Corruption)
                      </label>
                      <span className="print-only-inline">
                        <span className="wp-check">{checkedAdverseMedia ? '☑' : '☐'}</span> Adverse
                        Media (Financial Crime, Fraud, Corruption)
                      </span>
                    </td>
                  </tr>
                  <tr>
                    <td>
                      <label className="wp-check-toggle no-print">
                        <input
                          type="checkbox"
                          checked={checkedLocalReg}
                          onChange={(e) => setCheckedLocalReg(e.target.checked)}
                        />{' '}
                        Local Regulatory / Gazetted Sanctions Lists
                      </label>
                      <span className="print-only-inline">
                        <span className="wp-check">{checkedLocalReg ? '☑' : '☐'}</span> Local
                        Regulatory / Gazetted Sanctions Lists
                      </span>
                    </td>
                    <td>
                      <span className="wp-other-row no-print">
                        <label className="wp-check-toggle">
                          <input
                            type="checkbox"
                            checked={checkedOther}
                            onChange={(e) => setCheckedOther(e.target.checked)}
                          />{' '}
                          Other:
                        </label>
                        <input
                          type="text"
                          className="wp-other-input"
                          aria-label="Other list screened"
                          placeholder="Specify…"
                          value={otherSpecify}
                          onChange={(e) => {
                            setOtherSpecify(e.target.value);
                            if (e.target.value.trim() && !checkedOther) setCheckedOther(true);
                          }}
                        />
                      </span>
                      <span className="print-only-inline">
                        <span className="wp-check">{checkedOther ? '☑' : '☐'}</span> Other:{' '}
                        {otherSpecify.trim() ? (
                          otherSpecify.trim()
                        ) : (
                          <span className="wp-placeholder">None</span>
                        )}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* Section 3 (Part 1 — KPI Summary) */}
              <h2 className="wp-section-heading">3. SCREENING SUMMARY &amp; ALERT DISPOSITION LOG</h2>
              <table className="wp-table wp-kpi-table">
                <thead>
                  <tr>
                    <th>Total Raw Hits Returned</th>
                    <th>False Positives Cleared</th>
                    <th>True Matches Confirmed</th>
                    <th>Escalation Required</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{kpis.total}</td>
                    <td>{kpis.falsePositives}</td>
                    <td>{kpis.trueMatches}</td>
                    <td>{kpis.escalationRequired ? 'Yes' : 'No'}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="wp-footer">
              <span>Confidential — Audit Working Paper (AML / Sanctions Screening)</span>
              <span>Page 1 of 2</span>
            </div>
          </div>

          {/* ==================== PAGE 2 ==================== */}
          <div className="wp-sheet wp-page-break">
            <div className="wp-sheet-body">
              {hits.length > 0 && (
                <div className="wp-alert-toolbar no-print">
                  <span className="wp-placeholder">
                    Review dispositions below ({kpis.pending} pending, {kpis.falsePositives} false
                    positive, {kpis.trueMatches} true match):
                  </span>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {hits.length > WP_DEFAULT_HIT_LIMIT && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => setIncludeAllHits((v) => !v)}
                      >
                        {includeAllHits
                          ? `Limit to Top ${WP_DEFAULT_HIT_LIMIT}`
                          : `Show All ${hits.length} Hits`}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={handleMarkAllFalsePositive}
                    >
                      Mark All False Positive
                    </button>
                  </div>
                </div>
              )}

              {hiddenHitCount > 0 && (
                <p className="wp-scope-text" style={{ fontStyle: 'italic', color: '#4b5563' }}>
                  Showing top {visibleHits.length} highest-scoring hits of{' '}
                  {hits.length.toLocaleString()} total raw hits returned. Refer to{' '}
                  <strong>{sourceExportRef.trim() || 'attached CSV export'}</strong> for the
                  complete list.
                </p>
              )}

              {/* Table 3B — Alert Disposition Log */}
              <table className="wp-table wp-alert-table">
                <thead>
                  <tr>
                    <th style={{ width: '6%' }}>Hit #</th>
                    <th style={{ width: '19%' }}>Matched Profile Name</th>
                    <th style={{ width: '12%' }}>Category</th>
                    <th style={{ width: '15%' }}>Source List / Publication</th>
                    <th style={{ width: '7%' }}>Score</th>
                    <th style={{ width: '14%' }}>Disposition</th>
                    <th style={{ width: '27%' }}>Rationale &amp; Corroborating Evidence</th>
                  </tr>
                </thead>
                <tbody>
                  {hits.length === 0 ? (
                    <>
                      <tr>
                        <td>1</td>
                        <td className="wp-placeholder">None</td>
                        <td className="wp-placeholder">Sanctions</td>
                        <td className="wp-placeholder">
                          {selectedSources.map((s) => sourceLabels[s]).join(', ')}
                        </td>
                        <td className="wp-placeholder">0%</td>
                        <td className="wp-placeholder">Cleared</td>
                        <td className="wp-placeholder">
                          No hits returned at {threshold}% match threshold.
                        </td>
                      </tr>
                      <tr>
                        <td>2</td>
                        <td />
                        <td />
                        <td />
                        <td />
                        <td />
                        <td />
                      </tr>
                      <tr>
                        <td>3</td>
                        <td />
                        <td />
                        <td />
                        <td />
                        <td />
                        <td />
                      </tr>
                    </>
                  ) : (
                    <>
                      {visibleHits.map((hit, idx) => {
                        const key = `${hit.record.source}-${hit.record.id}`;
                        const disp = dispositions[key] ?? 'Pending Review';
                        const rat = rationales[key] ?? '';
                        return (
                          <tr key={key}>
                            <td>{idx + 1}</td>
                            <td>
                              <strong>{hit.record.name}</strong>
                              {hit.isAlias && (
                                <div className="wp-cell-sub">AKA: {hit.matchedName}</div>
                              )}
                            </td>
                            <td style={{ textTransform: 'capitalize' }}>
                              Sanctions ({hit.record.type})
                            </td>
                            <td>
                              {sourceLabels[hit.record.source]}
                              <div className="wp-cell-sub">{hit.record.id}</div>
                            </td>
                            <td>{hit.score}%</td>
                            <td>
                              <select
                                className="wp-inline-select no-print"
                                aria-label={`Disposition for hit ${idx + 1}`}
                                value={disp}
                                onChange={(e) =>
                                  handleDispositionChange(key, e.target.value as HitDisposition)
                                }
                              >
                                <option value="Pending Review">Pending Review</option>
                                <option value="False Positive">False Positive</option>
                                <option value="True Match">True Match</option>
                              </select>
                              <span className="print-only-inline">{disp}</span>
                            </td>
                            <td>
                              <textarea
                                className="wp-inline-textarea no-print"
                                aria-label={`Rationale for hit ${idx + 1}`}
                                rows={2}
                                value={rat}
                                onChange={(e) =>
                                  setRationales((prev) => ({
                                    ...prev,
                                    [key]: e.target.value,
                                  }))
                                }
                              />
                              <span className="print-only-inline">{rat}</span>
                            </td>
                          </tr>
                        );
                      })}
                      {Array.from({ length: padRowCount }).map((_, i) => (
                        <tr key={`pad-${i}`}>
                          <td>{visibleHits.length + i + 1}</td>
                          <td />
                          <td />
                          <td />
                          <td />
                          <td />
                          <td />
                        </tr>
                      ))}
                    </>
                  )}
                </tbody>
              </table>

              {/* Section 4 */}
              <h2 className="wp-section-heading">
                4. ESCALATION &amp; ENHANCED DUE DILIGENCE (IF APPLICABLE)
              </h2>
              <table className="wp-table wp-kv-table">
                <tbody>
                  <tr>
                    <td className="wp-label">Escalated To / Role</td>
                    <td className="wp-val">
                      <input
                        type="text"
                        className="wp-inline-input no-print"
                        aria-label="Escalated To / Role"
                        placeholder={conclusionAccepted ? 'N/A' : 'MLRO / Compliance / Partner'}
                        value={escalatedTo}
                        onChange={(e) => setEscalatedTo(e.target.value)}
                      />
                      <span className="print-only-inline">
                        {escalatedTo.trim() || (
                          <span className="wp-placeholder">
                            {conclusionAccepted ? 'N/A' : 'Pending Escalation'}
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="wp-label">Date Escalated</td>
                    <td className="wp-val">
                      <input
                        type="text"
                        className="wp-inline-input no-print"
                        aria-label="Date Escalated"
                        placeholder={conclusionAccepted ? 'N/A' : 'YYYY-MM-DD'}
                        value={dateEscalated}
                        onChange={(e) => setDateEscalated(e.target.value)}
                      />
                      <span className="print-only-inline">
                        {dateEscalated.trim() || (
                          <span className="wp-placeholder">
                            {conclusionAccepted ? 'N/A' : 'Pending'}
                          </span>
                        )}
                      </span>
                    </td>
                  </tr>
                  <tr>
                    <td className="wp-label">EDD &amp; Disposition Notes</td>
                    <td className="wp-val" colSpan={3}>
                      <textarea
                        className="wp-inline-textarea no-print"
                        aria-label="EDD & Disposition Notes"
                        rows={2}
                        placeholder={autoEddFallback}
                        value={eddNotes}
                        onChange={(e) => setEddNotes(e.target.value)}
                      />
                      <span className="print-only-inline">{effectiveEddNotes}</span>
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* Section 5 */}
              <h2 className="wp-section-heading">5. AUDIT CONCLUSION</h2>
              <div className="wp-conclusion-box">
                Based on the screening procedures performed and supporting identification records
                inspected,{' '}
                {conclusionAccepted ? (
                  <em>
                    no confirmed sanctions matches or unresolved AML/CTF red flags were identified
                  </em>
                ) : (
                  <em>
                    potential sanctions hits require further review and/or escalation for Enhanced
                    Due Diligence
                  </em>
                )}
                . Overall screening result:{' '}
                <strong>{conclusionAccepted ? 'Acceptable' : 'Requires Further Action'}</strong>.
              </div>

              <p className="wp-disclaimer-note">
                <strong>Tool Disclaimer:</strong> Generated by AML Sanctions Screener v
                {APP_VERSION} (&ldquo;as is&rdquo;). Authors and operators are not responsible for
                the accuracy, completeness, or timeliness of underlying lists or results; all hits
                and clearances must be independently verified against official publications.
              </p>
            </div>

            <div className="wp-footer">
              <span>Confidential — Audit Working Paper (AML / Sanctions Screening)</span>
              <span>Page 2 of 2</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
