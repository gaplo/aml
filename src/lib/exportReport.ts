import type { BatchRowResult, SanctionsDataset, SearchHit, SearchQuery } from '../types';

function csvEscape(val: string): string {
  if (/[",\n\r]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

function downloadBlob(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function exportSingleSearchCsv(
  query: SearchQuery,
  hits: SearchHit[],
  dataset: SanctionsDataset
) {
  const timestamp = new Date().toISOString();
  const headers = [
    'Screened At (UTC)',
    'Query Name',
    'Query Aliases',
    'Query ID / Reg. No.',
    'Query DOB',
    'Query Country',
    'Threshold (%)',
    'Dataset Mode',
    'Dataset Updated At',
    'Match Score (%)',
    'Match Reason',
    'Matched Name',
    'Matched Via Alias',
    'Source',
    'List ID',
    'Entity Type',
    'Primary Name',
    'Programs',
    'Countries',
    'DOBs',
    'ID Check',
    'DOB Check',
    'Country Check',
    'Remarks',
  ];

  const queryAliasesStr = (query.aliases || []).join('; ');
  const rows: string[][] =
    hits.length === 0
      ? [
          [
            timestamp,
            query.name,
            queryAliasesStr,
            query.idNumber || '',
            query.yearOfBirth || '',
            query.country || '',
            String(query.threshold),
            dataset.mode,
            dataset.generatedAt,
            '0',
            'No Matches Found (Cleared)',
            '',
            '',
            query.sources.join('; '),
            '',
            '',
            '',
            '',
            '',
            '',
            '',
            '',
            '',
            '',
          ],
        ]
      : hits.map((h) => [
          timestamp,
          query.name,
          queryAliasesStr,
          query.idNumber || '',
          query.yearOfBirth || '',
          query.country || '',
          String(query.threshold),
          dataset.mode,
          dataset.generatedAt,
          String(h.score),
          h.reason,
          h.matchedName,
          h.isAlias ? 'Yes' : 'No',
          h.record.source,
          h.record.id,
          h.record.type,
          h.record.name,
          (h.record.programs || []).join('; '),
          (h.record.countries || []).join('; '),
          (h.record.dobs || []).join('; '),
          h.idStatus,
          h.dobStatus,
          h.countryStatus,
          h.record.remarks || '',
        ]);

  const csv = [headers, ...rows].map((r) => r.map(csvEscape).join(',')).join('\r\n');
  const slug = query.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'client';
  downloadBlob(csv, `aml-screening-${slug}-${timestamp.slice(0, 10)}.csv`, 'text/csv;charset=utf-8');
}

export function exportBatchCsv(
  results: BatchRowResult[],
  threshold: number,
  dataset: SanctionsDataset
) {
  const timestamp = new Date().toISOString();
  const headers = [
    'Screened At (UTC)',
    'Client Name',
    'Status',
    'Top Score (%)',
    'Match Count',
    'Top Match Source',
    'Top Match ID',
    'Top Match Name',
    'Top Match Programs',
    'Threshold (%)',
    'Dataset Mode',
    'Dataset Updated At',
  ];

  const rows = results.map((r) => {
    const top = r.hits[0];
    return [
      timestamp,
      r.inputName,
      r.status === 'match' ? 'POTENTIAL MATCH' : 'CLEAR',
      String(r.topScore),
      String(r.hits.length),
      top?.record.source || '',
      top?.record.id || '',
      top?.record.name || '',
      (top?.record.programs || []).join('; '),
      String(threshold),
      dataset.mode,
      dataset.generatedAt,
    ];
  });

  const csv = [headers, ...rows].map((r) => r.map(csvEscape).join(',')).join('\r\n');
  downloadBlob(csv, `aml-batch-screening-${timestamp.slice(0, 10)}.csv`, 'text/csv;charset=utf-8');
}
