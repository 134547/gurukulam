export type OnlineAdmissionStatus = 'Pending' | 'Approved' | 'Rejected';

export type OnlineAdmissionType = 'School Only' | 'Hostel + School';

export type AdmissionPaymentMode =
  | 'Cash'
  | 'UPI'
  | 'Bank Transfer'
  | 'Cheque'
  | 'Card'
  | 'Other';

export interface AdmissionCustomFeeItem {
  label: string;
  amount: number;
  frequency: 'One-Time' | 'Monthly' | 'Annual';
  applyTo?: 'All' | OnlineAdmissionType;
  note?: string;
}

export interface AdmissionFeeLineItem {
  label: string;
  amount: number;
  frequency: 'One-Time' | 'Monthly' | 'Annual' | 'Optional';
  note?: string;
}

export interface AdmissionFeeBreakdown {
  className: string;
  admissionType: OnlineAdmissionType;
  transportRequired: boolean;
  schoolAdmissionFee: number;
  schoolMonthlyFee: number;
  schoolAnnualFee: number;
  hostelAdmissionFee: number;
  hostelMonthlyFee: number;
  transportMonthlyFee: number;
  mandatoryItems: AdmissionFeeLineItem[];
  optionalItems: AdmissionFeeLineItem[];
  subtotalAtAdmission?: number;
  discountAmount?: number;
  discountReason?: string;
  totalPayableAtAdmission: number;
  paidAtAdmission?: number;
  balanceDue?: number;
  paymentMode?: AdmissionPaymentMode;
  paymentDate?: string;
  receiptNo?: string;
  totalOptionalEstimate: number;
  recurringMonthlyTotal: number;
  feeNote?: string;
  isCustomEdited?: boolean;
  editedBy?: string;
  editedAt?: string;
}

export interface PublicAdmissionFeeCatalog {
  schoolAdmissionFee: number;
  hostelAdmissionFee: number;
  hostelMonthlyFee: number;
  transportMonthlyFee: number;
  feeNote: string;
  customAdmissionItems?: AdmissionCustomFeeItem[];
  classFees: Array<{
    className: string;
    monthlyFee: number;
    annualFee: number;
    totalFee: number;
  }>;
  externalItems: Array<{
    name: string;
    defaultAmount: number;
  }>;
}

export const ADMISSION_DOCUMENT_OPTIONS = [
  'Birth Certificate',
  'Student Aadhaar Card',
  "Father's Aadhaar Card",
  "Mother's Aadhaar Card",
  'Transfer Certificate (TC)',
  'Previous Marksheet / Report Card',
  'Passport Size Photos (3)',
  'Caste / Income Certificate',
] as const;

export interface OnlineAdmissionConfig {
  isOpen: boolean;
  sessionLabel: string;
  schoolTitle: string;
  schoolAddress: string;
  contactNumbers: string;
  email: string;
  noticeBanner: string;
  closedMessage: string;
  schoolAdmissionFee?: number;
  hostelAdmissionFee?: number;
  transportMonthlyFee?: number;
  customAdmissionItems?: AdmissionCustomFeeItem[];
  feeNote?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export const DEFAULT_ONLINE_ADMISSION_CONFIG: OnlineAdmissionConfig = {
  isOpen: true,
  sessionLabel: '2026-27',
  schoolTitle: 'GURUKULAM RESIDENTIAL SCHOOL',
  schoolAddress: 'Behind Panchayat Bhawan, Shastri Nagar, chainpur',
  contactNumbers: '6299345370 , 8409503992',
  email: 'gurukulamschoolzh@gmail.com',
  noticeBanner:
    'Online admissions are now open for Nursery to Class 10 (Day & Residential/Hostel). After submitting the form, download and print your Admission Form and Parent’s Identity Card.',
  closedMessage:
    'Online admissions are currently closed by the school administration. Please contact the school office or check back later.',
  schoolAdmissionFee: 0,
  hostelAdmissionFee: 4850,
  transportMonthlyFee: 0,
  feeNote:
    'Final fee payable will be verified at the school office along with original documents. Books, dress, and stationery are charged as per actual requirement.',
};

export interface OnlineAdmissionRecord {
  id: string;
  /** Yearly admission/registration number format: e.g. "15/2026" */
  regNo: string;
  admissionYear?: number;
  admissionSerialNo?: number;
  status: OnlineAdmissionStatus;
  admissionType: OnlineAdmissionType;
  session: string;
  classApplying: string;
  previousSchool?: string;
  previousClass?: string;
  previousPercentage?: string;
  previousResultStatus?: string;
  tcNo?: string;
  penNo?: string;
  birthCertNo?: string;

