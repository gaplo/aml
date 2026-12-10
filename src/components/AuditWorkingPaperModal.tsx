import { useEffect, useMemo, useRef, useState } from 'react';
import { APP_VERSION } from '../changelog';
import type { SanctionsDataset, SanctionsSource, SearchHit } from '../types';

export type HitDisposition = 'Pending Review' | 'False Positive' | 'True Match';

interface AuditWorkingPaperModalProps {
  clientName: string;
  threshold: number;
  selectedSources: SanctionsSource[];
  yearOfBirth: string;
  country: string;
  screenedAt: string;
  hits: SearchHit[];
  dataset: SanctionsDataset;
  sourceLabels: Record<SanctionsSource, string>;
  onClose: () => void;
}

function formatIsoDateOnly(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toISOString().slice(0, 10);
}

function formatUtcTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function defaultRationale(hit: SearchHit): string {
  const parts: string[] = [hit.reason];
  if (hit.isAlias) parts.push(`Matched alias: "${hit.matchedName}"`);
  if (hit.record.programs && hit.record.programs.length > 0) {
    parts.push(`Programs: ${hit.record.programs.slice(0, 3).join(', ')}`);
  }
  if (hit.dobStatus === 'matched') parts.push('DOB corroborated');
  if (hit.dobStatus === 'conflict') parts.push('DOB differs from client');
  if (hit.countryStatus === 'matched') parts.push('Country corroborated');
  if (hit.countryStatus === 'conflict') parts.push('Country differs from client');
  return parts.join('; ');
}

