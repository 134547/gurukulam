import React, { useEffect, useMemo, useRef, useState } from 'react';
import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';
import {
  Camera,
  CheckSquare,
  Download,
  GraduationCap,
  IdCard,
  Image as ImageIcon,
  Palette,
  Printer,
  RotateCcw,
  Save,
  Search,
  Square,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  DEFAULT_CLASS_NAMES,
  normalizeClassName,
  type AuthUser,
  type SchoolClass,
  type SchoolSettings,
  type StudentRecord,
  type TeacherRecord,
} from '../types/school';
import type { PortalSettingsConfig } from '../types/portalSettings';
import type { ErpBootstrapPayload } from '../types/erp';
import {
  createDefaultIdCardModuleData,
  DEFAULT_ID_CARD_CONFIG,
  formatIdCardDob,
  formatStudentClassLabel,
  type IdCardModuleData,
  type IdCardTemplateConfig,
} from '../types/idCard';
import {
  fetchIdCardsApi,
  saveIdCardConfigApi,
  saveIdCardProfileApi,
} from '../services/erpApiClient';
import { IdCardVisual, type IdCardRenderPerson } from './idcard/IdCardVisual';

interface IdCardsViewProps {
  authUser: AuthUser;
  students: StudentRecord[];
  teachers: TeacherRecord[];
  classes: SchoolClass[];
  settings: SchoolSettings;
  portalSettings?: PortalSettingsConfig;
  erp: ErpBootstrapPayload;
  onRefreshData: () => Promise<void>;
}

const HEADER_COLOR_PRESETS = [
  { label: 'Royal Blue (Reference)', hex: '#1d4ed8' },
  { label: 'Gurukulam Navy', hex: '#0b245b' },
  { label: 'Deep Teal', hex: '#0f766e' },
  { label: 'Forest Green', hex: '#15803d' },
  { label: 'Crimson Maroon', hex: '#991b1b' },
];

function resizeImageToDataUrl(file: File, maxDim = 480): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.9));
      };
      img.onerror = () => reject(new Error('Invalid image'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Failed to read image'));
    reader.readAsDataURL(file);
  });
}

function resizeSignaturePngDataUrl(file: File, maxW = 360): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxW / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('Invalid signature image'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Failed to read signature'));
    reader.readAsDataURL(file);
  });
}

