import { describe, expect, it } from 'vitest';
import { parseCrFilingPages } from './crFilingParser';

const SAMPLE_NAR1_PAGES = [
  // Page 1
  `Annual Return
Form NAR1
Business Registration Number
75910426
1 Company Name
SEA Charitable Foundation Limited
2 Business Name (If any)
(Nil)
3 Type of Company
Company limited by guarantee
4 Date to which this Return is Made Up
31 12 2025
6 Address of Registered Office in Hong Kong
OFFICE 1401, 14/F., HERMES COMMERCIAL CENTRE, TSIM SHA TSUI, KOWLOON, HONG KONG
22802919545 NAR1 BRN: 75910426`,
  // Page 2 (Share capital - empty)
  `Form NAR1
Business Registration Number 75910426
10 Number of Member(s) 2`,
  // Page 3 (Company Secretary Natural Person - Blank)
  `Form NAR1
12 Company Secretary
A. Company Secretary (Natural Person)
(Blank Section)`,
  // Page 4 (Company Secretary Body Corporate)
  `Form NAR1
Business Registration Number 75910426
12 Company Secretary
B. Company Secretary (Body Corporate)
Name in Chinese
Name in English
CHARIS ADVISORS LIMITED
Hong Kong Address
SUITE 1207, 12/F., TOWER 6, THE GATEWAY, HARBOUR CITY, HONG KONG
Email Address info@charis-advisors.com
Business Registration Number 72462569
Trust or Company Service Provider Licence
Licence No. TC007504`,
  // Page 5 (Director 1 - Natural Person)
  `Form NAR1
Business Registration Number 75910426
13 Directors
A. Director (Natural Person)
Capacity Director
Name in English
Surname
YUEN
Other Names
JESSICA PUI KWUN
Previous Names (Nil)
Alias (Nil)
Correspondence Address
Country/Region HONG KONG
Identification
(a) Partial Number of Hong Kong Identity Card Z706
(b) Passport (Nil)`,
  // Page 6 (Director Body Corporate - Blank)
  `Form NAR1
13 Directors
B. Director (Body Corporate)
(Blank Section)`,
  // Page 7 (Reserve Director - Blank)
  `Form NAR1
13 Directors
C. Reserve Director
(Blank Section)`,
  // Page 8 (Records & Signature)
  `Form NAR1
15 Company Records N/A
Signed YUEN JESSICA PUI KWUN`,
  // Page 9 (Continuation Sheet C - Director 2)
  `Form NAR1 Continuation Sheet C
Date to which this Return is Made Up 31 12 2025
Business Registration Number 75910426
Details of Director (Natural Person) (Section 13A)
Capacity Director
Name in English
Surname
CHIMA
Other Names
GURJEET
Previous Names (Nil)
Alias (Nil)
Country/Region HONG KONG
Identification
(a) Partial Number of Hong Kong Identity Card Z409`,
];

