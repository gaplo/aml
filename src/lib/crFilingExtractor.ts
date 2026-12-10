import {
  parseCrFilingPages,
  type CrFilingData,
  type OcrLineBox,
} from './crFilingParser';

export interface CrExtractionProgress {
  stage: 'loading' | 'reading' | 'ocr' | 'parsing';
  currentPage: number;
  totalPages: number;
  message: string;
}

/**
 * Erases long horizontal and vertical form-box border lines on a rendered canvas.
 * On crisp 1-bit scanned government forms (like HK CR NAR1/NNC1), unbroken closed
 * rectangles cause Tesseract's Leptonica layout analyzer to classify box interiors
 * as non-text graphics and skip all filled-in values. Removing ruling lines first
 * makes every boxed value (company name, directors, BRN, dates, HKID) readable.
 */
function stripFormBorderLines(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): void {
  const imageData = ctx.getImageData(0, 0, width, height);
  const rgba = imageData.data;
  const total = width * height;
  const isDark = new Uint8Array(total);

  for (let i = 0; i < total; i++) {
    const off = i * 4;
    // Luminance approximation
    const lum = (rgba[off] * 77 + rgba[off + 1] * 150 + rgba[off + 2] * 29) >> 8;
    if (lum < 185) isDark[i] = 1;
  }

  const toClear = new Uint8Array(total);
  const minHorizRun = Math.max(40, Math.floor(width * 0.045));
  const minVertRun = Math.max(30, Math.floor(height * 0.02));

  // 1. Horizontal ruling lines
  for (let y = 0; y < height; y++) {
    const rowOff = y * width;
    let run = 0;
    for (let x = 0; x <= width; x++) {
      if (x < width && isDark[rowOff + x]) {
        run++;
      } else {
        if (run >= minHorizRun) {
          for (let k = x - run; k < x; k++) toClear[rowOff + k] = 1;
        }
        run = 0;
      }
    }
  }

  // 2. Vertical ruling lines
  for (let x = 0; x < width; x++) {
    let run = 0;
    for (let y = 0; y <= height; y++) {
      if (y < height && isDark[y * width + x]) {
        run++;
      } else {
        if (run >= minVertRun) {
          for (let k = y - run; k < y; k++) toClear[k * width + x] = 1;
        }
        run = 0;
      }
    }
  }

  for (let i = 0; i < total; i++) {
    if (toClear[i]) {
      const off = i * 4;
      rgba[off] = 255;
      rgba[off + 1] = 255;
      rgba[off + 2] = 255;
      rgba[off + 3] = 255;
    }
  }

  ctx.putImageData(imageData, 0, 0);
}

/**
 * Extracts text & normalized line bounding boxes from an uploaded Hong Kong CR PDF
 * 100% locally in the browser (pdfjs-dist + automatic Tesseract.js OCR for scanned PDFs).
 */
export async function extractCrFilingFromPdf(
  file: File,
  onProgress?: (progress: CrExtractionProgress) => void
): Promise<CrFilingData> {
  onProgress?.({
    stage: 'loading',
    currentPage: 0,
    totalPages: 0,
    message: 'Loading PDF reader in browser…',
  });

  const [pdfjsLib, workerUrlMod] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);

  pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrlMod.default;

  const wasmUrl = new URL(`${import.meta.env.BASE_URL}pdfjs-wasm/`, window.location.href).href;
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer, wasmUrl }).promise;
  const totalPages = pdf.numPages;

  const pageTexts: string[] = [];
  const pageBoxes: (OcrLineBox[] | undefined)[] = new Array(totalPages).fill(undefined);
  const scannedPageNumbers: number[] = [];

  // Pass 1: Attempt fast embedded text extraction for every page
  for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
    onProgress?.({
      stage: 'reading',
      currentPage: pageNum,
      totalPages,
      message: `Reading PDF page ${pageNum} of ${totalPages}…`,
    });

    const page = await pdf.getPage(pageNum);
    const content = await page.getTextContent();
    const lines: string[] = [];
    let currentLine = '';
    let lastY: number | null = null;

    for (const item of content.items) {
      if (!('str' in item)) continue;
      const y = Array.isArray(item.transform) ? Math.round(item.transform[5]) : null;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = item.str;
      } else {
        currentLine += (currentLine ? ' ' : '') + item.str;
      }
      lastY = y;
    }
    if (currentLine.trim()) lines.push(currentLine.trim());

    const joined = lines.join('\n').trim();
    pageTexts.push(joined);

    if (joined.replace(/\s+/g, '').length < 80) {
      scannedPageNumbers.push(pageNum);
    }
  }

  // Pass 2: Run local browser Tesseract.js OCR with bounding boxes on scanned pages
  let usedOcr = false;
  if (scannedPageNumbers.length > 0) {
    usedOcr = true;
    onProgress?.({
      stage: 'ocr',
      currentPage: 0,
      totalPages: scannedPageNumbers.length,
      message:
        'Scanned PDF detected — initializing local browser OCR (first run downloads ~4 MB engine)…',
    });

    const Tesseract = await import('tesseract.js');
    const worker = await Tesseract.createWorker('eng');

    try {
      await worker.setParameters({
        tessedit_pageseg_mode: Tesseract.PSM.SPARSE_TEXT,
      });

      for (let idx = 0; idx < scannedPageNumbers.length; idx++) {
        const pageNum = scannedPageNumbers[idx];
        onProgress?.({
          stage: 'ocr',
          currentPage: idx + 1,
          totalPages: scannedPageNumbers.length,
          message: `Running local OCR on page ${pageNum} of ${totalPages} (${idx + 1}/${scannedPageNumbers.length})…`,
        });

        const page = await pdf.getPage(pageNum);
        const baseViewport = page.getViewport({ scale: 1.0 });
        // Optimal ~2000–2400px width (native 300 DPI for A4 CR scans)
        const scale = Math.min(4.0, Math.max(2.5, 2380 / Math.max(baseViewport.width, 1)));
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;

        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
        stripFormBorderLines(ctx, canvas.width, canvas.height);
        const pngDataUrl = canvas.toDataURL('image/png');
        const { data } = await worker.recognize(pngDataUrl, {}, { text: true, blocks: true });

        pageTexts[pageNum - 1] = data.text || pageTexts[pageNum - 1];

        const boxes: OcrLineBox[] = [];
        for (const block of data.blocks || []) {
          for (const para of block.paragraphs || []) {
            for (const line of para.lines || []) {
              const text = line.text.trim();
              if (!text) continue;
              boxes.push({
                text,
                x0: line.bbox.x0 / canvas.width,
                y0: line.bbox.y0 / canvas.height,
                x1: line.bbox.x1 / canvas.width,
                y1: line.bbox.y1 / canvas.height,
                confidence: line.confidence,
              });
            }
          }
        }
        pageBoxes[pageNum - 1] = boxes;
      }
    } finally {
      await worker.terminate();
    }
  }

  onProgress?.({
    stage: 'parsing',
    currentPage: totalPages,
    totalPages,
    message: 'Extracting company, directors, and company secretary…',
  });

  return parseCrFilingPages(pageTexts, { filename: file.name, usedOcr, pageBoxes });
}
