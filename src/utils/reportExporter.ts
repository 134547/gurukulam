import jsPDF from 'jspdf';
import * as XLSX from 'xlsx';
import { SCHOOL_EMBLEM_URL, SchoolSettings, todayIsoDate } from '../types/school';

export interface ReportExportKpi {
  label: string;
  value: string;
}

export interface ReportExportSection {
  title: string;
  columns: string[];
  rows: Array<Array<string | number>>;
}

export interface ReportExportPayload {
  reportTitle: string;
  fileSlug: string;
  academicYear: string;
  filterSummary: string;
  orientation?: 'portrait' | 'landscape';
  kpis?: ReportExportKpi[];
  sections: ReportExportSection[];
}

function neutralizeSpreadsheetCell(value: string | number): string | number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const str = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function escapeCsvCell(value: string | number): string {
  const safe = String(neutralizeSpreadsheetCell(value));
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportReportToCsv(payload: ReportExportPayload): void {
  const lines: string[] = [];
  lines.push(escapeCsvCell(payload.reportTitle));
  lines.push(`Academic Year,${escapeCsvCell(payload.academicYear)}`);
  lines.push(`Filters,${escapeCsvCell(payload.filterSummary)}`);
  lines.push(`Generated On,${escapeCsvCell(new Date().toLocaleString('en-IN'))}`);
  lines.push('');

  if (payload.kpis && payload.kpis.length > 0) {
    lines.push('Metric,Value');
    for (const kpi of payload.kpis) {
      lines.push(`${escapeCsvCell(kpi.label)},${escapeCsvCell(kpi.value)}`);
    }
    lines.push('');
  }

  for (const sec of payload.sections) {
    lines.push(escapeCsvCell(sec.title));
    lines.push(sec.columns.map(escapeCsvCell).join(','));
    if (sec.rows.length === 0) {
      lines.push('No records found for selected filters');
    } else {
      for (const row of sec.rows) {
        lines.push(row.map(escapeCsvCell).join(','));
      }
    }
    lines.push('');
  }

  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `SV_Gurukulam_${payload.fileSlug}_${todayIsoDate()}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function safeSheetName(raw: string, used: Set<string>): string {
  const cleaned = raw.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 28) || 'Report';
  let candidate = cleaned;
  let counter = 2;
  while (used.has(candidate.toLowerCase())) {
    candidate = `${cleaned.slice(0, 24)} ${counter}`;
    counter += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

export function exportReportToExcel(
  payload: ReportExportPayload,
  settings: SchoolSettings
): void {
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  const summaryRows: Array<Array<string | number>> = [
    [settings.schoolName || 'Swami Vivekanand Gurukulam Residential School'],
    [settings.address || ''],
    [payload.reportTitle],
    [`Academic Year: ${payload.academicYear}`, `Filters: ${payload.filterSummary}`],
    [`Generated On: ${new Date().toLocaleString('en-IN')}`],
    [],
  ];

  if (payload.kpis && payload.kpis.length > 0) {
    summaryRows.push(['Summary Metric', 'Value']);
    for (const kpi of payload.kpis) {
      summaryRows.push([
        neutralizeSpreadsheetCell(kpi.label),
        neutralizeSpreadsheetCell(kpi.value),
      ]);
    }
  }

  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 38 }, { wch: 44 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, safeSheetName('Summary', usedNames));

  for (const sec of payload.sections) {
    const aoa: Array<Array<string | number>> = [
      [neutralizeSpreadsheetCell(sec.title)],
      sec.columns.map((c) => neutralizeSpreadsheetCell(c)),
      ...(sec.rows.length > 0
        ? sec.rows.map((r) => r.map((cell) => neutralizeSpreadsheetCell(cell)))
        : [['No records available for the selected filters.']]),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = sec.columns.map((col, idx) => {
      const maxLen = Math.max(
        col.length,
        ...sec.rows.slice(0, 100).map((r) => String(r[idx] ?? '').length)
      );
      return { wch: Math.max(10, Math.min(36, maxLen + 3)) };
    });
    XLSX.utils.book_append_sheet(wb, ws, safeSheetName(sec.title, usedNames));
  }

  XLSX.writeFile(wb, `SV_Gurukulam_${payload.fileSlug}_${todayIsoDate()}.xlsx`);
}

async function loadLogoDataUrl(): Promise<string | null> {
  try {
    const res = await fetch(SCHOOL_EMBLEM_URL, { mode: 'cors' });
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function pdfSafeText(raw: string | number): string {
  return String(raw ?? '')
    .replace(/₹/g, 'Rs. ')
    .replace(/[–—]/g, '-')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function exportReportToPdf(
  payload: ReportExportPayload,
  settings: SchoolSettings,
  principalName = 'Principal'
): Promise<void> {
  const orientation = payload.orientation || 'portrait';
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 12;
  const usableW = pageW - margin * 2;
  const logoDataUrl = await loadLogoDataUrl();
  const generatedStr = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const drawHeader = (isFirstPage: boolean): number => {
    // Royal Navy header band
    doc.setFillColor(11, 36, 91);
    doc.rect(0, 0, pageW, isFirstPage ? 31 : 18, 'F');
    // Flame Gold bottom accent rule
    doc.setFillColor(229, 169, 31);
    doc.rect(0, isFirstPage ? 31 : 18, pageW, 1.4, 'F');

    if (isFirstPage) {
      if (logoDataUrl) {
        try {
          doc.setFillColor(255, 255, 255);
          doc.circle(margin + 9, 15.5, 9.5, 'F');
          doc.addImage(logoDataUrl, 'PNG', margin + 1, 7.5, 16, 16);
        } catch {
          // Ignore image decoding failure gracefully
        }
      }
      const textX = logoDataUrl ? margin + 22 : margin;
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.text(
        pdfSafeText(settings.schoolName || 'Swami Vivekanand Gurukulam Residential School'),
        textX,
        12
      );

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.2);
      doc.setTextColor(255, 241, 184);
      doc.text(
        pdfSafeText(
          `${settings.address || 'Chainpur, Palamu, Jharkhand'}${
            settings.affiliationNo ? ` | Affiliation No: ${settings.affiliationNo}` : ''
          }`
        ),
        textX,
        17.5,
        { maxWidth: usableW - (textX - margin) }
      );

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10.5);
      doc.setTextColor(255, 255, 255);
      doc.text(pdfSafeText(payload.reportTitle), textX, 25.5);

      // Meta box below banner
      doc.setFillColor(238, 241, 246);
      doc.roundedRect(margin, 35, usableW, 11, 2, 2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(11, 36, 91);
      doc.text(`Academic Year: ${pdfSafeText(payload.academicYear)}`, margin + 3, 40);
      doc.text(`Generated: ${pdfSafeText(generatedStr)}`, pageW - margin - 3, 40, {
        align: 'right',
      });
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      doc.text(
        `Filters: ${pdfSafeText(payload.filterSummary)}`,
        margin + 3,
        44.2,
        { maxWidth: usableW - 6 }
      );
      return 50;
    }

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(
      pdfSafeText(`${settings.shortName || 'SV Gurukulam'} - ${payload.reportTitle}`),
      margin,
      11.5
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(255, 241, 184);
    doc.text(`Session ${pdfSafeText(payload.academicYear)}`, pageW - margin, 11.5, {
      align: 'right',
    });
    return 24;
  };

  let y = drawHeader(true);

  const ensureSpace = (needed: number) => {
    if (y + needed > pageH - 22) {
      doc.addPage();
      y = drawHeader(false);
    }
  };

  // KPI Summary Strip
  if (payload.kpis && payload.kpis.length > 0) {
    const colsPerRow = orientation === 'landscape' ? 5 : 4;
    const gap = 3;
    const cardW = (usableW - gap * (colsPerRow - 1)) / colsPerRow;
    const cardH = 14;
    for (let i = 0; i < payload.kpis.length; i += colsPerRow) {
      ensureSpace(cardH + 4);
      const slice = payload.kpis.slice(i, i + colsPerRow);
      slice.forEach((kpi, idx) => {
        const cx = margin + idx * (cardW + gap);
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(203, 213, 225);
        doc.roundedRect(cx, y, cardW, cardH, 2, 2, 'FD');
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(100, 116, 139);
        doc.text(pdfSafeText(kpi.label), cx + 2.5, y + 5, { maxWidth: cardW - 5 });
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(11, 36, 91);
        doc.text(pdfSafeText(kpi.value), cx + 2.5, y + 11.2, { maxWidth: cardW - 5 });
      });
      y += cardH + 3;
    }
    y += 2;
  }

  // Data Sections & Tables
  for (const sec of payload.sections) {
    ensureSpace(18);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(11, 36, 91);
    doc.text(pdfSafeText(sec.title), margin, y);
    y += 4;

    const colCount = Math.max(1, sec.columns.length);
    const colW = usableW / colCount;
    const drawTableHeader = () => {
      doc.setFillColor(11, 36, 91);
      doc.rect(margin, y, usableW, 7.5, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      sec.columns.forEach((col, ci) => {
        doc.text(pdfSafeText(col), margin + ci * colW + 1.8, y + 5, {
          maxWidth: colW - 3,
        });
      });
      y += 7.5;
    };

    drawTableHeader();

    if (sec.rows.length === 0) {
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.rect(margin, y, usableW, 8, 'FD');
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text('No records available for the selected filters.', margin + 3, y + 5.2);
      y += 12;
      continue;
    }

    const rowH = 6.8;
    sec.rows.forEach((row, rIdx) => {
      if (y + rowH > pageH - 22) {
        doc.addPage();
        y = drawHeader(false);
        drawTableHeader();
      }
      if (rIdx % 2 === 1) {
        doc.setFillColor(248, 250, 252);
        doc.rect(margin, y, usableW, rowH, 'F');
      }
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y + rowH, margin + usableW, y + rowH);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(15, 27, 51);
      row.forEach((cell, ci) => {
        const text = pdfSafeText(cell);
        const clipped = text.length > 34 ? `${text.slice(0, 32)}..` : text;
        doc.text(clipped, margin + ci * colW + 1.8, y + 4.6, {
          maxWidth: colW - 3,
        });
      });
      y += rowH;
    });
    y += 7;
  }

  // Principal Signature Area at end of report
  ensureSpace(26);
  y += 6;
  doc.setDrawColor(11, 36, 91);
  doc.setLineWidth(0.35);
  doc.line(margin, y + 10, margin + 52, y + 10);
  doc.line(pageW - margin - 58, y + 10, pageW - margin, y + 10);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(11, 36, 91);
  doc.text('Prepared By / Office Admin', margin, y + 14.5);
  doc.text(pdfSafeText(`Principal (${principalName})`), pageW - margin, y + 14.5, {
    align: 'right',
  });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  doc.text(pdfSafeText(settings.shortName || 'SV Gurukulam'), pageW - margin, y + 18.5, {
    align: 'right',
  });

  // Page numbers footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      pdfSafeText(`${settings.shortName || 'SV Gurukulam'} Institutional Report`),
      margin,
      pageH - 7
    );
    doc.text(`Page ${p} of ${totalPages}`, pageW - margin, pageH - 7, { align: 'right' });
  }

  doc.save(`SV_Gurukulam_${payload.fileSlug}_${todayIsoDate()}.pdf`);
}
