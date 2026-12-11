import React, { useEffect, useState } from 'react';
import { ArrowRight, BookOpen, Calendar, LogIn, MapPin } from 'lucide-react';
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
    <div className="min-h-screen bg-[#ffffff] text-[#2b2b2b] flex flex-col">
      {/* Top Bar — Strict 3-Zone Contract in Sibaq Editorial Aesthetic */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-stone-200/80">
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Official Crest + Single-Line Wordmark */}
          <a
            href="#campus"
            className="inline-flex items-center gap-2.5 font-display text-lg font-extrabold tracking-tight text-[#2b2b2b] whitespace-nowrap shrink-0"
          >
            <span className="w-9 h-9 rounded-full overflow-hidden border-2 border-[#f3b91a] bg-white flex items-center justify-center shrink-0">
              {!logoErr ? (
                <img
                  src={SCHOOL_EMBLEM_URL}
                  alt={`${shortName} Crest`}
                  referrerPolicy="no-referrer"
                  onError={() => setLogoErr(true)}
                  className="w-full h-full object-contain"
                />
              ) : (
                <BookOpen className="w-5 h-5 text-[#e64e24]" />
              )}
            </span>
            <span>{shortName}</span>
          </a>

          {/* Zone 2: Clean Single-Line Navigation Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-semibold text-stone-600">
            <a
              href="#campus"
              className="hover:text-[#e64e24] transition-colors whitespace-nowrap shrink-0"
            >
              Campus
            </a>
            <a
              href="#about"
              className="hover:text-[#e64e24] transition-colors whitespace-nowrap shrink-0"
            >
              About
            </a>
            <a
              href="#examinations"
              className="hover:text-[#e64e24] transition-colors whitespace-nowrap shrink-0"
            >
              Examinations
            </a>
            <a
              href="#contact"
              className="hover:text-[#e64e24] transition-colors whitespace-nowrap shrink-0"
            >
              Contact
            </a>
          </nav>

          {/* Zone 3: 1 Primary Action with Sibaq Circular Arrow */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={onOpenLogin}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#e64e24] text-white text-sm font-bold hover:bg-[#cf431b] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Portal Login</span>
              <span className="w-5 h-5 rounded-full bg-[#f3b91a] text-[#2b2b2b] flex items-center justify-center">
                <ArrowRight className="w-3 h-3" />
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Sibaq-Style Framed Vermilion Hero Canvas */}
      <section id="campus" className="px-4 sm:px-6 lg:px-8 pt-6 pb-8">
        <div className="max-w-[1200px] mx-auto">
          <div className="relative rounded-[28px] sm:rounded-[34px] bg-[#e64e24] sibaq-hero-pattern text-white overflow-hidden px-6 sm:px-10 py-10 lg:py-14">
            {/* Signature Sibaq Diamond Ring Ornament (top-right subtle geometric mark) */}
            <div
              aria-hidden="true"
              className="hidden lg:flex items-center justify-center w-12 h-12 rounded-full border-2 border-[#f3b91a]/80 absolute top-7 right-8"
            >
              <div className="grid grid-cols-2 gap-1 rotate-45">
                <span className="w-2 h-2 bg-white block" />
                <span className="w-2 h-2 bg-white block" />
                <span className="w-2 h-2 bg-white block" />
                <span className="w-2 h-2 bg-[#f3b91a] block" />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
              {/* Left Column: Crest, School Title, Mission & Login CTA */}
              <div className="lg:col-span-5 flex flex-col justify-center space-y-5">
                <div className="flex items-center gap-3.5">
                  <div className="w-16 h-16 rounded-full overflow-hidden bg-white p-1 border-2 border-[#f3b91a] shrink-0">
                    {!logoErr ? (
                      <img
                        src={SCHOOL_EMBLEM_URL}
                        alt="Gurukulam School Crest"
                        referrerPolicy="no-referrer"
                        onError={() => setLogoErr(true)}
                        className="w-full h-full object-contain rounded-full"
                      />
                    ) : (
                      <BookOpen className="w-8 h-8 text-[#e64e24] m-auto mt-3" />
                    )}
                  </div>
                  <div className="text-xs leading-relaxed">
                    <div
                      className="font-bold text-[#fff1b8] text-sm"
                      style={{ fontFamily: 'var(--font-devanagari)' }}
                    >
                      {motto}
                    </div>
                    <div className="text-white/90 font-medium">
                      Affiliation No. {affiliationNo} · Session {defaultSession}
                    </div>
                  </div>
                </div>

                <h1
                  className="font-display font-black tracking-tight text-white leading-[1.1]"
                  style={{
                    fontSize: 'clamp(2.1rem, 3.5vw, 3.15rem)',
                    textWrap: 'balance',
                  }}
                >
                  {schoolName}
                </h1>

                <p className="text-sm sm:text-base text-white/90 leading-relaxed max-w-[52ch]">
                  Dedicated residential schooling in Chainpur, Palamu fostering disciplined academic
                  foundations, holistic character development, and structured evaluation from Nursery
                  to Class 10.
                </p>

                <div className="flex items-start gap-2 text-xs text-white/90 font-medium">
                  <MapPin className="w-4 h-4 text-[#f3b91a] shrink-0 mt-0.5" />
                  <span>{address}</span>
                </div>

                <div className="pt-2 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={onOpenLogin}
                    className="inline-flex items-center justify-center gap-2.5 min-h-[46px] px-6 py-2.5 rounded-full bg-[#f3b91a] text-[#2b2b2b] text-sm font-extrabold hover:bg-[#ffca36] transition-colors cursor-pointer whitespace-nowrap shrink-0"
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
                <div className="relative w-full min-h-[280px] lg:min-h-[390px] rounded-[24px] overflow-hidden border-2 border-white/25 bg-[#b83612]">
                  {!campusImgErr ? (
                    <img
                      src={SCHOOL_CAMPUS_HERO_URL}
                      alt={`${schoolName} Campus`}
                      referrerPolicy="no-referrer"
                      onError={() => setCampusImgErr(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-[#e64e24] to-[#a82d0c]">
                      <BookOpen className="w-12 h-12 text-[#f3b91a] mb-3" />
                      <div className="font-display text-lg font-bold text-white">{schoolName}</div>
                      <div className="text-xs text-white/85 mt-1">Chainpur, Palamu, Jharkhand</div>
                    </div>
                  )}
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent px-5 py-4">
                    <div className="font-display text-base font-bold text-white">{schoolName}</div>
                    <div className="text-xs text-white/85 mt-0.5">
                      Chainpur, Palamu, Jharkhand · Residential &amp; Day Campus
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Sibaq-Style Bold Alternating Editorial Metrics Row */}
          <div className="mt-5 grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sibaq-card-lift rounded-[24px] bg-[#efefef] px-5 py-5">
              <div className="font-display text-3xl sm:text-4xl font-black text-[#e64e24] tabular-nums leading-none">
                {stats.totalClasses}
              </div>
              <div className="text-xs font-bold text-[#2b2b2b] mt-2">
                Academic Classes (Nursery – Class 10)
              </div>
            </div>
            <div className="sibaq-card-lift rounded-[24px] bg-[#f3b91a] px-5 py-5">
              <div className="font-display text-3xl sm:text-4xl font-black text-[#2b2b2b] tabular-nums leading-none">
                {stats.totalStudents > 0 ? stats.totalStudents : 'Nursery–10'}
              </div>
              <div className="text-xs font-bold text-[#2b2b2b]/85 mt-2">
                {stats.totalStudents > 0 ? 'Active Student Records' : 'Residential & Day Scholars'}
              </div>
            </div>
            <div className="sibaq-card-lift rounded-[24px] bg-[#2b2b2b] px-5 py-5">
              <div className="font-display text-3xl sm:text-4xl font-black text-[#f3b91a] tabular-nums leading-none">
                3 Terms
              </div>
              <div className="text-xs font-semibold text-white/85 mt-2">
                Middle, Half Yearly &amp; Final Exams
              </div>
            </div>
            <div className="sibaq-card-lift rounded-[24px] bg-[#5cbf7b] px-5 py-5">
              <div className="font-display text-3xl sm:text-4xl font-black text-white tabular-nums leading-none">
                {passPercentage}%+
              </div>
              <div className="text-xs font-bold text-white/95 mt-2">
                Passing Marks Standard per Subject
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: About the School (Sibaq Soft-Grey Rounded Editorial Panel) */}
      <section id="about" className="px-4 sm:px-6 lg:px-8 py-8">
        <div className="max-w-[1200px] mx-auto rounded-[30px] bg-[#efefef] px-6 sm:px-10 py-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            <div className="lg:col-span-5 space-y-3">
              <div className="text-xs font-extrabold text-[#e64e24]">About the School</div>
              <h2 className="font-display text-2xl sm:text-3xl font-black text-[#2b2b2b] tracking-tight leading-tight">
                Disciplined Education Rooted in Character
              </h2>
              <p className="text-sm sm:text-base text-stone-600 leading-relaxed">
                Guided by the motto <em>{motto}</em>, {schoolName} in Chainpur, Palamu nurtures
                academic clarity, everyday discipline, and personal responsibility across primary,
                middle, and secondary classes.
              </p>
            </div>

            <div className="lg:col-span-7 divide-y divide-stone-300/80 border-t border-b border-stone-300/80">
              <div className="py-5 space-y-1">
                <h3 className="text-base font-extrabold text-[#2b2b2b]">
                  01. Complete Nursery to Class 10 Progression
                </h3>
                <p className="text-sm text-stone-600 leading-relaxed">
                  Structured classrooms covering English, Hindi, Mathematics, Sanskrit, Science,
                  Social Science, Computer, G.K, E.V.S, Art, and Physical Training.
                </p>
              </div>
              <div className="py-5 space-y-1">
                <h3 className="text-base font-extrabold text-[#2b2b2b]">
                  02. Three-Term Evaluation &amp; {passPercentage}-Mark Standard
                </h3>
                <p className="text-sm text-stone-600 leading-relaxed">
                  Regular assessment through Middle Examination, Half Yearly Examination, and Final
                  Year Examination with subject-wise Pass/Fail remarks and official A4 report cards.
                </p>
              </div>
              <div className="py-5 space-y-1">
                <h3 className="text-base font-extrabold text-[#2b2b2b]">
                  03. Verified Class Teachers &amp; Secure Administration
                </h3>
                <p className="text-sm text-stone-600 leading-relaxed">
                  Authorized Class Admins and Super Admin manage student records, attendance, and
                  official report cards inside the secure staff portal.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Examination Schedule */}
      <section id="examinations" className="px-4 sm:px-6 lg:px-8 py-10">
        <div className="max-w-[1200px] mx-auto space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-xs font-extrabold text-[#e64e24]">Academic Calendar</div>
              <h2 className="font-display text-2xl sm:text-3xl font-black text-[#2b2b2b] tracking-tight mt-0.5">
                Examination Schedule ({defaultSession})
              </h2>
            </div>
            <button
              type="button"
              onClick={onOpenLogin}
              className="text-sm font-bold text-[#e64e24] hover:underline cursor-pointer whitespace-nowrap"
            >
              Staff Portal Sign In
            </button>
          </div>

          <div className="overflow-x-auto border border-stone-200 rounded-[24px] bg-white">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#2b2b2b] text-white text-xs font-bold">
                  <th className="py-3.5 px-5">Examination Term</th>
                  <th className="py-3.5 px-5">Session</th>
                  <th className="py-3.5 px-5">Classes Scope</th>
                  <th className="py-3.5 px-5">Scheduled Date</th>
                  <th className="py-3.5 px-5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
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
                  <tr key={exam.id} className="hover:bg-orange-50/40 transition-colors">
                    <td className="py-4 px-5 font-bold text-[#2b2b2b]">{exam.name}</td>
                    <td className="py-4 px-5 text-stone-600 tabular-nums">{exam.session}</td>
                    <td className="py-4 px-5 text-stone-600">{exam.classesScope}</td>
                    <td className="py-4 px-5 font-mono-num text-xs text-stone-700">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[#e64e24]" />
                        {exam.examDate}
                      </span>
                    </td>
                    <td className="py-4 px-5 text-right">
                      <span
                        className={`text-xs font-extrabold ${
                          exam.status === 'Completed'
                            ? 'text-emerald-700'
                            : exam.status === 'Ongoing'
                              ? 'text-[#e64e24]'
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

      {/* Quiet Institutional Footer in Sibaq Charcoal + Gold */}
      <footer id="contact" className="mt-auto bg-[#1c1917] text-stone-300 border-t border-stone-800">
        <div className="max-w-[1200px] mx-auto px-5 sm:px-8 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-full overflow-hidden bg-white p-0.5 border-2 border-[#f3b91a] shrink-0">
              {!logoErr ? (
                <img
                  src={SCHOOL_EMBLEM_URL}
                  alt="Gurukulam School Crest"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain rounded-full"
                />
              ) : (
                <BookOpen className="w-6 h-6 text-[#e64e24] m-auto mt-2" />
              )}
            </div>
            <div>
              <div className="font-display text-sm font-bold text-white">{schoolName}</div>
              <div className="text-xs text-stone-400 mt-0.5">
                {address} · Affiliation No. {affiliationNo}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs font-semibold text-stone-400">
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
              className="text-[#f3b91a] font-bold hover:text-amber-200 transition-colors cursor-pointer"
            >
              Portal Login
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
