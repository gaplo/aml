# Changelog

All notable changes to the **AML Sanctions Screener** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
