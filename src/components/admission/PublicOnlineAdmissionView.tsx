import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  FileText,
  GraduationCap,
  IdCard,
  Lock,
  Phone,
  Search,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { SCHOOL_EMBLEM_URL } from '../../types/school';
import {
  ADMISSION_DOCUMENT_OPTIONS,
  computeAdmissionFeeBreakdown,
  DEFAULT_ONLINE_ADMISSION_CONFIG,
  type OnlineAdmissionConfig,
  type OnlineAdmissionRecord,
  type OnlineAdmissionType,
  type PublicAdmissionFeeCatalog,
} from '../../types/onlineAdmission';
import {
  fetchPublicAdmissionConfigApi,
  submitOnlineAdmissionApi,
  trackOnlineAdmissionApi,
} from '../../services/erpApiClient';
import { WhatsAppActionLink } from '../WhatsAppActionLink';
import {
  AdmissionDocumentsModal,
  type AdmissionDocumentTab,
} from './AdmissionDocumentsModal';

interface PublicOnlineAdmissionViewProps {
  onBackHome: () => void;
}

function isSupportedImageFile(file: File): boolean {
  if (/^image\/(jpeg|jpg|png|webp|gif|bmp)$/i.test(file.type)) return true;
  // Many Android/iOS camera pickers leave file.type empty
  if (!file.type) {
    return /\.(jpe?g|png|webp|gif|bmp)$/i.test(file.name || '');
  }
  return false;
}

