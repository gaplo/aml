import pkg from '../package.json';

export const APP_VERSION: string = pkg.version;

export interface ChangelogEntry {
  version: string;
  label?: string;
  date: string;
  changes: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '0.0.6',
    label: 'Preview',
    date: '2026-12-10',
    changes: [
      'Added CR Filing (PDF) upload tab for Hong Kong CR NAR1/NNC1/ND2A filings with 100% local browser PDF + OCR extraction.',
      'Auto-extracts Company, Directors, and Company Secretary, screens all subjects, and generates individual or batch Word (.docx) Audit Working Papers.',
      'Tuned AML matcher to down-weight generic corporate boilerplate and cut false positives on multi-token names.',
    ],
  },
  {
    version: '0.0.5',
    label: 'Preview',
    date: '2026-12-09',
    changes: [
      'Added Save Word (.docx) export for the 2-page Audit Working Paper report.',
      'Removed the silent 100-result cap and added pagination (25 / 50 / 100 per page) plus a top-50 default (with Show All toggle) in WP-AML-01.',
      'Aligned Search UI with WP-AML-01: added Aliases / Former Names (screened with primary name), ID / Registration No. (with ID Match corroboration), and full YYYY-MM-DD DOB / Incorporation Date.',
      'Fixed Search UI and Audit Working Paper form layouts for clean multi-column alignment.',
      'Auto-filled record count in Screening Database, Entity Type in Threshold, and matching CSV filename in Source Export Reference.',
      'Locked executed subject search criteria as read-only in WP-AML-01 for audit integrity, while keeping engagement/review metadata and supplementary risk checkboxes editable.',
      'Added Mark All False Positive button, auto Date Escalated on True Match, session-remembered Preparer Name, and clean print fallbacks (no raw brackets).',
    ],
  },
  {
    version: '0.0.4',
    label: 'Preview',
    date: '2026-12-09',
    changes: [
      'Added 2-page Audit Working Paper report generator (Sections 1–5) with Print / Save PDF support.',
      'Prompts for Prepared By (Your Name) and optional engagement details when generating the report.',
      'Added interactive hit dispositions (False Positive / True Match) that dynamically update KPI counts and the Audit Conclusion.',
    ],
  },
  {
    version: '0.0.3',
    label: 'Preview',
    date: '2026-12-09',
    changes: [
      'Added US OFAC Consolidated Non-SDN list support (SSI, NS-CMIC, FSE, NS-MBS, CAPTA, NS-PLC).',
      'Added separate OFAC SDN and OFAC Non-SDN source toggles in the screening UI.',
    ],
  },
  {
    version: '0.0.2',
    label: 'Preview',
    date: '2026-12-08',
    changes: [
      'Added a Reset button next to Screen Name (and in Batch Screening) to clear inputs and results.',
      'Fixed GitHub Actions workflow checkout for SHA-256 Git repositories.',
    ],
  },
  {
    version: '0.0.1',
    label: 'Preview',
    date: '2026-12-08',
    changes: [
      'Initial preview release of the 100% client-side AML Sanctions Screener.',
      'Added Single Client Search and Batch Screening modes.',
      'Implemented AML fuzzy, phonetic, diacritic, token-order, corporate-suffix, and alias (AKA) matching.',
      'Added Year of Birth and Country corroboration indicators.',
      'Added automated US OFAC SDN, UN Consolidated, and UK Sanctions List (FCDO) fetcher with daily GitHub Actions deployment.',
      'Added CSV export, printable PDF screening records, accuracy disclaimer, and in-app Changelog viewer.',
    ],
  },
];
