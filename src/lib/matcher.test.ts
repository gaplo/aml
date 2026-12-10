import { describe, expect, it } from 'vitest';
import { jaroWinkler, normalizeName, phoneticToken, SanctionsIndex } from './matcher';
import type { SanctionRecord } from '../types';

const SAMPLE_RECORDS: SanctionRecord[] = [
  {
    id: 'OFAC-1',
    source: 'OFAC',
    type: 'individual',
    name: 'MADURO MOROS, Nicolas',
    aliases: ['Nicolas Maduro'],
    programs: ['VENEZUELA'],
    countries: ['Venezuela'],
    dobs: ['1962-11-23'],
    remarks: 'Passport VE-99887766; National ID 12345678.',
  },
  {
    id: 'OFAC-NON-SDN-9640',
    source: 'OFAC-NON-SDN',
    type: 'individual',
    name: 'ABU TEIR, Mohammed',
    aliases: ['Mohammed Abu Teir'],
    programs: ['NS-PLC'],
    countries: ['West Bank'],
    dobs: ['1951'],
  },
  {
    id: 'UN-1',
    source: 'UN',
    type: 'individual',
    name: 'MOHAMMED, Khalid Shaikh',
    aliases: ['Khalid Sheikh Mohammad', 'Mukhtar'],
    programs: ['UN Al-Qaida'],
    countries: ['Kuwait', 'Pakistan'],
    dobs: ['1965-04-14'],
  },
  {
    id: 'UK-1',
    source: 'UK',
    type: 'entity',
    name: 'SBERBANK OF RUSSIA PJSC',
    aliases: ['Sberbank'],
    programs: ['Russia'],
    countries: ['Russia'],
  },
  {
    id: 'UK-2',
    source: 'UK',
    type: 'individual',
    name: 'MÜLLER, Hans-Jürgen',
    aliases: ['Hans Jurgen Mueller'],
    programs: ['Test'],
    countries: ['Germany'],
    dobs: ['1972-05-19'],
  },
];

describe('AML matcher utilities', () => {
  it('normalizes diacritics, punctuation, and case', () => {
    expect(normalizeName('MÜLLER, Hans-Jürgen')).toBe('muller hans jurgen');
    expect(normalizeName('José García-López')).toBe('jose garcia lopez');
  });

  it('produces matching phonetic codes for common AML transliterations', () => {
    expect(phoneticToken('mohammed')).toBe(phoneticToken('muhammad'));
    expect(phoneticToken('osama')).toBe(phoneticToken('usama'));
    expect(phoneticToken('hussein')).toBe(phoneticToken('hussain'));
    expect(phoneticToken('aleksandr')).toBe(phoneticToken('alexander'));
  });

  it('computes Jaro-Winkler similarity accurately', () => {
    expect(jaroWinkler('martha', 'marhta')).toBeGreaterThan(0.95);
    expect(jaroWinkler('exact', 'exact')).toBe(1);
    expect(jaroWinkler('abc', 'xyz')).toBe(0);
  });
});

