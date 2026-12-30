import React, { useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  FileText,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
} from 'lucide-react';
import { DEFAULT_SCHOOL_SETTINGS, SCHOOL_EMBLEM_URL } from '../types/school';

export type LegalTab = 'terms' | 'privacy';

interface LegalPolicyViewProps {
  initialTab?: LegalTab;
  onBackHome: () => void;
}

export const LegalPolicyView: React.FC<LegalPolicyViewProps> = ({
  initialTab = 'terms',
  onBackHome,
}) => {
  const [tab, setTab] = useState<LegalTab>(initialTab);
  const [logoErr, setLogoErr] = useState(false);

  return (
    <div className="min-h-screen sibaq-page-canvas text-[#0f1b33] flex flex-col">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-stone-200/80">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2 min-h-[40px] px-3 rounded-xl bg-[#eef1f6] hover:bg-[#e1e6ef] text-[#0b245b] text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Back Home</span>
          </button>

          <div className="inline-flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-full overflow-hidden border-2 border-[#e5a91f] bg-white flex items-center justify-center shrink-0">
              {!logoErr ? (
                <img
                  src={SCHOOL_EMBLEM_URL}
                  alt="SV Gurukulam Crest"
                  onError={() => setLogoErr(true)}
                  className="w-full h-full object-contain"
                />
              ) : (
                <BookOpen className="w-4 h-4 text-[#0b245b]" />
              )}
            </span>
            <span className="font-display text-sm sm:text-base font-black text-[#0b245b] truncate">
              {DEFAULT_SCHOOL_SETTINGS.shortName}
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6">
        <section className="rounded-[26px] sibaq-hero-pattern text-white p-6 sm:p-8 space-y-4">
          <div className="inline-flex items-center gap-2 text-xs font-extrabold text-[#fff1b8]">
            <ShieldCheck className="w-4 h-4 text-[#e5a91f]" />
            <span>Official School Portal Policies</span>
          </div>
          <h1 className="font-display text-2xl sm:text-4xl font-black tracking-tight leading-tight">
            {tab === 'terms' ? 'Terms & Conditions' : 'Privacy Policy'}
          </h1>
          <p className="text-xs sm:text-sm text-white/85 max-w-2xl leading-relaxed">
            {DEFAULT_SCHOOL_SETTINGS.schoolName} — transparent guidelines covering portal access,
            online admissions, fee records, SMS alerts, and protection of student and parent data.
          </p>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => setTab('terms')}
              className={`inline-flex items-center gap-2 min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-extrabold transition-colors cursor-pointer ${
                tab === 'terms'
                  ? 'bg-[#e5a91f] text-[#0f1b33]'
                  : 'bg-white/12 text-white hover:bg-white/20'
              }`}
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span>Terms &amp; Conditions</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('privacy')}
              className={`inline-flex items-center gap-2 min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-extrabold transition-colors cursor-pointer ${
                tab === 'privacy'
                  ? 'bg-[#e5a91f] text-[#0f1b33]'
                  : 'bg-white/12 text-white hover:bg-white/20'
              }`}
            >
              <Lock className="w-4 h-4 shrink-0" />
              <span>Privacy Policy</span>
            </button>
          </div>
        </section>

        <article className="rounded-[26px] bg-white border border-stone-200 p-5 sm:p-8 space-y-6 text-sm text-stone-700 leading-relaxed shadow-xs">
          {tab === 'terms' ? (
            <>
              <div className="text-xs font-bold text-stone-500">
                Last updated: December 30, 2026
              </div>

              <section className="space-y-2">
                <h2 className="font-display text-lg sm:text-xl font-black text-[#0b245b]">
                  1. Authorized Portal Use
                </h2>
                <p>
                  This digital portal is operated exclusively for authorized administrators,
                  teachers, fee controllers, hostel wardens, students, and parents/guardians of{' '}
                  {DEFAULT_SCHOOL_SETTINGS.schoolName}. Unauthorized login attempts, sharing of
                  staff credentials, or automated scraping of school records are strictly
                  prohibited.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display text-lg sm:text-xl font-black text-[#0b245b]">
                  2. Online Admission Submissions
                </h2>
                <p>
                  Submitting an online admission form generates a registration number for tracking
                  and printing the admission form and Parent&apos;s Identity Card. Final enrollment
                  is subject to verification of original documents, seat availability, and formal
                  approval by the school administration.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display text-lg sm:text-xl font-black text-[#0b245b]">
                  3. Fees, Receipts &amp; Hostel Rules
                </h2>
                <p>
                  School tuition fees, external fees (such as books, dress, and stationery), and
                  hostel charges follow the fee schedule issued by the school office. Parents should
                  retain printed or digital fee receipts for reconciliation. Hostel residents must
                  abide by campus safety, attendance, and discipline guidelines.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display text-lg sm:text-xl font-black text-[#0b245b]">
                  4. SMS &amp; WhatsApp Notifications
                </h2>
                <p>
                  By providing a parent or guardian mobile number during admission or enrollment,
                  you consent to receiving important school communications—including fee reminders,
                  attendance alerts, examination notices, and admission status updates—via SMS or
                  WhatsApp.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display text-lg sm:text-xl font-black text-[#0b245b]">
                  5. Account Suspension &amp; Limitation of Liability
                </h2>
                <p>
                  The school administration may temporarily disable or revoke portal accounts (including
                  student or staff logins) in the event of policy violations, suspected unauthorized
                  access, or institutional requirements. While we take reasonable technical measures to
                  keep records accurate and available, the portal is provided as an administrative aid
                  and official physical/office records prevail in case of any discrepancy.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display text-lg sm:text-xl font-black text-[#0b245b]">
                  6. Accuracy &amp; Updates
                </h2>
                <p>
                  The school may update academic schedules, fee structures, examination policies, or
                  these terms as required for institutional operations. Continued use of the portal
                  constitutes acceptance of the updated terms.
                </p>
              </section>
            </>
          ) : (
            <>
              <div className="text-xs font-bold text-stone-500">
                Last updated: December 30, 2026
              </div>

              <section className="space-y-2">
                <h2 className="font-display text-lg sm:text-xl font-black text-[#0b245b]">
                  1. Information We Collect
                </h2>
                <p>
                  We collect only the records necessary for school and hostel administration,
                  including student details (name, class, date of birth, photo), parent/guardian
                  names and contact numbers, staff/teacher profiles, qualifications, and attendance
                  logs, permanent addresses, examination marks, fee payment history, and online
                  admission applications.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display text-lg sm:text-xl font-black text-[#0b245b]">
                  2. How We Protect Your Data
                </h2>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    <strong>Encrypted storage &amp; transit:</strong> Portal traffic uses HTTPS
                    encryption, and sensitive admission, SMS, and login audit records support
                    authenticated AES-256-GCM encryption at rest.
                  </li>
                  <li>
                    <strong>Role-based access control:</strong> Every private portal action checks
                    the signed-in user&apos;s verified role and assigned permissions before returning
                    or modifying any record.
                  </li>
                  <li>
                    <strong>Password &amp; session safety:</strong> Passwords are stored using
                    salted cryptographic hashes. Session tokens are kept in browser memory rather
                    than persistent local storage, revoked on sign-out, and protected by failed
                    login lockouts and request rate limiting.
                  </li>
                  <li>
                    <strong>Database access lockdown:</strong> Direct public browser access to
                    database tables is blocked; all data flows through authenticated server routes.
                  </li>
                </ul>
              </section>

              <section className="space-y-2">
                <h2 className="font-display text-lg sm:text-xl font-black text-[#0b245b]">
                  3. Data Sharing &amp; Third-Party Services
                </h2>
                <p>
                  Student and parent records are never sold or shared for advertising. Limited data
                  (such as a guardian&apos;s phone number and alert message text) is processed
                  securely by configured messaging providers solely to deliver official SMS
                  notifications and verify delivery status.
                </p>
              </section>

              <section className="space-y-2">
                <h2 className="font-display text-lg sm:text-xl font-black text-[#0b245b]">
                  4. Record Access, Correction &amp; Retention
                </h2>
                <p>
                  Parents and guardians may request corrections to student contact details, photos,
                  or admission records through the school office. Academic and financial records are
                  retained as required for school transcripts, statutory audits, and institutional
                  administration.
                </p>
              </section>
            </>
          )}

          <div className="border-t border-stone-200 pt-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-stone-600">
            <div className="space-y-1">
              <div className="font-extrabold text-[#0f1b33]">School Office Contact</div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <a
                  href="tel:6299345370"
                  className="inline-flex items-center gap-1.5 font-mono-num font-bold text-[#0b245b] hover:underline"
                >
                  <Phone className="w-3.5 h-3.5" />
                  6299345370 / 8409503992
                </a>
                <a
                  href="mailto:gurukulamschoolzh@gmail.com"
                  className="inline-flex items-center gap-1.5 font-bold text-[#0b245b] hover:underline"
                >
                  <Mail className="w-3.5 h-3.5" />
                  gurukulamschoolzh@gmail.com
                </a>
              </div>
            </div>
            <div className="text-stone-500">{DEFAULT_SCHOOL_SETTINGS.address}</div>
          </div>
        </article>
      </main>
    </div>
  );
};
