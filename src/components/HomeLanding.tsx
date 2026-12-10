import React, { useEffect, useState } from 'react';
import { BookOpen, Calendar, LogIn, MapPin } from 'lucide-react';
import {
  DEFAULT_SCHOOL_SETTINGS,
  SCHOOL_EMBLEM_URL,
} from '../types/school';
import {
  fetchPublicOverview,
  PublicOverviewResponse,
} from '../services/apiClient';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallButton';

const SCHOOL_CAMPUS_HERO_URL = '/src/assets/images/school_campus_hero_1796812250469.jpg';

interface HomeLandingProps {
  onOpenLogin: () => void;
}

export const HomeLanding: React.FC<HomeLandingProps> = ({ onOpenLogin }) => {
  const [overview, setOverview] = useState<PublicOverviewResponse | null>(null);
  const [logoErr, setLogoErr] = useState(false);
  const [campusImgErr, setCampusImgErr] = useState(false);

  useEffect(() => {
    let active = true;
    fetchPublicOverview()
      .then((res) => {
        if (!active) return;
        setOverview(res);
      })
      .catch(() => {
        // Keep clean defaults if overview fails transiently
      });
    return () => {
      active = false;
    };
  }, []);

  const schoolName = overview?.settings.schoolName || DEFAULT_SCHOOL_SETTINGS.schoolName;
  const shortName = overview?.settings.shortName || DEFAULT_SCHOOL_SETTINGS.shortName;
  const motto = overview?.settings.motto || DEFAULT_SCHOOL_SETTINGS.motto;
  const affiliationNo = overview?.settings.affiliationNo || DEFAULT_SCHOOL_SETTINGS.affiliationNo;
  const address = overview?.settings.address || DEFAULT_SCHOOL_SETTINGS.address;
  const defaultSession = overview?.settings.defaultSession || DEFAULT_SCHOOL_SETTINGS.defaultSession;
  const passPercentage = overview?.settings.passPercentage ?? DEFAULT_SCHOOL_SETTINGS.passPercentage;
  const examsList = overview?.exams ?? [];
  const stats = overview?.stats ?? {
    totalStudents: 0,
    totalTeachers: 0,
    totalClasses: 13,
    totalResults: 0,
    passRate: 100,
  };

  return (
    <div className="min-h-screen bg-[#f6f8fc] text-slate-900 flex flex-col">
      {/* Top Bar — Strict 3-Zone Contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-xs border-b border-slate-200/90">
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Official Crest + Single-Line Wordmark */}
          <a
            href="#campus"
            className="inline-flex items-center gap-2.5 text-base font-extrabold tracking-tight text-[#0b246a] whitespace-nowrap shrink-0"
          >
            <span className="w-9 h-9 rounded-full overflow-hidden border border-slate-200 bg-white flex items-center justify-center shrink-0">
              {!logoErr ? (
                <img
                  src={SCHOOL_EMBLEM_URL}
                  alt={`${shortName} Crest`}
                  referrerPolicy="no-referrer"
                  onError={() => setLogoErr(true)}
                  className="w-full h-full object-contain"
                />
              ) : (
                <BookOpen className="w-5 h-5 text-[#0b246a]" />
              )}
            </span>
            <span>{shortName}</span>
          </a>

          {/* Zone 2: Clean Single-Line Navigation Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a
              href="#campus"
              className="hover:text-[#0b246a] transition-colors whitespace-nowrap shrink-0"
            >
              Campus
            </a>
            <a
              href="#about"
              className="hover:text-[#0b246a] transition-colors whitespace-nowrap shrink-0"
            >
              About
            </a>
            <a
              href="#examinations"
              className="hover:text-[#0b246a] transition-colors whitespace-nowrap shrink-0"
            >
              Examinations
            </a>
            <a
              href="#contact"
              className="hover:text-[#0b246a] transition-colors whitespace-nowrap shrink-0"
            >
              Contact
            </a>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={onOpenLogin}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0b246a] text-white text-sm font-semibold hover:bg-[#081b52] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogIn className="w-4 h-4" />
              Portal Login
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section with School Campus Photograph */}
      <section
        id="campus"
        className="bg-[#0b246a] text-white border-b border-[#091c52]"
      >
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-12 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            {/* Left Column: Crest, School Title, Mission & Login CTA */}
            <div className="lg:col-span-5 flex flex-col justify-center space-y-5">
              <div className="flex items-center gap-3.5">
                <div className="w-16 h-16 rounded-full overflow-hidden bg-white p-1 border-2 border-amber-400 shrink-0">
                  {!logoErr ? (
                    <img
                      src={SCHOOL_EMBLEM_URL}
                      alt="Gurukulam School Chainpur Palamu Crest"
                      referrerPolicy="no-referrer"
                      onError={() => setLogoErr(true)}
                      className="w-full h-full object-contain rounded-full"
                    />
                  ) : (
                    <BookOpen className="w-8 h-8 text-[#0b246a] m-auto mt-3" />
                  )}
                </div>
                <div className="text-xs leading-relaxed">
                  <div
                    className="font-semibold text-amber-300 text-sm"
                    style={{ fontFamily: 'var(--font-devanagari)' }}
                  >
                    {motto}
                  </div>
                  <div className="text-blue-100">
                    Affiliation No. {affiliationNo} · Session {defaultSession}
                  </div>
                </div>
              </div>

              <h1
                className="font-extrabold tracking-tight text-white leading-[1.12]"
                style={{
                  fontSize: 'clamp(2rem, 3.3vw, 2.95rem)',
                  textWrap: 'balance',
                }}
              >
                {schoolName}
              </h1>

              <p className="text-sm sm:text-base text-blue-100/90 leading-relaxed max-w-[52ch]">
                Dedicated residential schooling in Chainpur, Palamu fostering disciplined academic
                foundations, holistic character development, and structured evaluation from Nursery
                to Class 10.
              </p>

              <div className="flex items-start gap-2 text-xs text-blue-100/85">
                <MapPin className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                <span>{address}</span>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#d89c16] text-slate-950 text-sm font-bold hover:bg-[#e5aa22] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <LogIn className="w-4 h-4" />
                  Admin &amp; Teacher Portal Login
                </button>
                <PWAInstallButton variant="hero" />
              </div>
              <OfflineIndicator />
            </div>

            {/* Right Column: School Campus Photo */}
            <div className="lg:col-span-7 flex">
              <div className="relative w-full min-h-[280px] lg:min-h-[380px] rounded-2xl overflow-hidden border border-white/15 bg-[#081b52]">
                {!campusImgErr ? (
                  <img
                    src={SCHOOL_CAMPUS_HERO_URL}
                    alt={`${schoolName} Campus`}
                    referrerPolicy="no-referrer"
                    onError={() => setCampusImgErr(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-[#102e86] to-[#081b52]">
                    <BookOpen className="w-12 h-12 text-amber-300 mb-3" />
                    <div className="text-base font-bold text-white">{schoolName}</div>
                    <div className="text-xs text-blue-200 mt-1">Chainpur, Palamu, Jharkhand</div>
                  </div>
                )}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent px-5 py-4">
                  <div className="text-sm font-bold text-white">{schoolName}</div>
                  <div className="text-xs text-slate-200 mt-0.5">
                    Chainpur, Palamu, Jharkhand · Residential &amp; Day Campus
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Full-width 4-column Institutional Metrics Strip */}
          <div className="mt-10 pt-7 border-t border-white/15 grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div>
              <div className="text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
                {stats.totalClasses}
              </div>
              <div className="text-xs text-blue-100/80 mt-1">
                Academic Classes (Nursery – Class 10)
              </div>
            </div>
            <div>
              <div className="text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
                {stats.totalStudents > 0 ? stats.totalStudents : 'Nursery–10'}
              </div>
              <div className="text-xs text-blue-100/80 mt-1">
                {stats.totalStudents > 0 ? 'Active Student Records' : 'Residential & Day Scholars'}
              </div>
            </div>
            <div>
              <div className="text-2xl sm:text-3xl font-extrabold text-white tabular-nums">
                3 Terms
              </div>
              <div className="text-xs text-blue-100/80 mt-1">
                Middle, Half Yearly &amp; Final Exams
              </div>
            </div>
            <div>
              <div className="text-2xl sm:text-3xl font-extrabold text-amber-300 tabular-nums">
                {passPercentage}%+
              </div>
              <div className="text-xs text-blue-100/80 mt-1">
                Passing Marks Standard per Subject
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: About the School */}
      <section id="about" className="py-14 lg:py-16">
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            <div className="lg:col-span-5 space-y-3">
              <div className="text-xs font-semibold text-[#0b246a]">About the School</div>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight leading-tight">
                Disciplined Education Rooted in Character
              </h2>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                Guided by the motto <em>{motto}</em>, {schoolName} in Chainpur, Palamu nurtures
                academic clarity, everyday discipline, and personal responsibility across primary,
                middle, and secondary classes.
              </p>
            </div>

            <div className="lg:col-span-7 divide-y divide-slate-200 border-t border-b border-slate-200">
              <div className="py-4 space-y-1">
                <h3 className="text-base font-bold text-slate-900">
                  01. Complete Nursery to Class 10 Progression
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Structured classrooms covering English, Hindi, Mathematics, Sanskrit, Science,
                  Social Science, Computer, G.K, E.V.S, Art, and Physical Training.
                </p>
              </div>
              <div className="py-4 space-y-1">
                <h3 className="text-base font-bold text-slate-900">
                  02. Three-Term Evaluation &amp; {passPercentage}-Mark Standard
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Regular assessment through Middle Examination, Half Yearly Examination, and Final
                  Year Examination with subject-wise Pass/Fail remarks and official report cards.
                </p>
              </div>
              <div className="py-4 space-y-1">
                <h3 className="text-base font-bold text-slate-900">
                  03. Verified Class Teachers &amp; Secure Administration
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Authorized Class Admins and Super Admin manage student records, attendance, and
                  official report cards inside the secure staff portal.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Examination Schedule */}
      <section
        id="examinations"
        className="py-14 bg-white border-t border-slate-200/80"
      >
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-xs font-semibold text-[#0b246a]">Academic Calendar</div>
              <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight mt-0.5">
                Examination Schedule ({defaultSession})
              </h2>
            </div>
            <button
              type="button"
              onClick={onOpenLogin}
              className="text-sm font-semibold text-[#0b246a] hover:underline cursor-pointer whitespace-nowrap"
            >
              Staff Portal Sign In
            </button>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                  <th className="py-3 px-5">Examination Term</th>
                  <th className="py-3 px-5">Session</th>
                  <th className="py-3 px-5">Classes Scope</th>
                  <th className="py-3 px-5">Scheduled Date</th>
                  <th className="py-3 px-5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(examsList.length > 0
                  ? examsList
                  : [
                      {
                        id: 'default-mid',
                        name: 'Middle Examination',
                        session: defaultSession,
                        classesScope: 'All Classes',
                        examDate: '2026-08-15',
                        status: 'Upcoming' as const,
                      },
                      {
                        id: 'default-half',
                        name: 'Half Yearly Examination',
                        session: defaultSession,
                        classesScope: 'All Classes',
                        examDate: '2026-10-15',
                        status: 'Upcoming' as const,
                      },
                      {
                        id: 'default-final',
                        name: 'Final Year Examination',
                        session: defaultSession,
                        classesScope: 'All Classes',
                        examDate: '2027-03-15',
                        status: 'Upcoming' as const,
                      },
                    ]
                ).map((exam) => (
                  <tr key={exam.id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-5 font-bold text-slate-900">{exam.name}</td>
                    <td className="py-3.5 px-5 text-slate-600 tabular-nums">{exam.session}</td>
                    <td className="py-3.5 px-5 text-slate-600">{exam.classesScope}</td>
                    <td className="py-3.5 px-5 font-mono-num text-xs text-slate-700">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        {exam.examDate}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <span
                        className={`text-xs font-bold ${
                          exam.status === 'Completed'
                            ? 'text-emerald-700'
                            : exam.status === 'Ongoing'
                              ? 'text-[#0b246a]'
                              : 'text-amber-700'
                        }`}
                      >
                        {exam.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Quiet Institutional Footer */}
      <footer id="contact" className="mt-auto bg-[#111319] text-slate-300 border-t border-white/10">
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-full overflow-hidden bg-white p-0.5 shrink-0">
              {!logoErr ? (
                <img
                  src={SCHOOL_EMBLEM_URL}
                  alt="Gurukulam School Crest"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain rounded-full"
                />
              ) : (
                <BookOpen className="w-6 h-6 text-[#0b246a] m-auto mt-2" />
              )}
            </div>
            <div>
              <div className="text-sm font-bold text-white">{schoolName}</div>
              <div className="text-xs text-slate-400 mt-0.5">
                {address} · Affiliation No. {affiliationNo}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs font-medium text-slate-400">
            <a href="#campus" className="hover:text-white transition-colors">
              Campus
            </a>
            <a href="#about" className="hover:text-white transition-colors">
              About
            </a>
            <a href="#examinations" className="hover:text-white transition-colors">
              Examinations
            </a>
            <button
              type="button"
              onClick={onOpenLogin}
              className="text-amber-300 font-semibold hover:text-amber-200 transition-colors cursor-pointer"
            >
              Portal Login
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
