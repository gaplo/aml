# AML Sanctions Screener

A lightweight, privacy-first **TypeScript + React** sanctions screening tool designed to run **100% client-side on GitHub Pages**, with daily automated sanctions list updates via **GitHub Actions**.

## Features
- **Privacy by design:** Client names are screened locally in your browser and never sent to any external server.
- **Official Public Lists:** Automatically aggregates **US OFAC SDN**, **US OFAC Consolidated Non-SDN** (SSI, NS-CMIC, FSE, NS-MBS, CAPTA, NS-PLC), **UN Security Council Consolidated**, and **UK Sanctions List (FCDO)** via [`scripts/fetch-sanctions.mjs`](scripts/fetch-sanctions.mjs).
- **AML-Tuned Matching Engine:**
  - Exact & token-order-invariant matching (`LAST, First` vs `First Last`)
  - Jaro-Winkler fuzzy matching for typos & spelling variations
  - Phonetic matching for transliterations (e.g. `Mohammed` / `Muhammad`, `Aleksandr` / `Alexander`)
  - Diacritic & punctuation normalization (`Müller` → `Muller`)
  - Corporate suffix stripping (`LLC`, `Ltd`, `PJSC`, `GmbH`, etc.)
  - Alias (AKA) screening with corroborating **Year of Birth** & **Country** indicators
- **Single, Batch & CR Filing (PDF) Screening:** Screen individual names, paste a multi-line batch list, or upload a Hong Kong Companies Registry PDF (**NAR1 / NNC1 / ND2A**) to extract and screen the company, directors, and company secretary locally in your browser (with automatic client-side OCR for scanned PDFs).
- **Audit-Friendly Export:** Export results as **CSV** or generate a formatted 2-page **Audit Working Paper** (`AML, Sanctions & Adverse Media Screening`) with preparer sign-off, hit disposition tracking, **Word (`.docx`) download**, and **PDF printing**.

## Local Development

```bash
npm install
npm run dev
```

By default, the repository includes a small sample dataset (`public/data/sanctions.json`) so you can test immediately. To download live official sanctions lists locally:

```bash
npm run update-data
```

## Deploying to GitHub Pages (Free)

1. Push this repository to GitHub (`main` branch).
2. In your GitHub repo, go to **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**.
3. The workflow in [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) will automatically:
   - Run unit tests
   - Download the latest live OFAC, UN, and UK lists
   - Build the static site and deploy to `https://<your-username>.github.io/aml/`
   - Re-run automatically every day at **06:00 UTC** to keep lists fresh (or anytime via **Actions → Run workflow**).

## Version & Changelog
Current version: **v0.0.6 (Preview)** — see [CHANGELOG.md](CHANGELOG.md) for release history.

## Disclaimer
This tool is provided **"as is"** for informational and initial AML/KYC screening assistance only. The authors and operators make no warranties and are **not responsible or liable for the accuracy, completeness, or timeliness** of the sanctions data or screening results (including false negatives or false positives). Users are solely responsible for independently verifying all results against official government sanctions publications (OFAC, UN, UK FCDO) and consulting qualified compliance professionals before taking any action.
