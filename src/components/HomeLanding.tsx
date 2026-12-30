import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  GraduationCap,
  IndianRupee,
  LogIn,
  MapPin,
  Phone,
  ShieldCheck,
  Trophy,
  X,
} from 'lucide-react';
import {
  DEFAULT_SCHOOL_SETTINGS,
  SCHOOL_EMBLEM_URL,
} from '../types/school';
import {
  fetchPublicOverview,
  PublicOverviewResponse,
} from '../services/apiClient';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallButton';
import { WhatsAppActionLink } from './WhatsAppActionLink';
import { PublicSchoolVideosSection } from './videos/PublicSchoolVideosSection';
import { PublicWebsiteSections } from './website/PublicWebsiteSections';

const SCHOOL_CAMPUS_HERO_URL = '/src/assets/images/school_campus_hero_1796812250469.jpg';

interface HomeLandingProps {
  onOpenLogin: (initialMode?: 'school' | 'fee' | 'student') => void;
  onOpenAdmission?: () => void;
  onOpenLegal?: (tab: 'terms' | 'privacy') => void;
  onOpenPost?: (slug: string) => void;
}

export const HomeLanding: React.FC<HomeLandingProps> = ({
  onOpenLogin,
  onOpenAdmission,
  onOpenLegal,
  onOpenPost,
}) => {
  const [overview, setOverview] = useState<PublicOverviewResponse | null>(null);
  const [logoErr, setLogoErr] = useState(false);
  const [campusImgErr, setCampusImgErr] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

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
  const isAdmissionOpen = overview?.onlineAdmissionOpen === true;
  const isStudentLoginEnabled = overview?.studentLoginEnabled === true;
  const stats = overview?.stats ?? {
    totalStudents: 0,
    totalTeachers: 0,
    totalClasses: 13,
    totalResults: 0,
    passRate: 100,
  };

  return (
    <div className="min-h-dvh sibaq-page-canvas text-[#0f1b33] flex flex-col">
      {/* Top Bar — Strict 3-Zone Contract in Sibaq Editorial Aesthetic */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-stone-200/70 pt-safe">
        <div className="max-w-[1360px] mx-auto px-3.5 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2.5 sm:gap-8">
          {/* Zone 1: Official Crest + Single-Line Wordmark */}
          <a
            href="#campus"
            className="inline-flex items-center gap-2 sm:gap-2.5 font-display text-base sm:text-lg font-extrabold tracking-tight text-[#0f1b33] whitespace-nowrap min-w-0"
          >
            <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-full overflow-hidden border-2 border-[#e5a91f] bg-white flex items-center justify-center shrink-0">
              {!logoErr ? (
                <img
                  src={SCHOOL_EMBLEM_URL}
                  alt={`${shortName} Crest`}
                  referrerPolicy="no-referrer"
                  onError={() => setLogoErr(true)}
                  className="w-full h-full object-contain"
                />
              ) : (
                <BookOpen className="w-4 h-4 sm:w-5 sm:h-5 text-[#0b245b]" />
              )}
            </span>
            <span className="truncate">{shortName}</span>
          </a>

          {/* Zone 2: Clean Single-Line Navigation Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-semibold text-stone-600">
            <a
              href="#campus"
              className="hover:text-[#0b245b] transition-colors whitespace-nowrap shrink-0"
            >
              Campus
            </a>
            <a
              href="#highlights"
              className="hover:text-[#0b245b] transition-colors whitespace-nowrap shrink-0"
            >
              Highlights
            </a>
            <a
              href="#about"
              className="hover:text-[#0b245b] transition-colors whitespace-nowrap shrink-0"
            >
              About
            </a>
            <a
              href="#examinations"
              className="hover:text-[#0b245b] transition-colors whitespace-nowrap shrink-0"
            >
              Examinations
            </a>
            <a
              href="#notices"
              className="hover:text-[#0b245b] transition-colors whitespace-nowrap shrink-0"
            >
              Notices
            </a>
            <a
              href="#homework"
              className="hover:text-[#0b245b] transition-colors whitespace-nowrap shrink-0"
            >
              Homework
            </a>
            <a
              href="#gallery"
              className="hover:text-[#0b245b] transition-colors whitespace-nowrap shrink-0"
            >
              Gallery
            </a>
          </nav>

          {/* Zone 3: 1 Primary Action with Sibaq Circular Arrow */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => onOpenLogin('school')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#0b245b] text-white text-sm font-bold hover:bg-[#081b45] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Portal Login</span>
              <span className="w-5 h-5 rounded-full bg-[#e5a91f] text-[#0f1b33] flex items-center justify-center">
                <ArrowRight className="w-3 h-3" />
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Sibaq-Style Framed Vermilion Hero with Top-Center Concave White Notch & 4-Diamond Menu Ring */}
      <section id="campus" className="px-3.5 sm:px-6 lg:px-8 pt-4 sm:pt-6 pb-6 sm:pb-8">
        <div className="max-w-[1360px] mx-auto">
          <div className="relative rounded-[24px] sm:rounded-[34px] sibaq-hero-pattern text-white overflow-hidden px-4 sm:px-8 lg:px-10 pt-14 sm:pt-16 pb-7 sm:pb-10 lg:pb-12">
            {/* Concave Top-Center White Page Notch (Signature Sibaq.in Cutout) */}
            <div className="absolute top-0 left-1/2 -translate-x-1/2 z-10 max-w-[68%]">
              <div className="sibaq-header-notch px-4 sm:px-10 h-9 sm:h-11 flex items-center justify-center font-display text-xs sm:text-base font-black tracking-tight whitespace-nowrap">
                Session {defaultSession}
              </div>
            </div>

            {/* Signature Sibaq Circular Amber-Ring 4-Diamond Menu Button */}
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Open Quick Navigation Menu"
              className="absolute top-3 right-3 sm:top-4 sm:right-5 z-10 w-10 h-10 sm:w-11 sm:h-11 rounded-full border-2 border-[#e5a91f] hover:bg-[#e5a91f]/20 flex items-center justify-center transition-transform hover:scale-105 cursor-pointer"
            >
              <span className="grid grid-cols-2 gap-1 rotate-45">
                <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 bg-white block" />
                <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 bg-white block" />
                <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 bg-white block" />
                <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 bg-[#e5a91f] block" />
              </span>
            </button>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch mt-2">
              {/* Left Column: Crest, School Title, Mission & Login CTA */}
              <div className="lg:col-span-5 flex flex-col justify-center space-y-5">
                <div className="flex items-center gap-3.5">
                  <div className="w-16 h-16 rounded-full overflow-hidden bg-white p-1 border-2 border-[#e5a91f] shrink-0">
                    {!logoErr ? (
                      <img
                        src={SCHOOL_EMBLEM_URL}
                        alt="Gurukulam School Crest"
                        referrerPolicy="no-referrer"
                        onError={() => setLogoErr(true)}
                        className="w-full h-full object-contain rounded-full"
                      />
                    ) : (
                      <BookOpen className="w-8 h-8 text-[#0b245b] m-auto mt-3" />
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
                      Affiliation No. {affiliationNo}
                    </div>
                  </div>
                </div>

                <h1
                  className="font-display font-black tracking-tight text-white leading-[1.08]"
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
                  <MapPin className="w-4 h-4 text-[#e5a91f] shrink-0 mt-0.5" />
                  <span>{address}</span>
                </div>

                <div className="pt-2 grid grid-cols-1 sm:flex sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenLogin('school')}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[46px] px-5 sm:px-6 py-2.5 rounded-full bg-[#e5a91f] text-[#0f1b33] text-sm font-extrabold hover:bg-[#f2ba34] transition-colors cursor-pointer sm:whitespace-nowrap text-center"
                  >
                    <LogIn className="w-4 h-4 shrink-0" />
                    <span>Admin &amp; Teacher Portal Login</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenLogin('fee')}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 rounded-full bg-emerald-600 text-white text-sm font-extrabold hover:bg-emerald-700 transition-colors cursor-pointer whitespace-nowrap shadow-xs"
                  >
                    <IndianRupee className="w-4 h-4 text-[#fff1b8] shrink-0" />
                    Fee Dashboard Login
                  </button>
                  {isStudentLoginEnabled && (
                    <button
                      type="button"
                      onClick={() => onOpenLogin('student')}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 rounded-full bg-[#1d4ed8] text-white text-sm font-extrabold hover:bg-[#1e40af] transition-colors cursor-pointer whitespace-nowrap shadow-xs"
                    >
                      <GraduationCap className="w-4 h-4 text-[#fff1b8] shrink-0" />
                      Student Login
                    </button>
                  )}
                  {onOpenAdmission && isAdmissionOpen && (
                    <button
                      type="button"
                      onClick={onOpenAdmission}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 rounded-full bg-white text-[#0b245b] text-sm font-extrabold hover:bg-[#fff1b8] transition-colors cursor-pointer whitespace-nowrap shadow-xs"
                    >
                      <GraduationCap className="w-4 h-4 text-[#0b245b] shrink-0" />
                      Online Admission
                    </button>
                  )}
                  <WhatsAppActionLink variant="hero" className="w-full sm:w-auto" />
                  <PWAInstallButton variant="hero" className="w-full sm:w-auto" />
                </div>
                <OfflineIndicator />
              </div>

              {/* Right Column: School Campus Photo */}
              <div className="lg:col-span-7 flex">
                <div className="relative w-full min-h-[210px] sm:min-h-[280px] lg:min-h-[390px] aspect-[16/10] lg:aspect-auto rounded-[20px] sm:rounded-[24px] overflow-hidden border-2 border-white/25 bg-[#071940]">
                  {!campusImgErr ? (
                    <img
                      src={SCHOOL_CAMPUS_HERO_URL}
                      alt={`${schoolName} Campus`}
                      referrerPolicy="no-referrer"
                      onError={() => setCampusImgErr(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-[#0b245b] to-[#071940]">
                      <BookOpen className="w-12 h-12 text-[#e5a91f] mb-3" />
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
        </div>
      </section>

      {/* Section 1: Signature Sibaq Concave-Tabbed Grey Panel with Alternating Red & Yellow Cards */}
      <section id="highlights" className="px-4 sm:px-6 lg:px-8 py-6">
        <div className="max-w-[1360px] mx-auto">
          <div className="flex justify-center">
            <div className="sibaq-sec-tab px-8 sm:px-12 pt-3 pb-2 font-display text-lg sm:text-xl font-black tracking-tight text-[#0f1b33]">
              School At a Glance
            </div>
          </div>
          <div className="rounded-[24px] sm:rounded-[32px] bg-[#eef1f6] p-3.5 sm:p-8">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
              <div className="sibaq-card-lift rounded-[20px] sm:rounded-[26px] bg-[#0b245b] p-3.5 sm:p-5 text-white flex flex-col items-center text-center">
                <div className="w-full h-14 sm:h-20 rounded-xl sm:rounded-2xl bg-[#e5a91f] text-[#0f1b33] flex items-center justify-center">
                  <BookOpen className="w-6 h-6 sm:w-8 sm:h-8" />
                </div>
                <div className="mt-2.5 sm:mt-3 w-full py-1 rounded-md bg-white/30 font-display text-xl sm:text-3xl font-black text-white tabular-nums leading-tight">
                  {stats.totalClasses}
                </div>
                <div className="mt-2 sm:mt-2.5 text-xs sm:text-sm font-extrabold text-white">
                  Academic Classes
                </div>
                <div className="text-[11px] text-white/85 mt-0.5">Nursery to Class 10</div>
              </div>

              <div className="sibaq-card-lift rounded-[20px] sm:rounded-[26px] bg-[#e5a91f] p-3.5 sm:p-5 text-[#0f1b33] flex flex-col items-center text-center">
                <div className="w-full h-14 sm:h-20 rounded-xl sm:rounded-2xl bg-[#0b245b] text-white flex items-center justify-center">
                  <GraduationCap className="w-6 h-6 sm:w-8 sm:h-8" />
                </div>
                <div className="mt-2.5 sm:mt-3 w-full py-1 rounded-md bg-white/45 font-display text-lg sm:text-3xl font-black text-[#0f1b33] tabular-nums leading-tight">
                  {stats.totalStudents > 0 ? stats.totalStudents : 'Nur–10'}
                </div>
                <div className="mt-2 sm:mt-2.5 text-xs sm:text-sm font-extrabold text-[#0f1b33]">
                  {stats.totalStudents > 0 ? 'Active Students' : 'Residential & Day'}
                </div>
                <div className="text-[11px] text-[#0f1b33]/80 mt-0.5">Verified School Roster</div>
              </div>

              <div className="sibaq-card-lift rounded-[20px] sm:rounded-[26px] bg-[#0b245b] p-3.5 sm:p-5 text-white flex flex-col items-center text-center">
                <div className="w-full h-14 sm:h-20 rounded-xl sm:rounded-2xl bg-[#e5a91f] text-[#0f1b33] flex items-center justify-center">
                  <Trophy className="w-6 h-6 sm:w-8 sm:h-8" />
                </div>
                <div className="mt-2.5 sm:mt-3 w-full py-1 rounded-md bg-white/30 font-display text-xl sm:text-3xl font-black text-white tabular-nums leading-tight">
                  3 Terms
                </div>
                <div className="mt-2 sm:mt-2.5 text-xs sm:text-sm font-extrabold text-white">
                  Annual Evaluations
                </div>
                <div className="text-[11px] text-white/85 mt-0.5">Middle, Half Yearly &amp; Final</div>
              </div>

              <div className="sibaq-card-lift rounded-[20px] sm:rounded-[26px] bg-[#e5a91f] p-3.5 sm:p-5 text-[#0f1b33] flex flex-col items-center text-center">
                <div className="w-full h-14 sm:h-20 rounded-xl sm:rounded-2xl bg-[#0b245b] text-white flex items-center justify-center">
                  <ShieldCheck className="w-6 h-6 sm:w-8 sm:h-8" />
                </div>
                <div className="mt-2.5 sm:mt-3 w-full py-1 rounded-md bg-white/45 font-display text-xl sm:text-3xl font-black text-[#0f1b33] tabular-nums leading-tight">
                  {passPercentage}%+
                </div>
                <div className="mt-2 sm:mt-2.5 text-xs sm:text-sm font-extrabold text-[#0f1b33]">
                  Passing Standard
                </div>
                <div className="text-[11px] text-[#0f1b33]/80 mt-0.5">Official A4 Report Cards</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: About the School, Management, Hostel Facilities, Fee Structure & Mission */}
      <section id="about" className="px-4 sm:px-6 lg:px-8 py-6">
        <div className="max-w-[1360px] mx-auto">
          <div className="flex justify-center">
            <div className="sibaq-sec-tab px-8 sm:px-12 pt-3 pb-2 font-display text-lg sm:text-xl font-black tracking-tight text-[#0f1b33]">
              About Our Gurukulam
            </div>
          </div>

          <div className="rounded-[28px] sm:rounded-[32px] bg-[#eef1f6] px-6 sm:px-10 py-10 space-y-10">
            {/* Row 1: About Our School & Our School Management */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
              <div className="lg:col-span-6 space-y-4">
                <div className="flex items-center gap-2 text-xs font-bold text-[#0b245b]">
                  <span>About Our School</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">Established 2023</span>
                </div>
                <h2
                  className="font-display text-2xl sm:text-3xl font-black text-[#0f1b33] tracking-tight leading-tight"
                  style={{ textWrap: 'balance' }}
                >
                  A Place Where Education Meets Discipline, Safety &amp; Care
                </h2>
                <div className="space-y-3 text-sm sm:text-[15px] text-stone-700 leading-relaxed">
                  <p>
                    <strong className="text-[#0f1b33]">{schoolName}</strong> was established in{' '}
                    <strong className="tabular-nums text-[#0f1b33]">2023</strong> with the vision of
                    providing quality education, discipline, moral values, and a bright future to
                    every student.
                  </p>
                  <p>
                    Our school is committed to the overall development of students by providing a
                    positive and supportive learning environment. Along with academic excellence,
                    we focus on character building, confidence, discipline, and essential life
                    skills.
                  </p>
                  <p>
                    We believe that education is not just about academic achievements but also about
                    developing responsible, confident, and successful individuals. Guided by{' '}
                    <em>{motto}</em>, we serve students from Nursery to Class 10 with structured
                    three-term evaluations and {passPercentage}%+ passing standards.
                  </p>
                </div>
              </div>

              {/* Right Column: Our School Management + Academic Standards */}
              <div className="lg:col-span-6 space-y-6">
                <div className="rounded-[24px] bg-white border border-stone-200 p-6 sm:p-7 space-y-5">
                  <div className="flex items-baseline justify-between gap-4 border-b border-stone-200 pb-3">
                    <div>
                      <div className="text-xs font-bold text-[#0b245b]">Leadership</div>
                      <h3 className="font-display text-xl font-black text-[#0f1b33] mt-0.5">
                        Our School Management
                      </h3>
                    </div>
                    <span className="text-xs font-medium text-stone-500">Nursery – Class 10</span>
                  </div>

                  <div className="divide-y divide-stone-200">
                    {[
                      { role: 'Director', name: 'Zaffar Husain' },
                      { role: 'Principal', name: 'Dr. Mobinuddin Quraishi' },
                      { role: 'Vice Principal', name: 'Sajiya Praween' },
                    ].map((leader, idx) => (
                      <div
                        key={leader.role}
                        className="py-3.5 first:pt-1 last:pb-1 flex items-center justify-between gap-4"
                      >
                        <div className="flex items-baseline gap-3 min-w-0">
                          <span className="font-mono-num text-xs font-bold text-[#c98b0e]">
                            0{idx + 1}.
                          </span>
                          <span className="font-display text-lg font-extrabold text-[#0f1b33] truncate">
                            {leader.name}
                          </span>
                        </div>
                        <span className="text-xs font-bold text-[#0b245b] whitespace-nowrap shrink-0">
                          {leader.role}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs text-stone-600 px-1">
                  <div className="space-y-1">
                    <div className="font-extrabold text-[#0f1b33]">Complete Academic Progression</div>
                    <p className="leading-relaxed">
                      English, Hindi, Maths, Sanskrit, Science, Social Science, Computer, G.K, E.V.S,
                      Art &amp; Physical Training.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <div className="font-extrabold text-[#0f1b33]">Verified Faculty &amp; Evaluation</div>
                    <p className="leading-relaxed">
                      Middle, Half Yearly &amp; Final Year Examinations with official A4 report cards
                      and dedicated staff oversight.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Row 2: Our Hostel Facilities & Hostel Fee Structure */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-7 rounded-[24px] bg-white border border-stone-200 p-6 sm:p-8 flex flex-col justify-between space-y-5">
                <div className="space-y-2">
                  <div className="text-xs font-bold text-[#0b245b]">Residential Campus Care</div>
                  <h3 className="font-display text-2xl font-black text-[#0f1b33] tracking-tight">
                    Our Hostel Facilities
                  </h3>
                  <p className="text-sm text-stone-600 leading-relaxed">
                    Our school provides safe, comfortable, and well-managed residential facilities
                    for students. The safety, security, and well-being of every student are our top
                    priorities.
                  </p>
                </div>

                <div className="border-t border-stone-200 pt-4">
                  <div className="text-xs font-extrabold text-[#0f1b33] mb-3">
                    Key Hostel Facilities
                  </div>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 divide-y divide-stone-100 sm:divide-y-0 sm:gap-y-2.5 text-sm text-stone-700">
                    {[
                      '24×7 Security Arrangements.',
                      '24×7 CCTV Camera Surveillance.',
                      'Two Day Security Guards.',
                      'Two Night Security Guards.',
                      'Experienced Hostel Warden.',
                      'Regular Supervision and Care of Students.',
                      'Safe, Disciplined, and Student-Friendly Environment.',
                    ].map((facility, idx) => (
                      <li
                        key={facility}
                        className={`py-2 sm:py-0 flex items-baseline gap-2.5 ${
                          idx === 6 ? 'sm:col-span-2 sm:pt-1 sm:border-t sm:border-stone-100' : ''
                        }`}
                      >
                        <span className="font-mono-num text-xs font-bold text-[#c98b0e] shrink-0">
                          0{idx + 1}.
                        </span>
                        <span className="font-medium text-[#0f1b33]">{facility}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="lg:col-span-5 rounded-[24px] sibaq-hero-pattern text-white p-6 sm:p-8 flex flex-col justify-between space-y-6">
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-[#fff1b8]">Residential Fee Plan</div>
                  <h3 className="font-display text-2xl font-black text-white tracking-tight">
                    Hostel Fee Structure
                  </h3>
                  <p className="text-xs text-white/80 leading-relaxed">
                    Clear, straightforward hostel charges with supervised residential care.
                  </p>
                </div>

                <div className="divide-y divide-white/20 border-t border-b border-white/20">
                  <div className="py-5 space-y-1">
                    <div className="text-xs font-bold text-[#fff1b8]">Hostel Admission Charge</div>
                    <div className="font-display text-3xl sm:text-4xl font-black text-[#e5a91f] tabular-nums leading-none">
                      ₹4,850
                    </div>
                    <div className="text-xs text-white/85 pt-1">One-Time Admission Charge</div>
                  </div>

                  <div className="py-5 space-y-1">
                    <div className="text-xs font-bold text-[#fff1b8]">Monthly Hostel Fee</div>
                    <div className="font-display text-3xl sm:text-4xl font-black text-white tabular-nums leading-none">
                      ₹3,000 <span className="text-lg sm:text-xl font-bold text-white/85">/ Month</span>
                    </div>
                    <div className="text-xs text-white/85 pt-1">Monthly Residential Fee</div>
                  </div>
                </div>

                <div className="text-xs text-white/85 leading-relaxed">
                  Includes 24×7 warden supervision, CCTV-monitored premises, and round-the-clock
                  security guards.
                </div>
              </div>
            </div>

            {/* Row 3: Our Mission & Admissions Open Contact Strip */}
            <div className="rounded-[24px] bg-white border border-stone-200 overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
              <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-center space-y-3">
                <div className="text-xs font-bold text-[#0b245b]">Our Mission</div>
                <h3
                  className="font-display text-2xl sm:text-[28px] font-black text-[#0f1b33] tracking-tight leading-snug"
                  style={{ textWrap: 'balance' }}
                >
                  Building Bright Futures Through Education, Values, Discipline &amp; Care.
                </h3>
                <p className="text-sm sm:text-[15px] text-stone-600 leading-relaxed max-w-[58ch]">
                  We are committed to providing every student with the knowledge, confidence, and
                  guidance needed to succeed in life.
                </p>
              </div>

              <div className="lg:col-span-5 bg-[#e5a91f] text-[#0f1b33] p-6 sm:p-8 flex flex-col justify-between space-y-4">
                <div className="space-y-1.5">
                  <div className="text-xs font-extrabold text-[#0b245b]">
                    {isAdmissionOpen ? 'Contact Us · Admissions Open!' : 'Contact Us'}
                  </div>
                  <div className="font-display text-lg font-black leading-snug text-[#0f1b33]">
                    SWAMI VIVEKANAND GURUKULAM RESIDENTIAL SCHOOL
                  </div>
                  <p className="text-xs font-semibold text-[#0f1b33]/85 leading-relaxed">
                    For Admission Enquiries and Further Information, Please Contact Us.
                  </p>
                </div>

                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-2.5">
                    <a
                      href="tel:6299345370"
                      className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0b245b] text-white text-sm font-extrabold font-mono-num hover:bg-[#081b45] transition-colors whitespace-nowrap"
                    >
                      <Phone className="w-4 h-4 text-[#e5a91f] shrink-0" />
                      6299345370
                    </a>
                    <a
                      href="tel:8409503992"
                      className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0b245b] text-white text-sm font-extrabold font-mono-num hover:bg-[#081b45] transition-colors whitespace-nowrap"
                    >
                      <Phone className="w-4 h-4 text-[#e5a91f] shrink-0" />
                      8409503992
                    </a>
                  </div>
                  <WhatsAppActionLink variant="solid" className="w-full" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Examination Schedule */}
      <section id="examinations" className="px-4 sm:px-6 lg:px-8 py-8">
        <div className="max-w-[1360px] mx-auto space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-xs font-extrabold text-[#0b245b]">Academic Calendar</div>
              <h2 className="font-display text-2xl sm:text-3xl font-black text-[#0f1b33] tracking-tight mt-0.5">
                Examination Schedule ({defaultSession})
              </h2>
            </div>
            <div className="flex items-center gap-3">
              <WhatsAppActionLink variant="inline" />
              <button
                type="button"
                onClick={() => onOpenLogin('school')}
                className="text-sm font-bold text-[#0b245b] hover:underline cursor-pointer whitespace-nowrap"
              >
                Staff Portal Sign In
              </button>
            </div>
          </div>

          {/* Phone Card List */}
          <div className="md:hidden space-y-3">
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
              <div
                key={`mob-${exam.id}`}
                className="rounded-2xl border border-stone-200 bg-white p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="font-bold text-sm text-[#0f1b33] truncate">{exam.name}</div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-600">
                    <span className="tabular-nums">{exam.session}</span>
                    <span aria-hidden="true">·</span>
                    <span>{exam.classesScope}</span>
                  </div>
                  <div className="inline-flex items-center gap-1.5 font-mono-num text-xs text-stone-700 pt-0.5">
                    <Calendar className="w-3.5 h-3.5 text-[#0b245b]" />
                    {exam.examDate}
                  </div>
                </div>
                <span
                  className={`text-xs font-extrabold shrink-0 ${
                    exam.status === 'Completed'
                      ? 'text-emerald-700'
                      : exam.status === 'Ongoing'
                        ? 'text-[#0b245b]'
                        : 'text-amber-700'
                  }`}
                >
                  {exam.status}
                </span>
              </div>
            ))}
          </div>

          {/* Tablet & Laptop Table */}
          <div className="hidden md:block overflow-x-auto border border-stone-200 rounded-[24px] bg-white">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-[#0f1b33] text-white text-xs font-bold">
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
                  <tr key={exam.id} className="hover:bg-blue-50/45 transition-colors">
                    <td className="py-4 px-5 font-bold text-[#0f1b33]">{exam.name}</td>
                    <td className="py-4 px-5 text-stone-600 tabular-nums">{exam.session}</td>
                    <td className="py-4 px-5 text-stone-600">{exam.classesScope}</td>
                    <td className="py-4 px-5 font-mono-num text-xs text-stone-700 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[#0b245b]" />
                        {exam.examDate}
                      </span>
                    </td>
                    <td className="py-4 px-5 text-right whitespace-nowrap">
                      <span
                        className={`text-xs font-extrabold ${
                          exam.status === 'Completed'
                            ? 'text-emerald-700'
                            : exam.status === 'Ongoing'
                              ? 'text-[#0b245b]'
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

      <PublicWebsiteSections
        onOpenPost={(slug) => {
          if (onOpenPost) {
            onOpenPost(slug);
          } else {
            window.history.pushState({}, '', `/post/${encodeURIComponent(slug)}`);
          }
        }}
      />

      <PublicSchoolVideosSection />

      {/* Quiet Institutional Footer on Fingerprint Security Paper */}
      <footer id="contact" className="mt-auto px-3.5 sm:px-6 lg:px-8 pb-6 pt-4 pb-safe">
        <div className="max-w-[1360px] mx-auto rounded-[24px] sm:rounded-[28px] svn-security-paper border-2 border-[#0b245b]/15 shadow-sm text-[#0f1b33] px-5 sm:px-10 py-7 sm:py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-5 sm:gap-6">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-full overflow-hidden bg-white p-0.5 border-2 border-[#e5a91f] shrink-0 shadow-xs">
              {!logoErr ? (
                <img
                  src={SCHOOL_EMBLEM_URL}
                  alt="Gurukulam School Crest"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain rounded-full"
                />
              ) : (
                <BookOpen className="w-6 h-6 text-[#0b245b] m-auto mt-2" />
              )}
            </div>
            <div>
              <div className="font-display text-sm font-black text-[#0b245b]">{schoolName}</div>
              <div className="text-xs text-slate-600 font-medium mt-0.5">
                {address} · Affiliation No. {affiliationNo} · Helpline: 6299345370 / 8409503992
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 sm:gap-5 text-xs font-semibold text-slate-700">
            <a href="#campus" className="hover:text-[#0b245b] transition-colors">
              Campus
            </a>
            <a href="#highlights" className="hover:text-[#0b245b] transition-colors">
              Highlights
            </a>
            <a href="#about" className="hover:text-[#0b245b] transition-colors">
              About
            </a>
            <a href="#examinations" className="hover:text-[#0b245b] transition-colors">
              Examinations
            </a>
            {onOpenLegal && (
              <>
                <button
                  type="button"
                  onClick={() => onOpenLegal('terms')}
                  className="hover:text-[#0b245b] transition-colors cursor-pointer"
                >
                  Terms
                </button>
                <button
                  type="button"
                  onClick={() => onOpenLegal('privacy')}
                  className="hover:text-[#0b245b] transition-colors cursor-pointer"
                >
                  Privacy Policy
                </button>
              </>
            )}
            <WhatsAppActionLink variant="footer" />
            <button
              type="button"
              onClick={() => onOpenLogin('fee')}
              className="text-emerald-700 font-bold hover:text-emerald-800 transition-colors cursor-pointer"
            >
              Fee Dashboard
            </button>
            <button
              type="button"
              onClick={() => onOpenLogin('school')}
              className="text-[#0b245b] bg-[#e5a91f]/25 hover:bg-[#e5a91f]/40 px-3 py-1 rounded-full font-extrabold transition-colors cursor-pointer"
            >
              Portal Login
            </button>
          </div>
        </div>
      </footer>

      {/* Signature Sibaq Overlay Navigation Menu */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#071940]/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setMenuOpen(false)}
        >
          <div
            className="relative w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-t-[28px] sm:rounded-[30px] sibaq-hero-pattern text-white p-5 sm:p-8 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] sm:pb-8 shadow-2xl border border-white/25"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setMenuOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-5 right-5 w-10 h-10 rounded-full bg-[#e5a91f] text-[#0f1b33] hover:bg-[#f2ba34] flex items-center justify-center transition-transform hover:rotate-90 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="text-xs font-bold text-[#fff1b8] mb-5">{shortName} · Navigation</div>

            <nav className="space-y-2">
              {[
                { num: '01', label: 'Campus', href: '#campus' },
                { num: '02', label: 'Highlights', href: '#highlights' },
                { num: '03', label: 'About School', href: '#about' },
                { num: '04', label: 'Examinations', href: '#examinations' },
                { num: '05', label: 'Notices', href: '#notices' },
                { num: '06', label: 'Homework', href: '#homework' },
                { num: '07', label: 'Photo Gallery', href: '#gallery' },
              ].map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setMenuOpen(false)}
                  className="group flex items-center justify-between py-2.5 px-3 rounded-2xl hover:bg-white/12 transition-colors"
                >
                  <span className="flex items-baseline gap-3">
                    <span className="font-mono-num text-xs font-bold text-[#e5a91f]">
                      {link.num}
                    </span>
                    <span className="font-display text-2xl font-black text-white group-hover:translate-x-1 transition-transform">
                      {link.label}
                    </span>
                  </span>
                  <span className="w-7 h-7 rounded-full bg-[#e5a91f] text-[#0f1b33] flex items-center justify-center">
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </a>
              ))}

              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenLogin('school');
                  }}
                  className="w-full flex items-center justify-between py-3 px-4 rounded-2xl bg-[#e5a91f] text-[#0f1b33] hover:bg-[#f2ba34] transition-colors cursor-pointer"
                >
                  <span className="flex items-baseline gap-3">
                    <span className="font-mono-num text-xs font-extrabold">05</span>
                    <span className="font-display text-lg font-black">Portal Login</span>
                  </span>
                  <span className="w-7 h-7 rounded-full bg-[#0b245b] text-white flex items-center justify-center">
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenLogin('fee');
                  }}
                  className="w-full flex items-center justify-between py-3 px-4 rounded-2xl bg-emerald-600 text-white hover:bg-emerald-700 transition-colors cursor-pointer"
                >
                  <span className="flex items-baseline gap-2.5">
                    <span className="font-mono-num text-xs font-extrabold text-[#fff1b8]">06</span>
                    <span className="font-display text-lg font-black">Fee Dashboard</span>
                  </span>
                  <span className="w-7 h-7 rounded-full bg-white text-emerald-700 flex items-center justify-center">
                    <IndianRupee className="w-3.5 h-3.5" />
                  </span>
                </button>
                {isStudentLoginEnabled && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenLogin('student');
                    }}
                    className="w-full sm:col-span-2 flex items-center justify-between py-3 px-4 rounded-2xl bg-[#1d4ed8] text-white hover:bg-[#1e40af] transition-colors cursor-pointer"
                  >
                    <span className="flex items-baseline gap-2.5">
                      <span className="font-mono-num text-xs font-extrabold text-[#fff1b8]">07</span>
                      <span className="font-display text-lg font-black">Student Login</span>
                    </span>
                    <span className="w-7 h-7 rounded-full bg-white text-[#1d4ed8] flex items-center justify-center">
                      <GraduationCap className="w-3.5 h-3.5" />
                    </span>
                  </button>
                )}
              </div>
              {onOpenAdmission && isAdmissionOpen && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenAdmission();
                  }}
                  className="mt-2.5 w-full flex items-center justify-between py-3 px-4 rounded-2xl bg-white text-[#0b245b] hover:bg-[#fff1b8] transition-colors cursor-pointer"
                >
                  <span className="flex items-baseline gap-2.5">
                    <span className="font-mono-num text-xs font-extrabold text-[#0b245b]">07</span>
                    <span className="font-display text-lg font-black">Online Admission</span>
                  </span>
                  <span className="w-7 h-7 rounded-full bg-[#0b245b] text-[#e5a91f] flex items-center justify-center">
                    <GraduationCap className="w-3.5 h-3.5" />
                  </span>
                </button>
              )}
              <div className="pt-1">
                <WhatsAppActionLink
                  variant="menu"
                  onClick={() => setMenuOpen(false)}
                  className="w-full min-h-[46px] rounded-2xl text-base"
                />
              </div>
            </nav>
          </div>
        </div>
      )}

      <WhatsAppActionLink variant="floating" />
    </div>
  );
};
