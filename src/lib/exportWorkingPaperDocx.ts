import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TabStopType,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';

export interface WorkingPaperHitRow {
  hitNumber: number;
  profileName: string;
  aliasNote?: string;
  category: string;
  sourceLabel: string;
  recordId?: string;
  scoreText: string;
  disposition: string;
  rationale: string;
  isPlaceholder?: boolean;
}

export interface WorkingPaperDocxData {
  appVersion: string;
  wpRef: string;
  engagementName: string;
  auditPeriod: string;
  preparerDisplay: string;
  reviewerDisplay: string;
  clientName: string;
  aliasesDisplay: string;
  idRegNoDisplay: string;
  dobDisplay: string;
  nationalityDisplay: string;
  roleDisplay: string;
  databaseToolDisplay: string;
  timestampDisplay: string;
  thresholdDisplay: string;
  sourceExportRef: string;
  lists: {
    unChecked: boolean;
    ofacChecked: boolean;
    ofacLabel: string;
    ukChecked: boolean;
    localRegChecked: boolean;
    pepChecked: boolean;
    lawEnfChecked: boolean;
    adverseMediaChecked: boolean;
    otherChecked: boolean;
    otherText: string;
  };
  kpis: {
    total: number;
    falsePositives: number;
    trueMatches: number;
    escalationRequired: boolean;
  };
  hitRows: WorkingPaperHitRow[];
  hiddenHitCount: number;
  escalatedToDisplay: string;
  dateEscalatedDisplay: string;
  eddNotesDisplay: string;
  conclusionAccepted: boolean;
}

const FONT = 'Arial';
const NAVY = '1E3A8A';
const CHARCOAL = '111827';
const MUTED = '4B5563';
const LIGHT_GRAY = 'F3F4F6';
const ZEBRA = 'F8FAFC';
const BORDER_GRAY = 'D1D5DB';

const CELL_BORDER = {
  top: { style: BorderStyle.SINGLE, size: 4, color: BORDER_GRAY },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER_GRAY },
  left: { style: BorderStyle.SINGLE, size: 4, color: BORDER_GRAY },
  right: { style: BorderStyle.SINGLE, size: 4, color: BORDER_GRAY },
};

const NO_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
};

const CELL_MARGINS = { top: 80, bottom: 80, left: 110, right: 110 };

function sectionHeading(text: string): Paragraph {
  return new Paragraph({
    spacing: { before: 220, after: 120 },
    shading: { type: ShadingType.CLEAR, fill: LIGHT_GRAY, color: 'auto' },
    border: {
      left: { style: BorderStyle.SINGLE, size: 24, color: NAVY, space: 8 },
      top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
    },
    children: [
      new TextRun({
        text,
        bold: true,
        font: FONT,
        size: 19, // 9.5pt
        color: CHARCOAL,
      }),
    ],
  });
}

function kvLabelCell(text: string, widthPct = 21): TableCell {
  return new TableCell({
    width: { size: widthPct, type: WidthType.PERCENTAGE },
    shading: { type: ShadingType.CLEAR, fill: LIGHT_GRAY, color: 'auto' },
    borders: CELL_BORDER,
    margins: CELL_MARGINS,
    verticalAlign: VerticalAlign.TOP,
    children: [
      new Paragraph({
        spacing: { before: 0, after: 0 },
        children: [
          new TextRun({ text, bold: true, font: FONT, size: 18, color: CHARCOAL }),
        ],
      }),
    ],
  });
}

function kvValueCell(text: string, widthPct = 29, columnSpan?: number): TableCell {
  const isMuted =
    text === 'None' ||
    text === 'Not Provided' ||
    text === 'Pending Review' ||
    text === 'Pending' ||
    text === 'Pending Escalation' ||
    text === 'N/A';

  return new TableCell({
    width: { size: widthPct, type: WidthType.PERCENTAGE },
    columnSpan,
    shading: { type: ShadingType.CLEAR, fill: 'FFFFFF', color: 'auto' },
    borders: CELL_BORDER,
    margins: CELL_MARGINS,
    verticalAlign: VerticalAlign.TOP,
    children: [
      new Paragraph({
        spacing: { before: 0, after: 0 },
        children: [
          new TextRun({
            text,
            font: FONT,
            size: 18,
            color: isMuted ? MUTED : CHARCOAL,
          }),
        ],
      }),
    ],
  });
}

