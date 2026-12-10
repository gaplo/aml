import type {
  MatchReason,
  SanctionRecord,
  SearchHit,
  SearchQuery,
  SecondaryMatchStatus,
} from '../types';

const GENERIC_TOKENS = new Set([
  // Connectors & articles
  'of',
  'the',
  'and',
  'for',
  'in',
  'de',
  'la',
  'al',
  'el',
  'bin',
  'ibn',
  // High-frequency corporate / organizational boilerplate
  'foundation',
  'charitable',
  'charity',
  'advisors',
  'advisor',
  'advisory',
  'holdings',
  'holding',
  'group',
  'international',
  'global',
  'trading',
  'trade',
  'services',
  'service',
  'investments',
  'investment',
  'capital',
  'financial',
  'finance',
  'management',
  'consulting',
  'consultants',
  'partners',
  'enterprise',
  'enterprises',
  'industries',
  'industrial',
  'commercial',
  'development',
  'solutions',
  'systems',
  'technologies',
  'technology',
  'logistics',
  'shipping',
  'marine',
  'energy',
  'resources',
  'trust',
  'association',
  'society',
  'committee',
  'organization',
  'organisation',
  'council',
  'ministry',
  'department',
  'institute',
  'center',
  'centre',
  'branch',
  'office',
  'fund',
  'funds',
  'network',
  'construction',
  'engineering',
  'general',
  'national',
  'united',
  'public',
  'joint',
  'stock',
]);

function tokenWeight(token: string, docFreq?: Map<string, number>, totalRecords = 0): number {
  if (GENERIC_TOKENS.has(token)) return 0.35;
  if (token.length <= 2) return 0.55;
  if (docFreq && totalRecords >= 500) {
    const freq = docFreq.get(token) ?? 0;
    const ratio = freq / totalRecords;
    if (ratio >= 0.02) return 0.35;
    if (ratio >= 0.008) return 0.55;
  }
  return 1.0;
}

const LEGAL_SUFFIXES = new Set([
  'llc',
  'ltd',
  'limited',
  'inc',
  'incorporated',
  'corp',
  'corporation',
  'co',
  'company',
  'plc',
  'gmbh',
  'sa',
  'sarl',
  'ag',
  'nv',
  'bv',
  'jsc',
  'ojsc',
  'pjsc',
  'ooo',
  'zao',
  'pte',
  'llp',
  'lp',
]);

/**
 * Normalizes a name for AML comparison:
 * - Unicode NFD decomposition + diacritic stripping (e.g. Müller -> muller, José -> jose)
 * - Punctuation/hyphens/commas converted to spaces
 * - Lowercased and whitespace-collapsed
 */
export function normalizeName(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(normalized: string): string[] {
  if (!normalized) return [];
  return normalized.split(' ').filter((t) => t.length > 0);
}

export function stripLegalSuffixes(tokens: string[]): string[] {
  const filtered = tokens.filter((t) => !LEGAL_SUFFIXES.has(t));
  return filtered.length > 0 ? filtered : tokens;
}

/**
 * AML-tuned phonetic encoder designed to bridge common transliterations
 * (e.g. Mohammed/Muhammad, Aleksandr/Alexander, Osama/Usama, Al-Qaida/Al-Qaeda, Hussein/Hussain).
 */
export function phoneticToken(token: string): string {
  if (!token) return '';
  let s = token.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!s) return '';

  // Normalize common digraphs & transliterations
  s = s
    .replace(/^kn/, 'n')
    .replace(/^wr/, 'r')
    .replace(/^ps/, 's')
    .replace(/ph/g, 'f')
    .replace(/sch/g, 'x')
    .replace(/sh/g, 'x')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/ck/g, 'k')
    .replace(/qu/g, 'k')
    .replace(/q/g, 'k')
    .replace(/ks/g, 'x')
    .replace(/x/g, 'ks')
    .replace(/c(?=[eiy])/g, 's')
    .replace(/c/g, 'k')
    .replace(/z/g, 's')
    .replace(/w/g, 'v')
    .replace(/j/g, 'y')
    .replace(/oo|ou|ue|eu/g, 'u')
    .replace(/ee|ea|ie|ei|ae|ai|ay/g, 'i');

  // Collapse adjacent duplicate letters
  s = s.replace(/(.)\1+/g, '$1');

  // Keep normalized initial letter (merge initial vowels into 'a')
  const first = 'aeiouy'.includes(s[0]) ? 'a' : s[0];
  // Remove internal vowels and silent 'h'
  const rest = s.slice(1).replace(/[aeiouyh]/g, '');
  const combined = (first + rest).replace(/(.)\1+/g, '$1');
  return combined.slice(0, 8);
}