  studentName: string;
  dob: string; // YYYY-MM-DD
  gender: 'Male' | 'Female' | 'Other';
  bloodGroup?: string;
  category?: string;
  caste?: string;
  religion?: string;
  motherTongue?: string;
  aadhaarNo?: string;
  nationality?: string;
  identificationMark?: string;
  medicalConditions?: string;

  fatherName: string;
  fatherOccupation?: string;
  fatherEducation?: string;
  fatherAadhaar?: string;
  motherName: string;
  motherOccupation?: string;
  motherEducation?: string;
  motherAadhaar?: string;
  annualFamilyIncome?: string;
  guardianName?: string;
  guardianRelation?: string;
  siblingInfo?: string;

  phone: string;
  altPhone?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  email?: string;

  transportRequired?: boolean;
  transportPickupPoint?: string;
  documentsChecklist?: string[];

  permanentAddress: string;
  villageCity?: string;
  postOffice?: string;
  district?: string;
  state?: string;
  pinCode?: string;
  currentAddress?: string;

  studentPhotoDataUrl?: string;
  fatherPhotoDataUrl?: string;
  motherPhotoDataUrl?: string;

  studentAadhaarCardDataUrl?: string;
  fatherAadhaarCardDataUrl?: string;
  motherAadhaarCardDataUrl?: string;

  feeSnapshot?: AdmissionFeeBreakdown;

  declarationAccepted: boolean;
  admissionDate: string; // YYYY-MM-DD
  submittedAt: string;
  submittedAtIso: string;

