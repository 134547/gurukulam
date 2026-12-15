import React from 'react';
import { createRoot } from 'react-dom/client';
import { toJpeg, toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { SCHOOL_EMBLEM_URL, SchoolSettings } from '../types/school';
import {
  CertificatePreview,
  CertificateStudentEntry,
  CertificateTemplateConfig,
} from '../components/CertificatePreview';
import { getSafeFontEmbedCss } from './fontEmbedCss';

const CERT_WIDTH_PX = 1123;
const CERT_HEIGHT_PX = 794;
const A4_LANDSCAPE_W_MM = 297;
const A4_LANDSCAPE_H_MM = 210;

let cachedLogoDataUrl: string | undefined;

async function preloadSchoolLogo(): Promise<string | undefined> {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  try {
    const res = await fetch(SCHOOL_EMBLEM_URL, { cache: 'force-cache' });
    if (!res.ok) return undefined;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to encode school logo'));
      reader.readAsDataURL(blob);
    });
    if (dataUrl) {
      cachedLogoDataUrl = dataUrl;
      return dataUrl;
    }
  } catch {
    // Fallback to standard URL
  }
  return undefined;
}

function waitFrames(count = 2): Promise<void> {
  return new Promise((resolve) => {
    let left = count;
    const tick = () => {
      left -= 1;
      if (left <= 0) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

async function waitForAssets(container: HTMLElement): Promise<void> {
  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Ignore font readiness failure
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
          // Ignore decode failure
        }
      }
    })
  );
  await waitFrames(2);
}

function sanitizeFileName(raw: string): string {
  return (
    raw
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 68) || 'Certificate'
  );
}

async function captureCertificateCanvas(
  el: HTMLElement,
  pixelRatio: number,
  fontEmbedCSS: string
): Promise<{ dataUrl: string; format: 'JPEG' | 'PNG' }> {
  const options = {
    width: CERT_WIDTH_PX,
    height: CERT_HEIGHT_PX,
    canvasWidth: Math.round(CERT_WIDTH_PX * pixelRatio),
    canvasHeight: Math.round(CERT_HEIGHT_PX * pixelRatio),
    pixelRatio,
    backgroundColor: '#ffffff',
    cacheBust: false,
    skipAutoScale: true,
    fontEmbedCSS,
  };
  try {
    const dataUrl = await toJpeg(el, { ...options, quality: 0.96 });
    return { dataUrl, format: 'JPEG' };
  } catch {
    const dataUrl = await toPng(el, { ...options, quality: 1 });
    return { dataUrl, format: 'PNG' };
  }
}

/**
 * Generates a single-page or multi-page A4 Landscape PDF where every student
 * receives one full-bleed 297mm x 210mm Appreciation Certificate.
 */
export async function downloadBulkCertificatesPdf(
  entries: CertificateStudentEntry[],
  settings: SchoolSettings,
  config: CertificateTemplateConfig,
  fileName: string,
  onProgress?: (current: number, total: number, studentName: string) => void
): Promise<void> {
  if (!entries.length) return;

  const [logoDataUrl, fontEmbedCSS] = await Promise.all([
    preloadSchoolLogo(),
    getSafeFontEmbedCss(),
  ]);

  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.position = 'fixed';
  host.style.left = '-14000px';
  host.style.top = '0';
  host.style.width = `${CERT_WIDTH_PX}px`;
  host.style.height = `${CERT_HEIGHT_PX}px`;
  host.style.overflow = 'hidden';
  host.style.pointerEvents = 'none';
  host.style.zIndex = '-9999';
  host.style.backgroundColor = '#ffffff';
  document.body.appendChild(host);

  const root = createRoot(host);
  const pixelRatio = entries.length === 1 ? 2.4 : entries.length <= 15 ? 2.0 : 1.7;

  try {
    const pdf = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    for (let i = 0; i < entries.length; i += 1) {
      const entry = entries[i];
      onProgress?.(i + 1, entries.length, entry.studentName);

      root.render(
        <CertificatePreview
          entry={entry}
          settings={settings}
          config={config}
          logoOverride={logoDataUrl}
          a4Mode
        />
      );

      await waitForAssets(host);

      const certEl = host.firstElementChild as HTMLElement | null;
      if (!certEl) {
        throw new Error('Could not render certificate for PDF export.');
      }

      const { dataUrl, format } = await captureCertificateCanvas(certEl, pixelRatio, fontEmbedCSS);

      if (i > 0) {
        pdf.addPage('a4', 'landscape');
      }
      pdf.addImage(dataUrl, format, 0, 0, A4_LANDSCAPE_W_MM, A4_LANDSCAPE_H_MM, undefined, 'FAST');
    }

    const finalName = fileName.toLowerCase().endsWith('.pdf')
      ? fileName
      : `${sanitizeFileName(fileName)}.pdf`;
    pdf.save(finalName);
  } finally {
    try {
      root.unmount();
    } catch {
      // Ignore unmount error
    }
    host.remove();
  }
}

export async function downloadSingleCertificatePdf(
  entry: CertificateStudentEntry,
  settings: SchoolSettings,
  config: CertificateTemplateConfig
): Promise<void> {
  const fileName = `SV_Gurukulam_Certificate_${sanitizeFileName(entry.studentName)}_${sanitizeFileName(
    entry.className
  )}`;
  await downloadBulkCertificatesPdf([entry], settings, config, fileName);
}

/**
 * Generates and downloads a crisp high-resolution PNG image of a single student's
 * Appreciation Certificate for instant digital sharing or printing.
 */
export async function downloadSingleCertificatePng(
  entry: CertificateStudentEntry,
  settings: SchoolSettings,
  config: CertificateTemplateConfig
): Promise<{ dataUrl: string; fileName: string }> {
  const [logoDataUrl, fontEmbedCSS] = await Promise.all([
    preloadSchoolLogo(),
    getSafeFontEmbedCss(),
  ]);

  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.position = 'fixed';
  host.style.left = '-14000px';
  host.style.top = '0';
  host.style.width = `${CERT_WIDTH_PX}px`;
  host.style.height = `${CERT_HEIGHT_PX}px`;
  host.style.overflow = 'hidden';
  host.style.pointerEvents = 'none';
  host.style.zIndex = '-9999';
  host.style.backgroundColor = '#ffffff';
  document.body.appendChild(host);

  const root = createRoot(host);
  const pixelRatio = 2.4;

  try {
    root.render(
      <CertificatePreview
        entry={entry}
        settings={settings}
        config={config}
        logoOverride={logoDataUrl}
        a4Mode
      />
    );

    await waitForAssets(host);

    const certEl = host.firstElementChild as HTMLElement | null;
    if (!certEl) {
      throw new Error('Could not render certificate for PNG export.');
    }

    const dataUrl = await toPng(certEl, {
      width: CERT_WIDTH_PX,
      height: CERT_HEIGHT_PX,
      canvasWidth: Math.round(CERT_WIDTH_PX * pixelRatio),
      canvasHeight: Math.round(CERT_HEIGHT_PX * pixelRatio),
      pixelRatio,
      backgroundColor: '#ffffff',
      cacheBust: false,
      skipAutoScale: true,
      fontEmbedCSS,
      quality: 1,
    });

    const fileName = `SV_Gurukulam_Certificate_${sanitizeFileName(entry.studentName)}_${sanitizeFileName(
      entry.className
    )}.png`;

    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();

    return { dataUrl, fileName };
  } finally {
    try {
      root.unmount();
    } catch {
      // Ignore unmount error
    }
    host.remove();
  }
}
