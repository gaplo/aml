# Changelog

All notable changes to the **AML Sanctions Screener** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.0.6] - 2026-12-10 (Preview)

### Added
- Added **`CR Filing (PDF)`** upload tab supporting Hong Kong Companies Registry PDF filings (**NAR1**, **NNC1 / NNC1G**, **ND2A**) 100% client-side in the browser using `pdfjs-dist` + automatic local `tesseract.js` OCR for scanned ICRIS PDFs.
- Automatically extracts Company Name, BRN, Return Made-Up Date (Audit Period), Company Secretary, and Directors into an editable review table, screens all subjects in one click, and opens pre-filled **`WP-AML-01..N`** Audit Working Papers or batch-downloads all Word (`.docx`) workpapers.

### Improved
- Tuned the AML matching engine ([`src/lib/matcher.ts`](src/lib/matcher.ts)) with generic corporate boilerplate & frequency down-weighting (`Charitable`, `Foundation`, `Advisors`, `Holdings`, etc.), balanced token coverage, and stricter multi-token scoring to significantly reduce false positives while preserving recall.

## [0.0.5] - 2026-12-09 (Preview)

### Added
- Added **`Save Word (.docx)`** export to the Audit Working Paper modal (lazy-loaded OpenXML `.docx` generator preserving the exact 2-page layout, deep navy Alert Disposition Log header, tables, checkboxes, and page footers).

### Improved
- Removed the silent 100-result cap so full match counts and CSV exports are never truncated; added result **pagination** (`25` / `50` / `100` per page) and a top-50 printable default (with **Show All** toggle) for large hit sets in **WP-AML-01**.
- Aligned all subject screening parameters between the Search UI, CSV export, and **WP-AML-01**: added optional **Aliases / Former Names** (screened alongside primary name), **ID / Registration No.** (corroborated against record IDs/remarks with an `ID Match` badge), and upgraded **DOB / Incorporation Date** to accept full `YYYY-MM-DD` or `YYYY`.
- Reorganized Search UI and Audit Working Paper fields into aligned, balanced responsive rows.
- Enhanced **Audit Working Paper** auto-fills: Screening Database now includes total record count, Fuzzy Match Threshold includes the Entity Type filter, Source Export Reference auto-links to the matching CSV filename, and UK list checkbox clarifies `(UK FCDO only — EU not included)`.
- Kept executed subject search criteria (Name, Aliases, ID/Reg No., DOB, Nationality, Threshold, Lists) **read-only** in **WP-AML-01** to preserve audit evidence integrity, while providing editable engagement/review fields (**Prepared By**, **Client / Engagement**, **Audit Period / As-Of Date** with native date picker & `YYYY-MM-DD` validation, **WP Ref**, **Reviewed By**, **Role / Relationship**) and clickable supplementary **Lists & Risk Categories** checkboxes (`PEP`, `Adverse Media`, `Local Regulatory`, `Law Enforcement`, `Other`).
- Added a **`Mark All False Positive`** quick action, automatic **`Date Escalated`** fill when marking a hit `True Match`, session-remembered **Prepared By (Your Name)**, and clean `Not Provided` / `Pending` / `N/A` print output with no raw `[...]` template brackets.

## [0.0.4] - 2026-12-09 (Preview)

### Added
- Added a 2-page **Audit Working Paper** report generator (`AML, Sanctions & Adverse Media Screening`) matching formal audit working paper formatting (Sections 1–5, engagement metadata, lists screened checkboxes, summary KPIs, Alert Disposition Log, Escalation/EDD notes, and Audit Conclusion).
- Prompts for **Prepared By (Your Name)** and optional engagement metadata (WP Ref, Reviewer, ID/Reg No., Role, Aliases), plus interactive per-hit disposition selectors (`Pending Review`, `False Positive`, `True Match`) that automatically update KPI counts and the Audit Conclusion.
- Added exact 2-page print/PDF layout (`Page 1 of 2` / `Page 2 of 2`) with deep navy alert table header and preserved print colors.

## [0.0.3] - 2026-12-09 (Preview)

### Added
- Added support for the **US OFAC Consolidated Sanctions List (Non-SDN)** (`CONS_PRIM.CSV`, `CONS_ALT.CSV`, `CONS_ADD.CSV`), covering SSI, NS-CMIC, FSE, NS-MBS, CAPTA, and NS-PLC lists.
- Added an independent **`OFAC Non-SDN`** source toggle alongside `OFAC SDN`, `UN`, and `UK` in the screening UI.
- Added unit tests for Non-SDN list matching and source filtering.

## [0.0.2] - 2026-12-08 (Preview)

### Added
- Added a **Reset** button next to **Screen Name** (and in Batch Screening) to quickly clear inputs and screening results.

### Fixed
- Updated GitHub Actions workflow checkout to support SHA-256 Git repositories.

## [0.0.1] - 2026-12-08 (Preview)

### Added
- Initial preview release of the 100% client-side AML Sanctions Screener.
- **Single Client Search** and **Batch Screening** modes with match threshold slider, entity type filter, and source toggles.
- AML-tuned matching engine supporting exact, token-order-invariant, Jaro-Winkler fuzzy, phonetic transliteration, diacritic normalization, corporate suffix stripping, and alias (AKA) screening.
- Optional **Year of Birth** and **Country/Nationality** corroboration checks.
- Automated sanctions data fetcher (`scripts/fetch-sanctions.mjs`) aggregating US OFAC SDN (with system `curl` TLS fallback), UN Security Council Consolidated, and UK Sanctions List (FCDO).
- Daily GitHub Actions build and GitHub Pages deployment workflow (`.github/workflows/deploy.yml`).
- CSV export, print/PDF screening record formatting, accuracy & liability disclaimer, and in-app Changelog viewer.