  reviewedBy?: string;
  reviewedAt?: string;
  adminRemarks?: string;
  enrolledStudentId?: string;
  enrolledAdmissionNo?: string;
}

export interface OnlineAdmissionModuleData {
  config: OnlineAdmissionConfig;
  applications: OnlineAdmissionRecord[];
  nextSeq: number;
}

export function createDefaultOnlineAdmissionData(): OnlineAdmissionModuleData {
  return {
    config: { ...DEFAULT_ONLINE_ADMISSION_CONFIG },
    applications: [],
    nextSeq: 1,
  };
}

export function extractAdmissionYear(sessionLabel?: string, isoDate?: string): string {
  if (isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    return isoDate.slice(0, 4);
  }
  const yrMatch = (sessionLabel || '').match(/(20\d{2})/);
  return yrMatch ? yrMatch[1] : String(new Date().getFullYear());
}

export function formatYearlyAdmissionNo(year: string | number, serialNo: number): string {
  return `${Math.max(1, Math.floor(serialNo))}/${String(year).trim()}`;
}

export function parseAdmissionSeqForYear(regNo: string | undefined, targetYear: string): number {
  if (!regNo) return 0;
  const trimmed = regNo.trim().toUpperCase();
  // Primary format: "15/2026"
  const slashMatch = trimmed.match(/^(\d{1,6})\/(20\d{2})$/);
  if (slashMatch && slashMatch[2] === targetYear) {
    return Number.parseInt(slashMatch[1], 10) || 0;
  }
  // Legacy format: "ADM-2026-0015"
  const legacyMatch = trimmed.match(/^ADM-(20\d{2})-(\d{1,6})$/);
  if (legacyMatch && legacyMatch[1] === targetYear) {
    return Number.parseInt(legacyMatch[2], 10) || 0;
  }
  return 0;
}

function normFeeKey(name: string): string {
  return (name || '')
    .toLowerCase()
    .replace(/\bclass\b/g, '')
    .replace(/[^a-z0-9]/g, '');
}

export function computeAdmissionFeeBreakdown(
  catalog: PublicAdmissionFeeCatalog,
  classApplying: string,
  admissionType: OnlineAdmissionType,
  transportRequired: boolean
): AdmissionFeeBreakdown {
  const targetKey = normFeeKey(classApplying);
  const classFee =
    catalog.classFees.find((cf) => normFeeKey(cf.className) === targetKey) || null;

  const schoolAdmissionFee = Math.max(0, Number(catalog.schoolAdmissionFee) || 0);
  const schoolMonthlyFee = Math.max(0, Number(classFee?.monthlyFee) || 0);
  const schoolAnnualFee = Math.max(0, Number(classFee?.annualFee) || 0);
  const isHostel = admissionType === 'Hostel + School';
  const hostelAdmissionFee = isHostel ? Math.max(0, Number(catalog.hostelAdmissionFee) || 0) : 0;
  const hostelMonthlyFee = isHostel ? Math.max(0, Number(catalog.hostelMonthlyFee) || 0) : 0;
  const transportMonthlyFee = transportRequired
    ? Math.max(0, Number(catalog.transportMonthlyFee) || 0)
    : 0;

  const mandatoryItems: AdmissionFeeLineItem[] = [];
  if (schoolAdmissionFee > 0) {
    mandatoryItems.push({
      label: 'School Admission Charge',
      amount: schoolAdmissionFee,
      frequency: 'One-Time',
      note: 'At the time of admission',
    });
  }
  mandatoryItems.push({
    label: `Monthly Tuition Fee (${classApplying || 'Selected Class'})`,
    amount: schoolMonthlyFee,
    frequency: 'Monthly',
    note: schoolMonthlyFee > 0 ? 'First month fee at admission' : 'Confirm at school office',
  });
  if (schoolAnnualFee > 0) {
    mandatoryItems.push({
      label: 'Annual / Development Charge',
      amount: schoolAnnualFee,
      frequency: 'Annual',
      note: 'Yearly session charge',
    });
  }
  if (isHostel) {
    mandatoryItems.push({
      label: 'Hostel Admission Charge',
      amount: hostelAdmissionFee,
      frequency: 'One-Time',
      note: 'One-time residential admission charge',
    });
    mandatoryItems.push({
      label: 'Monthly Hostel Fee',
      amount: hostelMonthlyFee,
      frequency: 'Monthly',
      note: 'First month residential fee (24×7 supervision)',
    });
  }
  if (transportRequired) {
    mandatoryItems.push({
      label: 'School Transport / Bus Fee',
      amount: transportMonthlyFee,
      frequency: 'Monthly',
      note: transportMonthlyFee > 0 ? 'Based on route' : 'Confirm route fee at office',
    });
  }

  const customItems = (catalog.customAdmissionItems || []).filter((item) => {
    if (!item || !item.label?.trim()) return false;
    if (!item.applyTo || item.applyTo === 'All') return true;
    return item.applyTo === admissionType;
  });
  for (const cItem of customItems) {
    const amt = Math.max(0, Number(cItem.amount) || 0);
    mandatoryItems.push({
      label: cItem.label.trim(),
      amount: amt,
      frequency:
        cItem.frequency === 'Monthly'
          ? 'Monthly'
          : cItem.frequency === 'Annual'
            ? 'Annual'
            : 'One-Time',
      note: cItem.note?.trim() || undefined,
    });
  }

  const optionalItems: AdmissionFeeLineItem[] = (catalog.externalItems || [])
    .filter((item) => item && item.name)
    .map((item) => ({
      label: item.name,
      amount: Math.max(0, Number(item.defaultAmount) || 0),
      frequency: 'Optional',
      note: 'As per requirement',
    }));

  const customTotal = customItems.reduce((sum, item) => sum + Math.max(0, Number(item.amount) || 0), 0);
  const customMonthlyTotal = customItems
    .filter((item) => item.frequency === 'Monthly')
    .reduce((sum, item) => sum + Math.max(0, Number(item.amount) || 0), 0);

  const totalPayableAtAdmission =
    schoolAdmissionFee +
    schoolMonthlyFee +
    schoolAnnualFee +
    hostelAdmissionFee +
    hostelMonthlyFee +
    transportMonthlyFee +
    customTotal;
  const totalOptionalEstimate = optionalItems.reduce((sum, item) => sum + item.amount, 0);
  const recurringMonthlyTotal =
    schoolMonthlyFee + hostelMonthlyFee + transportMonthlyFee + customMonthlyTotal;

  return {
    className: classApplying,
    admissionType,
    transportRequired,
    schoolAdmissionFee,
    schoolMonthlyFee,
    schoolAnnualFee,
    hostelAdmissionFee,
    hostelMonthlyFee,
    transportMonthlyFee,
    mandatoryItems,
    optionalItems,
    subtotalAtAdmission: totalPayableAtAdmission,
    discountAmount: 0,
    totalPayableAtAdmission,
    paidAtAdmission: 0,
    balanceDue: totalPayableAtAdmission,
    totalOptionalEstimate,
    recurringMonthlyTotal,
    feeNote: catalog.feeNote,
  };
}

export function recalcAdmissionFeeBreakdown(
  input: Omit<
    AdmissionFeeBreakdown,
    'subtotalAtAdmission' | 'totalPayableAtAdmission' | 'balanceDue' | 'totalOptionalEstimate' | 'recurringMonthlyTotal'
  > & {
    subtotalAtAdmission?: number;
    totalPayableAtAdmission?: number;
    balanceDue?: number;
    totalOptionalEstimate?: number;
    recurringMonthlyTotal?: number;
  }
): AdmissionFeeBreakdown {
  const mandatoryItems: AdmissionFeeLineItem[] = (input.mandatoryItems || [])
    .filter((item) => item && item.label && item.label.trim())
    .map((item) => ({
      label: item.label.trim(),
      amount: Math.max(0, Math.round(Number(item.amount) || 0)),
      frequency:
        item.frequency === 'Monthly' || item.frequency === 'Annual' || item.frequency === 'Optional'
          ? item.frequency
          : 'One-Time',
      note: item.note?.trim() || undefined,
    }));

  const optionalItems: AdmissionFeeLineItem[] = (input.optionalItems || [])
    .filter((item) => item && item.label && item.label.trim())
    .map((item) => ({
      label: item.label.trim(),
      amount: Math.max(0, Math.round(Number(item.amount) || 0)),
      frequency: 'Optional',
      note: item.note?.trim() || undefined,
    }));

  const subtotalAtAdmission = mandatoryItems.reduce((sum, item) => sum + item.amount, 0);
  const rawDiscount = Math.max(0, Math.round(Number(input.discountAmount) || 0));
  const discountAmount = Math.min(rawDiscount, subtotalAtAdmission);
  const totalPayableAtAdmission = Math.max(0, subtotalAtAdmission - discountAmount);
  const paidAtAdmission = Math.max(0, Math.round(Number(input.paidAtAdmission) || 0));
  const balanceDue = Math.max(0, totalPayableAtAdmission - paidAtAdmission);
  const totalOptionalEstimate = optionalItems.reduce((sum, item) => sum + item.amount, 0);
  const recurringMonthlyTotal = mandatoryItems
    .filter((item) => item.frequency === 'Monthly')
    .reduce((sum, item) => sum + item.amount, 0);

  return {
    ...input,
    mandatoryItems,
    optionalItems,
    subtotalAtAdmission,
    discountAmount,
    totalPayableAtAdmission,
    paidAtAdmission,
    balanceDue,
    totalOptionalEstimate,
    recurringMonthlyTotal,
  };
}

export function formatAdmissionFullAddress(rec: Partial<OnlineAdmissionRecord>): string {
  const parts = [
    rec.permanentAddress?.trim(),
    rec.villageCity?.trim(),
    rec.postOffice?.trim() ? `P.O. ${rec.postOffice.trim()}` : '',
    rec.district?.trim() ? `Dist. ${rec.district.trim()}` : '',
    rec.state?.trim(),
    rec.pinCode?.trim() ? `- ${rec.pinCode.trim()}` : '',
  ].filter(Boolean);
  return parts.join(', ');
}