describe('SanctionsIndex search', () => {
  const index = new SanctionsIndex(SAMPLE_RECORDS);
  const allSources = ['OFAC', 'OFAC-NON-SDN', 'UN', 'UK'] as const;

  it('matches reversed LAST, First names as 100% exact match', () => {
    const hits = index.search({
      name: 'Nicolas Maduro Moros',
      threshold: 75,
      entityType: 'all',
      sources: [...allSources],
    });
    expect(hits.length).toBe(1);
    expect(hits[0].record.id).toBe('OFAC-1');
    expect(hits[0].score).toBe(100);
    expect(hits[0].reason).toBe('Exact Match');
  });

  it('matches aliases and flags isAlias=true', () => {
    const hits = index.search({
      name: 'Mukhtar',
      threshold: 75,
      entityType: 'all',
      sources: [...allSources],
    });
    expect(hits.length).toBe(1);
    expect(hits[0].record.id).toBe('UN-1');
    expect(hits[0].isAlias).toBe(true);
    expect(hits[0].matchedName).toBe('Mukhtar');
  });

  it('matches transliterations / typos phonetically (Muhammad vs Mohammed)', () => {
    const hits = index.search({
      name: 'Khalid Sheikh Muhammad',
      threshold: 75,
      entityType: 'all',
      sources: [...allSources],
    });
    expect(hits.length).toBe(1);
    expect(hits[0].record.id).toBe('UN-1');
    expect(hits[0].score).toBeGreaterThanOrEqual(90);
  });

  it('handles diacritics and hyphens transparently', () => {
    const hits = index.search({
      name: 'Hans Jurgen Muller',
      threshold: 80,
      entityType: 'all',
      sources: [...allSources],
    });
    expect(hits.length).toBe(1);
    expect(hits[0].record.id).toBe('UK-2');
    expect(hits[0].score).toBe(100);
  });

  it('strips corporate legal suffixes during entity screening', () => {
    const hits = index.search({
      name: 'Sberbank of Russia LLC',
      threshold: 85,
      entityType: 'entity',
      sources: [...allSources],
    });
    expect(hits.length).toBe(1);
    expect(hits[0].record.id).toBe('UK-1');
    expect(hits[0].score).toBe(100);
  });

  it('evaluates full YYYY-MM-DD DOB, Country, and ID/Registration No. corroboration', () => {
    const matched = index.search({
      name: 'Nicolas Maduro',
      idNumber: 'VE-99887766',
      threshold: 75,
      entityType: 'all',
      sources: [...allSources],
      yearOfBirth: '1962-11-23',
      country: 'Venezuela',
    });
    expect(matched[0].dobStatus).toBe('matched');
    expect(matched[0].countryStatus).toBe('matched');
    expect(matched[0].idStatus).toBe('matched');

    const conflict = index.search({
      name: 'Nicolas Maduro',
      idNumber: 'ZZ-000000',
      threshold: 75,
      entityType: 'all',
      sources: [...allSources],
      yearOfBirth: '1990-01-01',
      country: 'Canada',
    });
    expect(conflict[0].dobStatus).toBe('conflict');
    expect(conflict[0].countryStatus).toBe('conflict');
    expect(conflict[0].idStatus).toBe('unverified');
  });

  it('screens client Aliases / Former Names alongside the primary client name', () => {
    const hits = index.search({
      name: 'John Completely Unrelated',
      aliases: ['Nicolas Maduro', 'Other Alias'],
      threshold: 85,
      entityType: 'all',
      sources: [...allSources],
    });
    expect(hits).toHaveLength(1);
    expect(hits[0].record.id).toBe('OFAC-1');
    expect(hits[0].matchedQuery).toBe('Nicolas Maduro');
  });

  it('respects source and entityType filters', () => {
    const onlyUn = index.search({
      name: 'Nicolas Maduro',
      threshold: 75,
      entityType: 'all',
      sources: ['UN'],
    });
    expect(onlyUn).toHaveLength(0);

    const onlyEntities = index.search({
      name: 'Nicolas Maduro',
      threshold: 75,
      entityType: 'entity',
      sources: [...allSources],
    });
    expect(onlyEntities).toHaveLength(0);

    const onlyNonSdn = index.search({
      name: 'Mohammed Abu Teir',
      threshold: 80,
      entityType: 'all',
      sources: ['OFAC-NON-SDN'],
    });
    expect(onlyNonSdn).toHaveLength(1);
    expect(onlyNonSdn[0].record.source).toBe('OFAC-NON-SDN');

    const excludedNonSdn = index.search({
      name: 'Mohammed Abu Teir',
      threshold: 80,
      entityType: 'all',
      sources: ['OFAC'],
    });
    expect(excludedNonSdn).toHaveLength(0);
  });

  it('screens 20,000 records reliably within CI budget (< 2000ms)', () => {
    const bulk: SanctionRecord[] = [...SAMPLE_RECORDS];
    for (let i = 0; i < 20_000; i++) {
      bulk.push({
        id: `OFAC-SYN-${i}`,
        source: 'OFAC',
        type: i % 3 === 0 ? 'entity' : 'individual',
        name: `SYNTHETIC${i}, Person${i % 100}`,
        aliases: [`Record${i} Holdings Ltd`],
        countries: ['Unknown'],
      });
    }
    const largeIndex = new SanctionsIndex(bulk);
    const t0 = performance.now();
    const hits = largeIndex.search({
      name: 'Khalid Sheikh Muhammad',
      threshold: 75,
      entityType: 'all',
      sources: ['OFAC', 'OFAC-NON-SDN', 'UN', 'UK'],
    });
    const elapsed = performance.now() - t0;
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits[0].record.id).toBe('UN-1');
    expect(elapsed).toBeLessThan(2000);
  });

  it('returns all matches without silent 100-result truncation when maxResults is omitted', () => {
    const many: SanctionRecord[] = Array.from({ length: 135 }, (_, i) => ({
      id: `OFAC-DUP-${i}`,
      source: 'OFAC',
      type: 'individual',
      name: `SMITH, John ${i}`,
    }));
    const idx = new SanctionsIndex(many);
    const allHits = idx.search({
      name: 'John Smith',
      threshold: 75,
      entityType: 'all',
      sources: ['OFAC'],
    });
    expect(allHits).toHaveLength(135);
  });

  it('down-weights generic corporate boilerplate words to prevent false positives', () => {
    const corpRecords: SanctionRecord[] = [
      {
        id: 'OFAC-C1',
        source: 'OFAC',
        type: 'entity',
        name: 'ISRAA CHARITABLE FOUNDATION NETHERLANDS',
        countries: ['Netherlands'],
      },
      {
        id: 'OFAC-C2',
        source: 'OFAC',
        type: 'entity',
        name: 'SAI ADVISORS INC.',
        countries: ['United States'],
      },
    ];
    const corpIndex = new SanctionsIndex(corpRecords);

    const seaHits = corpIndex.search({
      name: 'SEA Charitable Foundation Limited',
      threshold: 75,
      entityType: 'entity',
      sources: ['OFAC'],
    });
    expect(seaHits).toHaveLength(0);

    const charisHits = corpIndex.search({
      name: 'CHARIS ADVISORS LIMITED',
      threshold: 75,
      entityType: 'entity',
      sources: ['OFAC'],
    });
    expect(charisHits).toHaveLength(0);
  });
});
