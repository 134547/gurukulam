export const TEACHER_DOCUMENT_CATEGORIES = [
  '10th Certificate / Marksheet',
  '12th Certificate / Marksheet',
  'Graduation / Degree Certificate',
  'Post Graduation (PG) Certificate',
  'B.Ed / D.El.Ed / Teaching Cert',
  'CTET / STET / TET Certificate',
  'Experience Letter',
  'ID Proof (Aadhaar / PAN)',
  'Resume / CV',
  'Other Certificate / Document',
] as const;

export type TeacherDocumentCategory = (typeof TEACHER_DOCUMENT_CATEGORIES)[number];

export const OFFICER_DOCUMENT_CATEGORIES = [
  'Appointment / Joining Letter',
  'Designation / Authorization Letter',
  'ID Proof (Aadhaar / PAN / Voter ID)',
  'Educational Certificate / Degree',
  'Experience Letter',
  'Address Proof',
  'Passport / Photo ID',
  'Bank Passbook / Cancelled Cheque',
  'Other Officer Document',
] as const;

export type OfficerDocumentCategory = (typeof OFFICER_DOCUMENT_CATEGORIES)[number];

export type AnyStaffDocumentCategory = TeacherDocumentCategory | OfficerDocumentCategory;

export const TEACHER_HIGHEST_QUALIFICATIONS = [
  '12th / Intermediate',
  'D.El.Ed / JBT / BTC',
  'B.A. / B.Sc. / B.Com (Graduation)',
  'B.Ed (Graduate + B.Ed)',
  'M.A. / M.Sc. / M.Com (Post Graduation)',
  'M.Ed / PG + B.Ed',
  'M.Phil / Ph.D',
  'Other',
] as const;

export const ALLOWED_TEACHER_DOC_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
] as const;

export interface TeacherQualificationProfile {
  teacherId: string;
  highestQualification: string;
  degreeDetails: string;
  pgDetails: string;
  teachingCertDetails: string;
  experienceYears: string;
  classesTaught: string;
  subjectsTaught: string;
  specialization: string;
  notes: string;
  updatedBy: string;
  updatedAt: string;
}

export interface TeacherDocumentRecord {
  id: string;
  teacherId: string;
  teacherName: string;
  ownerUserId: string;
  category: AnyStaffDocumentCategory;
  title: string;
  institutionOrBoard: string;
  passingYear: string;
  gradeOrPercentage: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  verified: boolean;
  verifiedBy: string;
  verifiedAt: string;
  notes: string;
  uploadedBy: string;
  uploadedByRole: string;
  createdAt: string;
  updatedAt: string;
}

export interface TeacherQualificationSummaryItem {
  teacherId: string;
  teacherName: string;
  designation: string;
  assignedClass: string;
  status: string;
  photoDataUrl: string;
  email: string;
  phone: string;
  baseQualification: string;
  baseSpecialization: string;
  profile: TeacherQualificationProfile | null;
  documentCount: number;
  verifiedCount: number;
  categoriesUploaded: string[];
  classesTaughtCount: number;
}

export interface OfficerDocSummaryItem {
  officerId: string;
  officerName: string;
  designation: string;
  department: string;
  employeeId: string;
  username: string;
  status: string;
  photoDataUrl: string;
  email: string;
  phone: string;
  joiningDate: string;
  isSuperOfficer: boolean;
  profile: TeacherQualificationProfile | null;
  documentCount: number;
  verifiedCount: number;
  categoriesUploaded: string[];
}

export interface TeacherDocsOverviewPayload {
  isAdmin: boolean;
  matchedTeacherId: string | null;
  matchedOfficerId?: string | null;
  summaries: TeacherQualificationSummaryItem[];
  documents: TeacherDocumentRecord[];
  stats: {
    totalTeachers: number;
    totalDocuments: number;
    verifiedDocuments: number;
    teachersWithDocs: number;
    pgOrAboveCount: number;
  };
  officerSummaries?: OfficerDocSummaryItem[];
  officerDocuments?: TeacherDocumentRecord[];
  officerStats?: {
    totalOfficers: number;
    totalDocuments: number;
    verifiedDocuments: number;
    officersWithDocs: number;
    activeOfficers: number;
  };
}
