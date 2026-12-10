#!/usr/bin/env node
/**
 * Fetches official public sanctions lists (US OFAC SDN, US OFAC Non-SDN, UN Consolidated, UK Sanctions List)
 * and builds a compact, browser-ready JSON index at public/data/sanctions.json.
 *
 * Zero external dependencies — runs on Node 20+ (including GitHub Actions).
 */

import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_PATH = path.resolve(__dirname, '../public/data/sanctions.json');

const FETCH_TIMEOUT_MS = 90_000;
const USER_AGENT = 'AML-Sanctions-Screener/0.0.1 (+https://github.com/gaplo/aml)';

async function fetchWithCurl(url) {
  const timeoutSecs = String(Math.ceil(FETCH_TIMEOUT_MS / 1000));
  const { stdout } = await execFileAsync(
    'curl',
    ['-fsSL', '--max-time', timeoutSecs, '-A', USER_AGENT, url],
    { maxBuffer: 150 * 1024 * 1024, encoding: 'utf8' }
  );
  return stdout;
}

async function fetchText(urls) {
  const list = Array.isArray(urls) ? urls : [urls];
  let lastError;
  for (const url of list) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        redirect: 'follow',
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      const text = await res.text();
      return { text, url };
    } catch (err) {
      // Node's bundled NSS CA store dropped Entrust root CAs used by some .gov hosts
      // (such as ofac.treas.gov). Fall back to system `curl`, which verifies TLS strictly
      // against the OS trust store.
      const causeMsg = err?.cause?.message || '';
      const isTlsChainErr =
        /certificate|cert|SELF_SIGNED|UNABLE_TO_VERIFY/i.test(causeMsg) ||
        /certificate|cert/i.test(err?.message || '');

      if (isTlsChainErr) {
        try {
          const text = await fetchWithCurl(url);
          return { text, url };
        } catch (curlErr) {
          lastError = curlErr;
          continue;
        }
      }
      lastError = err;
    }
  }
  throw lastError ?? new Error('All URLs failed');
}

/**
 * RFC-4180 compliant CSV parser supporting quoted newlines and escaped quotes.
 */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  // Strip UTF-8 BOM if present
  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      if (input[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) rows.push(row);
  }
  return rows;
}

function cleanOfacValue(val) {
  if (!val) return '';
  const trimmed = val.trim();
  return trimmed === '-0-' ? '' : trimmed;
}

function normalizeEntityType(raw) {
  const v = (raw || '').toLowerCase().trim();
  if (v.includes('individual') || v === 'person') return 'individual';
  if (v.includes('vessel') || v.includes('ship')) return 'vessel';
  if (v.includes('aircraft')) return 'aircraft';
  if (v.includes('entity') || v.includes('organization') || v.includes('group')) return 'entity';
  return 'unknown';
}

function dedupe(arr) {
  const seen = new Set();
  const out = [];
  for (const item of arr) {
    const cleaned = (item || '').replace(/\s+/g, ' ').trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(cleaned);
    }
  }
  return out;
}

function extractOfacRemarksMetadata(remarks) {
  const dobs = [];
  const countries = [];
  if (!remarks) return { dobs, countries };

  const dobRegex = /(?:alt\.\s*)?DOB\s+([^;]+)/gi;
  let m;
  while ((m = dobRegex.exec(remarks)) !== null) {
    const val = m[1].trim().replace(/\.$/, '');
    if (val) dobs.push(val);
  }

  const natRegex = /(?:nationality|citizen)\s+([^;]+)/gi;
  while ((m = natRegex.exec(remarks)) !== null) {
    const val = m[1].trim().replace(/\.$/, '');
    if (val && val.length <= 60) countries.push(val);
  }

  return { dobs: dedupe(dobs), countries: dedupe(countries) };
}

function compactRecord(rec) {
  const out = {
    id: rec.id,
    source: rec.source,
    type: rec.type,
    name: rec.name,
  };
  const aliases = dedupe(rec.aliases || []).filter(
    (a) => a.toLowerCase() !== rec.name.toLowerCase()
  );
  if (aliases.length) out.aliases = aliases;
  const programs = dedupe(rec.programs || []);
  if (programs.length) out.programs = programs;
  const countries = dedupe(rec.countries || []);
  if (countries.length) out.countries = countries;
  const dobs = dedupe(rec.dobs || []);
  if (dobs.length) out.dobs = dobs;
  if (rec.remarks) {
    const trimmed = rec.remarks.replace(/\s+/g, ' ').trim();
    if (trimmed) out.remarks = trimmed.slice(0, 320);
  }
  return out;
}

/**
 * Shared parser for US OFAC CSV list exports (SDN and Consolidated Non-SDN share the same schema).
 */
