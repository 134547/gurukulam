import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  FileText,
  IdCard,
  Image as ImageIcon,
  IndianRupee,
  Printer,
  X,
  XCircle,
} from 'lucide-react';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import { SCHOOL_EMBLEM_URL } from '../../types/school';
import {
  formatAdmissionFullAddress,
  type OnlineAdmissionConfig,
  type OnlineAdmissionRecord,
} from '../../types/onlineAdmission';
import { fmtDateShortOrDash } from '../../utils/smsUiHelpers';

export type AdmissionDocumentTab = 'form' | 'parent-id';

interface AdmissionDocumentsModalProps {
  config: OnlineAdmissionConfig;
  application: OnlineAdmissionRecord | null; // null => Blank Parent's Identity Card
  initialTab?: AdmissionDocumentTab;
  onClose: () => void;
  onEditFee?: (app: OnlineAdmissionRecord) => void;
}

export const AdmissionDocumentsModal: React.FC<AdmissionDocumentsModalProps> = ({
  config,
  application,
  initialTab = 'form',
  onClose,
  onEditFee,
}) => {
  const [activeDoc, setActiveDoc] = useState<AdmissionDocumentTab>(
    application ? initialTab : 'parent-id'
  );
  const [busy, setBusy] = useState<'pdf' | 'png' | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);

  const fileSlug = application
    ? `${application.regNo.replace(/[^A-Za-z0-9-]+/g, '-')}_${application.studentName.replace(/[^A-Za-z0-9]+/g, '_')}`
    : 'Blank_Card';

  const handlePrint = () => {
    document.body.classList.add('print-admission-doc');
    const cleanup = () => {
      document.body.classList.remove('print-admission-doc');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => {
      window.print();
      setTimeout(cleanup, 1500);
    }, 80);
  };

  const captureSheetPng = async (): Promise<string> => {
    if (!sheetRef.current) throw new Error('Printable sheet not ready.');
    return toPng(sheetRef.current, {
      cacheBust: true,
      pixelRatio: 2.5,
      backgroundColor: '#ffffff',
    });
  };

  const handleDownloadPdf = async () => {
    setBusy('pdf');
    setExportError(null);
    try {
      const dataUrl = await captureSheetPng();
      const isParentCard = activeDoc === 'parent-id';
      const pdf = new jsPDF({
        orientation: isParentCard ? 'landscape' : 'portrait',
        unit: 'mm',
        format: isParentCard ? 'a5' : 'a4',
      });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('Could not render document image.'));
        img.src = dataUrl;
      });
      const margin = isParentCard ? 6 : 8;
      const maxW = pageW - margin * 2;
      const maxH = pageH - margin * 2;
      const ratio = Math.min(maxW / img.width, maxH / img.height);
      const drawW = img.width * ratio;
      const drawH = img.height * ratio;
      const x = (pageW - drawW) / 2;
      const y = isParentCard ? (pageH - drawH) / 2 : margin;
      pdf.addImage(dataUrl, 'PNG', x, y, drawW, drawH, undefined, 'FAST');
      pdf.save(
        isParentCard
          ? `Parents_Identity_Card_${fileSlug}.pdf`
          : `Admission_Form_${fileSlug}.pdf`
      );
    } catch (err) {
      setExportError(
        err instanceof Error
          ? err.message
          : 'Unable to export PDF. Please use the Print button and choose "Save as PDF".'
      );
    } finally {
      setBusy(null);
    }
  };

  const handleDownloadPng = async () => {
    setBusy('png');
    setExportError(null);
    try {
      const dataUrl = await captureSheetPng();
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download =
        activeDoc === 'parent-id'
          ? `Parents_Identity_Card_${fileSlug}.png`
          : `Admission_Form_${fileSlug}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Unable to download image.');
    } finally {
      setBusy(null);
    }
  };

  const fullAddress = application ? formatAdmissionFullAddress(application) : '';

  const StatusBadge = () => {
    if (!application) return null;
    if (application.status === 'Approved') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 border border-emerald-300 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800">
          <CheckCircle2 className="w-3.5 h-3.5" /> APPROVED &amp; ADMITTED
        </span>
      );
    }
    if (application.status === 'Rejected') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 border border-rose-300 px-2.5 py-0.5 text-[11px] font-extrabold text-rose-800">
          <XCircle className="w-3.5 h-3.5" /> REJECTED
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-[11px] font-extrabold text-amber-900">
        <Clock className="w-3.5 h-3.5" /> PENDING VERIFICATION
      </span>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#071940]/70 backdrop-blur-xs flex flex-col p-2 sm:p-4 overflow-y-auto">
      {/* Toolbar */}
      <div className="no-print max-w-4xl w-full mx-auto bg-white rounded-2xl border border-slate-200 shadow-lg px-4 py-3 mb-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {application && (
            <button
              type="button"
              onClick={() => setActiveDoc('form')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition-colors ${
                activeDoc === 'form'
                  ? 'bg-[#0b245b] text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Filled Admission Form
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveDoc('parent-id')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer transition-colors ${
              activeDoc === 'parent-id'
                ? 'bg-[#0b245b] text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <IdCard className="w-3.5 h-3.5" />
            {application ? "Parent's Identity Card" : "Blank Parent's ID Card"}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0b245b] text-white text-xs font-extrabold hover:bg-[#081b45] cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-[#e5a91f]" />
            Print
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadPdf()}
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-extrabold hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {busy === 'pdf' ? 'Generating PDF...' : 'Download PDF'}
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadPng()}
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            {busy === 'png' ? 'Saving...' : 'PNG'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
            title="Close Preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {exportError && (
        <div className="no-print max-w-4xl w-full mx-auto mb-3 rounded-xl bg-rose-50 border border-rose-200 px-4 py-2 text-xs font-semibold text-rose-800">
          {exportError}
        </div>
      )}

      {/* Printable Sheet Surface */}
      <div className="max-w-4xl w-full mx-auto flex-1">
        <div
          ref={sheetRef}
          className="admission-printable-sheet bg-white rounded-2xl shadow-2xl mx-auto overflow-hidden text-slate-900"
        >
          {activeDoc === 'parent-id' ? (
            /* Exact faithful layout matching the user's attached Parent's Identity Card */
            <div className="p-4 sm:p-6 bg-white">
              <div className="border-2 border-slate-700 px-5 sm:px-8 py-5 sm:py-6 bg-white">
                {/* Header matching attached screenshot */}
                <div className="flex items-start gap-3 sm:gap-5">
                  <img
                    src={SCHOOL_EMBLEM_URL}
                    alt="School Emblem"
                    crossOrigin="anonymous"
                    className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-contain shrink-0 border border-slate-300 bg-white"
                  />
                  <div className="flex-1 text-center pr-0 sm:pr-6">
                    <h2
                      className="text-xl sm:text-[29px] font-normal tracking-wide text-slate-900 leading-tight uppercase"
                      style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
                    >
                      {config.schoolTitle || 'GURUKULAM RESIDENTIAL SCHOOL'}
                    </h2>
                    <div
                      className="text-xs sm:text-sm text-slate-800 mt-0.5"
                      style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
                    >
                      {config.schoolAddress || 'Behind Panchayat Bhawan, Shastri Nagar, chainpur'}
                    </div>
                    <div className="text-xl sm:text-[26px] font-black text-[#0b245b] tracking-tight mt-0.5 leading-tight">
                      Parent&apos;s Identity Card
                    </div>
                    <div
                      className="text-[11px] sm:text-[13px] text-slate-900 mt-0.5 flex flex-wrap items-center justify-center gap-x-5 gap-y-0.5"
                      style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
                    >
                      <span>
                        Contact No. –{' '}
                        <span className="font-semibold">
                          {config.contactNumbers || '6299345370 , 8409503992'}
                        </span>
                      </span>
                      <span>
                        Email –{' '}
                        <span className="text-[#1d4ed8] underline">
                          {config.email || 'gurukulamschoolzh@gmail.com'}
                        </span>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Dotted-line Form Fields matching attached screenshot */}
                <div
                  className="mt-6 space-y-4 text-sm sm:text-[16px] text-slate-900"
                  style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
                >
                  <div className="flex items-baseline gap-2">
                    <span className="whitespace-nowrap shrink-0">Name of Student –</span>
                    <span className="flex-1 border-b border-dotted border-slate-700 px-2 pb-0.5 font-sans font-bold text-[#0b245b] text-sm sm:text-[15px] min-h-[22px]">
                      {application?.studentName || ''}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="whitespace-nowrap shrink-0">Name of Father –</span>
                    <span className="flex-1 border-b border-dotted border-slate-700 px-2 pb-0.5 font-sans font-bold text-slate-900 text-sm sm:text-[15px] min-h-[22px]">
                      {application?.fatherName || ''}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="whitespace-nowrap shrink-0">Name of Mother –</span>
                    <span className="flex-1 border-b border-dotted border-slate-700 px-2 pb-0.5 font-sans font-bold text-slate-900 text-sm sm:text-[15px] min-h-[22px]">
                      {application?.motherName || ''}
                    </span>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="whitespace-nowrap shrink-0">Permanent Address –</span>
                    <span className="flex-1 border-b border-dotted border-slate-700 px-2 pb-0.5 font-sans font-semibold text-slate-800 text-xs sm:text-[14px] min-h-[22px]">
                      {fullAddress || ''}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="flex items-baseline gap-2">
                      <span className="whitespace-nowrap shrink-0">Date of Admission –</span>
                      <span className="flex-1 border-b border-dotted border-slate-700 px-2 pb-0.5 font-sans font-bold text-slate-900 text-sm min-h-[22px]">
                        {application?.admissionDate
                          ? fmtDateShortOrDash(application.admissionDate)
                          : ''}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span className="whitespace-nowrap shrink-0">Adm. / Reg. No –</span>
                      <span className="flex-1 border-b border-dotted border-slate-700 px-2 pb-0.5 font-mono-num font-bold text-[#0b245b] text-sm min-h-[22px]">
                        {application?.regNo || ''}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 3 Passport-size Photo Boxes + Signatures matching attached screenshot */}
                <div className="mt-6 flex flex-col sm:flex-row sm:items-end justify-between gap-6">
                  <div className="flex flex-wrap items-center gap-4">
                    {[
                      {
                        label: 'Student Photo',
                        photo: application?.studentPhotoDataUrl,
                      },
                      {
                        label: 'Father Photo',
                        photo: application?.fatherPhotoDataUrl,
                      },
                      {
                        label: 'Mother / Guardian',
                        photo: application?.motherPhotoDataUrl,
                      },
                    ].map((box) => (
                      <div key={box.label} className="text-center">
                        <div className="w-[106px] h-[126px] border border-slate-500 bg-white flex items-center justify-center overflow-hidden p-1">
                          {box.photo ? (
                            <img
                              src={box.photo}
                              alt={box.label}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div
                              className="text-[11px] leading-snug text-slate-600 text-center px-1"
                              style={{ fontFamily: 'Georgia, "Times New Roman", serif' }}
                            >
                              Paste your passport size photo here
                            </div>
                          )}
                        </div>
                        <div className="text-[10px] font-bold text-slate-700 mt-1">
                          {box.label}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="text-center sm:text-right min-w-[160px] space-y-5">
                    {application?.classApplying && (
                      <div className="text-xs font-bold text-slate-700">
                        Class: <span className="text-[#0b245b]">{application.classApplying}</span>
                        {application.admissionType === 'Hostel + School' ? ' (Hostel)' : ''}
                      </div>
                    )}
                    <div className="border-t border-slate-700 pt-1 text-xs font-bold text-slate-900">
                      Principal&apos;s Signature &amp; Seal
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : application ? (
            /* Complete Filled A4 Admission Form */
            <div className="p-6 sm:p-8 bg-white space-y-5 text-xs text-slate-800">
              {/* Form Letterhead */}
              <div className="border-b-2 border-[#0b245b] pb-4 flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <img
                    src={SCHOOL_EMBLEM_URL}
                    alt="School Emblem"
                    crossOrigin="anonymous"
                    className="w-16 h-16 rounded-full object-contain border-2 border-[#e5a91f] bg-white shrink-0"
                  />
                  <div>
                    <h2 className="font-display text-xl sm:text-2xl font-black text-[#0b245b] leading-tight uppercase">
                      {config.schoolTitle || 'GURUKULAM RESIDENTIAL SCHOOL'}
                    </h2>
                    <div className="text-[11px] font-medium text-slate-600 mt-0.5">
                      {config.schoolAddress || 'Behind Panchayat Bhawan, Shastri Nagar, chainpur'}
                    </div>
                    <div className="text-[11px] font-semibold text-slate-700 mt-0.5">
                      Contact: {config.contactNumbers || '6299345370 , 8409503992'} • Email:{' '}
                      {config.email || 'gurukulamschoolzh@gmail.com'}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <span className="inline-block rounded bg-[#0b245b] text-[#e5a91f] px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-wide">
                        Online Admission Form — Session {application.session}
                      </span>
                      <StatusBadge />
                    </div>
                  </div>
                </div>

                {/* Student Photo Box */}
                <div className="w-[92px] h-[110px] border-2 border-slate-300 rounded-lg bg-slate-50 flex items-center justify-center overflow-hidden shrink-0">
                  {application.studentPhotoDataUrl ? (
                    <img
                      src={application.studentPhotoDataUrl}
                      alt={application.studentName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-[10px] text-slate-400 text-center px-1 font-semibold">
                      Student Photo
                    </span>
                  )}
                </div>
              </div>

              {/* Registration Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3">
                <div>
                  <div className="text-[10px] font-bold text-slate-500 uppercase">Admission / Reg. No.</div>
                  <div className="font-mono-num text-sm font-black text-[#0b245b]">
                    {application.regNo}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-slate-500 uppercase">Class Applying</div>
                  <div className="text-sm font-extrabold text-slate-900">
                    {application.classApplying}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-slate-500 uppercase">Admission Type</div>
                  <div className="text-sm font-extrabold text-slate-900">
                    {application.admissionType}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold text-slate-500 uppercase">
                    Date of Admission
                  </div>
                  <div className="font-mono-num text-sm font-extrabold text-slate-900">
                    {fmtDateShortOrDash(application.admissionDate)}
                  </div>
                </div>
              </div>

              {/* Student Details */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-[#0b245b] text-white px-3.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wide">
                  1. Student Information
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5 p-3.5">
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">Full Name</div>
                    <div className="font-bold text-slate-900">{application.studentName}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">Date of Birth</div>
                    <div className="font-semibold text-slate-900">
                      {fmtDateShortOrDash(application.dob)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">Gender</div>
                    <div className="font-semibold text-slate-900">{application.gender}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">Blood Group</div>
                    <div className="font-semibold text-slate-900">
                      {application.bloodGroup || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">Category / Religion</div>
                    <div className="font-semibold text-slate-900">
                      {[application.category, application.religion].filter(Boolean).join(' / ') || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">Aadhaar No.</div>
                    <div className="font-mono-num font-semibold text-slate-900">
                      {application.aadhaarNo || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">Nationality / Mother Tongue</div>
                    <div className="font-semibold text-slate-900">
                      {[application.nationality || 'Indian', application.motherTongue].filter(Boolean).join(' / ')}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">Sub-Caste / Community</div>
                    <div className="font-semibold text-slate-900">{application.caste || '—'}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">PEN / Birth Cert. No.</div>
                    <div className="font-mono-num font-semibold text-slate-900">
                      {[application.penNo, application.birthCertNo].filter(Boolean).join(' / ') || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">Identification Mark</div>
                    <div className="font-semibold text-slate-900">
                      {application.identificationMark || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">Medical / Allergy Notes</div>
                    <div className="font-semibold text-slate-900">
                      {application.medicalConditions || 'None'}
                    </div>
                  </div>
                  <div className="col-span-2 sm:col-span-3">
                    <div className="text-[10px] font-bold text-slate-500">Previous School &amp; TC Details</div>
                    <div className="font-semibold text-slate-900">
                      {[
                        application.previousSchool,
                        application.previousClass ? `Class ${application.previousClass}` : '',
                        application.previousPercentage ? `${application.previousPercentage}%` : '',
                        application.previousResultStatus || '',
                        application.tcNo ? `TC: ${application.tcNo}` : '',
                      ]
                        .filter(Boolean)
                        .join(' • ') || '—'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Parents / Guardian Details */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-[#0b245b] text-white px-3.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wide">
                  2. Parents, Guardian &amp; Emergency Details
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5 p-3.5">
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">Father&apos;s Name</div>
                    <div className="font-bold text-slate-900">{application.fatherName}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">Father Occupation / Edu.</div>
                    <div className="font-semibold text-slate-900">
                      {[application.fatherOccupation, application.fatherEducation].filter(Boolean).join(' • ') || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">Primary Mobile</div>
                    <div className="font-mono-num font-bold text-[#0b245b]">
                      {application.phone}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">Mother&apos;s Name</div>
                    <div className="font-bold text-slate-900">{application.motherName}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">Mother Occupation / Edu.</div>
                    <div className="font-semibold text-slate-900">
                      {[application.motherOccupation, application.motherEducation].filter(Boolean).join(' • ') || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">Alternate Mobile</div>
                    <div className="font-mono-num font-semibold text-slate-900">
                      {application.altPhone || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">Parent Aadhaar (F / M)</div>
                    <div className="font-mono-num font-semibold text-slate-900">
                      {[application.fatherAadhaar, application.motherAadhaar].filter(Boolean).join(' / ') || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">Annual Family Income</div>
                    <div className="font-semibold text-slate-900">
                      {application.annualFamilyIncome || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">Emergency Contact</div>
                    <div className="font-semibold text-slate-900">
                      {application.emergencyContactName || application.emergencyContactPhone
                        ? [application.emergencyContactName, application.emergencyContactPhone]
                            .filter(Boolean)
                            .join(' • ')
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">Guardian</div>
                    <div className="font-semibold text-slate-900">
                      {application.guardianName
                        ? `${application.guardianName}${
                            application.guardianRelation ? ` (${application.guardianRelation})` : ''
                          }`
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">Email Address</div>
                    <div className="font-semibold text-slate-900">{application.email || '—'}</div>
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">Sibling in School</div>
                    <div className="font-semibold text-slate-900">{application.siblingInfo || '—'}</div>
                  </div>
                </div>
              </div>

              {/* Address, Transport & Documents */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-[#0b245b] text-white px-3.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wide">
                  3. Address, Transport &amp; Documents Checklist
                </div>
                <div className="p-3.5 space-y-2">
                  <div>
                    <div className="text-[10px] font-bold text-slate-500">Permanent Address</div>
                    <div className="font-semibold text-slate-900">{fullAddress || '—'}</div>
                  </div>
                  {application.currentAddress && (
                    <div>
                      <div className="text-[10px] font-bold text-slate-500">Current Address</div>
                      <div className="font-semibold text-slate-900">
                        {application.currentAddress}
                      </div>
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <div>
                      <div className="text-[10px] font-bold text-slate-500">School Transport</div>
                      <div className="font-semibold text-slate-900">
                        {application.transportRequired
                          ? `Required${application.transportPickupPoint ? ` (Pickup: ${application.transportPickupPoint})` : ''}`
                          : 'Not Required'}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] font-bold text-slate-500">Documents Attached</div>
                      <div className="font-semibold text-slate-900">
                        {application.documentsChecklist && application.documentsChecklist.length > 0
                          ? application.documentsChecklist.join(', ')
                          : 'To be submitted at office'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Fee Summary Snapshot */}
              {application.feeSnapshot && (() => {
                const snap = application.feeSnapshot;
                const subtotal =
                  snap.subtotalAtAdmission ??
                  snap.mandatoryItems.reduce((sum, i) => sum + (Number(i.amount) || 0), 0);
                const discount = Math.max(0, Number(snap.discountAmount) || 0);
                const paid = Math.max(0, Number(snap.paidAtAdmission) || 0);
                const balance = Math.max(
                  0,
                  snap.balanceDue ?? snap.totalPayableAtAdmission - paid
                );
                const isPaidFull = snap.totalPayableAtAdmission > 0 && balance === 0;
                return (
                  <div className="border-2 border-[#0b245b]/25 rounded-xl overflow-hidden bg-white">
                    <div className="bg-gradient-to-r from-[#0b245b] to-[#173982] text-white px-3.5 py-2 text-[11px] font-extrabold uppercase tracking-wide flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5">
                        <IndianRupee className="w-3.5 h-3.5 text-[#e5a91f]" />
                        4. Applicable Fee Summary at Admission
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-[#fff1b8]">
                          {snap.className} • {snap.admissionType}
                        </span>
                        {onEditFee && (
                          <button
                            type="button"
                            onClick={() => onEditFee(application)}
                            className="print:hidden inline-flex items-center gap-1 rounded-md bg-[#e5a91f] text-[#0b245b] px-2 py-0.5 text-[10px] font-black hover:bg-[#f0b936] cursor-pointer"
                          >
                            Edit Fee
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="p-3.5 space-y-2.5">
                      <table className="w-full text-[11px] border-collapse">
                        <thead>
                          <tr className="border-b-2 border-[#0b245b]/15 text-[#0b245b] text-left">
                            <th className="py-1.5 font-black">Fee Head</th>
                            <th className="py-1.5 font-black">Type</th>
                            <th className="py-1.5 text-right font-black">Amount (₹)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {snap.mandatoryItems.map((item, idx) => (
                            <tr key={`${item.label}-${idx}`}>
                              <td className="py-1.5 pr-2">
                                <div className="font-bold text-slate-900">{item.label}</div>
                                {item.note && (
                                  <div className="text-[9.5px] text-slate-500">{item.note}</div>
                                )}
                              </td>
                              <td className="py-1.5 whitespace-nowrap">
                                <span
                                  className={`inline-block rounded px-1.5 py-0.5 text-[9.5px] font-bold border ${
                                    item.frequency === 'Monthly'
                                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                      : item.frequency === 'Annual'
                                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                                        : 'bg-[#0b245b]/5 text-[#0b245b] border-[#0b245b]/15'
                                  }`}
                                >
                                  {item.frequency}
                                </span>
                              </td>
                              <td className="py-1.5 text-right font-mono-num font-bold text-slate-900 whitespace-nowrap">
                                {item.amount > 0 ? `₹${item.amount.toLocaleString('en-IN')}` : 'At Office'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="border-t-2 border-[#0b245b]/20">
                          {discount > 0 && (
                            <>
                              <tr className="text-slate-600">
                                <td colSpan={2} className="pt-1.5 font-semibold">
                                  Gross Subtotal
                                </td>
                                <td className="pt-1.5 text-right font-mono-num font-bold">
                                  ₹{subtotal.toLocaleString('en-IN')}
                                </td>
                              </tr>
                              <tr className="text-emerald-700">
                                <td colSpan={2} className="py-0.5 font-bold">
                                  Concession / Discount
                                  {snap.discountReason ? ` (${snap.discountReason})` : ''}
                                </td>
                                <td className="py-0.5 text-right font-mono-num font-black">
                                  - ₹{discount.toLocaleString('en-IN')}
                                </td>
                              </tr>
                            </>
                          )}
                          <tr className="bg-[#0b245b]/5 text-[#0b245b]">
                            <td colSpan={2} className="py-2 px-2 font-black text-xs rounded-l">
                              Total Payable at Admission
                            </td>
                            <td className="py-2 px-2 text-right font-mono-num text-sm font-black rounded-r">
                              ₹{snap.totalPayableAtAdmission.toLocaleString('en-IN')}
                            </td>
                          </tr>
                          {paid > 0 && (
                            <>
                              <tr className="text-emerald-800">
                                <td colSpan={2} className="pt-1.5 px-2 font-bold">
                                  Paid at Admission
                                  {snap.paymentMode ? ` • ${snap.paymentMode}` : ''}
                                  {snap.paymentDate ? ` • ${fmtDateShortOrDash(snap.paymentDate)}` : ''}
                                  {snap.receiptNo ? ` • Receipt #${snap.receiptNo}` : ''}
                                </td>
                                <td className="pt-1.5 px-2 text-right font-mono-num font-black">
                                  ₹{paid.toLocaleString('en-IN')}
                                </td>
                              </tr>
                              <tr className={isPaidFull ? 'text-emerald-700' : 'text-rose-700'}>
                                <td colSpan={2} className="py-1 px-2 font-black">
                                  {isPaidFull ? 'Balance Status' : 'Balance Due'}
                                </td>
                                <td className="py-1 px-2 text-right font-mono-num font-black">
                                  {isPaidFull ? 'FULLY PAID' : `₹${balance.toLocaleString('en-IN')}`}
                                </td>
                              </tr>
                            </>
                          )}
                        </tfoot>
                      </table>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-600 pt-1.5 border-t border-slate-100">
                        <span>
                          <strong>Next Recurring Monthly Fee:</strong>{' '}
                          <span className="font-mono-num font-bold text-[#0b245b]">
                            ₹{snap.recurringMonthlyTotal.toLocaleString('en-IN')}/month
                          </span>
                        </span>
                        {snap.isCustomEdited && snap.editedBy && (
                          <span className="text-slate-400">
                            Updated by {snap.editedBy}
                            {snap.editedAt ? ` • ${snap.editedAt}` : ''}
                          </span>
                        )}
                      </div>

                      {snap.optionalItems.length > 0 && (
                        <div className="text-[10px] text-slate-600 pt-1.5 border-t border-slate-100">
                          <strong>Optional / Extra Items (As per requirement):</strong>{' '}
                          {snap.optionalItems
                            .map((i) => `${i.label} ₹${i.amount.toLocaleString('en-IN')}`)
                            .join(' • ')}
                        </div>
                      )}
                      {snap.feeNote && (
                        <div className="text-[10px] text-slate-500 italic bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-100">
                          Note: {snap.feeNote}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Uploaded Aadhaar Card Copies */}
              {(application.studentAadhaarCardDataUrl ||
                application.fatherAadhaarCardDataUrl ||
                application.motherAadhaarCardDataUrl) && (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="bg-[#0b245b] text-white px-3.5 py-1.5 text-[11px] font-extrabold uppercase tracking-wide">
                    5. Uploaded Aadhaar Card Copies
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 bg-slate-50/40">
                    {[
                      { label: 'Student Aadhaar Card', src: application.studentAadhaarCardDataUrl },
                      { label: "Father's Aadhaar Card", src: application.fatherAadhaarCardDataUrl },
                      { label: "Mother's Aadhaar Card", src: application.motherAadhaarCardDataUrl },
                    ].map((card) => (
                      <div key={card.label} className="space-y-1 text-center">
                        <div className="text-[10px] font-bold text-slate-600">{card.label}</div>
                        <div className="h-[115px] rounded-lg border border-slate-300 bg-white overflow-hidden flex items-center justify-center p-1">
                          {card.src ? (
                            <img
                              src={card.src}
                              alt={card.label}
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <span className="text-[10px] text-slate-400">Not uploaded</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Office Approval / Remarks */}
              {application.enrolledAdmissionNo && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <strong>Admission Confirmed!</strong> School Enrollment No.:{' '}
                    <span className="font-mono-num font-bold">
                      {application.enrolledAdmissionNo}
                    </span>
                  </div>
                  {application.reviewedBy && (
                    <span className="text-[11px]">
                      Approved by {application.reviewedBy} ({application.reviewedAt})
                    </span>
                  )}
                </div>
              )}
              {application.adminRemarks && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-[11px] text-slate-700">
                  <strong>Office Remarks:</strong> {application.adminRemarks}
                </div>
              )}

              {/* Declaration & Signatures */}
              <div className="border-t border-slate-200 pt-3 space-y-4">
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  <strong>Declaration:</strong> I hereby declare that the information provided in
                  this admission form is true and correct to the best of my knowledge. I agree to
                  abide by all rules and regulations of{' '}
                  {config.schoolTitle || 'GURUKULAM RESIDENTIAL SCHOOL'}.
                </p>
                <div className="flex items-end justify-between gap-6 pt-6 text-[11px] font-bold text-slate-800">
                  <div className="text-center min-w-[140px]">
                    <div className="border-t border-slate-500 pt-1">
                      Parent / Guardian Signature
                    </div>
                  </div>
                  <div className="text-center text-[10px] text-slate-500 font-normal">
                    Submitted: {application.submittedAt}
                  </div>
                  <div className="text-center min-w-[150px]">
                    <div className="border-t border-slate-500 pt-1">
                      Principal&apos;s Signature &amp; Seal
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
