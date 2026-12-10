import { useEffect, useMemo, useState } from 'react';
import { APP_VERSION, CHANGELOG } from './changelog';
import AuditWorkingPaperModal from './components/AuditWorkingPaperModal';
import CrFilingPanel from './components/CrFilingPanel';
import { exportBatchCsv, exportSingleSearchCsv } from './lib/exportReport';
import { SanctionsIndex } from './lib/matcher';
import type {
  BatchRowResult,
  EntityType,
  SanctionsDataset,
  SanctionsSource,
  SearchHit,
} from './types';

const ALL_SOURCES: SanctionsSource[] = ['OFAC', 'OFAC-NON-SDN', 'UN', 'UK'];
const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;

const SOURCE_LABELS: Record<SanctionsSource, string> = {
  OFAC: 'OFAC SDN',
  'OFAC-NON-SDN': 'OFAC Non-SDN',
  UN: 'UN',
  UK: 'UK',
};

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  });
}

function scoreClass(score: number): string {
  if (score >= 90) return 'badge-score-high';
  if (score >= 80) return 'badge-score-medium';
  return 'badge-score-low';
}

function cardRiskClass(score: number): string {
  if (score >= 90) return 'risk-high';
  if (score >= 80) return 'risk-medium';
  return '';
}

export default function App() {
  const [dataset, setDataset] = useState<SanctionsDataset | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mode, setMode] = useState<'single' | 'batch' | 'cr'>('single');

  // Search controls
  const [nameInput, setNameInput] = useState('');
  const [submittedName, setSubmittedName] = useState('');
  const [aliasesInput, setAliasesInput] = useState('');
  const [idNumber, setIdNumber] = useState('');
  const [threshold, setThreshold] = useState(75);
  const [entityType, setEntityType] = useState<EntityType | 'all'>('all');
  const [selectedSources, setSelectedSources] = useState<SanctionsSource[]>(ALL_SOURCES);
  const [yearOfBirth, setYearOfBirth] = useState('');
  const [country, setCountry] = useState('');
  const [screenedAt, setScreenedAt] = useState<string | null>(null);
  const [searchDurationMs, setSearchDurationMs] = useState<number | null>(null);

  // Batch screening
  const [batchText, setBatchText] = useState('');
  const [batchResults, setBatchResults] = useState<BatchRowResult[] | null>(null);
  const [showChangelog, setShowChangelog] = useState(false);
  const [showWorkingPaper, setShowWorkingPaper] = useState(false);

  useEffect(() => {
    if (!showChangelog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowChangelog(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showChangelog]);

  useEffect(() => {
    let cancelled = false;
    const liveUrl = `${import.meta.env.BASE_URL}data/sanctions.json`;
    const sampleUrl = `${import.meta.env.BASE_URL}data/sanctions.sample.json`;

    async function loadDataset() {
      let res = await fetch(liveUrl, { cache: 'no-store' });
      if (!res.ok) {
        res = await fetch(sampleUrl, { cache: 'no-store' });
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} loading sanctions index`);
      }
      const data = (await res.json()) as SanctionsDataset;
      if (!cancelled) setDataset(data);
    }

    loadDataset().catch((err) => {
      if (!cancelled) {
        setLoadError(err instanceof Error ? err.message : 'Failed to load sanctions list');
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const index = useMemo(() => {
    if (!dataset) return null;
    return new SanctionsIndex(dataset.records);
  }, [dataset]);

  const [singleHits, setSingleHits] = useState<SearchHit[] | null>(null);
  const [pageSize, setPageSize] = useState<number>(25);
  const [currentPage, setCurrentPage] = useState<number>(1);

  function toggleSource(src: SanctionsSource) {
    setSelectedSources((prev) => {
      if (prev.includes(src)) {
        return prev.length > 1 ? prev.filter((s) => s !== src) : prev;
      }
      return [...prev, src];
    });
  }

  function parseAliases(raw: string): string[] {
    return raw
      .split(/[,;\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  function runSingleSearch(overrideName?: string) {
    if (!index) return;
    const queryText = (overrideName ?? nameInput).trim();
    const parsedAliases = overrideName !== undefined ? [] : parseAliases(aliasesInput);
    if (!queryText && parsedAliases.length === 0) {
      setSingleHits(null);
      setSubmittedName('');
      return;
    }

    const t0 = performance.now();
    const hits = index.search({
      name: queryText,
      aliases: parsedAliases,
      idNumber: idNumber.trim() || undefined,
      threshold,
      entityType,
      sources: selectedSources,
      yearOfBirth,
      country,
    });
    setSearchDurationMs(Math.max(1, Math.round(performance.now() - t0)));
    setSubmittedName(queryText || parsedAliases[0]);
    setSingleHits(hits);
    setCurrentPage(1);
    setScreenedAt(new Date().toISOString());
  }

  function handleSingleSubmit(e: React.FormEvent) {
    e.preventDefault();
    runSingleSearch();
  }

  function handleSingleReset() {
    setNameInput('');
    setSubmittedName('');
    setAliasesInput('');
    setIdNumber('');
    setYearOfBirth('');
    setCountry('');
    setSingleHits(null);
    setCurrentPage(1);
    setScreenedAt(null);
    setSearchDurationMs(null);
  }

  function handleBatchReset() {
    setBatchText('');
    setBatchResults(null);
    setScreenedAt(null);
  }

  function runBatchSearch() {
    if (!index) return;
    const lines = batchText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const results: BatchRowResult[] = lines.map((line) => {
      // Optional CSV-like format per line: "Client Name, 1975, Country"
      const parts = line.split(',').map((p) => p.trim());
      const inputName = parts[0] || line;
      const yob = parts[1] && /^\d{4}$/.test(parts[1]) ? parts[1] : undefined;
      const ctry = parts[2] || (parts[1] && !yob ? parts[1] : undefined);

      const hits = index.search({
        name: inputName,
        threshold,
        entityType,
        sources: selectedSources,
        yearOfBirth: yob,
        country: ctry,
      });

      return {
        inputName,
        yearOfBirth: yob,
        country: ctry,
        hits,
        topScore: hits[0]?.score ?? 0,
        status: hits.length > 0 ? 'match' : 'clear',
      };
    });

    setBatchResults(results);
    setScreenedAt(new Date().toISOString());
  }

  function inspectBatchRow(row: BatchRowResult) {
    setMode('single');
    setNameInput(row.inputName);
    setYearOfBirth(row.yearOfBirth || '');
    setCountry(row.country || '');
    setSubmittedName(row.inputName);
    setSingleHits(row.hits);
    setCurrentPage(1);
    setScreenedAt(new Date().toISOString());
  }

  const totalPages = singleHits ? Math.max(1, Math.ceil(singleHits.length / pageSize)) : 1;
  const safePage = Math.min(currentPage, totalPages);
  const pageStartIdx = (safePage - 1) * pageSize;
  const pagedSingleHits = singleHits ? singleHits.slice(pageStartIdx, pageStartIdx + pageSize) : [];

  return (
    <div className={`app-shell ${showWorkingPaper ? 'printing-working-paper' : ''}`}>
      <div className="main-content">
      <header className="header">
        <div className="title-group">
          <h1>
            AML Sanctions Screener <span className="title-badge">Preview</span>
            <span className="version-badge">v{APP_VERSION}</span>
          </h1>
          <p className="subtitle">
            Fuzzy &amp; phonetic name screening against US OFAC (SDN &amp; Non-SDN), UN Security
            Council, and UK Sanctions lists.
          </p>
        </div>
        <div className="header-actions no-print">
          <div className="privacy-pill" title="All screening runs locally in your browser">
            <span>🔒</span> Runs locally in browser
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setShowChangelog(true)}
          >
            Changelog (v{APP_VERSION})
          </button>
        </div>
      </header>

      {loadError && (
        <div className="status-bar sample">
          <strong>Error loading sanctions dataset:</strong> {loadError}
        </div>
      )}

      {!dataset && !loadError && (
        <div className="status-bar">Loading sanctions index into browser memory…</div>
      )}

      {dataset && (
        <div className={`status-bar ${dataset.mode === 'sample' ? 'sample' : ''}`}>
          <div>
            {dataset.mode === 'sample' ? (
              <>
                <strong>Sample Dataset Active ({dataset.totalCount} test records):</strong> Run{' '}
                <code>npm run update-data</code> or deploy via GitHub Actions to load live OFAC, UN,
                and UK lists.
              </>
            ) : (
              <>
                <strong>Live Official Lists Loaded:</strong>{' '}
                {dataset.totalCount.toLocaleString()} records • Updated{' '}
                {formatDate(dataset.generatedAt)}
              </>
            )}
          </div>
          <div className="status-sources">
            {dataset.sources.map((s) => (
              <span className="source-chip" key={s.source}>
                {s.label}: {s.status === 'error' ? 'Unavailable' : s.count.toLocaleString()}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Printable Audit Header */}
      {dataset && submittedName && screenedAt && (
        <div className="print-only">
          <strong>AML Sanctions Screening Record (v{APP_VERSION})</strong>
          <br />
          Client Screened: <strong>{submittedName}</strong> | Threshold: {threshold}% | Lists:{' '}
          {selectedSources.map((s) => SOURCE_LABELS[s]).join(', ')}
          {aliasesInput.trim() ? ` | Aliases: ${aliasesInput.trim()}` : ''}
          {idNumber.trim() ? ` | ID/Reg: ${idNumber.trim()}` : ''}
          {yearOfBirth ? ` | DOB: ${yearOfBirth}` : ''}
          {country ? ` | Country: ${country}` : ''}
          <br />
          Screened At (UTC): {screenedAt} | Dataset Mode: {dataset.mode.toUpperCase()} (Updated:{' '}
          {dataset.generatedAt})
        </div>
      )}

      <div className="tabs no-print">
        <button
          type="button"
          className={`tab-btn ${mode === 'single' ? 'active' : ''}`}
          onClick={() => setMode('single')}
        >
          Single Client Search
        </button>
        <button
          type="button"
          className={`tab-btn ${mode === 'batch' ? 'active' : ''}`}
          onClick={() => setMode('batch')}
        >
          Batch Screening
        </button>
        <button
          type="button"
          className={`tab-btn ${mode === 'cr' ? 'active' : ''}`}
          onClick={() => setMode('cr')}
        >
          CR Filing (PDF)
        </button>
      </div>

      {mode === 'cr' ? (
        <CrFilingPanel
          index={index}
          dataset={dataset}
          selectedSources={selectedSources}
          sourceLabels={SOURCE_LABELS}
          threshold={threshold}
          onThresholdChange={setThreshold}
        />
      ) : mode === 'single' ? (
        <section className="card no-print">
          <form onSubmit={handleSingleSubmit}>
            <div className="search-row">
              <input
                type="text"
                className="search-input"
                placeholder="Enter client or company name (e.g. Nicolas Maduro, Khalid Sheikh Muhammad, Sberbank)…"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                autoFocus
                aria-label="Client name"
              />
              <button type="submit" className="btn btn-primary" disabled={!index}>
                Screen Name
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleSingleReset}
                disabled={
                  !nameInput &&
                  !submittedName &&
                  !aliasesInput &&
                  !idNumber &&
                  !yearOfBirth &&
                  !country &&
                  singleHits === null
                }
              >
                Reset
              </button>
            </div>

            <div className="filters-section">
              <div className="filters-row filters-row-controls">
                <div className="field">
                  <label>Sanctions Lists</label>
                  <div className="source-toggles">
                    {ALL_SOURCES.map((src) => (
                      <button
                        type="button"
                        key={src}
                        className={`toggle-pill ${selectedSources.includes(src) ? 'active' : ''}`}
                        onClick={() => toggleSource(src)}
                      >
                        {SOURCE_LABELS[src]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="threshold">
                    Match Threshold: <strong>{threshold}%</strong>
                  </label>
                  <div className="range-wrap">
                    <input
                      id="threshold"
                      type="range"
                      min={55}
                      max={100}
                      step={1}
                      value={threshold}
                      onChange={(e) => setThreshold(Number(e.target.value))}
                    />
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="entityType">Entity Type</label>
                  <select
                    id="entityType"
                    value={entityType}
                    onChange={(e) => setEntityType(e.target.value as EntityType | 'all')}
                  >
                    <option value="all">All Types</option>
                    <option value="individual">Individual</option>
                    <option value="entity">Entity / Organization</option>
                    <option value="vessel">Vessel</option>
                    <option value="aircraft">Aircraft</option>
                  </select>
                </div>
              </div>

              <div className="filters-divider">
                <span>Optional Subject Details (corroborates hits &amp; auto-fills WP-AML-01)</span>
              </div>

              <div className="filters-row filters-row-subject">
                <div className="field">
                  <label htmlFor="aliases">Aliases / Former Names</label>
                  <input
                    id="aliases"
                    type="text"
                    placeholder="AKA, former name…"
                    value={aliasesInput}
                    onChange={(e) => setAliasesInput(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label htmlFor="idNumber">ID / Registration No.</label>
                  <input
                    id="idNumber"
                    type="text"
                    placeholder="Passport, ID, Reg. No."
                    value={idNumber}
                    onChange={(e) => setIdNumber(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label htmlFor="yob">DOB / Incorporation Date</label>
                  <input
                    id="yob"
                    type="text"
                    placeholder="YYYY or YYYY-MM-DD"
                    maxLength={10}
                    value={yearOfBirth}
                    onChange={(e) => setYearOfBirth(e.target.value.replace(/[^0-9-]/g, ''))}
                  />
                </div>

                <div className="field">
                  <label htmlFor="country">Nationality / Jurisdiction</label>
                  <input
                    id="country"
                    type="text"
                    placeholder="e.g. Venezuela"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <div className="examples">
              <span>Try:</span>
              {[
                'Nicolas Maduro',
                'Khalid Sheikh Muhammad',
                'Hans Jurgen Muller',
                'Sberbank of Russia LLC',
                'Jane Doe',
              ].map((sample) => (
                <button
                  type="button"
                  key={sample}
                  className="example-chip"
                  onClick={() => {
                    setNameInput(sample);
                    runSingleSearch(sample);
                  }}
                >
                  {sample}
                </button>
              ))}
            </div>
          </form>
        </section>
      ) : (
        <section className="card no-print">
          <div className="batch-actions">
            <div>
              <strong>Paste one client name per line</strong>{' '}
              <span style={{ color: 'var(--text-light)', fontSize: '0.84rem' }}>
                (optional format: <code>Name, BirthYear, Country</code>)
              </span>
            </div>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                Threshold: <strong>{threshold}%</strong>
              </span>
              <input
                type="range"
                min={55}
                max={100}
                value={threshold}
                onChange={(e) => setThreshold(Number(e.target.value))}
                style={{ width: 110, accentColor: 'var(--primary)' }}
              />
            </div>
          </div>

          <textarea
            className="batch-textarea"
            placeholder={'Nicolas Maduro, 1962, Venezuela\nKhalid Sheikh Muhammad\nJane Doe\nSberbank of Russia'}
            value={batchText}
            onChange={(e) => setBatchText(e.target.value)}
          />

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={!index || !batchText.trim()}
              onClick={runBatchSearch}
            >
              Run Batch Screening
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() =>
                setBatchText(
                  'Nicolas Maduro, 1962, Venezuela\nKhalid Sheikh Muhammad\nSberbank of Russia LLC\nJane Doe'
                )
              }
            >
              Load Sample List
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleBatchReset}
              disabled={!batchText && batchResults === null}
            >
              Reset
            </button>
          </div>
        </section>
      )}

      {/* Single Results */}
      {mode === 'single' && singleHits !== null && dataset && (
        <section>
          <div className="results-header">
            <div className="results-summary">
              {singleHits.length === 0 ? (
                <>No matches for “{submittedName}”</>
              ) : (
                <>
                  {singleHits.length} potential match{singleHits.length === 1 ? '' : 'es'} for “
                  {submittedName}”
                </>
              )}
              {searchDurationMs !== null && (
                <span
                  className="no-print"
                  style={{ color: 'var(--text-light)', fontWeight: 400, fontSize: '0.82rem' }}
                >
                  {' '}
                  ({searchDurationMs} ms)
                </span>
              )}
            </div>

            <div className="results-actions no-print">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setShowWorkingPaper(true)}
              >
                Audit Working Paper
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() =>
                  exportSingleSearchCsv(
                    {
                      name: submittedName,
                      aliases: parseAliases(aliasesInput),
                      idNumber: idNumber.trim() || undefined,
                      threshold,
                      entityType,
                      sources: selectedSources,
                      yearOfBirth,
                      country,
                    },
                    singleHits,
                    dataset
                  )
                }
              >
                Export CSV
              </button>
            </div>
          </div>

          {singleHits.length === 0 ? (
            <div className="clear-banner">
              <h3>No Sanctions Matches Found</h3>
              <p>
                “{submittedName}” did not match any record in{' '}
                {selectedSources.map((s) => SOURCE_LABELS[s]).join(', ')} at the {threshold}%
                threshold. Consider lowering the threshold to 65–70% if you expect heavy spelling
                variations.
              </p>
            </div>
          ) : (
            <>
              {singleHits.length > 100 && (
                <div className="status-bar sample no-print">
                  <div>
                    <strong>Large result set ({singleHits.length.toLocaleString()} matches):</strong>{' '}
                    Consider raising Match Threshold to 80–85% or adding DOB / Nationality to narrow
                    results.
                  </div>
                </div>
              )}

              <div className="pagination-bar no-print">
                <div className="pagination-info">
                  Showing <strong>{pageStartIdx + 1}</strong>–
                  <strong>{Math.min(pageStartIdx + pageSize, singleHits.length)}</strong> of{' '}
                  <strong>{singleHits.length.toLocaleString()}</strong>
                </div>

                <div className="pagination-controls">
                  <label htmlFor="page-size" className="pagination-label">
                    Per page:
                  </label>
                  <select
                    id="page-size"
                    className="pagination-select"
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setCurrentPage(1);
                    }}
                  >
                    {PAGE_SIZE_OPTIONS.map((size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  <span className="pagination-page">
                    Page {safePage} of {totalPages}
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={safePage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next
                  </button>
                </div>
              </div>

              <div className="hit-list">
                {pagedSingleHits.map((hit) => (
                <article
                  key={`${hit.record.source}-${hit.record.id}`}
                  className={`hit-card ${cardRiskClass(hit.score)}`}
                >
                  <div className="hit-top">
                    <div>
                      <h3 className="hit-name">{hit.record.name}</h3>
                      {hit.isAlias && (
                        <div className="hit-alias-note">
                          Matched via profile alias: <strong>{hit.matchedName}</strong>
                        </div>
                      )}
                      {hit.matchedQuery && (
                        <div className="hit-alias-note">
                          Matched client alias: <strong>{hit.matchedQuery}</strong>
                        </div>
                      )}
                    </div>

                    <div className="badges">
                      <span className={`badge ${scoreClass(hit.score)}`}>{hit.score}% Match</span>
                      <span className="badge">{hit.reason}</span>
                      <span className="badge">{SOURCE_LABELS[hit.record.source]}</span>
                      <span className="badge" style={{ textTransform: 'capitalize' }}>
                        {hit.record.type}
                      </span>
                      <span className="badge">{hit.record.id}</span>
                      {hit.idStatus === 'matched' && (
                        <span className="badge badge-ok">ID Match</span>
                      )}
                      {hit.dobStatus === 'matched' && (
                        <span className="badge badge-ok">DOB Match</span>
                      )}
                      {hit.dobStatus === 'conflict' && (
                        <span className="badge badge-conflict">DOB Differs</span>
                      )}
                      {hit.countryStatus === 'matched' && (
                        <span className="badge badge-ok">Country Match</span>
                      )}
                      {hit.countryStatus === 'conflict' && (
                        <span className="badge badge-conflict">Country Differs</span>
                      )}
                    </div>
                  </div>

                  <div className="hit-meta">
                    {hit.record.programs && hit.record.programs.length > 0 && (
                      <div>
                        <span className="meta-label">Programs:</span>
                        {hit.record.programs.join(', ')}
                      </div>
                    )}
                    {hit.record.countries && hit.record.countries.length > 0 && (
                      <div>
                        <span className="meta-label">Countries:</span>
                        {hit.record.countries.slice(0, 6).join(', ')}
                      </div>
                    )}
                    {hit.record.dobs && hit.record.dobs.length > 0 && (
                      <div>
                        <span className="meta-label">DOB:</span>
                        {hit.record.dobs.slice(0, 4).join(', ')}
                      </div>
                    )}
                    {hit.record.aliases && hit.record.aliases.length > 0 && (
                      <div>
                        <span className="meta-label">Known Aliases:</span>
                        {hit.record.aliases.slice(0, 4).join(' • ')}
                        {hit.record.aliases.length > 4
                          ? ` (+${hit.record.aliases.length - 4} more)`
                          : ''}
                      </div>
                    )}
                  </div>

                  {hit.record.remarks && <p className="hit-remarks">{hit.record.remarks}</p>}
                </article>
              ))}
              </div>

              {totalPages > 1 && (
                <div className="pagination-bar pagination-bar-bottom no-print">
                  <div className="pagination-info">
                    Page {safePage} of {totalPages} ({singleHits.length.toLocaleString()} total
                    matches)
                  </div>
                  <div className="pagination-controls">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={safePage <= 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={safePage >= totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* Batch Results */}
      {mode === 'batch' && batchResults && dataset && (
        <section className="card">
          <div className="results-header">
            <div className="results-summary">
              Screened {batchResults.length} clients —{' '}
              <span style={{ color: 'var(--danger)' }}>
                {batchResults.filter((r) => r.status === 'match').length} with potential matches
              </span>
              ,{' '}
              <span style={{ color: 'var(--ok)' }}>
                {batchResults.filter((r) => r.status === 'clear').length} clear
              </span>
            </div>
            <div className="results-actions no-print">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => exportBatchCsv(batchResults, threshold, dataset)}
              >
                Export Batch CSV
              </button>
            </div>
          </div>

          <div className="batch-table-wrap">
            <table className="batch-table">
              <thead>
                <tr>
                  <th>Client Name</th>
                  <th>Status</th>
                  <th>Top Score</th>
                  <th>Top Match</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {batchResults.map((row, i) => (
                  <tr key={`${row.inputName}-${i}`}>
                    <td>
                      <strong>{row.inputName}</strong>
                      {(row.yearOfBirth || row.country) && (
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-light)' }}>
                          {[row.yearOfBirth, row.country].filter(Boolean).join(' • ')}
                        </div>
                      )}
                    </td>
                    <td>
                      {row.status === 'match' ? (
                        <span className={`badge ${scoreClass(row.topScore)}`}>
                          {row.hits.length} Match{row.hits.length === 1 ? '' : 'es'}
                        </span>
                      ) : (
                        <span className="badge badge-ok">Clear</span>
                      )}
                    </td>
                    <td>{row.topScore > 0 ? `${row.topScore}%` : '—'}</td>
                    <td>
                      {row.hits[0] ? (
                        <>
                          {row.hits[0].record.name}{' '}
                          <span className="badge">{SOURCE_LABELS[row.hits[0].record.source]}</span>
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => inspectBatchRow(row)}
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <footer className="footer">
        <div className="disclaimer-box" role="note" aria-label="Accuracy disclaimer">
          <strong>Disclaimer:</strong> This tool is provided &ldquo;as is&rdquo; for informational
          and initial screening assistance only. The authors and operators make no warranties and
          are <strong>not responsible or liable for the accuracy, completeness, or timeliness</strong>{' '}
          of the sanctions data or screening results (including false negatives or false positives).
          You are solely responsible for independently verifying all results against official
          government sanctions publications (OFAC, UN, UK FCDO) and consulting qualified compliance
          professionals before taking any decision or action.
        </div>

        <div className="footer-meta">
          <span>AML Sanctions Screener v{APP_VERSION}</span>
          <span aria-hidden="true">•</span>
          <button
            type="button"
            className="link-btn no-print"
            onClick={() => setShowChangelog(true)}
          >
            View Changelog
          </button>
        </div>
      </footer>
      </div>

      {showWorkingPaper && dataset && singleHits !== null && submittedName && screenedAt && (
        <AuditWorkingPaperModal
          clientName={submittedName}
          aliases={aliasesInput}
          idNumber={idNumber}
          threshold={threshold}
          entityType={entityType}
          selectedSources={selectedSources}
          yearOfBirth={yearOfBirth}
          country={country}
          screenedAt={screenedAt}
          hits={singleHits}
          dataset={dataset}
          sourceLabels={SOURCE_LABELS}
          onClose={() => setShowWorkingPaper(false)}
        />
      )}

      {showChangelog && (
        <div
          className="modal-backdrop no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="changelog-title"
          onClick={() => setShowChangelog(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 id="changelog-title">Changelog</h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowChangelog(false)}
              >
                Close
              </button>
            </div>
            <div className="modal-body">
              {CHANGELOG.map((entry) => (
                <div key={entry.version} className="changelog-entry">
                  <div className="changelog-version-row">
                    <span className="badge badge-score-low">
                      v{entry.version}
                      {entry.label ? ` (${entry.label})` : ''}
                    </span>
                    <span className="changelog-date">{entry.date}</span>
                  </div>
                  <ul className="changelog-list">
                    {entry.changes.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