/**
 * Standard Jaro-Winkler string similarity (0 to 1).
 * Widely used in AML/KYC screening because it rewards matching prefixes and tolerates transpositions.
 */
export function jaroWinkler(a: string, b: string): number {
  if (a === b) return 1;
  const lenA = a.length;
  const lenB = b.length;
  if (lenA === 0 || lenB === 0) return 0;

  const matchDistance = Math.max(0, Math.floor(Math.max(lenA, lenB) / 2) - 1);
  const aMatches = new Uint8Array(lenA);
  const bMatches = new Uint8Array(lenB);

  let matches = 0;
  for (let i = 0; i < lenA; i++) {
    const start = Math.max(0, i - matchDistance);
    const end = Math.min(i + matchDistance + 1, lenB);
    for (let j = start; j < end; j++) {
      if (bMatches[j] || a[i] !== b[j]) continue;
      aMatches[i] = 1;
      bMatches[j] = 1;
      matches++;
      break;
    }
  }

  if (matches === 0) return 0;

  let transpositions = 0;
  let k = 0;
  for (let i = 0; i < lenA; i++) {
    if (!aMatches[i]) continue;
    while (!bMatches[k]) k++;
    if (a[i] !== b[k]) transpositions++;
    k++;
  }

  const jaro =
    (matches / lenA + matches / lenB + (matches - transpositions / 2) / matches) / 3;

  // Winkler prefix boost (up to 4 chars)
  let prefix = 0;
  const maxPrefix = Math.min(4, lenA, lenB);
  while (prefix < maxPrefix && a[prefix] === b[prefix]) {
    prefix++;
  }

  return jaro + prefix * 0.1 * (1 - jaro);
}

interface PreparedName {
  raw: string;
  isAlias: boolean;
  norm: string;
  sortedNorm: string;
  tokens: string[];
  coreTokens: string[];
  phonetics: string[];
}

interface PreparedRecord {
  record: SanctionRecord;
  names: PreparedName[];
  years: Set<string>;
  countriesNorm: string[];
  idHaystackNorm: string;
}

function prepareName(raw: string, isAlias: boolean): PreparedName {
  const norm = normalizeName(raw);
  const tokens = tokenize(norm);
  const coreTokens = stripLegalSuffixes(tokens);
  const sortedNorm = [...coreTokens].sort().join(' ');
  const phonetics = coreTokens.map(phoneticToken);
  return { raw, isAlias, norm, sortedNorm, tokens, coreTokens, phonetics };
}

function extractYears(dobs?: string[]): Set<string> {
  const years = new Set<string>();
  if (!dobs) return years;
  for (const dob of dobs) {
    const matches = dob.match(/\b(18|19|20)\d{2}\b/g);
    if (matches) {
      for (const y of matches) years.add(y);
    }
  }
  return years;
}

function getIndexKeys(tokens: string[], phonetics: string[]): string[] {
  const keys = new Set<string>();
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.length >= 2) {
      keys.add(`p:${t.slice(0, 2)}`);
    }
    if (t.length >= 3) {
      for (let j = 0; j <= t.length - 3; j++) {
        keys.add(`g:${t.slice(j, j + 3)}`);
      }
    } else if (t.length >= 1) {
      keys.add(`t:${t}`);
    }
    const ph = phonetics[i];
    if (ph && ph.length >= 2) {
      keys.add(`ph:${ph}`);
      if (ph.length >= 3) {
        keys.add(`php:${ph.slice(0, 3)}`);
      }
    }
  }
  return Array.from(keys);
}