async function fetchOfacCsvList({ primaryUrls, altUrls, addUrls, source, idPrefix }) {
  const primRes = await fetchText(primaryUrls);
  const [altRes, addRes] = await Promise.all([
    fetchText(altUrls).catch(() => ({ text: '' })),
    fetchText(addUrls).catch(() => ({ text: '' })),
  ]);

  const aliasesById = new Map();
  for (const row of parseCsv(altRes.text)) {
    const id = cleanOfacValue(row[0]);
    const alias = cleanOfacValue(row[3]);
    if (!id || !alias) continue;
    if (!aliasesById.has(id)) aliasesById.set(id, []);
    aliasesById.get(id).push(alias);
  }

  const countriesById = new Map();
  for (const row of parseCsv(addRes.text)) {
    const id = cleanOfacValue(row[0]);
    const country = cleanOfacValue(row[4]);
    if (!id || !country) continue;
    if (!countriesById.has(id)) countriesById.set(id, []);
    countriesById.get(id).push(country);
  }

  const records = [];
  for (const row of parseCsv(primRes.text)) {
    const entNum = cleanOfacValue(row[0]);
    const name = cleanOfacValue(row[1]);
    if (!entNum || !name) continue;

    const rawType = cleanOfacValue(row[2]);
    // OFAC leaves SDN_Type blank/-0- for many corporate entities
    const type = rawType ? normalizeEntityType(rawType) : 'entity';
    const rawPrograms = cleanOfacValue(row[3]);
    const programs = rawPrograms
      ? rawPrograms.split(';').map((p) => p.trim()).filter(Boolean)
      : [];
    const title = cleanOfacValue(row[4]);
    const remarks = cleanOfacValue(row[11]);
    const extracted = extractOfacRemarksMetadata(remarks);
    const countries = [...(countriesById.get(entNum) || []), ...extracted.countries];
    const combinedRemarks = [title ? `Title: ${title}` : '', remarks].filter(Boolean).join(' | ');

    records.push(
      compactRecord({
        id: `${idPrefix}-${entNum}`,
        source,
        type,
        name,
        aliases: aliasesById.get(entNum) || [],
        programs,
        countries,
        dobs: extracted.dobs,
        remarks: combinedRemarks,
      })
    );
  }

  return { records, url: primRes.url };
}

/**
 * 1a. US OFAC SDN List (SDN.CSV + ALT.CSV + ADD.CSV)
 */
async function fetchOfacSdn() {
  return fetchOfacCsvList({
    primaryUrls: [
      'https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/SDN.CSV',
      'https://www.treasury.gov/ofac/downloads/sdn.csv',
    ],
    altUrls: [
      'https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/ALT.CSV',
      'https://www.treasury.gov/ofac/downloads/alt.csv',
    ],
    addUrls: [
      'https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/ADD.CSV',
      'https://www.treasury.gov/ofac/downloads/add.csv',
    ],
    source: 'OFAC',
    idPrefix: 'OFAC',
  });
}

/**
 * 1b. US OFAC Consolidated Non-SDN List (CONS_PRIM.CSV + CONS_ALT.CSV + CONS_ADD.CSV)
 * Includes SSI, NS-CMIC, FSE, NS-MBS, CAPTA, and NS-PLC lists.
 */
async function fetchOfacNonSdn() {
  return fetchOfacCsvList({
    primaryUrls: [
      'https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/CONS_PRIM.CSV',
      'https://www.treasury.gov/ofac/downloads/consolidated/cons_prim.csv',
    ],
    altUrls: [
      'https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/CONS_ALT.CSV',
      'https://www.treasury.gov/ofac/downloads/consolidated/cons_alt.csv',
    ],
    addUrls: [
      'https://sanctionslistservice.ofac.treas.gov/api/PublicationPreview/exports/CONS_ADD.CSV',
      'https://www.treasury.gov/ofac/downloads/consolidated/cons_add.csv',
    ],
    source: 'OFAC-NON-SDN',
    idPrefix: 'OFAC-NON-SDN',
  });
}

function decodeXmlEntities(str) {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function getXmlTagText(block, tag) {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i');
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()) : '';
}

function getAllXmlTagBlocks(block, tag) {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'gi');
  const out = [];
  let m;
  while ((m = re.exec(block)) !== null) {
    out.push(m[1]);
  }
  return out;
}

/**
 * 2. UN Security Council Consolidated Sanctions List (XML)
 */
