// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { isValidIsoDate } from './components/AuditWorkingPaperModal';
import { buildWorkingPaperDocxBlob } from './lib/exportWorkingPaperDocx';
import type { SanctionsDataset } from './types';

const MOCK_DATASET: SanctionsDataset = {
  mode: 'sample',
  generatedAt: '2026-12-08T00:00:00.000Z',
  totalCount: 3,
  sources: [
    {
      source: 'OFAC',
      label: 'US OFAC SDN',
      count: 1,
      status: 'sample',
      fetchedAt: '2026-12-08T00:00:00.000Z',
    },
    {
      source: 'OFAC-NON-SDN',
      label: 'US OFAC Non-SDN',
      count: 1,
      status: 'sample',
      fetchedAt: '2026-12-08T00:00:00.000Z',
    },
    {
      source: 'UN',
      label: 'UN Consolidated',
      count: 1,
      status: 'sample',
      fetchedAt: '2026-12-08T00:00:00.000Z',
    },
  ],
  records: [
    {
      id: 'OFAC-10001',
      source: 'OFAC',
      type: 'individual',
      name: 'MADURO MOROS, Nicolas',
      aliases: ['Nicolas Maduro'],
      programs: ['VENEZUELA'],
      countries: ['Venezuela'],
      dobs: ['1962-11-23'],
      remarks: 'Passport VE-99887766.',
    },
    {
      id: 'OFAC-NON-SDN-31001',
      source: 'OFAC-NON-SDN',
      type: 'entity',
      name: 'GAZPROM NEFT',
      aliases: ['JSC Gazprom Neft'],
      programs: ['UKRAINE-EO13662', 'SSI'],
      countries: ['Russia'],
    },
    {
      id: 'UN-QDi.001',
      source: 'UN',
      type: 'individual',
      name: 'MOHAMMED, Khalid Shaikh',
      aliases: ['Khalid Sheikh Mohammad'],
      programs: ['UN Al-Qaida'],
      countries: ['Kuwait'],
      dobs: ['1965-04-14'],
    },
  ],
};

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