function scoreNameMatch(
  query: PreparedName,
  candidate: PreparedName,
  docFreq?: Map<string, number>,
  totalRecords = 0
): { score: number; reason: MatchReason } {
  if (!query.norm || !candidate.norm) {
    return { score: 0, reason: 'Strong Fuzzy Match' };
  }

  // 1. Exact or token-order-invariant exact match (e.g. "SMITH, John" === "John Smith")
  if (query.norm === candidate.norm || query.sortedNorm === candidate.sortedNorm) {
    return {
      score: 100,
      reason: candidate.isAlias ? 'Exact Alias Match' : 'Exact Match',
    };
  }

  // 2. Full-string Jaro-Winkler (only authoritative for single-token / compound-word comparisons;
  // for multi-word names, full-string JW falsely inflates unrelated names sharing a 3-char prefix)
  const jwDirect = jaroWinkler(query.norm, candidate.norm);
  const jwSorted = jaroWinkler(query.sortedNorm, candidate.sortedNorm);
  const bestFullJw = Math.max(jwDirect, jwSorted);

  // 3. Weighted token-by-token bipartite similarity (down-weights generic corporate boilerplate
  //    like "Foundation", "Charitable", "Advisors", "Holdings", and high-frequency stop tokens)
  const qToks = query.coreTokens;
  const cToks = candidate.coreTokens;
  const qPh = query.phonetics;
  const cPh = candidate.phonetics;

  let queryWeightedSum = 0;
  let queryWeightTotal = 0;
  let phoneticDrivenTokens = 0;
  let exactTokenHits = 0;

  for (let i = 0; i < qToks.length; i++) {
    const w = tokenWeight(qToks[i], docFreq, totalRecords);
    let bestLex = 0;
    let bestPh = 0;
    for (let j = 0; j < cToks.length; j++) {
      if (qToks[i] === cToks[j]) {
        bestLex = 1;
        break;
      }
      const lex = jaroWinkler(qToks[i], cToks[j]);
      if (lex > bestLex) bestLex = lex;

      if (qPh[i].length >= 2 && qPh[i] === cPh[j]) {
        bestPh = 0.92;
      } else if (qPh[i].length >= 3 && cPh[j].length >= 3) {
        const phJw = jaroWinkler(qPh[i], cPh[j]);
        if (phJw >= 0.88 && phJw * 0.9 > bestPh) {
          bestPh = phJw * 0.9;
        }
      }
    }

    if (bestLex === 1) exactTokenHits++;
    let tokBest: number;
    if (bestPh > bestLex + 0.04) {
      phoneticDrivenTokens++;
      tokBest = bestPh;
    } else {
      tokBest = bestLex;
    }
    // Zero out weak noise below 0.68 so unrelated tokens don't add phantom partial credit
    if (tokBest < 0.68) tokBest = 0;

    queryWeightedSum += w * tokBest;
    queryWeightTotal += w;
  }

  let candWeightedSum = 0;
  let candWeightTotal = 0;
  for (let j = 0; j < cToks.length; j++) {
    const w = tokenWeight(cToks[j], docFreq, totalRecords);
    let best = 0;
    for (let i = 0; i < qToks.length; i++) {
      if (cToks[j] === qToks[i]) {
        best = 1;
        break;
      }
      const lex = jaroWinkler(cToks[j], qToks[i]);
      const ph = cPh[j].length >= 2 && cPh[j] === qPh[i] ? 0.92 : 0;
      const cur = Math.max(lex, ph);
      if (cur > best) best = cur;
    }
    if (best < 0.68) best = 0;
    candWeightedSum += w * best;
    candWeightTotal += w;
  }

  const queryCoverage = queryWeightTotal > 0 ? queryWeightedSum / queryWeightTotal : 0;
  const candCoverage = candWeightTotal > 0 ? candWeightedSum / candWeightTotal : 0;

  let tokenScore: number;
  if (qToks.length === 1 && cToks.length > 1) {
    tokenScore = queryCoverage * 0.65 + candCoverage * 0.35;
  } else {
    tokenScore = queryCoverage * 0.64 + candCoverage * 0.36;
  }

  // Only allow full-string Jaro-Winkler to override tokenScore for single-token / compound names
  const isSingleTokenComparison = qToks.length === 1 || cToks.length === 1;
  const combined = isSingleTokenComparison ? Math.max(bestFullJw, tokenScore) : tokenScore;
  const score = Math.min(99, Math.round(combined * 100));

  let reason: MatchReason;
  if (phoneticDrivenTokens > 0 && (!isSingleTokenComparison || tokenScore >= bestFullJw)) {
    reason = 'Phonetic Match';
  } else if (candidate.isAlias) {
    reason = 'Fuzzy Alias Match';
  } else if (exactTokenHits > 0 && (!isSingleTokenComparison || tokenScore > bestFullJw)) {
    reason = 'Token Match';
  } else {
    reason = 'Strong Fuzzy Match';
  }

  return { score, reason };
}

