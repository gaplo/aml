export type SanctionsSource = 'OFAC' | 'OFAC-NON-SDN' | 'UN' | 'UK';

export type EntityType = 'individual' | 'entity' | 'vessel' | 'aircraft' | 'unknown';

/** Compact serialized record stored in public/data/sanctions.json */
export interface SanctionRecord {
  id: string;
  source: SanctionsSource;
  type: EntityType;
  name: string;
  aliases?: string[];
  programs?: string[];
  countries?: string[];
  dobs?: string[];
  remarks?: string;
}

export interface SourceStatus {
  source: SanctionsSource;
  label: string;
  count: number;
  status: 'ok' | 'error' | 'sample';
  fetchedAt: string;
  url?: string;
  error?: string;
}

export interface SanctionsDataset {
  mode: 'live' | 'sample';
  generatedAt: string;
  totalCount: number;
  sources: SourceStatus[];
  records: SanctionRecord[];
}

export type MatchReason =
  | 'Exact Match'
  | 'Exact Alias Match'
  | 'Strong Fuzzy Match'
  | 'Fuzzy Alias Match'
  | 'Token Match'
  | 'Phonetic Match';

export type SecondaryMatchStatus = 'matched' | 'conflict' | 'unverified';

export interface SearchQuery {
  name: string;
  aliases?: string[];
  idNumber?: string;
  threshold: number; // 0 to 100
  entityType: EntityType | 'all';
  sources: SanctionsSource[];
  yearOfBirth?: string; // accepts YYYY or full YYYY-MM-DD
  country?: string;
  maxResults?: number;
}

export interface SearchHit {
  record: SanctionRecord;
  score: number; // 0 to 100
  matchedName: string;
  matchedQuery?: string; // populated when a client alias triggered the hit
  isAlias: boolean;
  reason: MatchReason;
  dobStatus: SecondaryMatchStatus;
  countryStatus: SecondaryMatchStatus;
  idStatus: SecondaryMatchStatus;
}

export interface BatchRowResult {
  inputName: string;
  yearOfBirth?: string;
  country?: string;
  hits: SearchHit[];
  topScore: number;
  status: 'match' | 'clear';
}