beforeEach(() => {
  vi.stubGlobal('sessionStorage', createMemoryStorage());
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve(MOCK_DATASET),
      } as Response)
    )
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('App UI', () => {
  it('screens a client name and clears inputs and results when Reset is clicked', async () => {
    render(<App />);

    // Wait for dataset to load so Screen Name is enabled
    const screenBtn = await waitFor(() => {
      const btn = screen.getByRole('button', { name: 'Screen Name' }) as HTMLButtonElement;
      expect(btn.disabled).toBe(false);
      return btn;
    });

    const resetBtn = screen.getByRole('button', { name: 'Reset' }) as HTMLButtonElement;
    expect(resetBtn.disabled).toBe(true);

    const nameInput = screen.getByLabelText('Client name') as HTMLInputElement;
    const aliasesInput = screen.getByLabelText('Aliases / Former Names') as HTMLInputElement;
    const idInput = screen.getByLabelText('ID / Registration No.') as HTMLInputElement;
    const dobInput = screen.getByLabelText('DOB / Incorporation Date') as HTMLInputElement;
    const countryInput = screen.getByLabelText('Nationality / Jurisdiction') as HTMLInputElement;

    fireEvent.change(nameInput, { target: { value: 'Nicolas Maduro' } });
    fireEvent.change(aliasesInput, { target: { value: 'N. Maduro' } });
    fireEvent.change(idInput, { target: { value: 'VE-99887766' } });
    fireEvent.change(dobInput, { target: { value: '1962-11-23' } });
    fireEvent.change(countryInput, { target: { value: 'Venezuela' } });
    fireEvent.click(screenBtn);

    expect(screen.getByText('MADURO MOROS, Nicolas')).toBeTruthy();
    expect(screen.getByText('ID Match')).toBeTruthy();
    expect(resetBtn.disabled).toBe(false);

    // Click Reset and verify all inputs + results are cleared
    fireEvent.click(resetBtn);

    expect(nameInput.value).toBe('');
    expect(aliasesInput.value).toBe('');
    expect(idInput.value).toBe('');
    expect(dobInput.value).toBe('');
    expect(countryInput.value).toBe('');
    expect(screen.queryByText('MADURO MOROS, Nicolas')).toBeNull();
    expect(resetBtn.disabled).toBe(true);
  });

  it('runs batch screening and clears input and results when Reset is clicked', async () => {
    render(<App />);

    await waitFor(() => {
      const btn = screen.getByRole('button', { name: 'Screen Name' }) as HTMLButtonElement;
      expect(btn.disabled).toBe(false);
    });

    fireEvent.click(screen.getByRole('button', { name: 'Batch Screening' }));

    const textarea = screen.getByPlaceholderText(/Nicolas Maduro, 1962/i) as HTMLTextAreaElement;
    const resetBtn = screen.getByRole('button', { name: 'Reset' }) as HTMLButtonElement;
    expect(resetBtn.disabled).toBe(true);

    fireEvent.change(textarea, { target: { value: 'Nicolas Maduro\nJane Doe' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run Batch Screening' }));

    expect(screen.getByText(/Screened 2 clients/i)).toBeTruthy();
    expect(resetBtn.disabled).toBe(false);

    fireEvent.click(resetBtn);

    expect(textarea.value).toBe('');
    expect(screen.queryByText(/Screened 2 clients/i)).toBeNull();
    expect(resetBtn.disabled).toBe(true);
  });

  it('displays the accuracy disclaimer and opens/closes the Changelog modal', async () => {
    render(<App />);

    expect(
      screen.getByText(/not responsible or liable for the accuracy/i)
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Changelog \(v/i }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.getByText(/Added a Reset button next to Screen Name/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('screens OFAC Non-SDN records and respects the OFAC Non-SDN source toggle', async () => {
    render(<App />);

    const screenBtn = await waitFor(() => {
      const btn = screen.getByRole('button', { name: 'Screen Name' }) as HTMLButtonElement;
      expect(btn.disabled).toBe(false);
      return btn;
    });

    const nameInput = screen.getByLabelText('Client name') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'Gazprom Neft' } });
    fireEvent.click(screenBtn);

    expect(screen.getByText('GAZPROM NEFT')).toBeTruthy();

    // Disable OFAC Non-SDN toggle and re-screen — match should disappear
    fireEvent.click(screen.getByRole('button', { name: 'OFAC Non-SDN' }));
    fireEvent.click(screenBtn);

    expect(screen.queryByText('GAZPROM NEFT')).toBeNull();
    expect(screen.getByText(/No Sanctions Matches Found/i)).toBeTruthy();
  });

  it('opens the 2-page Audit Working Paper report, validates Preparer Name, updates dispositions, and prints', async () => {
    render(<App />);

    const screenBtn = await waitFor(() => {
      const btn = screen.getByRole('button', { name: 'Screen Name' }) as HTMLButtonElement;
      expect(btn.disabled).toBe(false);
      return btn;
    });

    const nameInput = screen.getByLabelText('Client name') as HTMLInputElement;
    const aliasesInput = screen.getByLabelText('Aliases / Former Names') as HTMLInputElement;
    const idInput = screen.getByLabelText('ID / Registration No.') as HTMLInputElement;
    const dobInput = screen.getByLabelText('DOB / Incorporation Date') as HTMLInputElement;

    fireEvent.change(nameInput, { target: { value: 'Nicolas Maduro' } });
    fireEvent.change(aliasesInput, { target: { value: 'N. Maduro' } });
    fireEvent.change(idInput, { target: { value: 'VE-99887766' } });
    fireEvent.change(dobInput, { target: { value: '1962-11-23' } });
    fireEvent.click(screenBtn);

    fireEvent.click(screen.getByRole('button', { name: 'Audit Working Paper' }));

    const dialog = screen.getByRole('dialog');
    const wp = within(dialog);

    // Verifies formal Audit Working Paper sections, aligned subject auto-fills, and 2-page structure
    expect(wp.getByText('AUDIT & COMPLIANCE ASSURANCE WORKING PAPER')).toBeTruthy();
    expect(wp.getByText('AML, Sanctions & Adverse Media Screening')).toBeTruthy();
    expect(wp.getByText('1. OBJECTIVE & SCOPE')).toBeTruthy();
    expect(wp.getByText('2. SUBJECT & SCREENING PARAMETERS')).toBeTruthy();
    expect(wp.getByText('3. SCREENING SUMMARY & ALERT DISPOSITION LOG')).toBeTruthy();
    expect(wp.getByText('4. ESCALATION & ENHANCED DUE DILIGENCE (IF APPLICABLE)')).toBeTruthy();
    expect(wp.getByText('5. AUDIT CONCLUSION')).toBeTruthy();
    expect(wp.getByText('N. Maduro')).toBeTruthy();
    expect(wp.getByText('VE-99887766')).toBeTruthy();
    expect(wp.getByText('1962-11-23')).toBeTruthy();
    // Subject search fields are read-only inside WP-AML-01 (no editable inputs for them)
    expect(wp.queryByLabelText('DOB / Incorporation Date')).toBeNull();
    expect(wp.queryByLabelText('Aliases / Former Names')).toBeNull();
    expect(wp.queryByLabelText('ID / Registration No.')).toBeNull();
    expect(wp.queryByLabelText('Nationality / Jurisdiction')).toBeNull();
    expect(wp.getByText(/3 records, Updated/i)).toBeTruthy();
    expect(wp.getByText(/75% Threshold \(Entity Type: All Types\)/i)).toBeTruthy();
    expect(wp.getByText(/aml-screening-nicolas-maduro-/i)).toBeTruthy();
    expect(wp.getByText('Page 1 of 2')).toBeTruthy();
    expect(wp.getByText('Page 2 of 2')).toBeTruthy();

    // Editable engagement, date-picker Audit Period with YYYY-MM-DD validation, and checkboxes
    const engagementInput = wp.getByLabelText('Client / Engagement') as HTMLInputElement;
    fireEvent.change(engagementInput, { target: { value: 'Acme Holdings — FY2026 Audit' } });
    expect(wp.getByText('Acme Holdings — FY2026 Audit')).toBeTruthy();

    const auditPeriodInput = wp.getByLabelText(/Audit Period \/ As-Of Date/i) as HTMLInputElement;
    expect(auditPeriodInput.type).toBe('text');
    expect(auditPeriodInput.value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    fireEvent.change(auditPeriodInput, { target: { value: '12/31/2026' } });
    expect(wp.getByText(/Please enter a valid date in YYYY-MM-DD format/i)).toBeTruthy();
    // Picking from the calendar picker populates strict YYYY-MM-DD and clears error
    const calendarPicker = wp.getByLabelText('Pick Audit Period date') as HTMLInputElement;
    fireEvent.change(calendarPicker, { target: { value: '2026-12-31' } });
    expect(wp.queryByText(/Please enter a valid date in YYYY-MM-DD format/i)).toBeNull();
    expect(auditPeriodInput.value).toBe('2026-12-31');
    expect(wp.getByText('2026-12-31')).toBeTruthy();

    const pepCheckbox = wp.getByLabelText(
      /Politically Exposed Persons \(PEP\) & SOEs/i
    ) as HTMLInputElement;
    expect(pepCheckbox.checked).toBe(false);
    fireEvent.click(pepCheckbox);
    expect(pepCheckbox.checked).toBe(true);

    // Marking Hit 1 as True Match auto-fills Date Escalated
    const dispSelect = wp.getByLabelText('Disposition for hit 1') as HTMLSelectElement;
    const dateEscalatedInput = wp.getByLabelText('Date Escalated') as HTMLInputElement;
    expect(dateEscalatedInput.value).toBe('');
    fireEvent.change(dispSelect, { target: { value: 'True Match' } });
    expect(dateEscalatedInput.value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(wp.getByText('Requires Further Action')).toBeTruthy();

    // Mark All False Positive updates KPI & flips Audit Conclusion to Acceptable
    fireEvent.click(wp.getByRole('button', { name: 'Mark All False Positive' }));
    expect(wp.getByText('Acceptable')).toBeTruthy();

    // Clicking Print / Save PDF without Prepared By shows validation error
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    const printBtn = wp.getByRole('button', { name: 'Print / Save PDF' });
    fireEvent.click(printBtn);
    expect(wp.getByText(/Please enter your name \(Prepared By\)/i)).toBeTruthy();
    expect(printSpy).not.toHaveBeenCalled();

    // Enter Preparer Name -> populates Prepared By / Date and allows printing
    const preparerInput = wp.getByLabelText(/Prepared By \(Your Name\)/i) as HTMLInputElement;
    fireEvent.change(preparerInput, { target: { value: 'Alice Chen' } });
    expect(wp.getByText(/Alice Chen \//i)).toBeTruthy();

    fireEvent.click(printBtn);
    expect(printSpy).toHaveBeenCalledTimes(1);
    printSpy.mockRestore();

    // Save Word (.docx) triggers a download after validation passes
    const createObjUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-docx');
    const revokeObjUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    fireEvent.click(wp.getByRole('button', { name: /Save Word \(\.docx\)/i }));
    await waitFor(() => {
      expect(createObjUrl).toHaveBeenCalledTimes(1);
    });
    createObjUrl.mockRestore();
    revokeObjUrl.mockRestore();
  });

  it('paginates large result sets without truncating at 100 and supports page size switching', async () => {
    const largeDataset: SanctionsDataset = {
      ...MOCK_DATASET,
      totalCount: 110,
      records: Array.from({ length: 110 }, (_, i) => ({
        id: `OFAC-L-${i + 1}`,
        source: 'OFAC',
        type: 'individual',
        name: `SMITH, John ${String(i + 1).padStart(3, '0')}`,
      })),
    };

    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve(largeDataset),
        } as Response)
      )
    );

    render(<App />);

    const screenBtn = await waitFor(() => {
      const btn = screen.getByRole('button', { name: 'Screen Name' }) as HTMLButtonElement;
      expect(btn.disabled).toBe(false);
      return btn;
    });

    fireEvent.change(screen.getByLabelText('Client name'), { target: { value: 'John Smith' } });
    fireEvent.click(screenBtn);

    // All 110 matches returned (not capped at 100) and default page size is 25 (5 pages)
    expect(screen.getByText(/110 potential matches/i)).toBeTruthy();
    expect(screen.getByText('Page 1 of 5')).toBeTruthy();
    expect(screen.getByText('SMITH, John 001')).toBeTruthy();
    expect(screen.queryByText('SMITH, John 026')).toBeNull();

    // Navigate to Page 2
    fireEvent.click(screen.getAllByRole('button', { name: 'Next' })[0]);
    expect(screen.getByText('Page 2 of 5')).toBeTruthy();
    expect(screen.getByText('SMITH, John 026')).toBeTruthy();

    // Switch page size to 100 -> resets to Page 1 of 2
    fireEvent.change(screen.getByLabelText('Per page:'), { target: { value: '100' } });
    expect(screen.getByText('Page 1 of 2')).toBeTruthy();
    expect(screen.getByText('SMITH, John 100')).toBeTruthy();
  });

  it('validates YYYY-MM-DD calendar dates strictly', () => {
    expect(isValidIsoDate('2026-12-31')).toBe(true);
    expect(isValidIsoDate('2024-02-29')).toBe(true);
    expect(isValidIsoDate('2026-02-29')).toBe(false);
    expect(isValidIsoDate('2026-13-01')).toBe(false);
    expect(isValidIsoDate('FY2026')).toBe(false);
    expect(isValidIsoDate('')).toBe(false);
  });

  it('builds a valid OpenXML Word (.docx) blob for WP-AML-01', async () => {
    const blob = await buildWorkingPaperDocxBlob({
      appVersion: '0.0.5',
      wpRef: 'WP-AML-01',
      engagementName: 'Acme Holdings',
      auditPeriod: '2026-12-31',
      preparerDisplay: 'Alice Chen / 2026-12-09',
      reviewerDisplay: 'Pending Review',
      clientName: 'Nicolas Maduro',
      aliasesDisplay: 'N. Maduro',
      idRegNoDisplay: 'VE-99887766',
      dobDisplay: '1962-11-23',
      nationalityDisplay: 'Venezuela',
      roleDisplay: 'UBO',
      databaseToolDisplay: 'AML Sanctions Screener v0.0.5 (LIVE — 27,602 records)',
      timestampDisplay: '2026-12-09 22:00 UTC',
      thresholdDisplay: '75% Threshold (Entity Type: All Types)',
      sourceExportRef: 'Ref: WP-AML-01A',
      lists: {
        unChecked: true,
        ofacChecked: true,
        ofacLabel: 'OFAC (SDN & Consolidated Sanctions Lists)',
        ukChecked: true,
        localRegChecked: false,
        pepChecked: false,
        lawEnfChecked: false,
        adverseMediaChecked: false,
        otherChecked: false,
        otherText: '',
      },
      kpis: {
        total: 1,
        falsePositives: 1,
        trueMatches: 0,
        escalationRequired: false,
      },
      hitRows: [
        {
          hitNumber: 1,
          profileName: 'MADURO MOROS, Nicolas',
          category: 'Sanctions (individual)',
          sourceLabel: 'OFAC SDN',
          recordId: 'OFAC-10001',
          scoreText: '100%',
          disposition: 'False Positive',
          rationale: 'Cleared against passport',
        },
      ],
      hiddenHitCount: 0,
      escalatedToDisplay: 'N/A',
      dateEscalatedDisplay: 'N/A',
      eddNotesDisplay: 'N/A — All returned hits cleared as false positives.',
      conclusionAccepted: true,
    });

    expect(blob.size).toBeGreaterThan(2000);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    // DOCX is a ZIP container starting with PK (0x50, 0x4B)
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
  });

  it('renders the CR Filing (PDF) tab and allows switching into upload mode', async () => {
    render(<App />);
    const crTab = screen.getByRole('button', { name: 'CR Filing (PDF)' });
    fireEvent.click(crTab);
    expect(screen.getByText(/Upload Hong Kong CR Filing PDF/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Choose CR Filing PDF' })).toBeTruthy();
  });
});
