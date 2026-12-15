import React from 'react';
import { createRoot } from 'react-dom/client';
import { toJpeg, toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import {
  REPORT_CARD_FOOTER_URL,
  REPORT_CARD_HEADER_URL,
  SchoolSettings,
} from '../types/school';
import { ReportCardDraft, ReportCardPreview } from '../components/ReportCardPreview';
import { getSafeFontEmbedCss } from './fontEmbedCss';

const A4_WIDTH_PX = 794;
const A4_HEIGHT_PX = 1123;
const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;

const assetDataUrlCache = new Map<string, string>();

async function fetchAsDataUrl(url: string): Promise<string | undefined> {
  const cached = assetDataUrlCache.get(url);
  if (cached) return cached;
  try {
    const res = await fetch(url, { cache: 'force-cache' });
    if (!res.ok) return undefined;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to encode asset'));
      reader.readAsDataURL(blob);
    });
    if (dataUrl) {
      assetDataUrlCache.set(url, dataUrl);
      return dataUrl;
    }
  } catch {
    // Fallback to normal asset URL
  }
  return undefined;
}

function waitFrames(count = 2): Promise<void> {
  return new Promise((resolve) => {
    let left = count;
    const step = () => {
      left -= 1;
      if (left <= 0) resolve();
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

async function waitForImagesAndFonts(container: HTMLElement): Promise<void> {
  if (document.fonts && document.fonts.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Ignore font wait failure
    }
  }
  const imgs = Array.from(container.querySelectorAll('img'));
  await Promise.all(
    imgs.map(async (img) => {
      if (!img.complete) {
        await new Promise<void>((resolve) => {
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          setTimeout(done, 4000);
        });
      }
      if (typeof img.decode === 'function') {
        try {
          await img.decode();
        } catch {
          // Ignore decode failure on fallback images
        }
      }
    })
  );
  await waitFrames(2);
}

/**
 * Ensures the rendered report card fits 100% inside the exact 794x1123px A4 frame
 * even when a student has 14+ subjects. Never clips or overflows.
 */
function ensureNoA4Overflow(cardEl: HTMLElement): void {
  const bodyEl = cardEl.querySelector<HTMLElement>('[data-a4-body="true"]');
  if (!bodyEl) return;

  // Reset any prior transform before measuring
  bodyEl.style.transform = '';
  bodyEl.style.transformOrigin = '';
  bodyEl.style.width = '';

  const availableH = bodyEl.clientHeight;
  const contentH = bodyEl.scrollHeight;
  if (availableH > 0 && contentH > availableH + 2) {
    const scale = Math.max(0.62, availableH / contentH);
    bodyEl.style.transformOrigin = 'top center';
    bodyEl.style.transform = `scale(${scale.toFixed(4)})`;
    bodyEl.style.width = `${(100 / scale).toFixed(2)}%`;
    bodyEl.style.marginLeft = `${(((1 - 1 / scale) / 2) * 100).toFixed(2)}%`;
  }
}

async function captureA4CardImage(
  cardEl: HTMLElement,
  pixelRatio: number,
  fontEmbedCSS: string
): Promise<{ dataUrl: string; format: 'JPEG' | 'PNG' }> {
  const options = {
    width: A4_WIDTH_PX,
    height: A4_HEIGHT_PX,
    canvasWidth: Math.round(A4_WIDTH_PX * pixelRatio),
    canvasHeight: Math.round(A4_HEIGHT_PX * pixelRatio),
    pixelRatio,
    backgroundColor: '#fffdf7',
    cacheBust: false,
    skipAutoScale: true,
    fontEmbedCSS,
  };

  try {
    const dataUrl = await toJpeg(cardEl, { ...options, quality: 0.96 });
    return { dataUrl, format: 'JPEG' };
  } catch {
    const dataUrl = await toPng(cardEl, { ...options, quality: 1 });
    return { dataUrl, format: 'PNG' };
  }
}

export function sanitizePdfFileName(raw: string): string {
  return (
    raw
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 64) || 'Report_Card'
  );
}

/**
 * Generates and downloads a multi-page (or single-page) PDF where EVERY student's
 * report card occupies exactly ONE full-bleed A4 page (210mm x 297mm).
 */
export async function downloadBulkReportCardsPdf(
  drafts: ReportCardDraft[],
  settings: SchoolSettings,
  fileName: string,
  onProgress?: (current: number, total: number, studentName: string) => void
): Promise<void> {
  if (!drafts.length) return;

  // Preload header, footer artwork & safe CORS font CSS once into memory
  const [headerDataUrl, footerDataUrl, fontEmbedCSS] = await Promise.all([
    fetchAsDataUrl(REPORT_CARD_HEADER_URL),
    fetchAsDataUrl(REPORT_CARD_FOOTER_URL),
    getSafeFontEmbedCss(),
  ]);

  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.position = 'fixed';
  host.style.left = '-12000px';
  host.style.top = '0';
  host.style.width = `${A4_WIDTH_PX}px`;
  host.style.height = `${A4_HEIGHT_PX}px`;
  host.style.overflow = 'hidden';
  host.style.pointerEvents = 'none';
  host.style.zIndex = '-9999';
  host.style.backgroundColor = '#fffdf7';
  document.body.appendChild(host);

  const root = createRoot(host);
  const pixelRatio = drafts.length === 1 ? 2.5 : drafts.length <= 15 ? 2.2 : 1.9;

  try {
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    for (let i = 0; i < drafts.length; i += 1) {
      const draft = drafts[i];
      onProgress?.(i + 1, drafts.length, draft.studentName || `Student ${i + 1}`);

      root.render(
        <ReportCardPreview
          draft={draft}
          settings={settings}
          a4Mode
          headerImageOverride={headerDataUrl}
          footerImageOverride={footerDataUrl}
        />
      );

      await waitForImagesAndFonts(host);

      const cardEl = host.firstElementChild as HTMLElement | null;
      if (!cardEl) {
        throw new Error('Could not render report card for PDF export.');
      }

      ensureNoA4Overflow(cardEl);
      await waitFrames(1);

      const { dataUrl, format } = await captureA4CardImage(cardEl, pixelRatio, fontEmbedCSS);

      if (i > 0) {
        pdf.addPage('a4', 'portrait');
      }
      pdf.addImage(dataUrl, format, 0, 0, A4_WIDTH_MM, A4_HEIGHT_MM, undefined, 'FAST');
    }

    const finalName = fileName.toLowerCase().endsWith('.pdf')
      ? fileName
      : `${sanitizePdfFileName(fileName)}.pdf`;
    pdf.save(finalName);
  } finally {
    try {
      root.unmount();
    } catch {
      // Ignore unmount errors
    }
    host.remove();
  }
}

/**
 * Generates and downloads a single student's Report Card as ONE exact full A4 page PDF.
 */
export async function downloadSingleReportCardPdf(
  draft: ReportCardDraft,
  settings: SchoolSettings,
  customFileName?: string
): Promise<void> {
  const defaultName = `${sanitizePdfFileName(draft.studentName || 'Report_Card')}_${sanitizePdfFileName(
    draft.className || 'Result'
  )}_A4_Report_Card.pdf`;
  await downloadBulkReportCardsPdf([draft], settings, customFileName || defaultName);
}