function checklistCell(checked: boolean, text: string, subNote?: string): TableCell {
  const runs: TextRun[] = [
    new TextRun({
      text: `${checked ? '☑' : '☐'}  ${text}`,
      font: FONT,
      size: 18,
      color: CHARCOAL,
    }),
  ];
  if (subNote) {
    runs.push(
      new TextRun({
        text: ` ${subNote}`,
        font: FONT,
        size: 17,
        color: MUTED,
      })
    );
  }
  return new TableCell({
    width: { size: 50, type: WidthType.PERCENTAGE },
    borders: CELL_BORDER,
    margins: CELL_MARGINS,
    children: [new Paragraph({ spacing: { before: 0, after: 0 }, children: runs })],
  });
}

function buildAlertLogRows(rows: WorkingPaperHitRow[]): TableRow[] {
  const headerCell = (text: string, widthPct: number) =>
    new TableCell({
      width: { size: widthPct, type: WidthType.PERCENTAGE },
      shading: { type: ShadingType.CLEAR, fill: NAVY, color: 'auto' },
      borders: {
        top: { style: BorderStyle.SINGLE, size: 4, color: NAVY },
        bottom: { style: BorderStyle.SINGLE, size: 4, color: NAVY },
        left: { style: BorderStyle.SINGLE, size: 4, color: NAVY },
        right: { style: BorderStyle.SINGLE, size: 4, color: NAVY },
      },
      margins: CELL_MARGINS,
      verticalAlign: VerticalAlign.TOP,
      children: [
        new Paragraph({
          spacing: { before: 0, after: 0 },
          children: [new TextRun({ text, bold: true, font: FONT, size: 17, color: 'FFFFFF' })],
        }),
      ],
    });

  const out: TableRow[] = [
    new TableRow({
      tableHeader: true,
      children: [
        headerCell('Hit #', 6),
        headerCell('Matched Profile Name', 19),
        headerCell('Category', 12),
        headerCell('Source List / Publication', 15),
        headerCell('Score', 7),
        headerCell('Disposition', 14),
        headerCell('Rationale & Corroborating Evidence', 27),
      ],
    }),
  ];

  const paddedRows: (WorkingPaperHitRow | { hitNumber: number; empty: true })[] = [...rows];
  while (paddedRows.length < 3) {
    paddedRows.push({ hitNumber: paddedRows.length + 1, empty: true });
  }

  paddedRows.forEach((row, idx) => {
    const fill = idx % 2 === 1 ? ZEBRA : 'FFFFFF';
    const makeCell = (widthPct: number, children: Paragraph[]) =>
      new TableCell({
        width: { size: widthPct, type: WidthType.PERCENTAGE },
        shading: { type: ShadingType.CLEAR, fill, color: 'auto' },
        borders: CELL_BORDER,
        margins: CELL_MARGINS,
        verticalAlign: VerticalAlign.TOP,
        children,
      });

    if ('empty' in row) {
      out.push(
        new TableRow({
          children: [
            makeCell(6, [
              new Paragraph({
                spacing: { before: 0, after: 0 },
                children: [new TextRun({ text: String(row.hitNumber), font: FONT, size: 17, color: CHARCOAL })],
              }),
            ]),
            makeCell(19, [new Paragraph({ text: '' })]),
            makeCell(12, [new Paragraph({ text: '' })]),
            makeCell(15, [new Paragraph({ text: '' })]),
            makeCell(7, [new Paragraph({ text: '' })]),
            makeCell(14, [new Paragraph({ text: '' })]),
            makeCell(27, [new Paragraph({ text: '' })]),
          ],
        })
      );
      return;
    }

    const textColor = row.isPlaceholder ? MUTED : CHARCOAL;
    const nameParagraphs: Paragraph[] = [
      new Paragraph({
        spacing: { before: 0, after: 0 },
        children: [
          new TextRun({
            text: row.profileName,
            bold: !row.isPlaceholder,
            font: FONT,
            size: 17,
            color: textColor,
          }),
        ],
      }),
    ];
    if (row.aliasNote) {
      nameParagraphs.push(
        new Paragraph({
          spacing: { before: 20, after: 0 },
          children: [new TextRun({ text: row.aliasNote, font: FONT, size: 15, color: MUTED })],
        })
      );
    }

    const sourceParagraphs: Paragraph[] = [
      new Paragraph({
        spacing: { before: 0, after: 0 },
        children: [new TextRun({ text: row.sourceLabel, font: FONT, size: 17, color: textColor })],
      }),
    ];
    if (row.recordId) {
      sourceParagraphs.push(
        new Paragraph({
          spacing: { before: 20, after: 0 },
          children: [new TextRun({ text: row.recordId, font: FONT, size: 15, color: MUTED })],
        })
      );
    }

    out.push(
      new TableRow({
        children: [
          makeCell(6, [
            new Paragraph({
              spacing: { before: 0, after: 0 },
              children: [
                new TextRun({ text: String(row.hitNumber), font: FONT, size: 17, color: CHARCOAL }),
              ],
            }),
          ]),
          makeCell(19, nameParagraphs),
          makeCell(12, [
            new Paragraph({
              spacing: { before: 0, after: 0 },
              children: [new TextRun({ text: row.category, font: FONT, size: 17, color: textColor })],
            }),
          ]),
          makeCell(15, sourceParagraphs),
          makeCell(7, [
            new Paragraph({
              spacing: { before: 0, after: 0 },
              children: [new TextRun({ text: row.scoreText, font: FONT, size: 17, color: textColor })],
            }),
          ]),
          makeCell(14, [
            new Paragraph({
              spacing: { before: 0, after: 0 },
              children: [
                new TextRun({ text: row.disposition, font: FONT, size: 17, color: textColor }),
              ],
            }),
          ]),
          makeCell(27, [
            new Paragraph({
              spacing: { before: 0, after: 0 },
              children: [new TextRun({ text: row.rationale, font: FONT, size: 17, color: textColor })],
            }),
          ]),
        ],
      })
    );
  });

  return out;
}

