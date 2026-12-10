# Changelog

All notable changes to the **AML Sanctions Screener** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
