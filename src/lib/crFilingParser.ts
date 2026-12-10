import type { EntityType } from '../types';

export interface OcrLineBox {
  text: string;
  /** Normalized 0..1 coordinates relative to page width & height */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  confidence?: number;
}

export interface CrExtractedSubject {
  id: string;
  wpRef: string;
  name: string;
  aliases: string;
  idNumber: string;
  dob: string;
  country: string;
  entityType: EntityType;
  role: string;
  sourcePage: number;
}

export interface CrFilingData {
  formType: string;
  filingRef: string;
  companyName: string;
  brn: string;
  auditPeriod: string; // YYYY-MM-DD if detected, else ''
  subjects: CrExtractedSubject[];
  pageCount: number;
  usedOcr: boolean;
  rawPageTexts?: string[];
}

function cleanLine(s: string): string {
  return s
    .replace(/[|[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isNilValue(val: string): boolean {
  const v = val.replace(/[().:\-_/\s'"]/g, '').toLowerCase();
  return (
    !v ||
    v === 'nil' ||
    v === 'ni' ||
    v === 'nii' ||
    v === 'nll' ||
    v === 'na' ||
    v === 'none' ||
    v === 'blanksection' ||
    v === 'blank'
  );
}

function extractEnglishLine(raw: string): string {
  return raw
    .replace(/[\u3000-\u9fff\uff00-\uffef]/g, ' ')
    .replace(/[|_=~`^<>\\]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseDmyToIso(day: string, month: string, year: string): string {
  const d = Number(day);
  const m = Number(month);
  const y = Number(year);
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return '';
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function extractDateNear(text: string, anchorRegex: RegExp): string {
  const globalRe = new RegExp(
    anchorRegex.source,
    anchorRegex.flags.includes('g') ? anchorRegex.flags : `${anchorRegex.flags}g`
  );
  let m: RegExpExecArray | null;
  while ((m = globalRe.exec(text)) !== null) {
    const start = Math.max(0, m.index - 80);
    const end = Math.min(text.length, m.index + m[0].length + 220);
    const windowText = text.slice(start, end);

    const dmy = /\b(\d{1,2})[\s/\-.]+(\d{1,2})[\s/\-.]+((?:19|20)\d{2})\b/.exec(windowText);
    if (dmy) {
      const iso = parseDmyToIso(dmy[1], dmy[2], dmy[3]);
      if (iso) return iso;
    }
    const isoMatch = /\b((?:19|20)\d{2})-(\d{2})-(\d{2})\b/.exec(windowText);
    if (isoMatch) {
      const iso = parseDmyToIso(isoMatch[3], isoMatch[2], isoMatch[1]);
      if (iso) return iso;
    }
  }
  return '';
}

function looksLikeNoise(s: string): boolean {
  if (!s) return true;
  if (isNilValue(s)) return true;
  if (!/[A-Za-z]/.test(s)) return true;
  if (
    /^(Chinese|English|Su(?:r[mn]{1,2}|rn|m)a[mn]{1,2}e|Other\s+Names?|Name\s+in\s+English|Name\s+in\s+Chinese|Previous\s+Names?|Alias|Capacity|Director|Alternate|Blank\s+Section|HEX|AEH|EX|FX|BX|HX|XH|EK|FF|HF|BF|ZF)$/i.test(
      s
    )
  ) {
    return true;
  }
  if (/^[a-z]{1,4}$/.test(s)) return true;
  if (s.length === 1) return true;
  if (
    /^[A-Za-z]{2}$/.test(s) &&
    !/^(LI|NG|YU|HO|MA|WU|LO|KO|IP|AU|SO|TO|PO|FU|LU|XU|YE|HE|GU|SU|DU|HU|MO|NI|QI|SI|XI|YI|AN|BA|BI|BO|BU|CA|DA|DI|DO|FA|FE|GA|GE|HA|JI|KA|KE|KU|LA|LE|MI|MU|NA|NO|PA|PE|PI|PU|RA|RE|RI|RO|SA|SE|TA|TE|TI|TU|WA|WE|WO|YA|YO|ZA|ZE|ZU)$/i.test(
      s
    )
  ) {
    return true;
  }
  const letters = (s.match(/[A-Za-z]/g) || []).length;
  if (letters / s.replace(/\s+/g, '').length < 0.72) return true;
  return false;
}

/**
 * Geometric helper for 2-column HK CR forms:
 * Finds a label line on the left side (x0 < maxLabelX) and reads value lines
 * strictly in the right-hand value box column (x0 >= minValueX) on the same Y row.
 */
function findValueRightOfLabel(
  boxes: OcrLineBox[],
  labelRegex: RegExp,
  opts: { minValueX?: number; maxLabelX?: number; yTolerance?: number } = {}
): string {
  const minValueX = opts.minValueX ?? 0.41;
  const maxLabelX = opts.maxLabelX ?? 0.48;
  const yTolerance = opts.yTolerance ?? 0.018;

  const labelBox = boxes.find((b) => b.x0 < maxLabelX && labelRegex.test(b.text));
  if (!labelBox) return '';

  const labelY = (labelBox.y0 + labelBox.y1) / 2;
  const candidates = boxes
    .filter((b) => {
      if (b.x0 < minValueX) return false;
      const yMid = (b.y0 + b.y1) / 2;
      return Math.abs(yMid - labelY) <= yTolerance;
    })
    .sort((a, b) => a.x0 - b.x0);

  if (candidates.length === 0) return '';
  const cleanedParts = candidates
    .map((c) => extractEnglishLine(c.text))
    .filter((v) => v && !isNilValue(v) && !looksLikeNoise(v));
  const combined = cleanedParts.join(' ').trim();
  if (!combined || isNilValue(combined) || looksLikeNoise(combined)) return '';
  return combined;
}

/**
 * Geometric helper for stacked fields (e.g. Page 1 Section 1 "Company Name" label above full-width box).
 */
function findValueBelowLabel(
  boxes: OcrLineBox[],
  labelRegex: RegExp,
  opts: { maxDy?: number; minDy?: number; stopRegex?: RegExp } = {}
): string {
  const minDy = opts.minDy ?? 0.008;
  const maxDy = opts.maxDy ?? 0.065;

  const labelBox = boxes.find((b) => labelRegex.test(b.text));
  if (!labelBox) return '';

  const candidates = boxes
    .filter((b) => {
      const dy = b.y0 - labelBox.y1;
      if (dy < minDy || dy > maxDy) return false;
      if (opts.stopRegex && opts.stopRegex.test(b.text)) return false;
      return true;
    })
    .sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);

  for (const c of candidates) {
    const eng = extractEnglishLine(c.text);
    if (eng && !looksLikeNoise(eng)) return eng;
  }
  return '';
}

function extractCountry(pageText: string): string {
  const anchor = /Country\s*\/?\s*Region/i.exec(pageText);
  if (anchor) {
    const start = Math.max(0, anchor.index - 60);
    const end = Math.min(pageText.length, anchor.index + anchor[0].length + 60);
    if (/HONG\s*KONG/i.test(pageText.slice(start, end))) return 'Hong Kong';
  }
  if (/HONG\s*KONG/i.test(pageText)) return 'Hong Kong';

  if (anchor) {
    const after = pageText.slice(
      anchor.index + anchor[0].length,
      anchor.index + anchor[0].length + 60
    );
    const candidate = extractEnglishLine(after.split(/\r?\n/)[0] || '');
    if (
      candidate &&
      !looksLikeNoise(candidate) &&
      candidate.length <= 40 &&
      !/email|address/i.test(candidate)
    ) {
      return candidate
        .split(' ')
        .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
        .join(' ');
    }
  }
  return '';
}

function extractPartialHkid(pageText: string, boxes?: OcrLineBox[]): string {
  if (boxes && boxes.length > 0) {
    const anchor = boxes.find((b) => /Hong\s+Kong\s+Identity\s+Card/i.test(b.text));
    if (anchor) {
      const yMid = (anchor.y0 + anchor.y1) / 2;
      const rightText = boxes
        .filter((b) => b.x0 >= 0.45 && Math.abs((b.y0 + b.y1) / 2 - yMid) <= 0.035)
        .map((b) => b.text)
        .join(' ');
      const m = /\b([A-Z]{1,2}\d{3}|[A-Z][A-Z0-9]\d{2}|[2Z]\d{3})\b/.exec(rightText);
      if (m && !/^(19|20)\d{2}$/.test(m[1])) return `HKID ${m[1]}***(*)`;
    }
  }

  const anchor = /Hong\s+Kong\s+Identity\s+Card/i.exec(pageText);
  if (!anchor) return '';
  const start = Math.max(0, anchor.index - 80);
  const end = Math.min(pageText.length, anchor.index + anchor[0].length + 140);
  const windowText = pageText.slice(start, end);

  const strictMatch = /\b([A-Z]{1,2}\d{3})\b/.exec(windowText);
  if (strictMatch) return `HKID ${strictMatch[1]}***(*)`;

  const ocrMatch = /\b([A-Z][A-Z0-9]\d{2}|[2Z]\d{3})\b/.exec(windowText);
  if (ocrMatch && !/^(19|20)\d{2}$/.test(ocrMatch[1])) {
    return `HKID ${ocrMatch[1]}***(*)`;
  }
  return '';
}

function extractPassport(pageText: string, boxes?: OcrLineBox[]): string {
  // Require real passport alphanumeric pattern containing at least 2 digits (prevents "fit", "EEE", "edie")
  const passportNumRe = /\b(?=[A-Z0-9]*\d[A-Z0-9]*\d)([A-Z0-9]{4,12})\b/;

  if (boxes && boxes.length > 0) {
    const anchor = boxes.find((b) => /Passport/i.test(b.text));
    if (anchor) {
      const rightText = boxes
        .filter((b) => b.x0 >= 0.45 && b.y0 >= anchor.y0 - 0.02 && b.y1 <= anchor.y1 + 0.09)
        .map((b) => b.text)
        .join(' ');
      const m = passportNumRe.exec(rightText);
      if (m && !/^(19|20)\d{2}$/.test(m[1])) return `Passport ${m[1]}***`;
    }
    return '';
  }

  const section = /Passport[\s\S]{0,200}/i.exec(pageText);
  if (!section) return '';
  const numMatch = /Partial\s+Number[\s\S]{0,60}?((?=[A-Z0-9]*\d[A-Z0-9]*\d)[A-Z0-9]{4,12})/.exec(
    section[0]
  );
  if (numMatch && !isNilValue(numMatch[1])) {
    return `Passport ${numMatch[1]}***`;
  }
  return '';
}

function extractFieldAfter(lines: string[], labelRegex: RegExp, stopRegex: RegExp): string {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const match = labelRegex.exec(line);
    if (!match) continue;

    const sameLineRest = extractEnglishLine(line.slice(match.index + match[0].length));
    if (sameLineRest && !looksLikeNoise(sameLineRest) && !stopRegex.test(sameLineRest)) {
      return sameLineRest;
    }

    for (let j = i + 1; j < Math.min(lines.length, i + 5); j++) {
      const next = cleanLine(lines[j]);
      if (!next) continue;
      if (stopRegex.test(next)) break;
      const eng = extractEnglishLine(next);
      if (/\(\s*n[il1]{1,2}\s*\)/i.test(next) || (eng && isNilValue(eng))) {
        return '';
      }
      if (eng && !looksLikeNoise(eng)) {
        return eng;
      }
    }
  }
  return '';
}

function extractNaturalPersonFromPage(
  pageText: string,
  pageNumber: number,
  role: string,
  boxes?: OcrLineBox[]
): Omit<CrExtractedSubject, 'id' | 'wpRef'> | null {
  if (/blank\s*section/i.test(pageText)) return null;

  const surnameLabelRe = /\bSu(?:r[mn]{1,2}|rn|m)a[mn]{1,2}e\b/i;
  const otherNamesLabelRe = /\bOther\s+Names?\b/i;
  const nameInEnglishRe = /\bName\s+in\s+English\b/i;

  let surname = '';
  let otherNames = '';
  let aliasesList: string[] = [];

  if (boxes && boxes.length > 0) {
    // 1. Geometric 2-column extraction: read ONLY right-hand value column (x0 >= 0.41)
    //    aligned to the "Name in English" / "Surname" and "Other Names" Y-rows!
    //    This completely eliminates left-column Chinese OCR noise and blank-page false hits.
    surname =
      findValueRightOfLabel(boxes, surnameLabelRe, { minValueX: 0.41, yTolerance: 0.018 }) ||
      findValueRightOfLabel(boxes, nameInEnglishRe, { minValueX: 0.41, yTolerance: 0.018 });

    otherNames = findValueRightOfLabel(boxes, otherNamesLabelRe, {
      minValueX: 0.41,
      yTolerance: 0.018,
    });

    // Previous Names (English) and Alias (English)
    const prevRow = boxes.find((b) => b.x0 < 0.45 && /Previous\s+Names?/i.test(b.text));
    if (prevRow) {
      const yMid = (prevRow.y0 + prevRow.y1) / 2;
      const engVal = boxes
        .filter((b) => b.x0 >= 0.62 && Math.abs((b.y0 + b.y1) / 2 - yMid) <= 0.025)
        .map((b) => extractEnglishLine(b.text))
        .filter((v) => v && !isNilValue(v) && !looksLikeNoise(v))
        .join(' ');
      if (engVal) aliasesList.push(engVal);
    }

    const aliasRow = boxes.find((b) => b.x0 < 0.45 && /\bAlias\b/i.test(b.text));
    if (aliasRow) {
      const yBase = (aliasRow.y0 + aliasRow.y1) / 2;
      const aliasEngLabel = boxes.find(
        (b) => b.x0 < 0.45 && b.y0 > yBase && b.y0 < yBase + 0.06 && /\bEnglish\b/i.test(b.text)
      );
      if (aliasEngLabel) {
        const yMid = (aliasEngLabel.y0 + aliasEngLabel.y1) / 2;
        const aliasVal = boxes
          .filter((b) => b.x0 >= 0.41 && Math.abs((b.y0 + b.y1) / 2 - yMid) <= 0.025)
          .map((b) => extractEnglishLine(b.text))
          .filter((v) => v && !isNilValue(v) && !looksLikeNoise(v))
          .join(' ');
        if (aliasVal) aliasesList.push(aliasVal);
      }
    }
  } else {
    // 2. Fallback plain-text extraction (for embedded-text PDFs / text-only inputs)
    const lines = pageText
      .split(/\r?\n/)
      .map(cleanLine)
      .filter(Boolean);

    const stopRe = /\b(Previous\s+Names?|Alias|Correspondence|Address|Email|Identification)\b/i;
    const surnameIdx = lines.findIndex((l) => surnameLabelRe.test(l));
    const otherIdx = lines.findIndex((l) => otherNamesLabelRe.test(l));

    surname = extractFieldAfter(
      lines,
      surnameLabelRe,
      /\b(Other\s+Names?|Previous\s+Names?|Alias|Correspondence|Address)\b/i
    );
    otherNames = extractFieldAfter(lines, otherNamesLabelRe, stopRe);

    if (!otherNames && otherIdx > 0) {
      for (let k = otherIdx - 1; k >= Math.max(0, otherIdx - 2); k--) {
        if (k <= surnameIdx) break;
        const candidate = extractEnglishLine(lines[k]);
        if (
          candidate &&
          candidate.toLowerCase() !== surname.toLowerCase() &&
          !looksLikeNoise(candidate) &&
          !stopRe.test(candidate)
        ) {
          otherNames = candidate;
          break;
        }
      }
    }

    if (!surname && otherIdx > 0) {
      const engIdx = lines.findIndex((l) => nameInEnglishRe.test(l));
      if (engIdx >= 0 && engIdx < otherIdx) {
        for (let k = engIdx + 1; k < otherIdx; k++) {
          const candidate = extractEnglishLine(lines[k]);
          if (
            candidate &&
            candidate.toLowerCase() !== otherNames.toLowerCase() &&
            !looksLikeNoise(candidate)
          ) {
            surname = candidate;
            break;
          }
        }
      }
    }

    const prevName = extractFieldAfter(
      lines,
      /\bPrevious\s+Names?\b/i,
      /\b(Alias|Correspondence|Address|Country|Identification)\b/i
    );
    const alias = extractFieldAfter(
      lines,
      /\bAlias\b/i,
      /\b(Correspondence|Address|Country|Identification|Email)\b/i
    );
    aliasesList = [prevName, alias].filter(
      (v) => v && !looksLikeNoise(v) && !/^(Chinese|English)$/i.test(v)
    );
  }

  const fullName = [surname, otherNames].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  if (!fullName || isNilValue(fullName) || looksLikeNoise(fullName)) return null;

  const hkid = extractPartialHkid(pageText, boxes);
  const passport = hkid ? '' : extractPassport(pageText, boxes);
  const country = extractCountry(pageText);

  return {
    name: fullName,
    aliases: aliasesList.join(', '),
    idNumber: hkid || passport,
    dob: '',
    country: country || 'Hong Kong',
    entityType: 'individual',
    role,
    sourcePage: pageNumber,
  };
}

function extractBodyCorporateFromPage(
  pageText: string,
  pageNumber: number,
  role: string,
  companyBrn: string,
  boxes?: OcrLineBox[]
): Omit<CrExtractedSubject, 'id' | 'wpRef'> | null {
  if (/blank\s*section/i.test(pageText)) return null;

  let corpName = '';

  if (boxes && boxes.length > 0) {
    corpName = findValueRightOfLabel(boxes, /\bName\s+in\s+English\b/i, {
      minValueX: 0.41,
      yTolerance: 0.018,
    });
  } else {
    const lines = pageText
      .split(/\r?\n/)
      .map(cleanLine)
      .filter(Boolean);
    corpName = extractFieldAfter(
      lines,
      /\bName\s+in\s+English\b/i,
      /\b(Hong\s+Kong|Address|Flat|Suite|Floor|Email|Business\s+Registration)\b/i
    );
  }

  if (!corpName || isNilValue(corpName) || looksLikeNoise(corpName)) return null;

  const allBrns = Array.from(pageText.matchAll(/\b(\d{8})\b/g)).map((m) => m[1]);
  const corpBrn = allBrns.find((b) => b !== companyBrn) || '';
  const tcspMatch = /\b(TC\d{5,8})\b/i.exec(pageText);
  const idParts = [
    corpBrn ? `BRN ${corpBrn}` : '',
    tcspMatch ? `TCSP ${tcspMatch[1].toUpperCase()}` : '',
  ].filter(Boolean);

  return {
    name: corpName,
    aliases: '',
    idNumber: idParts.join(' / '),
    dob: '',
    country: extractCountry(pageText) || 'Hong Kong',
    entityType: 'entity',
    role,
    sourcePage: pageNumber,
  };
}

/**
 * Parses extracted page text (and optional normalized OCR bounding boxes) from
 * Hong Kong Companies Registry PDFs (NAR1, NNC1/NNC1G, ND2A).
 */
export function parseCrFilingPages(
  pageTexts: string[],
  options: { filename?: string; usedOcr?: boolean; pageBoxes?: (OcrLineBox[] | undefined)[] } = {}
): CrFilingData {
  const fullText = pageTexts.join('\n\n');
  const page1 = pageTexts[0] || '';
  const page1Boxes = options.pageBoxes?.[0];
  const filename = options.filename || '';

  const formMatch =
    /\b(N\s*A\s*R\s*1|N\s*N\s*C\s*1\s*G?|N\s*D\s*2\s*A|N\s*S\s*C\s*1)\b/i.exec(page1) ||
    /\b(NAR1|NNC1G|NNC1|ND2A|NSC1)\b/i.exec(filename);
  const formType = formMatch ? formMatch[1].replace(/\s+/g, '').toUpperCase() : 'CR Filing';

  const filingRefMatch = /\b(\d{10,12})\b/.exec(filename) || /\b(\d{10,12})\b/.exec(page1);
  const filingRef = filingRefMatch ? filingRefMatch[1] : '';

  const brnMatch =
    /Business\s+Registration\s+Number[\s\S]{0,80}?\b(\d{8})\b/i.exec(page1) ||
    /BRN[:\s]+(\d{8})\b/i.exec(page1) ||
    /Business\s+Registration\s+Number[\s\S]{0,80}?\b(\d{8})\b/i.exec(fullText);
  const brn = brnMatch ? brnMatch[1] : '';

  const auditPeriod =
    extractDateNear(fullText, /Date\s+to\s+which\s+this\s+Return\s+is\s+Made\s+Up/i) ||
    extractDateNear(page1, /Date\s+of\s+Incorporation/i) ||
    '';

  let companyName = '';
  if (page1Boxes && page1Boxes.length > 0) {
    companyName = findValueBelowLabel(page1Boxes, /\bCompany\s+Name\b/i, {
      stopRegex: /\b(Business\s+Name|Type\s+of\s+Company)\b/i,
    });
  }
  if (!companyName) {
    const page1Lines = page1
      .split(/\r?\n/)
      .map(cleanLine)
      .filter(Boolean);
    companyName = extractFieldAfter(
      page1Lines,
      /\bCompany\s+Name\b/i,
      /\b(Business\s+Name|Type\s+of\s+Company|Private\s+company|Public\s+company|Business\s+Nature)\b/i
    );
  }

  const isGuarantee = /Company\s+limited\s+by\s+guarantee/i.test(page1);
  const companyRole = isGuarantee
    ? 'Subject Entity (Company Limited by Guarantee)'
    : 'Subject Entity';

  const rawSubjects: Omit<CrExtractedSubject, 'id' | 'wpRef'>[] = [];

  if (companyName) {
    rawSubjects.push({
      name: companyName,
      aliases: '',
      idNumber: brn ? `BRN ${brn}` : '',
      dob: '',
      country: 'Hong Kong',
      entityType: 'entity',
      role: companyRole,
      sourcePage: 1,
    });
  }

  for (let i = 0; i < pageTexts.length; i++) {
    const pText = pageTexts[i];
    const pBoxes = options.pageBoxes?.[i];
    const pageNum = i + 1;

    if (
      /Company\s+Secretary\s*\(\s*Natural\s+Person\s*\)/i.test(pText) ||
      (/Continuation\s+Sheet\s+A\b/i.test(pText) && /Company\s+Secretary/i.test(pText))
    ) {
      const sec = extractNaturalPersonFromPage(
        pText,
        pageNum,
        'Company Secretary (Natural Person)',
        pBoxes
      );
      if (sec) rawSubjects.push(sec);
      continue;
    }

    if (
      /Company\s+Secretary\s*\(\s*Body\s+Corporate\s*\)/i.test(pText) ||
      (/Continuation\s+Sheet\s+B\b/i.test(pText) && /Company\s+Secretary/i.test(pText))
    ) {
      const sec = extractBodyCorporateFromPage(
        pText,
        pageNum,
        'Company Secretary (Body Corporate)',
        brn,
        pBoxes
      );
      if (sec) rawSubjects.push(sec);
      continue;
    }

    if (
      /Director\s*\(\s*Natural\s+Person\s*\)/i.test(pText) ||
      /Details\s+of\s+Director\s*\(\s*Natural\s+Person\s*\)/i.test(pText) ||
      /Continuation\s+Sheet\s+C\b/i.test(pText)
    ) {
      const dir = extractNaturalPersonFromPage(
        pText,
        pageNum,
        'Director (Natural Person)',
        pBoxes
      );
      if (dir) rawSubjects.push(dir);
      continue;
    }

    if (
      /Director\s*\(\s*Body\s+Corporate\s*\)/i.test(pText) ||
      /Continuation\s+Sheet\s+D\b/i.test(pText)
    ) {
      const dir = extractBodyCorporateFromPage(
        pText,
        pageNum,
        'Director (Body Corporate)',
        brn,
        pBoxes
      );
      if (dir) rawSubjects.push(dir);
      continue;
    }

    if (/Reserve\s+Director/i.test(pText)) {
      const rdir = extractNaturalPersonFromPage(pText, pageNum, 'Reserve Director', pBoxes);
      if (rdir) rawSubjects.push(rdir);
      continue;
    }
  }

  const seen = new Set<string>();
  const subjects: CrExtractedSubject[] = [];
  for (const s of rawSubjects) {
    const key = `${s.entityType}:${s.name.toLowerCase().replace(/\s+/g, ' ')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const num = String(subjects.length + 1).padStart(2, '0');
    subjects.push({
      ...s,
      id: `cr-subj-${subjects.length + 1}`,
      wpRef: `WP-AML-${num}`,
    });
  }

  return {
    formType,
    filingRef,
    companyName,
    brn,
    auditPeriod,
    subjects,
    pageCount: pageTexts.length,
    usedOcr: Boolean(options.usedOcr),
    rawPageTexts: pageTexts,
  };
}