export const IdCardsView: React.FC<IdCardsViewProps> = ({
  authUser,
  students,
  teachers,
  classes,
  settings,
  portalSettings,
  erp,
  onRefreshData,
}) => {
  const canEdit =
    authUser.role === 'super_admin' ||
    Boolean(authUser.isDirectorOrPrincipal) ||
    Boolean(
      authUser.permissions?.some((p) =>
        ['manage_students', 'manage_teachers', 'manage_school', 'manage_exams', 'manage_hostel'].includes(
          p
        )
      )
    );

  const [idCardData, setIdCardData] = useState<IdCardModuleData>(() => {
    const base = erp.idCards || createDefaultIdCardModuleData();
    return {
      ...base,
      config: {
        ...DEFAULT_ID_CARD_CONFIG,
        ...base.config,
        schoolName:
          base.config.schoolName ||
          portalSettings?.general?.schoolName ||
          settings.schoolName ||
          DEFAULT_ID_CARD_CONFIG.schoolName,
        schoolAddress:
          base.config.schoolAddress ||
          portalSettings?.general?.address ||
          settings.address ||
          DEFAULT_ID_CARD_CONFIG.schoolAddress,
        schoolPhone:
          base.config.schoolPhone ||
          portalSettings?.general?.phone ||
          DEFAULT_ID_CARD_CONFIG.schoolPhone,
        sessionLabel:
          base.config.sessionLabel ||
          settings.defaultSession ||
          DEFAULT_ID_CARD_CONFIG.sessionLabel,
      },
    };
  });

  const [activeTab, setActiveTab] = useState<'students' | 'teachers' | 'template'>('students');
  const [classFilter, setClassFilter] = useState<string>('ALL');
  const [photoFilter, setPhotoFilter] = useState<'all' | 'with' | 'missing'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [previewWithLanyard, setPreviewWithLanyard] = useState<boolean>(
    idCardData.config.showLanyardPreview
  );

  const [selectedStudentKeys, setSelectedStudentKeys] = useState<Set<string>>(new Set());
  const [selectedTeacherKeys, setSelectedTeacherKeys] = useState<Set<string>>(new Set());
  const [activePersonKey, setActivePersonKey] = useState<string>('');

  const [configDraft, setConfigDraft] = useState<IdCardTemplateConfig>(idCardData.config);
  const [profileDraft, setProfileDraft] = useState({
    photoDataUrl: '',
    dob: '',
    address: '',
    bloodGroup: '',
    employeeCode: '',
    customPhone: '',
  });

  const [savingConfig, setSavingConfig] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const singlePreviewRef = useRef<HTMLDivElement | null>(null);
  const batchPageRefs = useRef<Array<HTMLDivElement | null>>([]);

  useEffect(() => {
    let mounted = true;
    fetchIdCardsApi()
      .then((res) => {
        if (!mounted) return;
        setIdCardData(res);
        setConfigDraft(res.config);
        setPreviewWithLanyard(res.config.showLanyardPreview);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  // Hostel student extra profile lookup (photo, dob, address, bloodGroup)
  const hostelProfileMap = useMemo(() => {
    const map = new Map<string, NonNullable<typeof erp.hostel.profiles>[number]>();
    (erp.hostel?.profiles || []).forEach((p) => {
      if (p.studentId) map.set(p.studentId, p);
    });
    return map;
  }, [erp.hostel?.profiles]);

  // Linked staff lookup for teacher employeeId / photo fallback
  const staffByTeacherId = useMemo(() => {
    const map = new Map<string, (typeof erp.staffAccounts)[number]>();
    (erp.staffAccounts || []).forEach((st) => {
      if (st.linkedTeacherId) map.set(st.linkedTeacherId, st);
    });
    return map;
  }, [erp.staffAccounts]);

  const orderedClassNames = useMemo(() => {
    const base =
      classes.length > 0
        ? [...classes].sort((a, b) => a.order - b.order).map((c) => normalizeClassName(c.name))
        : DEFAULT_CLASS_NAMES.map((n) => normalizeClassName(n));
    const set = new Set<string>(base);
    students.forEach((s) => s.className && set.add(normalizeClassName(s.className)));
    return Array.from(set).filter(Boolean);
  }, [classes, students]);

  // Resolved Student Cards
  const studentCards = useMemo<Array<IdCardRenderPerson & { profileKey: string; className: string }>>(
    () =>
      students
        .filter((s) => s.status !== 'Inactive')
        .map((stu) => {
          const profileKey = `student:${stu.id}`;
          const savedExtra = idCardData.profiles[profileKey];
          const hostelExtra = hostelProfileMap.get(stu.id);
          const photoDataUrl =
            savedExtra?.photoDataUrl || hostelExtra?.photoDataUrl || '';
          const rawDob = savedExtra?.dob || hostelExtra?.dob || '';
          const addressParts = [
            hostelExtra?.villageCity,
            hostelExtra?.district,
            hostelExtra?.state,
          ]
            .filter(Boolean)
            .join(', ');
          const address =
            savedExtra?.address ||
            hostelExtra?.address ||
            hostelExtra?.parentAddress ||
            addressParts ||
            '';
          return {
            profileKey,
            kind: 'student',
            id: stu.id,
            className: normalizeClassName(stu.className),
            name: stu.name,
            photoDataUrl,
            fatherName: stu.fatherName || '—',
            motherName: stu.motherName || '—',
            dobFormatted: formatIdCardDob(rawDob),
            classLabel: formatStudentClassLabel(stu.className, stu.section),
            rollNo: stu.rollNo || '',
            admissionNo: stu.admissionNo || '',
            phone: savedExtra?.customPhone || stu.phone || hostelExtra?.studentPhone || '',
            address,
            bloodGroup: savedExtra?.bloodGroup || hostelExtra?.bloodGroup || '',
          };
        }),
    [students, idCardData.profiles, hostelProfileMap]
  );

  // Resolved Teacher Cards
  const teacherCards = useMemo<Array<IdCardRenderPerson & { profileKey: string }>>(
    () =>
      teachers
        .filter((t) => t.status !== 'Inactive')
        .map((t, idx) => {
          const profileKey = `teacher:${t.id}`;
          const savedExtra = idCardData.profiles[profileKey];
          const staff = staffByTeacherId.get(t.id);
          const photoDataUrl =
            savedExtra?.photoDataUrl || t.photoDataUrl || staff?.photoDataUrl || '';
          const staffCode =
            savedExtra?.employeeCode ||
            staff?.employeeId ||
            `TCH-${String(idx + 1).padStart(2, '0')}`;
          const subjectOrClass = [t.specialization, t.assignedClass]
            .filter((x) => x && x.trim())
            .join(' · ');
          return {
            profileKey,
            kind: 'teacher',
            id: t.id,
            name: t.name,
            photoDataUrl,
            designation: t.designation || 'Teacher',
            qualification: t.qualification || '—',
            subjectOrClass: subjectOrClass || 'All Subjects',
            staffCode,
            phone: savedExtra?.customPhone || t.phone || '',
            email: t.email || '',
            address: savedExtra?.address || '',
            bloodGroup: savedExtra?.bloodGroup || '',
          };
        }),
    [teachers, idCardData.profiles, staffByTeacherId]
  );

  const filteredStudents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return studentCards.filter((s) => {
      if (classFilter !== 'ALL' && s.className !== classFilter) return false;
      if (photoFilter === 'with' && !s.photoDataUrl) return false;
      if (photoFilter === 'missing' && s.photoDataUrl) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        (s.fatherName || '').toLowerCase().includes(q) ||
        (s.rollNo || '').toLowerCase().includes(q) ||
        (s.admissionNo || '').toLowerCase().includes(q) ||
        (s.phone || '').toLowerCase().includes(q)
      );
    });
  }, [studentCards, classFilter, photoFilter, searchQuery]);

  const filteredTeachers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return teacherCards.filter((t) => {
      if (photoFilter === 'with' && !t.photoDataUrl) return false;
      if (photoFilter === 'missing' && t.photoDataUrl) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        (t.designation || '').toLowerCase().includes(q) ||
        (t.subjectOrClass || '').toLowerCase().includes(q) ||
        (t.staffCode || '').toLowerCase().includes(q) ||
        (t.phone || '').toLowerCase().includes(q)
      );
    });
  }, [teacherCards, photoFilter, searchQuery]);

  const visibleList = activeTab === 'teachers' ? filteredTeachers : filteredStudents;
  const selectedKeysSet = activeTab === 'teachers' ? selectedTeacherKeys : selectedStudentKeys;
  const setSelectedKeysSet =
    activeTab === 'teachers' ? setSelectedTeacherKeys : setSelectedStudentKeys;

  // Ensure an active preview card is always chosen
  useEffect(() => {
    if (activeTab === 'template') return;
    if (visibleList.length === 0) return;
    if (!visibleList.some((p) => p.profileKey === activePersonKey)) {
      setActivePersonKey(visibleList[0].profileKey);
    }
  }, [activeTab, visibleList, activePersonKey]);

  const activePerson = useMemo(() => {
    const pool = activeTab === 'teachers' ? teacherCards : studentCards;
    return pool.find((p) => p.profileKey === activePersonKey) || visibleList[0] || null;
  }, [activeTab, teacherCards, studentCards, activePersonKey, visibleList]);

  // Sync profile editor draft when activePerson changes
  useEffect(() => {
    if (!activePerson) return;
    const saved = idCardData.profiles[activePerson.profileKey];
    const hostelExtra =
      activePerson.kind === 'student' ? hostelProfileMap.get(activePerson.id) : undefined;
    setProfileDraft({
      photoDataUrl: activePerson.photoDataUrl || '',
      dob: saved?.dob || hostelExtra?.dob || '',
      address: saved?.address || activePerson.address || '',
      bloodGroup: saved?.bloodGroup || activePerson.bloodGroup || '',
      employeeCode:
        saved?.employeeCode ||
        (activePerson.kind === 'teacher' ? activePerson.staffCode || '' : ''),
      customPhone: saved?.customPhone || '',
    });
  }, [activePerson, idCardData.profiles, hostelProfileMap]);

  const batchCards = useMemo(() => {
    const pool = activeTab === 'teachers' ? teacherCards : studentCards;
    const chosen = pool.filter((p) => selectedKeysSet.has(p.profileKey));
    if (chosen.length > 0) return chosen;
    return activePerson ? [activePerson] : [];
  }, [activeTab, teacherCards, studentCards, selectedKeysSet, activePerson]);

  // Split batch cards into A4 3x3 pages (9 cards per A4 page)
  const batchPages = useMemo(() => {
    const pages: IdCardRenderPerson[][] = [];
    for (let i = 0; i < batchCards.length; i += 9) {
      pages.push(batchCards.slice(i, i + 9));
    }
    return pages;
  }, [batchCards]);

  const toggleSelectPerson = (key: string) => {
    setSelectedKeysSet((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleToggleSelectAllVisible = () => {
    const allVisibleSelected =
      visibleList.length > 0 && visibleList.every((p) => selectedKeysSet.has(p.profileKey));
    if (allVisibleSelected) {
      setSelectedKeysSet((prev) => {
        const next = new Set(prev);
        visibleList.forEach((p) => next.delete(p.profileKey));
        return next;
      });
    } else {
      setSelectedKeysSet((prev) => {
        const next = new Set(prev);
        visibleList.forEach((p) => next.add(p.profileKey));
        return next;
      });
    }
  };

  const handlePersonPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activePerson) return;
    if (!file.type.startsWith('image/')) {
      showToast('err', 'Please choose a valid JPG, PNG, or WebP photo.');
      return;
    }
    try {
      const dataUrl = await resizeImageToDataUrl(file, 480);
      setProfileDraft((prev) => ({ ...prev, photoDataUrl: dataUrl }));
      setSavingProfile(true);
      const res = await saveIdCardProfileApi(activePerson.profileKey, {
        photoDataUrl: dataUrl,
      });
      setIdCardData(res.data);
      showToast('ok', `Photo updated & saved for ${activePerson.name}.`);
      await onRefreshData().catch(() => {});
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to upload photo.');
    } finally {
      setSavingProfile(false);
      e.target.value = '';
    }
  };

  const handleSavePersonProfile = async () => {
    if (!activePerson || !canEdit) return;
    setSavingProfile(true);
    try {
      const res = await saveIdCardProfileApi(activePerson.profileKey, {
        photoDataUrl: profileDraft.photoDataUrl,
        dob: profileDraft.dob,
        address: profileDraft.address,
        bloodGroup: profileDraft.bloodGroup,
        employeeCode: profileDraft.employeeCode,
        customPhone: profileDraft.customPhone,
      });
      setIdCardData(res.data);
      showToast('ok', `Saved ID Card profile for ${activePerson.name}.`);
      await onRefreshData().catch(() => {});
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not save ID card profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSignatureUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const sigDataUrl = await resizeSignaturePngDataUrl(file, 360);
      setConfigDraft((prev) => ({ ...prev, principalSignatureDataUrl: sigDataUrl }));
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Could not process signature image.');
    }
    e.target.value = '';
  };

  const handleSaveConfig = async () => {
    if (!canEdit) return;
    setSavingConfig(true);
    try {
      const updated = await saveIdCardConfigApi(configDraft);
      setIdCardData(updated);
      setConfigDraft(updated.config);
      setPreviewWithLanyard(updated.config.showLanyardPreview);
      showToast('ok', 'Saved ID Card template configuration.');
      await onRefreshData().catch(() => {});
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to save ID Card settings.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleDownloadSinglePng = async () => {
    if (!singlePreviewRef.current || !activePerson) return;
    setExporting(true);
    try {
      const dataUrl = await toPng(singlePreviewRef.current, {
        cacheBust: true,
        pixelRatio: 3,
      });
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `ID_Card_${activePerson.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;
      a.click();
      showToast('ok', `Downloaded ID Card PNG for ${activePerson.name}.`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to export PNG.');
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadSinglePdf = async () => {
    if (!singlePreviewRef.current || !activePerson) return;
    setExporting(true);
    try {
      const dataUrl = await toPng(singlePreviewRef.current, {
        cacheBust: true,
        pixelRatio: 3,
        backgroundColor: '#ffffff',
      });
      // Standard vertical CR80 card size (54mm x 85.6mm) when pouch is off, or A6/card sheet when lanyard is on
      const cardW = previewWithLanyard ? 84 : 54;
      const cardH = previewWithLanyard ? 132 : 85.6;
      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: [cardW, cardH],
      });
      const imgProps = doc.getImageProperties(dataUrl);
      const pad = previewWithLanyard ? 3 : 0;
      const availW = cardW - pad * 2;
      const availH = cardH - pad * 2;
      const ratio = Math.min(availW / imgProps.width, availH / imgProps.height);
      const rw = imgProps.width * ratio;
      const rh = imgProps.height * ratio;
      doc.addImage(dataUrl, 'PNG', (cardW - rw) / 2, (cardH - rh) / 2, rw, rh, undefined, 'FAST');
      const slug = `ID_Card_${activePerson.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`;
      doc.save(slug);
      showToast('ok', `Saved ID Card PDF (${slug}).`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Failed to export single PDF.');
    } finally {
      setExporting(false);
    }
  };

  const handlePrintBatchA4 = () => {
    if (batchCards.length === 0) {
      showToast('err', 'Please select at least one Student or Teacher ID Card to print.');
      return;
    }
    document.body.classList.add('print-id-cards-a4');
    const cleanup = () => {
      document.body.classList.remove('print-id-cards-a4');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.setTimeout(() => {
      window.print();
      window.setTimeout(cleanup, 1200);
    }, 120);
  };

  const handleDownloadBatchPdf = async () => {
    const validPages = batchPageRefs.current.filter((el): el is HTMLDivElement => Boolean(el));
    if (validPages.length === 0 || batchCards.length === 0) {
      showToast('err', 'Select one or more Student/Teacher cards to download Batch PDF.');
      return;
    }
    setExporting(true);
    try {
      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      for (let i = 0; i < validPages.length; i += 1) {
        if (i > 0) doc.addPage('a4', 'portrait');
        const el = validPages[i];
        const dataUrl = await toPng(el, {
          cacheBust: true,
          pixelRatio: 2,
          backgroundColor: '#ffffff',
        });
        const imgProps = doc.getImageProperties(dataUrl);
        const margin = 6;
        const availW = pageW - margin * 2;
        const availH = pageH - margin * 2;
        const ratio = Math.min(availW / imgProps.width, availH / imgProps.height);
        const rw = imgProps.width * ratio;
        const rh = imgProps.height * ratio;
        doc.addImage(dataUrl, 'PNG', (pageW - rw) / 2, margin, rw, rh, undefined, 'FAST');
      }
      const label = activeTab === 'teachers' ? 'Teachers' : 'Students';
      const fileSlug = `SVN_Gurukulam_${label}_ID_Cards_Batch_${batchCards.length}.pdf`;
      doc.save(fileSlug);
      showToast('ok', `Downloaded ${batchCards.length} ${label} ID Card(s) in A4 Batch PDF.`);
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : 'Batch PDF export failed.');
    } finally {
      setExporting(false);
    }
  };

  const studentsWithPhotoCount = studentCards.filter((s) => Boolean(s.photoDataUrl)).length;
  const teachersWithPhotoCount = teacherCards.filter((t) => Boolean(t.photoDataUrl)).length;

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="no-print bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#1d4ed8]">
              <IdCard className="w-4 h-4 shrink-0" />
              <span>Student &amp; Teacher Identity Card Studio</span>
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-black text-[#0f172a]">
              School ID Card Generator &amp; Batch Print
            </h1>
            <p className="text-xs text-slate-600">
              Official curved blue-header vertical ID cards with circular school logo, photo, contact details, Class / Staff ID, and Principal Signature.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrintBatchA4}
              disabled={batchCards.length === 0}
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Printer className="w-4 h-4 text-[#1d4ed8]" />
              Print {selectedKeysSet.size > 0 ? `Selected (${selectedKeysSet.size})` : 'Card'} (A4)
            </button>
            <button
              type="button"
              onClick={handleDownloadBatchPdf}
              disabled={exporting || batchCards.length === 0}
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-extrabold transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-4 h-4 text-[#e5a91f]" />
              {exporting
                ? 'Exporting...'
                : selectedKeysSet.size > 0
                  ? `Save Batch PDF (${selectedKeysSet.size})`
                  : 'Save A4 Batch PDF'}
            </button>
          </div>
        </div>

        {/* Mode Tabs & Quick Counts */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveTab('students')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'students'
                  ? 'bg-white text-[#1d4ed8] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <GraduationCap className="w-3.5 h-3.5" />
              Student ID Cards ({studentCards.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('teachers')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'teachers'
                  ? 'bg-white text-[#1d4ed8] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Teacher ID Cards ({teacherCards.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('template')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'template'
                  ? 'bg-white text-[#1d4ed8] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Palette className="w-3.5 h-3.5" />
              School Header &amp; Template
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-slate-600 tabular-nums">
            <span>
              Student Photos: <strong className="text-slate-900">{studentsWithPhotoCount}/{studentCards.length}</strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Teacher Photos: <strong className="text-slate-900">{teachersWithPhotoCount}/{teacherCards.length}</strong>
            </span>
          </div>
        </div>

        {toast && (
          <div
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold border ${
              toast.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}
          >
            {toast.text}
          </div>
        )}
      </div>

      {/* TEMPLATE DESIGNER TAB */}
      {activeTab === 'template' ? (
        <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 className="text-base font-extrabold text-[#0f172a]">
                  ID Card Header, Contact &amp; Signature Setup
                </h2>
                <p className="text-xs text-slate-500">
                  Customize school name, recognition badge, address, phone number, blue wave theme, and Principal Signature.
                </p>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={() =>
                    setConfigDraft({
                      ...DEFAULT_ID_CARD_CONFIG,
                      schoolName:
                        portalSettings?.general?.schoolName ||
                        settings.schoolName ||
                        DEFAULT_ID_CARD_CONFIG.schoolName,
                      schoolAddress:
                        portalSettings?.general?.address ||
                        settings.address ||
                        DEFAULT_ID_CARD_CONFIG.schoolAddress,
                      schoolPhone:
                        portalSettings?.general?.phone || DEFAULT_ID_CARD_CONFIG.schoolPhone,
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Defaults
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  School Name (Shown in Blue Header)
                </label>
                <input
                  type="text"
                  value={configDraft.schoolName}
                  disabled={!canEdit}
                  onChange={(e) => setConfigDraft({ ...configDraft, schoolName: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-semibold focus:outline-none focus:border-[#1d4ed8]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Recognition / Sub-label
                </label>
                <input
                  type="text"
                  value={configDraft.recognitionLine}
                  disabled={!canEdit}
                  placeholder="(Govt. Recognised)"
                  onChange={(e) =>
                    setConfigDraft({ ...configDraft, recognitionLine: e.target.value })
                  }
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#1d4ed8]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  School Phone No.
                </label>
                <input
                  type="text"
                  value={configDraft.schoolPhone}
                  disabled={!canEdit}
                  onChange={(e) => setConfigDraft({ ...configDraft, schoolPhone: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono-num focus:outline-none focus:border-[#1d4ed8]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  School Address (District, State &amp; Pin)
                </label>
                <input
                  type="text"
                  value={configDraft.schoolAddress}
                  disabled={!canEdit}
                  onChange={(e) =>
                    setConfigDraft({ ...configDraft, schoolAddress: e.target.value })
                  }
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#1d4ed8]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Academic Session Label
                </label>
                <input
                  type="text"
                  value={configDraft.sessionLabel}
                  disabled={!canEdit}
                  onChange={(e) => setConfigDraft({ ...configDraft, sessionLabel: e.target.value })}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono-num focus:outline-none focus:border-[#1d4ed8]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Principal Signature Label
                </label>
                <input
                  type="text"
                  value={configDraft.principalSignLabel}
                  disabled={!canEdit}
                  onChange={(e) =>
                    setConfigDraft({ ...configDraft, principalSignLabel: e.target.value })
                  }
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#1d4ed8]"
                />
              </div>
            </div>

            {/* Header Color Presets */}
            <div>
              <div className="text-xs font-bold text-slate-700 mb-2">Header Accent Color</div>
              <div className="flex flex-wrap items-center gap-2">
                {HEADER_COLOR_PRESETS.map((preset) => {
                  const active =
                    configDraft.headerColorHex.toLowerCase() === preset.hex.toLowerCase();
                  return (
                    <button
                      key={preset.hex}
                      type="button"
                      disabled={!canEdit}
                      onClick={() =>
                        setConfigDraft({ ...configDraft, headerColorHex: preset.hex })
                      }
                      className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
                        active
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-white/50"
                        style={{ backgroundColor: preset.hex }}
                      />
                      {preset.label}
                    </button>
                  );
                })}
                <input
                  type="color"
                  disabled={!canEdit}
                  value={configDraft.headerColorHex}
                  onChange={(e) =>
                    setConfigDraft({ ...configDraft, headerColorHex: e.target.value })
                  }
                  className="h-8 w-10 rounded cursor-pointer border border-slate-300"
                  title="Custom Header Color"
                />
              </div>
            </div>

            {/* Principal Signature Image Upload */}
            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-slate-700">
                  Custom Principal Signature Image (Optional)
                </div>
                <div className="text-[11px] text-slate-500">
                  Upload transparent PNG signature or keep the built-in blue cursive signature.
                </div>
              </div>
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-[#1d4ed8]" />
                  Upload Signature
                  <input
                    type="file"
                    accept="image/*"
                    disabled={!canEdit}
                    onChange={handleSignatureUpload}
                    className="hidden"
                  />
                </label>
                {configDraft.principalSignatureDataUrl && canEdit && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfigDraft({ ...configDraft, principalSignatureDataUrl: '' })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-red-200 bg-red-50 text-red-700 text-xs font-bold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Use Default
                  </button>
                )}
              </div>
            </div>

            {/* Toggles */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={configDraft.showLanyardPreview}
                  disabled={!canEdit}
                  onChange={(e) =>
                    setConfigDraft({ ...configDraft, showLanyardPreview: e.target.checked })
                  }
                />
                Lanyard Pouch Frame
              </label>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={configDraft.showAdmissionNo}
                  disabled={!canEdit}
                  onChange={(e) =>
                    setConfigDraft({ ...configDraft, showAdmissionNo: e.target.checked })
                  }
                />
                Show Adm. No. Fallback
              </label>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={configDraft.showBloodGroup}
                  disabled={!canEdit}
                  onChange={(e) =>
                    setConfigDraft({ ...configDraft, showBloodGroup: e.target.checked })
                  }
                />
                Show Blood Group
              </label>
            </div>

            {canEdit && (
              <div className="pt-2 flex justify-end">
                <button
                  type="button"
                  onClick={handleSaveConfig}
                  disabled={savingConfig}
                  className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-4 h-4" />
                  {savingConfig ? 'Saving Template...' : 'Save Template Settings'}
                </button>
              </div>
            )}
          </div>

          {/* Live Sample Preview */}
          <div className="lg:col-span-5 bg-gradient-to-b from-sky-100/80 to-blue-100/60 border border-blue-200 rounded-2xl p-6 flex flex-col items-center">
            <div className="text-xs font-extrabold uppercase tracking-wider text-[#1e40af] mb-3">
              Live Template Preview
            </div>
            <IdCardVisual
              person={
                studentCards[0] || {
                  kind: 'student',
                  id: 'sample',
                  name: 'Rajan',
                  fatherName: 'Mr. Deepak Singhal',
                  motherName: 'Mrs. Mogana',
                  dobFormatted: '23-09-2015',
                  phone: '9339400600',
                  address: 'H.No.-74, Nehru Market',
                  classLabel: '1st',
                }
              }
              config={configDraft}
              showLanyard={configDraft.showLanyardPreview}
            />
          </div>
        </div>
      ) : (
        /* STUDENTS / TEACHERS DIRECTORY + LIVE LANYARD STUDIO */
        <div className="no-print grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: Directory + Multi-select */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    activeTab === 'teachers'
                      ? 'Search teacher by name, designation, subject, phone...'
                      : 'Search student by name, roll no, father name, phone...'
                  }
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-[#1d4ed8]"
                />
              </div>

              {activeTab === 'students' && (
                <select
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                  className="h-10 px-3 rounded-xl border border-slate-300 text-xs font-bold bg-white"
                >
                  <option value="ALL">All Classes ({studentCards.length})</option>
                  {orderedClassNames.map((cn) => (
                    <option key={cn} value={cn}>
                      {cn}
                    </option>
                  ))}
                </select>
              )}

              <select
                value={photoFilter}
                onChange={(e) => setPhotoFilter(e.target.value as 'all' | 'with' | 'missing')}
                className="h-10 px-3 rounded-xl border border-slate-300 text-xs font-bold bg-white"
              >
                <option value="all">All Photo Status</option>
                <option value="with">With Photo</option>
                <option value="missing">Missing Photo</option>
              </select>
            </div>

            {/* Batch Select Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs">
              <button
                type="button"
                onClick={handleToggleSelectAllVisible}
                className="inline-flex items-center gap-1.5 font-bold text-[#0f172a] hover:text-[#1d4ed8] cursor-pointer"
              >
                {visibleList.length > 0 &&
                visibleList.every((p) => selectedKeysSet.has(p.profileKey)) ? (
                  <CheckSquare className="w-4 h-4 text-[#1d4ed8]" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400" />
                )}
                Select All Visible ({visibleList.length})
              </button>

              <div className="flex items-center gap-3 text-slate-600 font-semibold">
                <span>
                  Selected for Print/PDF: <strong className="text-[#1d4ed8]">{selectedKeysSet.size}</strong>
                </span>
                {selectedKeysSet.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedKeysSet(new Set())}
                    className="text-red-600 font-bold hover:underline cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {/* Directory Rows */}
            <div className="max-h-[600px] overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {visibleList.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  No {activeTab === 'teachers' ? 'teachers' : 'students'} match the current filter.
                </div>
              ) : (
                visibleList.map((person) => {
                  const isPreviewing = activePerson?.profileKey === person.profileKey;
                  const isChecked = selectedKeysSet.has(person.profileKey);
                  return (
                    <div
                      key={person.profileKey}
                      onClick={() => setActivePersonKey(person.profileKey)}
                      className={`px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                        isPreviewing
                          ? 'bg-blue-50/80 border-l-4 border-l-[#1d4ed8]'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSelectPerson(person.profileKey);
                          }}
                          className="shrink-0 text-slate-500 hover:text-[#1d4ed8] cursor-pointer"
                          title="Select for Batch A4 Print/PDF"
                        >
                          {isChecked ? (
                            <CheckSquare className="w-4 h-4 text-[#1d4ed8]" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-300" />
                          )}
                        </button>

                        <div className="w-10 h-11 rounded-lg border border-slate-200 bg-slate-100 overflow-hidden shrink-0 flex items-center justify-center">
                          {person.photoDataUrl ? (
                            <img
                              src={person.photoDataUrl}
                              alt={person.name}
                              className="w-full h-full object-cover object-top"
                            />
                          ) : (
                            <ImageIcon className="w-4 h-4 text-slate-400" />
                          )}
                        </div>

                        <div className="min-w-0">
                          <div className="font-bold text-sm text-slate-900 truncate">
                            {person.name}
                          </div>
                          {person.kind === 'student' ? (
                            <div className="text-xs text-slate-500 truncate">
                              Class {person.classLabel}
                              {person.rollNo ? ` · Roll ${person.rollNo}` : ''} · S/o{' '}
                              {person.fatherName}
                            </div>
                          ) : (
                            <div className="text-xs text-slate-500 truncate">
                              {person.designation} · {person.subjectOrClass} · ID {person.staffCode}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-xs font-mono-num font-bold text-slate-700">
                          {person.phone || 'No Phone'}
                        </div>
                        <div
                          className={`text-[10px] font-bold ${
                            person.photoDataUrl ? 'text-emerald-700' : 'text-amber-600'
                          }`}
                        >
                          {person.photoDataUrl ? 'Photo Ready' : 'Upload Photo'}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Column: Live Lanyard Preview + Photo/Profile Editor */}
          <div className="lg:col-span-5 space-y-4">
            {activePerson ? (
              <>
                {/* Live Sky-Blue Showcase Card Preview matching attached reference */}
                <div className="bg-gradient-to-b from-[#bae6fd]/75 via-[#dbeafe]/75 to-[#eff6ff] border border-blue-200 rounded-2xl p-5 flex flex-col items-center">
                  <div className="w-full flex items-center justify-between gap-2 mb-3">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-[#1e40af]">
                      {activePerson.kind === 'teacher' ? 'Teacher ID Preview' : 'Student ID Preview'}
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 bg-white/90 border border-blue-200 px-2.5 py-1 rounded-lg cursor-pointer">
                      <input
                        type="checkbox"
                        checked={previewWithLanyard}
                        onChange={(e) => setPreviewWithLanyard(e.target.checked)}
                      />
                      Lanyard Pouch
                    </label>
                  </div>

                  <div className="py-1">
                    <IdCardVisual
                      cardRef={singlePreviewRef}
                      person={activePerson}
                      config={configDraft}
                      showLanyard={previewWithLanyard}
                    />
                  </div>

                  {/* Single Card Instant Actions */}
                  <div className="mt-4 w-full flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadSinglePng}
                      disabled={exporting}
                      className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer disabled:opacity-60"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-[#1d4ed8]" />
                      Download PNG
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadSinglePdf}
                      disabled={exporting}
                      className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Save Card PDF
                    </button>
                  </div>
                </div>

                {/* Quick Photo, DOB & Address Editor */}
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
                    <div>
                      <div className="text-sm font-extrabold text-slate-900">
                        Update Photo &amp; Card Details
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Changes save permanently for {activePerson.name}.
                      </div>
                    </div>

                    {canEdit && (
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-xs font-bold cursor-pointer shrink-0">
                        <Camera className="w-3.5 h-3.5" />
                        {profileDraft.photoDataUrl ? 'Change Photo' : 'Upload Photo'}
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handlePersonPhotoUpload}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {activePerson.kind === 'student' ? (
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          Date of Birth (D.O.B.)
                        </label>
                        <input
                          type="date"
                          value={profileDraft.dob}
                          disabled={!canEdit}
                          onChange={(e) =>
                            setProfileDraft({ ...profileDraft, dob: e.target.value })
                          }
                          className="w-full h-9 px-2.5 rounded-xl border border-slate-300 text-xs font-semibold"
                        />
                      </div>
                    ) : (
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1">
                          Staff / Employee ID
                        </label>
                        <input
                          type="text"
                          value={profileDraft.employeeCode}
                          disabled={!canEdit}
                          onChange={(e) =>
                            setProfileDraft({ ...profileDraft, employeeCode: e.target.value })
                          }
                          className="w-full h-9 px-2.5 rounded-xl border border-slate-300 text-xs font-semibold font-mono-num"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Contact No. Override (Optional)
                      </label>
                      <input
                        type="text"
                        value={profileDraft.customPhone}
                        disabled={!canEdit}
                        placeholder={activePerson.phone || 'Phone number'}
                        onChange={(e) =>
                          setProfileDraft({ ...profileDraft, customPhone: e.target.value })
                        }
                        className="w-full h-9 px-2.5 rounded-xl border border-slate-300 text-xs font-semibold font-mono-num"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Blood Group (Optional)
                      </label>
                      <input
                        type="text"
                        value={profileDraft.bloodGroup}
                        disabled={!canEdit}
                        placeholder="e.g. B+"
                        onChange={(e) =>
                          setProfileDraft({ ...profileDraft, bloodGroup: e.target.value })
                        }
                        className="w-full h-9 px-2.5 rounded-xl border border-slate-300 text-xs font-semibold"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        Card Address (Add.)
                      </label>
                      <input
                        type="text"
                        value={profileDraft.address}
                        disabled={!canEdit}
                        placeholder="H.No., Village/Market, District, State"
                        onChange={(e) =>
                          setProfileDraft({ ...profileDraft, address: e.target.value })
                        }
                        className="w-full h-9 px-2.5 rounded-xl border border-slate-300 text-xs font-semibold"
                      />
                    </div>
                  </div>

                  {canEdit && (
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={handleSavePersonProfile}
                        disabled={savingProfile}
                        className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                      >
                        <Save className="w-3.5 h-3.5" />
                        {savingProfile ? 'Saving...' : 'Save Details'}
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
                Select a student or teacher from the left list to preview and edit their ID card.
              </div>
            )}
          </div>
        </div>
      )}

      {/* BATCH PRINT / A4 PDF SHEETS (Visible in print mode and captured offscreen for Batch PDF) */}
      <div
        className="id-card-print-sheets fixed -left-[9999px] top-0 print:static print:block bg-white"
        aria-hidden="true"
      >
        {batchPages.map((pageCards, pageIdx) => (
          <div
            key={pageIdx}
            ref={(el) => {
              batchPageRefs.current[pageIdx] = el;
            }}
            className={`id-card-batch-page bg-white p-4 ${
              pageIdx > 0 ? 'id-card-page-break' : ''
            }`}
            style={{ width: '820px' }}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2 mb-3 text-[11px] font-bold text-slate-700">
              <span>
                {configDraft.schoolName} — {activeTab === 'teachers' ? 'Teacher' : 'Student'} ID Cards
              </span>
              <span className="tabular-nums">
                Page {pageIdx + 1} of {batchPages.length} · Cut along borders (54mm × 85.6mm)
              </span>
            </div>
            <div className="grid grid-cols-3 gap-3 justify-items-center">
              {pageCards.map((p) => (
                <IdCardVisual
                  key={`batch-${p.kind}-${p.id}`}
                  person={p}
                  config={configDraft}
                  showLanyard={false}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
