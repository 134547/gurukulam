export interface IdCardTemplateConfig {
  schoolName: string;
  recognitionLine: string;
  schoolAddress: string;
  schoolPhone: string;
  headerColorHex: string;
  principalSignLabel: string;
  principalSignatureDataUrl: string;
  sessionLabel: string;
  showLanyardPreview: boolean;
  showBloodGroup: boolean;
  showAdmissionNo: boolean;
  studentCardBadge: string;
  teacherCardBadge: string;
}

export interface IdCardPersonProfile {
  key: string; // "student:<id>" | "teacher:<id>"
  photoDataUrl?: string;
  dob?: string; // YYYY-MM-DD or free text
  address?: string;
  bloodGroup?: string;
  employeeCode?: string;
  customPhone?: string;
  updatedAt?: string;
}

export interface IdCardModuleData {
  config: IdCardTemplateConfig;
  profiles: Record<string, IdCardPersonProfile>;
}

export const DEFAULT_ID_CARD_CONFIG: IdCardTemplateConfig = {
  schoolName: 'Swami Vivekanand Gurukulam Residential School',
  recognitionLine: '(Govt. Recognised)',
  schoolAddress: 'Dhanbad, Jharkhand - 828109',
  schoolPhone: '6299345370',
  headerColorHex: '#1d4ed8',
  principalSignLabel: 'Principal Sign.',
  principalSignatureDataUrl: '',
  sessionLabel: '2026-2027',
  showLanyardPreview: true,
  showBloodGroup: false,
  showAdmissionNo: true,
  studentCardBadge: 'STUDENT ID CARD',
  teacherCardBadge: 'TEACHER ID CARD',
};

export function createDefaultIdCardModuleData(): IdCardModuleData {
  return {
    config: { ...DEFAULT_ID_CARD_CONFIG },
    profiles: {},
  };
}

export function sanitizeIdCardData(raw: unknown): IdCardModuleData {
  const defaults = createDefaultIdCardModuleData();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaults;
  }
  const obj = raw as Record<string, unknown>;
  const rawConfig =
    obj.config && typeof obj.config === 'object' && !Array.isArray(obj.config)
      ? (obj.config as Record<string, unknown>)
      : {};
  const rawProfiles =
    obj.profiles && typeof obj.profiles === 'object' && !Array.isArray(obj.profiles)
      ? (obj.profiles as Record<string, unknown>)
      : {};

  const hexCandidate =
    typeof rawConfig.headerColorHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(rawConfig.headerColorHex.trim())
      ? rawConfig.headerColorHex.trim()
      : defaults.config.headerColorHex;

  const config: IdCardTemplateConfig = {
    schoolName:
      typeof rawConfig.schoolName === 'string' && rawConfig.schoolName.trim()
        ? rawConfig.schoolName.trim().slice(0, 140)
        : defaults.config.schoolName,
    recognitionLine:
      typeof rawConfig.recognitionLine === 'string'
        ? rawConfig.recognitionLine.trim().slice(0, 80)
        : defaults.config.recognitionLine,
    schoolAddress:
      typeof rawConfig.schoolAddress === 'string'
        ? rawConfig.schoolAddress.trim().slice(0, 180)
        : defaults.config.schoolAddress,
    schoolPhone:
      typeof rawConfig.schoolPhone === 'string'
        ? rawConfig.schoolPhone.trim().slice(0, 40)
        : defaults.config.schoolPhone,
    headerColorHex: hexCandidate,
    principalSignLabel:
      typeof rawConfig.principalSignLabel === 'string' && rawConfig.principalSignLabel.trim()
        ? rawConfig.principalSignLabel.trim().slice(0, 40)
        : defaults.config.principalSignLabel,
    principalSignatureDataUrl:
      typeof rawConfig.principalSignatureDataUrl === 'string' &&
      (rawConfig.principalSignatureDataUrl.startsWith('data:image/') ||
        /^\/api\/media\/[a-zA-Z0-9_-]{4,80}$/.test(rawConfig.principalSignatureDataUrl.trim()) ||
        /^https:\/\/ik\.imagekit\.io\//i.test(rawConfig.principalSignatureDataUrl.trim()))
        ? rawConfig.principalSignatureDataUrl.trim()
        : '',
    sessionLabel:
      typeof rawConfig.sessionLabel === 'string' && rawConfig.sessionLabel.trim()
        ? rawConfig.sessionLabel.trim().slice(0, 30)
        : defaults.config.sessionLabel,
    showLanyardPreview:
      rawConfig.showLanyardPreview !== undefined ? Boolean(rawConfig.showLanyardPreview) : true,
    showBloodGroup: Boolean(rawConfig.showBloodGroup),
    showAdmissionNo:
      rawConfig.showAdmissionNo !== undefined ? Boolean(rawConfig.showAdmissionNo) : true,
    studentCardBadge:
      typeof rawConfig.studentCardBadge === 'string' && rawConfig.studentCardBadge.trim()
        ? rawConfig.studentCardBadge.trim().slice(0, 40)
        : defaults.config.studentCardBadge,
    teacherCardBadge:
      typeof rawConfig.teacherCardBadge === 'string' && rawConfig.teacherCardBadge.trim()
        ? rawConfig.teacherCardBadge.trim().slice(0, 40)
        : defaults.config.teacherCardBadge,
  };

  const profiles: Record<string, IdCardPersonProfile> = {};
  for (const [k, val] of Object.entries(rawProfiles)) {
    if (!k || !val || typeof val !== 'object' || Array.isArray(val)) continue;
    const rec = val as Record<string, unknown>;
    profiles[k] = {
      key: k,
      photoDataUrl:
        typeof rec.photoDataUrl === 'string' &&
        (rec.photoDataUrl.startsWith('data:image/') ||
          /^\/api\/media\/[a-zA-Z0-9_-]{4,80}$/.test(rec.photoDataUrl.trim()) ||
          /^https:\/\/ik\.imagekit\.io\//i.test(rec.photoDataUrl.trim()))
          ? rec.photoDataUrl.trim()
          : '',
      dob: typeof rec.dob === 'string' ? rec.dob.trim().slice(0, 30) : '',
      address: typeof rec.address === 'string' ? rec.address.trim().slice(0, 220) : '',
      bloodGroup: typeof rec.bloodGroup === 'string' ? rec.bloodGroup.trim().slice(0, 12) : '',
      employeeCode: typeof rec.employeeCode === 'string' ? rec.employeeCode.trim().slice(0, 30) : '',
      customPhone: typeof rec.customPhone === 'string' ? rec.customPhone.trim().slice(0, 30) : '',
      updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : undefined,
    };
  }

  return { config, profiles };
}

export function formatIdCardDob(dob?: string): string {
  const clean = (dob || '').trim();
  if (!clean) return '—';
  const isoMatch = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    return `${isoMatch[3]}-${isoMatch[2]}-${isoMatch[1]}`;
  }
  return clean;
}

export function formatStudentClassLabel(className: string, section?: string): string {
  const clean = (className || '').trim();
  if (!clean) return '—';
  const stripped = clean.replace(/^CLASS\s+/i, '').trim();
  const sec = (section || '').trim();
  if (sec && sec !== 'A') {
    return `${stripped} (${sec})`;
  }
  return stripped || clean;
}
