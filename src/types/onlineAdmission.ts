export type OnlineAdmissionStatus = 'Pending' | 'Approved' | 'Rejected';

export type OnlineAdmissionType = 'School Only' | 'Hostel + School';

export interface OnlineAdmissionConfig {
  isOpen: boolean;
  sessionLabel: string;
  schoolTitle: string;
  schoolAddress: string;
  contactNumbers: string;
  email: string;
  noticeBanner: string;
  closedMessage: string;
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
};

export interface OnlineAdmissionRecord {
  id: string;
  regNo: string;
  status: OnlineAdmissionStatus;
  admissionType: OnlineAdmissionType;
  session: string;
  classApplying: string;
  previousSchool?: string;
  previousClass?: string;
  previousPercentage?: string;

  studentName: string;
  dob: string; // YYYY-MM-DD
  gender: 'Male' | 'Female' | 'Other';
  bloodGroup?: string;
  category?: string;
  religion?: string;
  aadhaarNo?: string;
  nationality?: string;

  fatherName: string;
  fatherOccupation?: string;
  motherName: string;
  motherOccupation?: string;
  guardianName?: string;
  guardianRelation?: string;

  phone: string;
  altPhone?: string;
  email?: string;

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