describe('parseCrFilingPages', () => {
  it('extracts company, BRN, made-up date, company secretary, and all directors from NAR1', () => {
    const result = parseCrFilingPages(SAMPLE_NAR1_PAGES, {
      filename: '22802919545-NAR1-20261210101522.pdf',
      usedOcr: true,
    });

    expect(result.formType).toBe('NAR1');
    expect(result.filingRef).toBe('22802919545');
    expect(result.brn).toBe('75910426');
    expect(result.companyName).toBe('SEA Charitable Foundation Limited');
    expect(result.auditPeriod).toBe('2025-12-31');
    expect(result.subjects).toHaveLength(4);

    expect(result.subjects[0]).toMatchObject({
      wpRef: 'WP-AML-01',
      name: 'SEA Charitable Foundation Limited',
      idNumber: 'BRN 75910426',
      entityType: 'entity',
      country: 'Hong Kong',
    });

    expect(result.subjects[1]).toMatchObject({
      wpRef: 'WP-AML-02',
      name: 'CHARIS ADVISORS LIMITED',
      idNumber: 'BRN 72462569 / TCSP TC007504',
      entityType: 'entity',
      role: 'Company Secretary (Body Corporate)',
    });

    expect(result.subjects[2]).toMatchObject({
      wpRef: 'WP-AML-03',
      name: 'YUEN JESSICA PUI KWUN',
      idNumber: 'HKID Z706***(*)',
      entityType: 'individual',
      role: 'Director (Natural Person)',
    });

    expect(result.subjects[3]).toMatchObject({
      wpRef: 'WP-AML-04',
      name: 'CHIMA GURJEET',
      idNumber: 'HKID Z409***(*)',
      entityType: 'individual',
      role: 'Director (Natural Person)',
    });
  });

  it('skips blank sections and deduplicates repeated entries', () => {
    const res = parseCrFilingPages([SAMPLE_NAR1_PAGES[2], SAMPLE_NAR1_PAGES[5], SAMPLE_NAR1_PAGES[6]]);
    expect(res.subjects).toHaveLength(0);
  });

  it('handles real Tesseract PSM 11 OCR quirks (boxed dates before labels, Surmame, HEX noise)', () => {
    const noisyPages = [
      `Form\nNAR1\nBusiness Registration Number\n75910426\nCompany Name\nSEA Charitable Foundation Limited\n31\n12\n2025\nDate to which this Return is Made Up\nCompany limited by guarantee`,
      `Form\nNAR1\nDirector (Natural Person)\nName in English\nSurname\nYUEN\nFF\nJESSICA PUI KWUN\nOther Names\nPrevious Names\nChinese\n(Nil)\nAlias\nHEX\n(Nil)\nEnglish\nHONG KONG\nCountry/Region\n2706\nPartial Number of Hong Kong Identity Card`,
      `Continuation Sheet C\nDetails of Director (Natural Person) (Section 13A)\nName in English\nSumame\nAEH\nCHIMA\nHF\nOther Names\nGURJEET\nAlias\nHEX\n(Nil)\nHONG KONG\nCountry/Region\nBEE hak\nZA09\nPartial Number of Hong Kong Identity Card`,
    ];

    const res = parseCrFilingPages(noisyPages, {
      filename: '22802919545-NAR1-20261210101522.pdf',
      usedOcr: true,
    });

    expect(res.auditPeriod).toBe('2025-12-31');
    expect(res.subjects).toHaveLength(3);
    expect(res.subjects[1]).toMatchObject({
      name: 'YUEN JESSICA PUI KWUN',
      aliases: '',
      country: 'Hong Kong',
    });
    expect(res.subjects[2]).toMatchObject({
      name: 'CHIMA GURJEET',
      aliases: '',
      country: 'Hong Kong',
    });
  });

  it('uses geometric bounding boxes to isolate right-hand values and ignore blank pages & left-column noise', () => {
    const res = parseCrFilingPages(
      [
        'Form NAR1\nCompany Secretary (Natural Person)\nName in English\nSurname\not EE\nOther Names',
        'Form NAR1\nDirector (Natural Person)\nName in English\nSurname\nYUEN\nOther Names\nJESSICA PUI KWUN\nHONG KONG',
      ],
      {
        usedOcr: true,
        pageBoxes: [
          // Blank page where all text is in left column (x0 < 0.41) -> must be ignored even without "(Blank Section)"
          [
            { text: 'Name in English', x0: 0.14, y0: 0.21, x1: 0.25, y1: 0.22 },
            { text: 'Surname', x0: 0.35, y0: 0.21, x1: 0.40, y1: 0.22 },
            { text: 'ot EE', x0: 0.34, y0: 0.24, x1: 0.39, y1: 0.25 },
            { text: 'Other Names', x0: 0.33, y0: 0.25, x1: 0.40, y1: 0.26 },
          ],
          // Real Director page with values in right column (x0 >= 0.41)
          [
            { text: 'Name in English', x0: 0.14, y0: 0.29, x1: 0.25, y1: 0.30 },
            { text: 'Sumame', x0: 0.35, y0: 0.29, x1: 0.40, y1: 0.30 },
            { text: 'YUEN', x0: 0.65, y0: 0.285, x1: 0.70, y1: 0.295 },
            { text: 'Other Names', x0: 0.33, y0: 0.33, x1: 0.40, y1: 0.34 },
            { text: 'JESSICA PUI KWUN', x0: 0.60, y0: 0.325, x1: 0.76, y1: 0.335 },
          ],
        ],
      }
    );

    expect(res.subjects).toHaveLength(1);
    expect(res.subjects[0]).toMatchObject({
      name: 'YUEN JESSICA PUI KWUN',
      role: 'Director (Natural Person)',
    });
  });
});