async function compressImageFile(
  file: File,
  maxDim = 480,
  quality = 0.78,
  targetMaxChars = 220_000
): Promise<string> {
  if (!isSupportedImageFile(file)) {
    throw new Error('Please upload a JPG, PNG, or WebP photo (HEIC/PDF is not supported here).');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('Selected photo is larger than 12 MB. Please choose a smaller image.');
  }
  const reader = new FileReader();
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Unable to read image file.'));
    reader.readAsDataURL(file);
  });
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Could not decode this image file. Please try another JPG/PNG photo.'));
    img.src = rawDataUrl;
  });

  const renderAt = (dim: number, q: number): string => {
    const scale = Math.min(1, dim / Math.max(img.width, img.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return rawDataUrl;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', q);
  };

  let curDim = maxDim;
  let curQ = quality;
  let out = renderAt(curDim, curQ);
  // Adaptively shrink so combined payload (up to 6 photos) stays well under Vercel's 4.5 MB limit
  for (let attempt = 0; attempt < 4 && out.length > targetMaxChars; attempt += 1) {
    curQ = Math.max(0.45, curQ - 0.12);
    curDim = Math.max(280, Math.round(curDim * 0.8));
    out = renderAt(curDim, curQ);
  }
  return out;
}

export const PublicOnlineAdmissionView: React.FC<PublicOnlineAdmissionViewProps> = ({
  onBackHome,
}) => {
  const [config, setConfig] = useState<OnlineAdmissionConfig>(DEFAULT_ONLINE_ADMISSION_CONFIG);
  const [feeCatalog, setFeeCatalog] = useState<PublicAdmissionFeeCatalog>({
    schoolAdmissionFee: 0,
    hostelAdmissionFee: 4850,
    hostelMonthlyFee: 3000,
    transportMonthlyFee: 0,
    feeNote: DEFAULT_ONLINE_ADMISSION_CONFIG.feeNote || '',
    classFees: [],
    externalItems: [],
  });
  const [nextAdmissionNoPreview, setNextAdmissionNoPreview] = useState<string>('');
  const [classes, setClasses] = useState<string[]>([
    'Nursery',
    'LKG',
    'UKG',
    'Class 1',
    'Class 2',
    'Class 3',
    'Class 4',
    'Class 5',
    'Class 6',
    'Class 7',
    'Class 8',
    'Class 9',
    'Class 10',
  ]);
  const [loadingCfg, setLoadingCfg] = useState(true);
  const [mode, setMode] = useState<'form' | 'track'>('form');

  // Form state
  const [classApplying, setClassApplying] = useState('Nursery');
  const [admissionType, setAdmissionType] = useState<OnlineAdmissionType>('School Only');
  const [previousSchool, setPreviousSchool] = useState('');
  const [previousClass, setPreviousClass] = useState('');
  const [previousPercentage, setPreviousPercentage] = useState('');
  const [previousResultStatus, setPreviousResultStatus] = useState('');
  const [tcNo, setTcNo] = useState('');
  const [penNo, setPenNo] = useState('');
  const [birthCertNo, setBirthCertNo] = useState('');

  const [studentName, setStudentName] = useState('');
  const [dob, setDob] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other'>('Male');
  const [bloodGroup, setBloodGroup] = useState('');
  const [category, setCategory] = useState('General');
  const [caste, setCaste] = useState('');
  const [religion, setReligion] = useState('');
  const [motherTongue, setMotherTongue] = useState('');
  const [aadhaarNo, setAadhaarNo] = useState('');
  const [nationality, setNationality] = useState('Indian');
  const [identificationMark, setIdentificationMark] = useState('');
  const [medicalConditions, setMedicalConditions] = useState('');

  const [fatherName, setFatherName] = useState('');
  const [fatherOccupation, setFatherOccupation] = useState('');
  const [fatherEducation, setFatherEducation] = useState('');
  const [fatherAadhaar, setFatherAadhaar] = useState('');
  const [motherName, setMotherName] = useState('');
  const [motherOccupation, setMotherOccupation] = useState('');
  const [motherEducation, setMotherEducation] = useState('');
  const [motherAadhaar, setMotherAadhaar] = useState('');
  const [annualFamilyIncome, setAnnualFamilyIncome] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianRelation, setGuardianRelation] = useState('');
  const [siblingInfo, setSiblingInfo] = useState('');

  const [phone, setPhone] = useState('');
  const [altPhone, setAltPhone] = useState('');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [email, setEmail] = useState('');

  const [transportRequired, setTransportRequired] = useState(false);
  const [transportPickupPoint, setTransportPickupPoint] = useState('');
  const [documentsChecklist, setDocumentsChecklist] = useState<string[]>([]);

  const [permanentAddress, setPermanentAddress] = useState('');
  const [villageCity, setVillageCity] = useState('');
  const [postOffice, setPostOffice] = useState('');
  const [district, setDistrict] = useState('Palamu');
  const [stateName, setStateName] = useState('Jharkhand');
  const [pinCode, setPinCode] = useState('');
  const [currentAddress, setCurrentAddress] = useState('');
  const [sameAsPermanent, setSameAsPermanent] = useState(true);

  const [studentPhoto, setStudentPhoto] = useState('');
  const [fatherPhoto, setFatherPhoto] = useState('');
  const [motherPhoto, setMotherPhoto] = useState('');
  const [studentAadhaarCard, setStudentAadhaarCard] = useState('');
  const [fatherAadhaarCard, setFatherAadhaarCard] = useState('');
  const [motherAadhaarCard, setMotherAadhaarCard] = useState('');
  const [declaration, setDeclaration] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitWarning, setSubmitWarning] = useState<string | null>(null);
  const [cfgError, setCfgError] = useState<string | null>(null);
  const [submittedApp, setSubmittedApp] = useState<OnlineAdmissionRecord | null>(null);
  const [copiedReg, setCopiedReg] = useState(false);

  // Track state
  const [trackRegNo, setTrackRegNo] = useState('');
  const [trackPhone, setTrackPhone] = useState('');
  const [tracking, setTracking] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackedApp, setTrackedApp] = useState<OnlineAdmissionRecord | null>(null);

  // Print / Download modal
  const [docModal, setDocModal] = useState<{
    app: OnlineAdmissionRecord | null;
    tab: AdmissionDocumentTab;
  } | null>(null);

  const loadPublicConfig = () => {
    setLoadingCfg(true);
    setCfgError(null);
    return fetchPublicAdmissionConfigApi()
      .then((res) => {
        setConfig(res.config);
        if (res.feeCatalog) setFeeCatalog(res.feeCatalog);
        if (res.nextAdmissionNoPreview) setNextAdmissionNoPreview(res.nextAdmissionNoPreview);
        if (Array.isArray(res.classes) && res.classes.length > 0) {
          setClasses(res.classes);
          setClassApplying((prev) => (res.classes.includes(prev) ? prev : res.classes[0]));
        }
      })
      .catch((err) => {
        setCfgError(
          err instanceof Error
            ? err.message
            : 'Unable to load latest admission configuration from server.'
        );
      })
      .finally(() => {
        setLoadingCfg(false);
      });
  };

  useEffect(() => {
    void loadPublicConfig();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const liveFeeBreakdown = computeAdmissionFeeBreakdown(
    feeCatalog,
    classApplying,
    admissionType,
    transportRequired
  );

  const toggleDocOption = (doc: string) => {
    setDocumentsChecklist((prev) =>
      prev.includes(doc) ? prev.filter((item) => item !== doc) : [...prev, doc]
    );
  };

  const handlePhotoUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    setter: (val: string) => void,
    options?: { maxDim?: number; quality?: number; targetMaxChars?: number; autoCheckDoc?: string }
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    try {
      const compressed = await compressImageFile(
        file,
        options?.maxDim ?? 420,
        options?.quality ?? 0.76,
        options?.targetMaxChars ?? 160_000
      );
      setter(compressed);
      if (options?.autoCheckDoc) {
        const docName = options.autoCheckDoc;
        setDocumentsChecklist((prev) => (prev.includes(docName) ? prev : [...prev, docName]));
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to upload photo.');
    } finally {
      e.target.value = '';
    }
  };

  const validateAdmissionForm = (): { message: string; fieldId?: string } | null => {
    if (!classApplying.trim()) {
      return { message: 'Please select the class you are applying for.', fieldId: 'oa-class' };
    }
    if (!studentName.trim() || studentName.trim().length < 2) {
      return { message: 'Please enter the Student Full Name (at least 2 letters).', fieldId: 'oa-student-name' };
    }
    if (!dob || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
      return { message: 'Please select a valid Date of Birth.', fieldId: 'oa-dob' };
    }
    if (!fatherName.trim() || fatherName.trim().length < 2) {
      return { message: "Please enter Father's Name.", fieldId: 'oa-father-name' };
    }
    if (!motherName.trim() || motherName.trim().length < 2) {
      return { message: "Please enter Mother's Name.", fieldId: 'oa-mother-name' };
    }
    const phoneDigits = phone.replace(/\D/g, '');
    if (
      !phone.trim() ||
      /[A-Za-z]/.test(phone) ||
      phoneDigits.length < 10 ||
      /^(\d)\1{9}$/.test(phoneDigits.slice(-10))
    ) {
      return {
        message: 'Please enter a valid 10-digit Primary Mobile Number (e.g. 9876543210).',
        fieldId: 'oa-phone',
      };
    }
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return { message: 'Please enter a valid Email address or leave it blank.', fieldId: 'oa-email' };
    }
    if (!permanentAddress.trim() || permanentAddress.trim().length < 4) {
      return {
        message: 'Please enter the Permanent Address (House / Street / Village / Ward).',
        fieldId: 'oa-address',
      };
    }
    if (!declaration) {
      return {
        message: 'Please tick the Declaration checkbox below before submitting the form.',
        fieldId: 'oa-declaration',
      };
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitWarning(null);
    const validationErr = validateAdmissionForm();
    if (validationErr) {
      setFormError(validationErr.message);
      if (validationErr.fieldId) {
        const el = document.getElementById(validationErr.fieldId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          if (typeof (el as HTMLInputElement).focus === 'function') {
            window.setTimeout(() => (el as HTMLInputElement).focus(), 250);
          }
        }
      }
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitOnlineAdmissionApi({
        classApplying,
        admissionType,
        session: config.sessionLabel,
        previousSchool,
        previousClass,
        previousPercentage,
        previousResultStatus,
        tcNo,
        penNo,
        birthCertNo,
        studentName: studentName.trim(),
        dob,
        gender,
        bloodGroup,
        category,
        caste,
        religion,
        motherTongue,
        aadhaarNo,
        nationality,
        identificationMark,
        medicalConditions,
        fatherName: fatherName.trim(),
        fatherOccupation,
        fatherEducation,
        fatherAadhaar,
        motherName: motherName.trim(),
        motherOccupation,
        motherEducation,
        motherAadhaar,
        annualFamilyIncome,
        guardianName,
        guardianRelation,
        siblingInfo,
        phone: phone.trim(),
        altPhone: altPhone.trim(),
        emergencyContactName,
        emergencyContactPhone: emergencyContactPhone.trim(),
        email: email.trim(),
        transportRequired,
        transportPickupPoint,
        documentsChecklist,
        permanentAddress: permanentAddress.trim(),
        villageCity,
        postOffice,
        district,
        state: stateName,
        pinCode,
        currentAddress: sameAsPermanent ? '' : currentAddress,
        studentPhotoDataUrl: studentPhoto,
        fatherPhotoDataUrl: fatherPhoto,
        motherPhotoDataUrl: motherPhoto,
        studentAadhaarCardDataUrl: studentAadhaarCard,
        fatherAadhaarCardDataUrl: fatherAadhaarCard,
        motherAadhaarCardDataUrl: motherAadhaarCard,
        declarationAccepted: declaration,
      });
      setSubmittedApp(res.application);
      setConfig(res.config);
      if (res.warning) setSubmitWarning(res.warning);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to submit admission form.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackError(null);
    setTrackedApp(null);
    setTracking(true);
    try {
      const res = await trackOnlineAdmissionApi(trackRegNo, trackPhone);
      setConfig(res.config);
      setTrackedApp(res.application);
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : 'Unable to find admission application.');
    } finally {
      setTracking(false);
    }
  };

  const resetForm = () => {
    setSubmittedApp(null);
    setStudentName('');
    setDob('');
    setFatherName('');
    setMotherName('');
    setPhone('');
    setAltPhone('');
    setEmail('');
    setPermanentAddress('');
    setPreviousSchool('');
    setPreviousClass('');
    setPreviousPercentage('');
    setPreviousResultStatus('');
    setTcNo('');
    setPenNo('');
    setBirthCertNo('');
    setCaste('');
    setMotherTongue('');
    setIdentificationMark('');
    setMedicalConditions('');
    setFatherEducation('');
    setFatherAadhaar('');
    setMotherEducation('');
    setMotherAadhaar('');
    setAnnualFamilyIncome('');
    setSiblingInfo('');
    setEmergencyContactName('');
    setEmergencyContactPhone('');
    setTransportRequired(false);
    setTransportPickupPoint('');
    setDocumentsChecklist([]);
    setStudentPhoto('');
    setFatherPhoto('');
    setMotherPhoto('');
    setStudentAadhaarCard('');
    setFatherAadhaarCard('');
    setMotherAadhaarCard('');
    setDeclaration(false);
    setFormError(null);
    fetchPublicAdmissionConfigApi()
      .then((res) => {
        if (res.nextAdmissionNoPreview) setNextAdmissionNoPreview(res.nextAdmissionNoPreview);
        if (res.feeCatalog) setFeeCatalog(res.feeCatalog);
      })
      .catch(() => {});
  };

  const copyRegNo = async (reg: string) => {
    try {
      await navigator.clipboard.writeText(reg);
      setCopiedReg(true);
      setTimeout(() => setCopiedReg(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="min-h-screen sibaq-page-canvas text-[#0f1b33] pb-[calc(4rem+env(safe-area-inset-bottom,0px))]">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-stone-200/80 pt-safe">
        <div className="max-w-5xl mx-auto px-3.5 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <img
              src={SCHOOL_EMBLEM_URL}
              alt="School Emblem"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full object-contain border-2 border-[#e5a91f] bg-white shrink-0"
            />
            <div className="min-w-0">
              <div className="font-display text-sm sm:text-base font-black text-[#0b245b] truncate">
                {config.schoolTitle}
              </div>
              <div className="text-[10.5px] sm:text-[11px] font-semibold text-slate-500 truncate">
                Online Admission · Session {config.sessionLabel}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 min-h-[38px] rounded-full border border-slate-300 bg-white px-3 sm:px-3.5 py-1.5 text-xs font-bold text-[#0b245b] hover:bg-slate-50 cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Home
          </button>
        </div>
      </header>

      <div className="max-w-5xl mx-auto px-3.5 sm:px-6 pt-4 sm:pt-6 space-y-4 sm:space-y-5">
        {/* Hero Status Banner */}
        <div className="rounded-2xl sm:rounded-3xl sibaq-hero-pattern text-white p-4 sm:p-7 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold ${
                  config.isOpen
                    ? 'bg-emerald-500 text-white'
                    : 'bg-rose-600 text-white'
                }`}
              >
                {config.isOpen ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    ADMISSIONS OPEN ({config.sessionLabel})
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5" />
                    ADMISSIONS CLOSED
                  </>
                )}
              </span>
            </div>
            <h1 className="font-display text-xl sm:text-3xl font-black leading-tight">
              Online Student Admission
            </h1>
            <p className="text-xs sm:text-sm text-white/90 max-w-2xl">
              {config.isOpen ? config.noticeBanner : config.closedMessage}
            </p>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
            <button
              type="button"
              onClick={() => setMode('form')}
              className={`inline-flex items-center justify-center min-h-[42px] px-3 sm:px-4 py-2 rounded-full text-xs font-extrabold cursor-pointer transition-colors whitespace-nowrap ${
                mode === 'form'
                  ? 'bg-[#e5a91f] text-[#0b245b]'
                  : 'bg-white/15 text-white hover:bg-white/25'
              }`}
            >
              <GraduationCap className="w-3.5 h-3.5 shrink-0 mr-1.5" />
              Admission Form
            </button>
            <button
              type="button"
              onClick={() => setMode('track')}
              className={`inline-flex items-center justify-center min-h-[42px] px-3 sm:px-4 py-2 rounded-full text-xs font-extrabold cursor-pointer transition-colors whitespace-nowrap ${
                mode === 'track'
                  ? 'bg-[#e5a91f] text-[#0b245b]'
                  : 'bg-white/15 text-white hover:bg-white/25'
              }`}
            >
              <Search className="w-3.5 h-3.5 inline mr-1.5" />
              Track / Print Form
            </button>
          </div>
        </div>

        {loadingCfg ? (
          <div className="rounded-2xl bg-white border border-slate-200 p-10 text-center text-sm text-slate-500">
            Loading online admission form...
          </div>
        ) : mode === 'track' ? (
          /* Track / Re-Print Form & Parent ID Card */
          <div className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-7 shadow-sm space-y-5">
            <div>
              <h2 className="text-lg font-extrabold text-[#0b245b]">
                Track Admission Status &amp; Re-Print Documents
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Apna Registration No. aur mobile number dalein taaki aap apna bhara hua Admission
                Form aur Parent&apos;s Identity Card print ya download kar sakein.
              </p>
            </div>

            <form onSubmit={handleTrack} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Admission / Reg. No. *
                </label>
                <input
                  type="text"
                  required
                  value={trackRegNo}
                  onChange={(e) => setTrackRegNo(e.target.value.toUpperCase())}
                  placeholder="e.g. 15/2026"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Registered Mobile Number *
                </label>
                <input
                  type="text"
                  required
                  value={trackPhone}
                  onChange={(e) => setTrackPhone(e.target.value)}
                  placeholder="10-digit mobile number"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm font-mono-num"
                />
              </div>
              <button
                type="submit"
                disabled={tracking}
                className="h-[42px] rounded-xl bg-[#0b245b] text-white text-sm font-extrabold hover:bg-[#081b45] disabled:opacity-50 cursor-pointer"
              >
                {tracking ? 'Searching...' : 'Find My Form'}
              </button>
            </form>

            {trackError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-800 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {trackError}
              </div>
            )}

            {trackedApp && (
              <div className="rounded-2xl border-2 border-[#0b245b]/15 bg-slate-50 p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-bold text-slate-500">
                      Registration No:{' '}
                      <span className="font-mono-num font-black text-[#0b245b]">
                        {trackedApp.regNo}
                      </span>
                    </div>
                    <h3 className="text-xl font-black text-[#0b245b]">{trackedApp.studentName}</h3>
                    <div className="text-xs text-slate-600 mt-0.5">
                      Class: <strong>{trackedApp.classApplying}</strong> • Father:{' '}
                      <strong>{trackedApp.fatherName}</strong> • Type:{' '}
                      <strong>{trackedApp.admissionType}</strong>
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold border ${
                      trackedApp.status === 'Approved'
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                        : trackedApp.status === 'Rejected'
                          ? 'bg-rose-100 text-rose-800 border-rose-300'
                          : 'bg-amber-100 text-amber-900 border-amber-300'
                    }`}
                  >
                    {trackedApp.status === 'Approved' ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : trackedApp.status === 'Rejected' ? (
                      <XCircle className="w-3.5 h-3.5" />
                    ) : (
                      <Clock className="w-3.5 h-3.5" />
                    )}
                    {trackedApp.status === 'Approved'
                      ? 'Approved & Admitted'
                      : trackedApp.status}
                  </span>
                </div>

                {trackedApp.adminRemarks && (
                  <div className="rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs text-slate-700">
                    <strong>Office Remarks:</strong> {trackedApp.adminRemarks}
                  </div>
                )}

                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => setDocModal({ app: trackedApp, tab: 'form' })}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b245b] text-white px-4 py-2.5 text-xs font-extrabold hover:bg-[#081b45] cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-[#e5a91f]" />
                    Print / Download Filled Form
                  </button>
                  <button
                    type="button"
                    onClick={() => setDocModal({ app: trackedApp, tab: 'parent-id' })}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 text-white px-4 py-2.5 text-xs font-extrabold hover:bg-emerald-700 cursor-pointer"
                  >
                    <IdCard className="w-4 h-4" />
                    Print / Download Parent&apos;s ID Card
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : submittedApp ? (
          /* Success Confirmation Card with Instant Print & Download */
          <div className="rounded-3xl bg-white border-2 border-emerald-200 p-6 sm:p-8 shadow-sm text-center space-y-5">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
              <ClipboardCheck className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-2xl sm:text-3xl font-black text-[#0b245b]">
                Admission Form Submitted Successfully!
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 max-w-xl mx-auto">
                Student <strong>{submittedApp.studentName}</strong> ({submittedApp.classApplying}) ka
                online admission form save ho gaya hai. Niche se apna <strong>Filled Form</strong>{' '}
                aur <strong>Parent&apos;s Identity Card</strong> print ya download kar lein.
              </p>
              {submitWarning && (
                <div className="max-w-xl mx-auto mt-3 rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-xs font-semibold text-amber-900">
                  {submitWarning}
                </div>
              )}
            </div>

            <div className="inline-flex items-center gap-3 rounded-2xl bg-slate-50 border border-slate-200 px-5 py-3">
              <div className="text-left">
                <div className="text-[10px] font-bold text-slate-500 uppercase">
                  Admission / Reg. No. (Save this!)
                </div>
                <div className="font-mono-num text-xl font-black text-[#0b245b]">
                  {submittedApp.regNo}
                </div>
                {submittedApp.admissionYear && submittedApp.admissionSerialNo && (
                  <div className="text-[10px] font-semibold text-slate-500">
                    Year {submittedApp.admissionYear} • Serial #{submittedApp.admissionSerialNo}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => void copyRegNo(submittedApp.regNo)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                {copiedReg ? 'Copied!' : 'Copy'}
              </button>
            </div>

            {submittedApp.feeSnapshot && (
              <div className="max-w-lg mx-auto rounded-2xl border-2 border-[#0b245b]/20 bg-white overflow-hidden shadow-sm text-left text-xs">
                <div className="bg-gradient-to-r from-[#0b245b] to-[#173982] text-white px-4 py-3 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#fff1b8]">
                      Fee Payable at Admission
                    </div>
                    <div className="text-xs font-extrabold">
                      {submittedApp.feeSnapshot.className} • {submittedApp.feeSnapshot.admissionType}
                    </div>
                  </div>
                  <div className="font-mono-num text-xl font-black text-[#e5a91f]">
                    ₹{submittedApp.feeSnapshot.totalPayableAtAdmission.toLocaleString('en-IN')}
                  </div>
                </div>
                <div className="p-3.5 space-y-1.5 text-[11px] bg-slate-50/60">
                  {submittedApp.feeSnapshot.mandatoryItems.map((item, idx) => (
                    <div key={`${item.label}-${idx}`} className="flex items-center justify-between gap-2">
                      <span className="text-slate-800 font-medium">
                        {item.label}{' '}
                        <span className="text-[10px] text-slate-500">({item.frequency})</span>
                      </span>
                      <span className="font-mono-num font-bold text-slate-900 shrink-0">
                        {item.amount > 0 ? `₹${item.amount.toLocaleString('en-IN')}` : 'At Office'}
                      </span>
                    </div>
                  ))}
                  <div className="pt-1.5 mt-1 border-t border-slate-200 flex justify-between text-[10px] text-slate-600">
                    <span>Next Monthly Fee (approx.)</span>
                    <span className="font-mono-num font-bold text-[#0b245b]">
                      ₹{submittedApp.feeSnapshot.recurringMonthlyTotal.toLocaleString('en-IN')}/mo
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setDocModal({ app: submittedApp, tab: 'form' })}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0b245b] text-white px-5 py-3 text-sm font-extrabold hover:bg-[#081b45] cursor-pointer shadow-xs"
              >
                <FileText className="w-4 h-4 text-[#e5a91f]" />
                Print / Download Admission Form
              </button>
              <button
                type="button"
                onClick={() => setDocModal({ app: submittedApp, tab: 'parent-id' })}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 text-white px-5 py-3 text-sm font-extrabold hover:bg-emerald-700 cursor-pointer shadow-xs"
              >
                <IdCard className="w-4 h-4" />
                Print / Download Parent&apos;s ID Card
              </button>
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-center gap-4 text-xs">
              <button
                type="button"
                onClick={resetForm}
                className="font-bold text-[#0b245b] underline cursor-pointer"
              >
                Submit Another Admission Form
              </button>
              <WhatsAppActionLink variant="footer" />
            </div>
          </div>
        ) : !config.isOpen ? (
          /* Admissions CLOSED Notice */
          <div className="rounded-3xl bg-white border-2 border-rose-200 p-8 sm:p-10 text-center shadow-sm space-y-4">
            <div className="w-16 h-16 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center mx-auto">
              <Lock className="w-8 h-8" />
            </div>
            <h2 className="font-display text-2xl font-black text-rose-800">
              Online Admissions Are Currently Closed
            </h2>
            <p className="text-sm text-slate-600 max-w-lg mx-auto">{config.closedMessage}</p>
            <div className="flex flex-wrap items-center justify-center gap-3 text-xs font-bold text-[#0b245b] pt-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-4 py-2">
                <Phone className="w-3.5 h-3.5" />
                {config.contactNumbers}
              </span>
              <WhatsAppActionLink variant="hero" />
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setMode('track')}
                className="text-xs font-bold text-[#0b245b] underline cursor-pointer"
              >
                Already submitted a form? Track / Re-print here
              </button>
            </div>
          </div>
        ) : (
          /* Complete Public Online Admission Form */
          <form
            noValidate
            onSubmit={handleSubmit}
            className="rounded-3xl bg-white border border-slate-200 shadow-sm p-5 sm:p-8 space-y-6 text-xs"
          >
            {cfgError && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs font-semibold text-amber-900 flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{cfgError}</span>
                </span>
                <button
                  type="button"
                  onClick={() => void loadPublicConfig()}
                  className="px-2.5 py-1 rounded-lg bg-amber-200/70 hover:bg-amber-200 font-bold text-amber-950 cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}
            {formError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-bold text-rose-800 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* Section 1: Academic Info */}
            <section className="space-y-3">
              <h2 className="text-sm font-black text-[#0b245b] border-b border-slate-200 pb-2">
                1. Admission &amp; Academic Details
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Class Applying For *
                  </label>
                  <select
                    id="oa-class"
                    value={classApplying}
                    onChange={(e) => setClassApplying(e.target.value)}
                    required
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5 bg-white font-semibold"
                  >
                    {classes.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Admission Type (School / Hostel) *</label>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-300 bg-slate-50 p-1">
                    {(
                      [
                        { value: 'School Only', label: 'School Only', sub: 'Day Scholar' },
                        { value: 'Hostel + School', label: 'Hostel + School', sub: 'Residential' },
                      ] as const
                    ).map((opt) => {
                      const active = admissionType === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setAdmissionType(opt.value)}
                          className={`rounded-lg px-2 py-1.5 text-center transition-colors cursor-pointer ${
                            active
                              ? opt.value === 'Hostel + School'
                                ? 'bg-amber-500 text-[#0b245b] shadow-2xs'
                                : 'bg-[#0b245b] text-white shadow-2xs'
                              : 'text-slate-700 hover:bg-white'
                          }`}
                        >
                          <div className="text-[11px] font-extrabold leading-tight">{opt.label}</div>
                          <div
                            className={`text-[9.5px] font-semibold ${
                              active
                                ? opt.value === 'Hostel + School'
                                  ? 'text-[#0b245b]/80'
                                  : 'text-white/80'
                                : 'text-slate-500'
                            }`}
                          >
                            {opt.sub}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Academic Session</label>
                  <input
                    type="text"
                    readOnly
                    value={config.sessionLabel}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 font-mono-num font-bold text-slate-700"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Previous School Name</label>
                  <input
                    type="text"
                    value={previousSchool}
                    onChange={(e) => setPreviousSchool(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Previous Class</label>
                  <input
                    type="text"
                    value={previousClass}
                    onChange={(e) => setPreviousClass(e.target.value)}
                    placeholder="e.g. UKG / Class 4"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Previous Marks / Grade (%)
                  </label>
                  <input
                    type="text"
                    value={previousPercentage}
                    onChange={(e) => setPreviousPercentage(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Previous Result Status
                  </label>
                  <select
                    value={previousResultStatus}
                    onChange={(e) => setPreviousResultStatus(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                  >
                    <option value="">Select (Optional)</option>
                    <option value="Passed">Passed</option>
                    <option value="Promoted">Promoted</option>
                    <option value="Appearing">Appearing</option>
                    <option value="Fresh Admission">Fresh Admission</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Transfer Certificate (TC) No.
                  </label>
                  <input
                    type="text"
                    value={tcNo}
                    onChange={(e) => setTcNo(e.target.value)}
                    placeholder="If applicable"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    PEN / APAAR ID (Optional)
                  </label>
                  <input
                    type="text"
                    value={penNo}
                    onChange={(e) => setPenNo(e.target.value)}
                    placeholder="Govt Student ID"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
                  />
                </div>
              </div>

              {/* Next Admission Number Format Info */}
              {nextAdmissionNoPreview && (
                <div className="rounded-xl bg-[#eef1f6] border border-[#0b245b]/15 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-700">
                    Admission Number Format: <strong className="text-[#0b245b]">Serial/Year</strong>{' '}
                    (e.g. 15/2026 means 15th admission of year 2026)
                  </span>
                  <span className="font-mono-num font-black text-[#0b245b] bg-white border border-[#0b245b]/20 rounded-lg px-2.5 py-1">
                    Next Expected: {nextAdmissionNoPreview}
                  </span>
                </div>
              )}
            </section>

            {/* LIVE FEE DETAILS & BREAKDOWN (Shows exact fee to pay at admission time) */}
            <section className="rounded-2xl border-2 border-[#0b245b]/20 bg-white overflow-hidden shadow-sm">
              <div className="bg-gradient-to-r from-[#081b45] via-[#0b245b] to-[#173982] text-white px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#e5a91f]">
                <div>
                  <div className="text-[10px] font-black uppercase tracking-widest text-[#fff1b8]">
                    Transparent Fee Structure
                  </div>
                  <h2 className="text-sm sm:text-base font-black text-white">
                    Applicable Fee Details — {classApplying} ({admissionType})
                  </h2>
                  <p className="text-[11px] text-white/80">
                    Admission ke waqt kitna fee dena hai aur kya-kya lagega — niche live breakup dekhein.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 rounded-xl bg-white/15 hover:bg-white/20 border border-white/25 px-3.5 py-2 text-xs font-bold text-white cursor-pointer transition-colors">
                  <input
                    type="checkbox"
                    checked={transportRequired}
                    onChange={(e) => setTransportRequired(e.target.checked)}
                    className="rounded border-white/50 accent-[#e5a91f]"
                  />
                  Transport / Bus Needed
                </label>
              </div>

              <div className="p-4 sm:p-5 space-y-4 svn-security-paper-card">
                {transportRequired && (
                  <div className="rounded-xl bg-emerald-50/80 border border-emerald-200 p-3">
                    <label className="block text-xs font-bold text-emerald-950 mb-1">
                      Bus Pickup Point / Stop Name
                    </label>
                    <input
                      type="text"
                      value={transportPickupPoint}
                      onChange={(e) => setTransportPickupPoint(e.target.value)}
                      placeholder="e.g. Chainpur Chowk / Village Name"
                      className="w-full sm:max-w-md rounded-xl border border-emerald-300 bg-white px-3 py-2 text-xs"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                  <div className="lg:col-span-7 rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-2xs flex flex-col">
                    <div className="bg-slate-50 border-b border-slate-200 px-3.5 py-2 flex items-center justify-between text-[11px] font-black text-[#0b245b] uppercase tracking-wide">
                      <span>Admission &amp; Monthly Fee Breakup</span>
                      <span className="text-[10px] text-slate-500 font-bold">
                        {liveFeeBreakdown.mandatoryItems.length} Heads
                      </span>
                    </div>
                    <table className="w-full text-xs border-collapse flex-1">
                      <tbody className="divide-y divide-slate-100">
                        {liveFeeBreakdown.mandatoryItems.map((item, idx) => (
                          <tr key={`${item.label}-${idx}`} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-3.5">
                              <div className="font-bold text-slate-900">{item.label}</div>
                              {item.note && (
                                <div className="text-[10px] text-slate-500 mt-0.5">{item.note}</div>
                              )}
                            </td>
                            <td className="py-2.5 px-2 whitespace-nowrap">
                              <span
                                className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold border ${
                                  item.frequency === 'Monthly'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : item.frequency === 'Annual'
                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                      : 'bg-[#0b245b]/5 text-[#0b245b] border-[#0b245b]/20'
                                }`}
                              >
                                {item.frequency}
                              </span>
                            </td>
                            <td className="py-2.5 px-3.5 text-right font-mono-num font-black text-[#0b245b] whitespace-nowrap">
                              {item.amount > 0 ? `₹${item.amount.toLocaleString('en-IN')}` : 'At Office'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="lg:col-span-5 flex flex-col justify-between gap-3">
                    <div className="rounded-2xl bg-gradient-to-br from-[#071940] via-[#0b245b] to-[#133883] text-white p-5 space-y-3 border border-[#e5a91f]/40 shadow-md">
                      <div>
                        <div className="text-[10px] font-black text-[#fff1b8] uppercase tracking-widest">
                          Total Payable at Admission
                        </div>
                        <div className="font-display text-3xl sm:text-4xl font-black text-[#e5a91f] font-mono-num leading-tight mt-1">
                          ₹{liveFeeBreakdown.totalPayableAtAdmission.toLocaleString('en-IN')}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/15">
                        <div className="rounded-xl bg-white/10 px-3 py-2">
                          <div className="text-[9.5px] font-bold text-white/70 uppercase">
                            One-Time / Annual
                          </div>
                          <div className="font-mono-num text-sm font-black text-white mt-0.5">
                            ₹
                            {liveFeeBreakdown.mandatoryItems
                              .filter((i) => i.frequency === 'One-Time' || i.frequency === 'Annual')
                              .reduce((s, i) => s + i.amount, 0)
                              .toLocaleString('en-IN')}
                          </div>
                        </div>
                        <div className="rounded-xl bg-white/10 px-3 py-2">
                          <div className="text-[9.5px] font-bold text-white/70 uppercase">
                            Next Monthly Fee
                          </div>
                          <div className="font-mono-num text-sm font-black text-emerald-300 mt-0.5">
                            ₹{liveFeeBreakdown.recurringMonthlyTotal.toLocaleString('en-IN')}/mo
                          </div>
                        </div>
                      </div>

                      <div className="text-[10px] text-white/75">
                        Final payable amount office me verification ke baad receipt ke sath confirm
                        hoga.
                      </div>
                    </div>

                    {liveFeeBreakdown.optionalItems.length > 0 && (
                      <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
                        <div className="flex items-center justify-between text-[11px] font-black text-[#0b245b]">
                          <span>Optional / External Items</span>
                          <span className="text-[10px] font-semibold text-slate-500">
                            As per need
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] text-slate-700">
                          {liveFeeBreakdown.optionalItems.map((opt) => (
                            <div
                              key={opt.label}
                              className="flex justify-between gap-2 border-b border-dashed border-slate-200 pb-0.5"
                            >
                              <span className="truncate">{opt.label}</span>
                              <span className="font-mono-num font-bold text-slate-900 shrink-0">
                                ₹{opt.amount.toLocaleString('en-IN')}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {liveFeeBreakdown.feeNote && (
                  <p className="text-[11px] text-slate-600 italic bg-slate-50 rounded-xl px-3.5 py-2 border border-slate-200/80">
                    Note: {liveFeeBreakdown.feeNote}
                  </p>
                )}
              </div>
            </section>

            {/* Section 2: Student Details */}
            <section className="space-y-3">
              <h2 className="text-sm font-black text-[#0b245b] border-b border-slate-200 pb-2">
                2. Student Details
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">
                    Student Full Name *
                  </label>
                  <input
                    id="oa-student-name"
                    type="text"
                    required
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="As per Birth Certificate / Aadhaar"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5 font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Date of Birth *</label>
                  <input
                    id="oa-dob"
                    type="date"
                    required
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Gender *</label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as 'Male' | 'Female' | 'Other')}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Blood Group</label>
                  <select
                    value={bloodGroup}
                    onChange={(e) => setBloodGroup(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                  >
                    <option value="">Select (Optional)</option>
                    {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 bg-white"
                  >
                    <option value="General">General</option>
                    <option value="OBC">OBC</option>
                    <option value="SC">SC</option>
                    <option value="ST">ST</option>
                    <option value="EWS">EWS</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Religion</label>
                  <input
                    type="text"
                    value={religion}
                    onChange={(e) => setReligion(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Student Aadhaar Number
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={12}
                    value={aadhaarNo}
                    onChange={(e) => setAadhaarNo(e.target.value.replace(/\D/g, '').slice(0, 12))}
                    placeholder="12-digit (Optional)"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Nationality</label>
                  <input
                    type="text"
                    value={nationality}
                    onChange={(e) => setNationality(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Sub-Caste / Community</label>
                  <input
                    type="text"
                    value={caste}
                    onChange={(e) => setCaste(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Mother Tongue</label>
                  <input
                    type="text"
                    value={motherTongue}
                    onChange={(e) => setMotherTongue(e.target.value)}
                    placeholder="e.g. Hindi / Urdu"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Birth Certificate No.
                  </label>
                  <input
                    type="text"
                    value={birthCertNo}
                    onChange={(e) => setBirthCertNo(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Identification Mark</label>
                  <input
                    type="text"
                    value={identificationMark}
                    onChange={(e) => setIdentificationMark(e.target.value)}
                    placeholder="e.g. Mole on cheek"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-bold text-slate-700 mb-1">
                    Medical Condition / Allergies (If any)
                  </label>
                  <input
                    type="text"
                    value={medicalConditions}
                    onChange={(e) => setMedicalConditions(e.target.value)}
                    placeholder="Optional — important for hostel & school care"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>
            </section>

            {/* Section 3: Parents & Guardian Details */}
            <section className="space-y-3">
              <h2 className="text-sm font-black text-[#0b245b] border-b border-slate-200 pb-2">
                3. Parents &amp; Contact Details
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Father&apos;s Name *</label>
                  <input
                    id="oa-father-name"
                    type="text"
                    required
                    value={fatherName}
                    onChange={(e) => setFatherName(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5 font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Father&apos;s Occupation
                  </label>
                  <input
                    type="text"
                    value={fatherOccupation}
                    onChange={(e) => setFatherOccupation(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Primary Mobile Number *
                  </label>
                  <input
                    id="oa-phone"
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="10-digit mobile number"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5 font-mono-num font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Mother&apos;s Name *</label>
                  <input
                    id="oa-mother-name"
                    type="text"
                    required
                    value={motherName}
                    onChange={(e) => setMotherName(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5 font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Mother&apos;s Occupation
                  </label>
                  <input
                    type="text"
                    value={motherOccupation}
                    onChange={(e) => setMotherOccupation(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Alternate Mobile Number
                  </label>
                  <input
                    type="tel"
                    value={altPhone}
                    onChange={(e) => setAltPhone(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Guardian Name (If different)
                  </label>
                  <input
                    type="text"
                    value={guardianName}
                    onChange={(e) => setGuardianName(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Guardian Relation</label>
                  <input
                    type="text"
                    value={guardianRelation}
                    onChange={(e) => setGuardianRelation(e.target.value)}
                    placeholder="e.g. Uncle / Grandfather"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Email (Optional)</label>
                  <input
                    id="oa-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="parent@example.com"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Father&apos;s Qualification
                  </label>
                  <input
                    type="text"
                    value={fatherEducation}
                    onChange={(e) => setFatherEducation(e.target.value)}
                    placeholder="e.g. 12th / Graduate"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Father&apos;s Aadhaar No.
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={12}
                    value={fatherAadhaar}
                    onChange={(e) => setFatherAadhaar(e.target.value.replace(/\D/g, '').slice(0, 12))}
                    placeholder="12-digit (Optional)"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Mother&apos;s Qualification
                  </label>
                  <input
                    type="text"
                    value={motherEducation}
                    onChange={(e) => setMotherEducation(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Mother&apos;s Aadhaar No.
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={12}
                    value={motherAadhaar}
                    onChange={(e) => setMotherAadhaar(e.target.value.replace(/\D/g, '').slice(0, 12))}
                    placeholder="12-digit (Optional)"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Annual Family Income
                  </label>
                  <input
                    type="text"
                    value={annualFamilyIncome}
                    onChange={(e) => setAnnualFamilyIncome(e.target.value)}
                    placeholder="e.g. ₹1,50,000 / year"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Brother / Sister in School
                  </label>
                  <input
                    type="text"
                    value={siblingInfo}
                    onChange={(e) => setSiblingInfo(e.target.value)}
                    placeholder="Name & Class (Optional)"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Emergency Contact Name
                  </label>
                  <input
                    type="text"
                    value={emergencyContactName}
                    onChange={(e) => setEmergencyContactName(e.target.value)}
                    placeholder="Relative / Neighbor"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Emergency Contact Number
                  </label>
                  <input
                    type="tel"
                    value={emergencyContactPhone}
                    onChange={(e) => setEmergencyContactPhone(e.target.value)}
                    placeholder="10-digit mobile"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
                  />
                </div>
              </div>
            </section>

            {/* Section 4: Address */}
            <section className="space-y-3">
              <h2 className="text-sm font-black text-[#0b245b] border-b border-slate-200 pb-2">
                4. Address Details
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="sm:col-span-3">
                  <label className="block font-bold text-slate-700 mb-1">
                    Permanent Address (House / Street / Ward) *
                  </label>
                  <input
                    id="oa-address"
                    type="text"
                    required
                    value={permanentAddress}
                    onChange={(e) => setPermanentAddress(e.target.value)}
                    placeholder="Full permanent address"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2.5"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Village / City</label>
                  <input
                    type="text"
                    value={villageCity}
                    onChange={(e) => setVillageCity(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Post Office (P.O.)</label>
                  <input
                    type="text"
                    value={postOffice}
                    onChange={(e) => setPostOffice(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">District</label>
                  <input
                    type="text"
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">State</label>
                  <input
                    type="text"
                    value={stateName}
                    onChange={(e) => setStateName(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">PIN Code</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={pinCode}
                    onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="e.g. 822110"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono-num"
                  />
                </div>
                <div className="flex items-end">
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-700 pb-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sameAsPermanent}
                      onChange={(e) => setSameAsPermanent(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    Current address is same
                  </label>
                </div>
                {!sameAsPermanent && (
                  <div className="sm:col-span-3">
                    <label className="block font-bold text-slate-700 mb-1">Current Address</label>
                    <input
                      type="text"
                      value={currentAddress}
                      onChange={(e) => setCurrentAddress(e.target.value)}
                      className="w-full rounded-xl border border-slate-300 px-3 py-2"
                    />
                  </div>
                )}
              </div>
            </section>

            {/* Section 5: Passport Photos for Form & Parent's Identity Card */}
            <section className="space-y-3">
              <div>
                <h2 className="text-sm font-black text-[#0b245b] border-b border-slate-200 pb-2">
                  5. Passport Size Photos (For Admission Form &amp; Parent&apos;s Identity Card)
                </h2>
                <p className="text-[11px] text-slate-500 mt-1">
                  Optional — agar photo abhi upload nahi karna chahte hain to print karke box me
                  paste kar sakte hain.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {[
                  { label: 'Student Photo', value: studentPhoto, setter: setStudentPhoto },
                  { label: "Father's Photo", value: fatherPhoto, setter: setFatherPhoto },
                  { label: "Mother's / Guardian Photo", value: motherPhoto, setter: setMotherPhoto },
                ].map((slot) => (
                  <div
                    key={slot.label}
                    className="rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-3 flex items-center gap-3"
                  >
                    <div className="w-16 h-20 rounded-lg border border-slate-300 bg-white overflow-hidden flex items-center justify-center shrink-0">
                      {slot.value ? (
                        <img
                          src={slot.value}
                          alt={slot.label}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Upload className="w-5 h-5 text-slate-400" />
                      )}
                    </div>
                    <div className="space-y-1.5 min-w-0">
                      <div className="font-bold text-slate-800">{slot.label}</div>
                      <label className="inline-block rounded-lg bg-[#0b245b] text-white px-2.5 py-1 text-[11px] font-bold hover:bg-[#081b45] cursor-pointer">
                        {slot.value ? 'Change' : 'Upload Photo'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => void handlePhotoUpload(e, slot.setter)}
                          className="hidden"
                        />
                      </label>
                      {slot.value && (
                        <button
                          type="button"
                          onClick={() => slot.setter('')}
                          className="ml-1.5 p-1 rounded hover:bg-slate-200 text-slate-500 cursor-pointer inline-flex align-middle"
                          title="Remove Photo"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Section 6: Aadhaar Card Uploads (Student, Father, Mother) */}
            <section className="space-y-3">
              <div>
                <h2 className="text-sm font-black text-[#0b245b] border-b border-slate-200 pb-2">
                  6. Aadhaar Card Upload (Student, Father &amp; Mother)
                </h2>
                <p className="text-[11px] text-slate-500 mt-1">
                  Student, Father aur Mother teeno ka saaf Aadhaar Card photo (JPG/PNG/WebP) yahan
                  upload karein. Upload karne par yeh form ke print/PDF mein bhi jud jayega.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {[
                  {
                    label: 'Student Aadhaar Card',
                    value: studentAadhaarCard,
                    setter: setStudentAadhaarCard,
                    docKey: 'Student Aadhaar Card',
                  },
                  {
                    label: "Father's Aadhaar Card",
                    value: fatherAadhaarCard,
                    setter: setFatherAadhaarCard,
                    docKey: "Father's Aadhaar Card",
                  },
                  {
                    label: "Mother's Aadhaar Card",
                    value: motherAadhaarCard,
                    setter: setMotherAadhaarCard,
                    docKey: "Mother's Aadhaar Card",
                  },
                ].map((slot) => (
                  <div
                    key={slot.label}
                    className="rounded-2xl border border-dashed border-[#0b245b]/30 bg-[#eef1f6]/50 p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-800 text-[11px]">{slot.label}</span>
                      {slot.value && (
                        <button
                          type="button"
                          onClick={() => slot.setter('')}
                          className="p-1 rounded hover:bg-slate-200 text-slate-500 cursor-pointer"
                          title="Remove Aadhaar Card"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="w-full h-28 rounded-xl border border-slate-300 bg-white overflow-hidden flex items-center justify-center">
                      {slot.value ? (
                        <img
                          src={slot.value}
                          alt={slot.label}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <div className="text-center text-[10px] text-slate-400 px-2 space-y-1">
                          <Upload className="w-5 h-5 mx-auto text-slate-400" />
                          <div>Upload Aadhaar Copy</div>
                        </div>
                      )}
                    </div>
                    <label className="block text-center rounded-lg bg-[#0b245b] text-white px-3 py-1.5 text-[11px] font-bold hover:bg-[#081b45] cursor-pointer">
                      {slot.value ? 'Change Aadhaar Photo' : 'Upload Aadhaar Card'}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) =>
                          void handlePhotoUpload(e, slot.setter, {
                            maxDim: 880,
                            quality: 0.72,
                            targetMaxChars: 240_000,
                            autoCheckDoc: slot.docKey,
                          })
                        }
                        className="hidden"
                      />
                    </label>
                  </div>
                ))}
              </div>
            </section>

            {/* Section 7: Documents Checklist */}
            <section className="space-y-2.5">
              <div>
                <h2 className="text-sm font-black text-[#0b245b] border-b border-slate-200 pb-2">
                  7. Documents Ready for Verification
                </h2>
                <p className="text-[11px] text-slate-500 mt-1">
                  Jo documents aapke paas taiyar hain unhe tick kar lein (original copy office
                  verification ke wakt laani hogi).
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {ADMISSION_DOCUMENT_OPTIONS.map((doc) => {
                  const checked = documentsChecklist.includes(doc);
                  return (
                    <label
                      key={doc}
                      className={`flex items-center gap-2 rounded-xl border px-3 py-2 cursor-pointer transition-colors ${
                        checked
                          ? 'bg-[#0b245b]/5 border-[#0b245b] text-[#0b245b] font-bold'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleDocOption(doc)}
                        className="rounded border-slate-300"
                      />
                      <span className="text-[11px]">{doc}</span>
                    </label>
                  );
                })}
              </div>
            </section>

            {/* Declaration & Submit */}
            <section className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-3">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  id="oa-declaration"
                  type="checkbox"
                  checked={declaration}
                  onChange={(e) => {
                    setDeclaration(e.target.checked);
                    if (e.target.checked && formError?.includes('Declaration')) {
                      setFormError(null);
                    }
                  }}
                  className="mt-0.5 rounded border-slate-400"
                />
                <span className="text-slate-700 leading-relaxed">
                  <strong>Declaration:</strong> I confirm that all student and parent details
                  entered above are true and correct. I understand that final admission is subject
                  to document verification by {config.schoolTitle}.
                </span>
              </label>

              {formError && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-bold text-rose-800 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setDocModal({ app: null, tab: 'parent-id' })}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <IdCard className="w-4 h-4 text-[#0b245b]" />
                  Blank Parent&apos;s ID Card
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#0b245b] text-white px-6 py-3 text-sm font-extrabold hover:bg-[#081b45] disabled:opacity-50 cursor-pointer shadow-xs"
                >
                  <CheckCircle2 className="w-4 h-4 text-[#e5a91f]" />
                  {submitting ? 'Submitting Form...' : 'Submit Online Admission Form'}
                </button>
              </div>
            </section>
          </form>
        )}
      </div>

      {docModal && (
        <AdmissionDocumentsModal
          config={config}
          application={docModal.app}
          initialTab={docModal.tab}
          onClose={() => setDocModal(null)}
        />
      )}
    </div>
  );
};