export function buildWorkingPaperDocument(data: WorkingPaperDocxData): Document {
  const headerTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      bottom: { style: BorderStyle.SINGLE, size: 16, color: CHARCOAL },
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 75, type: WidthType.PERCENTAGE },
            borders: NO_BORDERS,
            margins: { top: 0, bottom: 120, left: 0, right: 120 },
            children: [
              new Paragraph({
                spacing: { before: 0, after: 40 },
                children: [
                  new TextRun({
                    text: 'AUDIT & COMPLIANCE ASSURANCE WORKING PAPER',
                    bold: true,
                    font: FONT,
                    size: 16,
                    color: MUTED,
                  }),
                ],
              }),
              new Paragraph({
                spacing: { before: 0, after: 0 },
                children: [
                  new TextRun({
                    text: 'AML, Sanctions & Adverse Media Screening',
                    bold: true,
                    font: FONT,
                    size: 30,
                    color: CHARCOAL,
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 25, type: WidthType.PERCENTAGE },
            borders: NO_BORDERS,
            verticalAlign: VerticalAlign.BOTTOM,
            margins: { top: 0, bottom: 120, left: 0, right: 0 },
            children: [
              new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                rows: [
                  new TableRow({
                    children: [
                      new TableCell({
                        borders: {
                          top: { style: BorderStyle.SINGLE, size: 12, color: CHARCOAL },
                          bottom: { style: BorderStyle.SINGLE, size: 12, color: CHARCOAL },
                          left: { style: BorderStyle.SINGLE, size: 12, color: CHARCOAL },
                          right: { style: BorderStyle.SINGLE, size: 12, color: CHARCOAL },
                        },
                        margins: { top: 70, bottom: 70, left: 100, right: 100 },
                        children: [
                          new Paragraph({
                            alignment: AlignmentType.CENTER,
                            spacing: { before: 0, after: 0 },
                            children: [
                              new TextRun({
                                text: `WP Ref: ${data.wpRef}`,
                                bold: true,
                                font: FONT,
                                size: 18,
                                color: CHARCOAL,
                              }),
                            ],
                          }),
                        ],
                      }),
                    ],
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const engagementTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          kvLabelCell('Client / Engagement'),
          kvValueCell(data.engagementName),
          kvLabelCell('Audit Period / As-Of Date'),
          kvValueCell(data.auditPeriod),
        ],
      }),
      new TableRow({
        children: [
          kvLabelCell('Prepared By / Date'),
          kvValueCell(data.preparerDisplay),
          kvLabelCell('Reviewed By / Date'),
          kvValueCell(data.reviewerDisplay),
        ],
      }),
    ],
  });

  const subjectParamsTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          kvLabelCell('Full Legal / Registered Name'),
          kvValueCell(data.clientName),
          kvLabelCell('Aliases / Former Names'),
          kvValueCell(data.aliasesDisplay),
        ],
      }),
      new TableRow({
        children: [
          kvLabelCell('ID / Registration No.'),
          kvValueCell(data.idRegNoDisplay),
          kvLabelCell('DOB / Incorporation Date'),
          kvValueCell(data.dobDisplay),
        ],
      }),
      new TableRow({
        children: [
          kvLabelCell('Nationality / Jurisdiction'),
          kvValueCell(data.nationalityDisplay),
          kvLabelCell('Role / Relationship'),
          kvValueCell(data.roleDisplay),
        ],
      }),
      new TableRow({
        children: [
          kvLabelCell('Screening Database / Tool'),
          kvValueCell(data.databaseToolDisplay),
          kvLabelCell('Search Date & Timestamp'),
          kvValueCell(data.timestampDisplay),
        ],
      }),
      new TableRow({
        children: [
          kvLabelCell('Fuzzy Match Threshold'),
          kvValueCell(data.thresholdDisplay),
          kvLabelCell('Source Export Reference'),
          kvValueCell(data.sourceExportRef),
        ],
      }),
    ],
  });

  const listsTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            columnSpan: 2,
            shading: { type: ShadingType.CLEAR, fill: LIGHT_GRAY, color: 'auto' },
            borders: CELL_BORDER,
            margins: CELL_MARGINS,
            children: [
              new Paragraph({
                spacing: { before: 0, after: 0 },
                children: [
                  new TextRun({
                    text: 'Lists & Risk Categories Screened',
                    bold: true,
                    font: FONT,
                    size: 18,
                    color: CHARCOAL,
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
      new TableRow({
        children: [
          checklistCell(data.lists.unChecked, 'UN Security Council Consolidated Sanctions List'),
          checklistCell(data.lists.pepChecked, 'Politically Exposed Persons (PEP) & SOEs'),
        ],
      }),
      new TableRow({
        children: [
          checklistCell(data.lists.ofacChecked, data.lists.ofacLabel),
          checklistCell(data.lists.lawEnfChecked, 'Law Enforcement & Regulatory Enforcement Lists'),
        ],
      }),
      new TableRow({
        children: [
          checklistCell(
            data.lists.ukChecked,
            'EU / UK HMT Financial Sanctions Lists',
            data.lists.ukChecked ? '(UK FCDO only — EU not included)' : undefined
          ),
          checklistCell(
            data.lists.adverseMediaChecked,
            'Adverse Media (Financial Crime, Fraud, Corruption)'
          ),
        ],
      }),
      new TableRow({
        children: [
          checklistCell(data.lists.localRegChecked, 'Local Regulatory / Gazetted Sanctions Lists'),
          checklistCell(
            data.lists.otherChecked,
            `Other: ${data.lists.otherText || 'None'}`
          ),
        ],
      }),
    ],
  });

  const kpiHeaderCell = (text: string) =>
    new TableCell({
      width: { size: 25, type: WidthType.PERCENTAGE },
      shading: { type: ShadingType.CLEAR, fill: LIGHT_GRAY, color: 'auto' },
      borders: CELL_BORDER,
      margins: CELL_MARGINS,
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 0 },
          children: [new TextRun({ text, bold: true, font: FONT, size: 18, color: CHARCOAL })],
        }),
      ],
    });

  const kpiValueCell = (text: string) =>
    new TableCell({
      width: { size: 25, type: WidthType.PERCENTAGE },
      borders: CELL_BORDER,
      margins: { top: 100, bottom: 100, left: 110, right: 110 },
      children: [
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 0 },
          children: [new TextRun({ text, bold: true, font: FONT, size: 20, color: CHARCOAL })],
        }),
      ],
    });

  const kpiTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          kpiHeaderCell('Total Raw Hits Returned'),
          kpiHeaderCell('False Positives Cleared'),
          kpiHeaderCell('True Matches Confirmed'),
          kpiHeaderCell('Escalation Required'),
        ],
      }),
      new TableRow({
        children: [
          kpiValueCell(String(data.kpis.total)),
          kpiValueCell(String(data.kpis.falsePositives)),
          kpiValueCell(String(data.kpis.trueMatches)),
          kpiValueCell(data.kpis.escalationRequired ? 'Yes' : 'No'),
        ],
      }),
    ],
  });

  const alertTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: buildAlertLogRows(data.hitRows),
  });

  const escalationTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          kvLabelCell('Escalated To / Role'),
          kvValueCell(data.escalatedToDisplay),
          kvLabelCell('Date Escalated'),
          kvValueCell(data.dateEscalatedDisplay),
        ],
      }),
      new TableRow({
        children: [
          kvLabelCell('EDD & Disposition Notes'),
          kvValueCell(data.eddNotesDisplay, 79, 3),
        ],
      }),
    ],
  });

  const conclusionTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            borders: {
              top: { style: BorderStyle.SINGLE, size: 4, color: BORDER_GRAY },
              right: { style: BorderStyle.SINGLE, size: 4, color: BORDER_GRAY },
              bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER_GRAY },
              left: { style: BorderStyle.SINGLE, size: 24, color: CHARCOAL },
            },
            margins: { top: 140, bottom: 140, left: 160, right: 160 },
            children: [
              new Paragraph({
                spacing: { before: 0, after: 0, line: 300 },
                children: [
                  new TextRun({
                    text: 'Based on the screening procedures performed and supporting identification records inspected, ',
                    font: FONT,
                    size: 19,
                    color: CHARCOAL,
                  }),
                  new TextRun({
                    text: data.conclusionAccepted
                      ? 'no confirmed sanctions matches or unresolved AML/CTF red flags were identified'
                      : 'potential sanctions hits require further review and/or escalation for Enhanced Due Diligence',
                    italics: true,
                    font: FONT,
                    size: 19,
                    color: MUTED,
                  }),
                  new TextRun({
                    text: '. Overall screening result: ',
                    font: FONT,
                    size: 19,
                    color: CHARCOAL,
                  }),
                  new TextRun({
                    text: data.conclusionAccepted ? 'Acceptable' : 'Requires Further Action',
                    bold: true,
                    font: FONT,
                    size: 19,
                    color: CHARCOAL,
                  }),
                  new TextRun({
                    text: '.',
                    font: FONT,
                    size: 19,
                    color: CHARCOAL,
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });

  const page2Children: (Paragraph | Table)[] = [
    new Paragraph({ children: [new PageBreak()] }),
  ];

  if (data.hiddenHitCount > 0) {
    page2Children.push(
      new Paragraph({
        spacing: { before: 0, after: 100 },
        children: [
          new TextRun({
            text: `Showing top ${data.hitRows.length} highest-scoring hits of ${data.kpis.total.toLocaleString()} total raw hits returned. Refer to ${data.sourceExportRef} for the complete list.`,
            italics: true,
            font: FONT,
            size: 17,
            color: MUTED,
          }),
        ],
      })
    );
  }

  page2Children.push(
    alertTable,
    sectionHeading('4. ESCALATION & ENHANCED DUE DILIGENCE (IF APPLICABLE)'),
    escalationTable,
    sectionHeading('5. AUDIT CONCLUSION'),
    conclusionTable,
    new Paragraph({
      spacing: { before: 180, after: 0 },
      children: [
        new TextRun({
          text: 'Tool Disclaimer: ',
          bold: true,
          font: FONT,
          size: 16,
          color: MUTED,
        }),
        new TextRun({
          text: `Generated by AML Sanctions Screener v${data.appVersion} ("as is"). Authors and operators are not responsible for the accuracy, completeness, or timeliness of underlying lists or results; all hits and clearances must be independently verified against official publications.`,
          font: FONT,
          size: 16,
          color: MUTED,
        }),
      ],
    })
  );

  return new Document({
    creator: 'AML Sanctions Screener',
    title: `Audit Working Paper — ${data.clientName}`,
    sections: [
      {
        properties: {
          page: {
            margin: { top: 864, bottom: 864, left: 864, right: 864 }, // 0.6in
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                border: {
                  top: { style: BorderStyle.SINGLE, size: 4, color: BORDER_GRAY, space: 6 },
                },
                tabStops: [{ type: TabStopType.RIGHT, position: 10512 }], // ~7.3in content width
                children: [
                  new TextRun({
                    text: 'Confidential — Audit Working Paper (AML / Sanctions Screening)\tPage ',
                    font: FONT,
                    size: 16,
                    color: MUTED,
                  }),
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    font: FONT,
                    size: 16,
                    color: MUTED,
                  }),
                  new TextRun({
                    text: ' of ',
                    font: FONT,
                    size: 16,
                    color: MUTED,
                  }),
                  new TextRun({
                    children: [PageNumber.TOTAL_PAGES],
                    font: FONT,
                    size: 16,
                    color: MUTED,
                  }),
                ],
              }),
            ],
          }),
        },
        children: [
          headerTable,
          new Paragraph({ spacing: { before: 140, after: 0 } }),
          engagementTable,
          sectionHeading('1. OBJECTIVE & SCOPE'),
          new Paragraph({
            spacing: { before: 0, after: 100, line: 280 },
            children: [
              new TextRun({
                text: 'To document the Anti-Money Laundering (AML), Counter-Terrorist Financing (CTF), sanctions, Politically Exposed Persons (PEP), and adverse media screening performed on the subject entity or individual, and to record the audit evaluation, corroborating evidence, and final disposition of any returned alerts.',
                font: FONT,
                size: 18,
                color: CHARCOAL,
              }),
            ],
          }),
          sectionHeading('2. SUBJECT & SCREENING PARAMETERS'),
          subjectParamsTable,
          new Paragraph({ spacing: { before: 120, after: 0 } }),
          listsTable,
          sectionHeading('3. SCREENING SUMMARY & ALERT DISPOSITION LOG'),
          kpiTable,
          ...page2Children,
        ],
      },
    ],
  });
}

export async function buildWorkingPaperDocxBlob(data: WorkingPaperDocxData): Promise<Blob> {
  const doc = buildWorkingPaperDocument(data);
  return Packer.toBlob(doc);
}

export async function exportWorkingPaperDocx(data: WorkingPaperDocxData): Promise<void> {
  const blob = await buildWorkingPaperDocxBlob(data);
  const wpSlug = data.wpRef.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 24) || 'WP-AML-01';
  const nameSlug =
    data.clientName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 32) || 'client';
  const filename = `${wpSlug}-${nameSlug}-${data.auditPeriod}.docx`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