export default function AuditWorkingPaperModal({
  clientName,
  threshold,
  selectedSources,
  yearOfBirth,
  country,
  screenedAt,
  hits,
  dataset,
  sourceLabels,
  onClose,
}: AuditWorkingPaperModalProps) {
  const dateStr = formatIsoDateOnly(screenedAt);
  const timestampStr = formatUtcTimestamp(screenedAt);

  const [wpRef, setWpRef] = useState('WP-AML-01');
  const [preparerName, setPreparerName] = useState('');
  const [preparerError, setPreparerError] = useState<string | null>(null);
  const [reviewerName, setReviewerName] = useState('');
  const [aliasesInput, setAliasesInput] = useState('');
  const [idRegNo, setIdRegNo] = useState('');
  const [roleRelation, setRoleRelation] = useState('');
  const [escalatedTo, setEscalatedTo] = useState('');
  const [dateEscalated, setDateEscalated] = useState('');
  const [eddNotes, setEddNotes] = useState('');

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

  const padRowCount = Math.max(0, 3 - hits.length);

  function handlePrint() {
    if (!preparerName.trim()) {
      setPreparerError('Please enter your name (Prepared By) before printing or saving PDF.');
      preparerInputRef.current?.focus();
      return;
    }
    setPreparerError(null);
    window.print();
  }

  const conclusionAccepted = !kpis.escalationRequired;
  const effectiveEddNotes =
    eddNotes.trim() ||
    (conclusionAccepted
      ? 'N/A — No true matches identified.'
      : '[Document source-of-wealth verification, senior management approval, or STR/SAR reference, or state "N/A — No true matches identified."]');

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
                Enter your name and optional engagement details, review hit dispositions, then print
                or save as a 2-page PDF.
              </p>
            </div>
            <div className="wp-controls-actions">
              <button type="button" className="btn btn-primary btn-sm" onClick={handlePrint}>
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
                onChange={(e) => {
                  setPreparerName(e.target.value);
                  if (preparerError && e.target.value.trim()) setPreparerError(null);
                }}
              />
              {preparerError && <div className="field-error">{preparerError}</div>}
            </div>

            <div className="wp-field">
              <label htmlFor="wp-ref">WP Ref</label>
              <input
                id="wp-ref"
                type="text"
                placeholder="WP-AML-01"
                value={wpRef}
                onChange={(e) => setWpRef(e.target.value)}
              />
            </div>

            <div className="wp-field">
              <label htmlFor="wp-reviewer">Reviewed By (Optional)</label>
              <input
                id="wp-reviewer"
                type="text"
                placeholder="Reviewer Name"
                value={reviewerName}
                onChange={(e) => setReviewerName(e.target.value)}
              />
            </div>

            <div className="wp-field">
              <label htmlFor="wp-id-no">ID / Registration No. (Optional)</label>
              <input
                id="wp-id-no"
                type="text"
                placeholder="Passport / ID / Reg. No."
                value={idRegNo}
                onChange={(e) => setIdRegNo(e.target.value)}
              />
            </div>

            <div className="wp-field">
              <label htmlFor="wp-role">Role / Relationship (Optional)</label>
              <input
                id="wp-role"
                type="text"
                placeholder="UBO / Director / Counterparty"
                value={roleRelation}
                onChange={(e) => setRoleRelation(e.target.value)}
              />
            </div>

            <div className="wp-field">
              <label htmlFor="wp-aliases">Aliases / Former Names (Optional)</label>
              <input
                id="wp-aliases"
                type="text"
                placeholder='AKA / FKA or "None"'
                value={aliasesInput}
                onChange={(e) => setAliasesInput(e.target.value)}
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
                <div className="wp-ref-box">WP Ref: {wpRef.trim() || '[WP-AML-01]'}</div>
              </div>

              {/* Engagement Metadata Table */}
              <table className="wp-table wp-kv-table">
                <tbody>
                  <tr>
                    <td className="wp-label">Client / Engagement</td>
                    <td className="wp-val">{clientName}</td>
                    <td className="wp-label">Audit Period / As-Of Date</td>
                    <td className="wp-val">{dateStr}</td>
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
                        <span className="wp-placeholder">[Reviewer Name / YYYY-MM-DD]</span>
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
                      {aliasesInput.trim() ? (
                        aliasesInput.trim()
                      ) : (
                        <span className="wp-placeholder">None</span>
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td className="wp-label">ID / Registration No.</td>
                    <td className="wp-val">
                      {idRegNo.trim() ? (
                        idRegNo.trim()
                      ) : (
                        <span className="wp-placeholder">[Passport / ID / Reg. No.]</span>
                      )}
                    </td>
                    <td className="wp-label">DOB / Incorporation Date</td>
                    <td className="wp-val">
                      {yearOfBirth.trim() ? (
                        yearOfBirth.trim()
                      ) : (
                        <span className="wp-placeholder">[YYYY-MM-DD]</span>
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td className="wp-label">Nationality / Jurisdiction</td>
                    <td className="wp-val">
                      {country.trim() ? (
                        country.trim()
                      ) : (
                        <span className="wp-placeholder">[Country / Territory]</span>
                      )}
                    </td>
                    <td className="wp-label">Role / Relationship</td>
                    <td className="wp-val">
                      {roleRelation.trim() ? (
                        roleRelation.trim()
                      ) : (
                        <span className="wp-placeholder">[UBO / Director / Counterparty]</span>
                      )}
                    </td>
                  </tr>
                  <tr>
                    <td className="wp-label">Screening Database / Tool</td>
                    <td className="wp-val">
                      AML Sanctions Screener v{APP_VERSION} ({dataset.mode.toUpperCase()} — Updated{' '}
                      {formatIsoDateOnly(dataset.generatedAt)})
                    </td>
                    <td className="wp-label">Search Date &amp; Timestamp</td>
                    <td className="wp-val">{timestampStr}</td>
                  </tr>
                  <tr>
                    <td className="wp-label">Fuzzy Match Threshold</td>
                    <td className="wp-val">{threshold}% Threshold</td>
                    <td className="wp-label">Source Export Reference</td>
                    <td className="wp-val">Ref: {wpRef.trim() || 'WP-AML-01'}A</td>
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
                      <span className="wp-check">☐</span> Politically Exposed Persons (PEP) &amp;
                      SOEs
                    </td>
                  </tr>
                  <tr>
                    <td>
                      <span className="wp-check">{hasOfac ? '☑' : '☐'}</span> {ofacLabel}
                    </td>
                    <td>
                      <span className="wp-check">☐</span> Law Enforcement &amp; Regulatory
                      Enforcement Lists
                    </td>
                  </tr>
                  <tr>
                    <td>
                      <span className="wp-check">{hasUk ? '☑' : '☐'}</span> EU / UK HMT Financial
                      Sanctions Lists{' '}
                      {hasUk && <span className="wp-placeholder">(UK Sanctions List / FCDO)</span>}
                    </td>
                    <td>
                      <span className="wp-check">☐</span> Adverse Media (Financial Crime, Fraud,
                      Corruption)
                    </td>
                  </tr>
                  <tr>
                    <td>
                      <span className="wp-check">☐</span> Local Regulatory / Gazetted Sanctions
                      Lists
                    </td>
                    <td>
                      <span className="wp-check">☐</span> Other:{' '}
                      <span className="wp-placeholder">[Specify]</span>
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
                      {hits.map((hit, idx) => {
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
                                  setDispositions((prev) => ({
                                    ...prev,
                                    [key]: e.target.value as HitDisposition,
                                  }))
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
                          <td>{hits.length + i + 1}</td>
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
                        placeholder="[MLRO / Compliance / Partner]"
                        value={escalatedTo}
                        onChange={(e) => setEscalatedTo(e.target.value)}
                      />
                      <span className="print-only-inline">
                        {escalatedTo.trim() || (
                          <span className="wp-placeholder">
                            {conclusionAccepted ? 'N/A' : '[MLRO / Compliance / Partner]'}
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
                        placeholder="[YYYY-MM-DD]"
                        value={dateEscalated}
                        onChange={(e) => setDateEscalated(e.target.value)}
                      />
                      <span className="print-only-inline">
                        {dateEscalated.trim() || (
                          <span className="wp-placeholder">
                            {conclusionAccepted ? 'N/A' : '[YYYY-MM-DD]'}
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
                        placeholder={
                          conclusionAccepted
                            ? 'N/A — No true matches identified.'
                            : 'Document source-of-wealth verification, senior management approval, or STR/SAR reference…'
                        }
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