async function fetchUn() {
  const res = await fetchText('https://scsanctions.un.org/resources/xml/en/consolidated.xml');
  const xml = res.text;
  const records = [];

  for (const ind of getAllXmlTagBlocks(xml, 'INDIVIDUAL')) {
    const dataId = getXmlTagText(ind, 'DATAID') || getXmlTagText(ind, 'REFERENCE_NUMBER');
    const nameParts = [
      getXmlTagText(ind, 'FIRST_NAME'),
      getXmlTagText(ind, 'SECOND_NAME'),
      getXmlTagText(ind, 'THIRD_NAME'),
      getXmlTagText(ind, 'FOURTH_NAME'),
    ].filter(Boolean);
    const name = nameParts.join(' ').trim();
    if (!dataId || !name) continue;

    const aliases = getAllXmlTagBlocks(ind, 'INDIVIDUAL_ALIAS')
      .map((a) => getXmlTagText(a, 'ALIAS_NAME'))
      .filter(Boolean);

    const countries = [
      ...getAllXmlTagBlocks(ind, 'NATIONALITY').map((n) => getXmlTagText(n, 'VALUE')),
      ...getAllXmlTagBlocks(ind, 'INDIVIDUAL_ADDRESS').map((a) => getXmlTagText(a, 'COUNTRY')),
    ].filter(Boolean);

    const dobs = getAllXmlTagBlocks(ind, 'INDIVIDUAL_DATE_OF_BIRTH')
      .map((d) => getXmlTagText(d, 'DATE') || getXmlTagText(d, 'YEAR'))
      .filter(Boolean);

    const listType = getXmlTagText(ind, 'UN_LIST_TYPE');
    const refNum = getXmlTagText(ind, 'REFERENCE_NUMBER');
    const comments = getXmlTagText(ind, 'COMMENTS1');

    records.push(
      compactRecord({
        id: `UN-${refNum || dataId}`,
        source: 'UN',
        type: 'individual',
        name,
        aliases,
        programs: listType ? [`UN ${listType}`] : ['UN Consolidated'],
        countries,
        dobs,
        remarks: comments,
      })
    );
  }

  for (const ent of getAllXmlTagBlocks(xml, 'ENTITY')) {
    const dataId = getXmlTagText(ent, 'DATAID') || getXmlTagText(ent, 'REFERENCE_NUMBER');
    const name = getXmlTagText(ent, 'FIRST_NAME');
    if (!dataId || !name) continue;

    const aliases = getAllXmlTagBlocks(ent, 'ENTITY_ALIAS')
      .map((a) => getXmlTagText(a, 'ALIAS_NAME'))
      .filter(Boolean);

    const countries = getAllXmlTagBlocks(ent, 'ENTITY_ADDRESS')
      .map((a) => getXmlTagText(a, 'COUNTRY'))
      .filter(Boolean);

    const listType = getXmlTagText(ent, 'UN_LIST_TYPE');
    const refNum = getXmlTagText(ent, 'REFERENCE_NUMBER');
    const comments = getXmlTagText(ent, 'COMMENTS1');

    records.push(
      compactRecord({
        id: `UN-${refNum || dataId}`,
        source: 'UN',
        type: 'entity',
        name,
        aliases,
        programs: listType ? [`UN ${listType}`] : ['UN Consolidated'],
        countries,
        remarks: comments,
      })
    );
  }

  return { records, url: res.url };
}

/**
 * 3. UK Sanctions List (FCDO Unified CSV — replaced legacy OFSI ConList.csv)
 */
