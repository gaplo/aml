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
