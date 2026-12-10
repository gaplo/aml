// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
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

beforeEach(() => {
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
    const yobInput = screen.getByLabelText('Year of Birth (Optional)') as HTMLInputElement;
    const countryInput = screen.getByLabelText(
      'Country / Nationality (Optional)'
    ) as HTMLInputElement;

    fireEvent.change(nameInput, { target: { value: 'Nicolas Maduro' } });
    fireEvent.change(yobInput, { target: { value: '1962' } });
    fireEvent.change(countryInput, { target: { value: 'Venezuela' } });
    fireEvent.click(screenBtn);

    expect(screen.getByText('MADURO MOROS, Nicolas')).toBeTruthy();
    expect(resetBtn.disabled).toBe(false);

    // Click Reset and verify all inputs + results are cleared
    fireEvent.click(resetBtn);

    expect(nameInput.value).toBe('');
    expect(yobInput.value).toBe('');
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
    fireEvent.change(nameInput, { target: { value: 'Nicolas Maduro' } });
    fireEvent.click(screenBtn);

    fireEvent.click(screen.getByRole('button', { name: 'Audit Working Paper' }));

    const dialog = screen.getByRole('dialog');
    const wp = within(dialog);

    // Verifies formal Audit Working Paper sections and 2-page structure
    expect(wp.getByText('AUDIT & COMPLIANCE ASSURANCE WORKING PAPER')).toBeTruthy();
    expect(wp.getByText('AML, Sanctions & Adverse Media Screening')).toBeTruthy();
    expect(wp.getByText('1. OBJECTIVE & SCOPE')).toBeTruthy();
    expect(wp.getByText('2. SUBJECT & SCREENING PARAMETERS')).toBeTruthy();
    expect(wp.getByText('3. SCREENING SUMMARY & ALERT DISPOSITION LOG')).toBeTruthy();
    expect(wp.getByText('4. ESCALATION & ENHANCED DUE DILIGENCE (IF APPLICABLE)')).toBeTruthy();
    expect(wp.getByText('5. AUDIT CONCLUSION')).toBeTruthy();
    expect(wp.getByText('Page 1 of 2')).toBeTruthy();
    expect(wp.getByText('Page 2 of 2')).toBeTruthy();

    // Initially pending review -> Requires Further Action
    expect(wp.getByText('Requires Further Action')).toBeTruthy();

    // Mark Hit 1 as False Positive -> KPI updates and Audit Conclusion flips to Acceptable
    const dispSelect = wp.getByLabelText('Disposition for hit 1') as HTMLSelectElement;
    fireEvent.change(dispSelect, { target: { value: 'False Positive' } });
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
  });
});