async function fetchUkSanctions() {
  const res = await fetchText([
    'https://sanctionslist.fcdo.gov.uk/docs/UK-Sanctions-List.csv',
  ]);
  const rows = parseCsv(res.text);

  // FCDO CSV starts with a "Report Date: ..." banner line before headers
  const headerIdx = rows.findIndex((r) =>
    r.some((cell) => cell.toLowerCase() === 'unique id' || cell.toLowerCase() === 'name 6')
  );
  if (headerIdx === -1) {
    throw new Error('Could not locate UK Sanctions List CSV header row');
  }

  const headers = rows[headerIdx].map((h) => h.toLowerCase().trim());
  const col = (...names) => {
    for (const n of names) {
      const idx = headers.indexOf(n);
      if (idx >= 0) return idx;
    }
    return -1;
  };

  const idxUniqueId = col('unique id', 'ofsi group id', 'group id');
  const idxName1 = col('name 1');
  const idxName2 = col('name 2');
  const idxName3 = col('name 3');
  const idxName4 = col('name 4');
  const idxName5 = col('name 5');
  const idxName6 = col('name 6');
  const idxNameType = col('name type', 'alias type');
  const idxDob = col('d.o.b', 'dob');
  const idxNationality = col('nationality(/ies)', 'nationality');
  const idxCountry = col('address country', 'country');
  const idxCountryBirth = col('country of birth');
  const idxRegime = col('regime name', 'regime');
  const idxDesignationType = col('designation type', 'group type');
  const idxOtherInfo = col('other information');
  const idxReasons = col('uk statement of reasons');

  const grouped = new Map();

  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    const uid = idxUniqueId >= 0 ? r[idxUniqueId] : '';
    if (!uid) continue;

    // Given/middle names (Name 1..5) + Surname / Entity name (Name 6)
    const parts = [idxName1, idxName2, idxName3, idxName4, idxName5, idxName6]
      .filter((idx) => idx >= 0)
      .map((idx) => r[idx])
      .filter(Boolean);
    const fullName = parts.join(' ').replace(/\s+/g, ' ').trim();
    if (!fullName) continue;

    const nameType = idxNameType >= 0 ? (r[idxNameType] || '').toLowerCase() : '';
    const isPrimary = nameType === 'primary name' || !grouped.has(uid);

    if (!grouped.has(uid)) {
      grouped.set(uid, {
        id: `UK-${uid}`,
        source: 'UK',
        type: normalizeEntityType(idxDesignationType >= 0 ? r[idxDesignationType] : ''),
        name: fullName,
        aliases: [],
        programs: [],
        countries: [],
        dobs: [],
        remarks: '',
      });
    }

    const entry = grouped.get(uid);
    if (isPrimary && nameType === 'primary name' && entry.name !== fullName) {
      entry.aliases.push(entry.name);
      entry.name = fullName;
    } else if (entry.name.toLowerCase() !== fullName.toLowerCase()) {
      entry.aliases.push(fullName);
    }

    if (idxRegime >= 0 && r[idxRegime]) entry.programs.push(r[idxRegime]);
    if (idxNationality >= 0 && r[idxNationality]) entry.countries.push(r[idxNationality]);
    if (idxCountry >= 0 && r[idxCountry]) entry.countries.push(r[idxCountry]);
    if (idxCountryBirth >= 0 && r[idxCountryBirth]) entry.countries.push(r[idxCountryBirth]);
    if (idxDob >= 0 && r[idxDob]) entry.dobs.push(r[idxDob]);
    if (!entry.remarks) {
      const info = [
        idxReasons >= 0 ? r[idxReasons] : '',
        idxOtherInfo >= 0 ? r[idxOtherInfo] : '',
      ]
        .filter(Boolean)
        .join(' | ');
      if (info) entry.remarks = info;
    }
  }

  const records = Array.from(grouped.values()).map(compactRecord);
  return { records, url: res.url };
}

async function main() {
  const startedAt = new Date().toISOString();
  console.log(`[fetch-sanctions] Starting update at ${startedAt}...`);

  const jobs = [
    { source: 'OFAC', label: 'US OFAC SDN', fn: fetchOfacSdn },
    { source: 'OFAC-NON-SDN', label: 'US OFAC Non-SDN', fn: fetchOfacNonSdn },
    { source: 'UN', label: 'UN Consolidated', fn: fetchUn },
    { source: 'UK', label: 'UK Sanctions List', fn: fetchUkSanctions },
  ];

  const allRecords = [];
  const sourceStatuses = [];

  for (const job of jobs) {
    const t0 = Date.now();
    try {
      const { records, url } = await job.fn();
      allRecords.push(...records);
      sourceStatuses.push({
        source: job.source,
        label: job.label,
        count: records.length,
        status: 'ok',
        fetchedAt: new Date().toISOString(),
        url,
      });
      console.log(
        `[fetch-sanctions] ${job.label}: ${records.length.toLocaleString()} records (${Date.now() - t0}ms)`
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`[fetch-sanctions] WARNING: ${job.label} failed: ${message}`);
      sourceStatuses.push({
        source: job.source,
        label: job.label,
        count: 0,
        status: 'error',
        fetchedAt: new Date().toISOString(),
        error: message,
      });
    }
  }

  if (allRecords.length === 0) {
    console.error('[fetch-sanctions] ERROR: All sources failed; aborting without overwriting data.');
    process.exit(1);
  }

  const dataset = {
    mode: 'live',
    generatedAt: new Date().toISOString(),
    totalCount: allRecords.length,
    sources: sourceStatuses,
    records: allRecords,
  };

  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  const json = JSON.stringify(dataset);
  await fs.writeFile(OUTPUT_PATH, json, 'utf8');

  const sizeMb = (Buffer.byteLength(json, 'utf8') / (1024 * 1024)).toFixed(2);
  console.log(
    `[fetch-sanctions] Wrote ${allRecords.length.toLocaleString()} records (${sizeMb} MB) to ${OUTPUT_PATH}`
  );
}

// Run when invoked directly via CLI
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