function normalizeIdToken(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function evaluateDob(queryDob: string | undefined, recordYears: Set<string>): SecondaryMatchStatus {
  const cleaned = (queryDob || '').trim();
  const yearMatch = cleaned.match(/\b(18|19|20)\d{2}\b/);
  if (!yearMatch) return 'unverified';
  if (recordYears.size === 0) return 'unverified';
  return recordYears.has(yearMatch[0]) ? 'matched' : 'conflict';
}

function evaluateIdNumber(
  queryId: string | undefined,
  idHaystackNorm: string
): SecondaryMatchStatus {
  const cleaned = normalizeIdToken(queryId || '');
  if (cleaned.length < 4 || !idHaystackNorm) return 'unverified';
  return idHaystackNorm.includes(cleaned) ? 'matched' : 'unverified';
}

function evaluateCountry(
  queryCountry: string | undefined,
  recordCountriesNorm: string[]
): SecondaryMatchStatus {
  const cleaned = normalizeName(queryCountry || '');
  if (!cleaned) return 'unverified';
  if (recordCountriesNorm.length === 0) return 'unverified';

  for (const rc of recordCountriesNorm) {
    if (rc === cleaned || rc.includes(cleaned) || cleaned.includes(rc)) {
      return 'matched';
    }
  }
  return 'conflict';
}

/**
 * In-memory inverted index + AML scorer for fast client-side screening across 20k+ records.
 */
export class SanctionsIndex {
  private prepared: PreparedRecord[] = [];
  private postings = new Map<string, number[]>();
  private docFreq = new Map<string, number>();

  constructor(records: SanctionRecord[]) {
    this.build(records);
  }

  private build(records: SanctionRecord[]) {
    this.prepared = new Array(records.length);
    const postingsMap = new Map<string, number[]>();
    const docFreqMap = new Map<string, number>();

    for (let idx = 0; idx < records.length; idx++) {
      const record = records[idx];
      const names: PreparedName[] = [prepareName(record.name, false)];
      if (record.aliases) {
        for (const alias of record.aliases) {
          names.push(prepareName(alias, true));
        }
      }

      const countriesNorm = (record.countries || [])
        .map((c) => normalizeName(c))
        .filter(Boolean);

      const idHaystackNorm = normalizeIdToken(`${record.id} ${record.remarks || ''}`);

      this.prepared[idx] = {
        record,
        names,
        years: extractYears(record.dobs),
        countriesNorm,
        idHaystackNorm,
      };

      const recordKeys = new Set<string>();
      const recordTokens = new Set<string>();
      for (const n of names) {
        for (const t of n.coreTokens) recordTokens.add(t);
        for (const key of getIndexKeys(n.coreTokens, n.phonetics)) {
          recordKeys.add(key);
        }
      }

      for (const t of recordTokens) {
        docFreqMap.set(t, (docFreqMap.get(t) ?? 0) + 1);
      }

      for (const key of recordKeys) {
        let arr = postingsMap.get(key);
        if (!arr) {
          arr = [];
          postingsMap.set(key, arr);
        }
        arr.push(idx);
      }
    }

    this.postings = postingsMap;
    this.docFreq = docFreqMap;
  }

  get size(): number {
    return this.prepared.length;
  }

  search(query: SearchQuery): SearchHit[] {
    const queryForms: { raw: string; isClientAlias: boolean; prepared: PreparedName }[] = [];

    const primaryTrimmed = query.name.trim();
    if (primaryTrimmed) {
      const p = prepareName(primaryTrimmed, false);
      if (p.norm) queryForms.push({ raw: primaryTrimmed, isClientAlias: false, prepared: p });
    }

    if (query.aliases) {
      for (const alias of query.aliases) {
        const t = alias.trim();
        if (!t) continue;
        const p = prepareName(t, false);
        if (p.norm) queryForms.push({ raw: t, isClientAlias: true, prepared: p });
      }
    }

    if (queryForms.length === 0) return [];

    const allowedSources = new Set(query.sources);
    const maxResults = query.maxResults;

    // Candidate retrieval via inverted index across primary name + client aliases
    const candidateIndices = new Set<number>();
    for (const qf of queryForms) {
      const queryKeys = getIndexKeys(qf.prepared.coreTokens, qf.prepared.phonetics);
      for (const key of queryKeys) {
        const list = this.postings.get(key);
        if (list) {
          for (let i = 0; i < list.length; i++) {
            candidateIndices.add(list[i]);
          }
        }
      }
    }

    const hits: SearchHit[] = [];

    for (const idx of candidateIndices) {
      const item = this.prepared[idx];
      const rec = item.record;

      if (!allowedSources.has(rec.source)) continue;
      if (query.entityType !== 'all' && rec.type !== query.entityType) continue;

      let bestScore = 0;
      let bestName = rec.name;
      let bestIsAlias = false;
      let bestReason: MatchReason = 'Strong Fuzzy Match';
      let bestMatchedQuery: string | undefined;

      for (const qf of queryForms) {
        for (let n = 0; n < item.names.length; n++) {
          const candidateName = item.names[n];
          const result = scoreNameMatch(
            qf.prepared,
            candidateName,
            this.docFreq,
            this.prepared.length
          );
          if (
            result.score > bestScore ||
            (result.score === bestScore && bestIsAlias && !candidateName.isAlias)
          ) {
            bestScore = result.score;
            bestName = candidateName.raw;
            bestIsAlias = candidateName.isAlias;
            bestReason = result.reason;
            bestMatchedQuery = qf.isClientAlias ? qf.raw : undefined;
            if (bestScore === 100 && !bestIsAlias && !qf.isClientAlias) break;
          }
        }
      }

      if (bestScore >= query.threshold) {
        hits.push({
          record: rec,
          score: bestScore,
          matchedName: bestName,
          matchedQuery: bestMatchedQuery,
          isAlias: bestIsAlias,
          reason: bestReason,
          dobStatus: evaluateDob(query.yearOfBirth, item.years),
          countryStatus: evaluateCountry(query.country, item.countriesNorm),
          idStatus: evaluateIdNumber(query.idNumber, item.idHaystackNorm),
        });
      }
    }

    hits.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      // Prefer records whose ID/DOB/country corroborate the query
      const aBoost =
        (a.idStatus === 'matched' ? 4 : 0) +
        (a.dobStatus === 'matched' ? 2 : 0) +
        (a.countryStatus === 'matched' ? 1 : 0);
      const bBoost =
        (b.idStatus === 'matched' ? 4 : 0) +
        (b.dobStatus === 'matched' ? 2 : 0) +
        (b.countryStatus === 'matched' ? 1 : 0);
      if (bBoost !== aBoost) return bBoost - aBoost;
      return a.record.name.localeCompare(b.record.name);
    });

    return maxResults !== undefined ? hits.slice(0, maxResults) : hits;
  }
}
