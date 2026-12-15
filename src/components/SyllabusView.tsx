import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Edit3,
  FileSpreadsheet,
  FolderPlus,
  Layers,
  List,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  AuthUser,
  DEFAULT_CLASS_NAMES,
  getClassSubjectConfigs,
  normalizeClassName,
  SCHOOL_EMBLEM_URL,
  SchoolClass,
  SchoolSettings,
  SyllabusEntry,
  SyllabusStatus,
  SyllabusTerm,
  TeacherRecord,
  todayIsoDate,
} from '../types/school';
import {
  deleteClassSyllabusApi,
  deleteSyllabusEntryApi,
  saveSyllabusBulkApi,
  saveSyllabusEntryApi,
  updateSyllabusStatusApi,
} from '../services/apiClient';
import { MobileActionMenu } from './MobileActionMenu';

interface SyllabusViewProps {
  authUser: AuthUser;
  classes: SchoolClass[];
  teachers: TeacherRecord[];
  settings: SchoolSettings;
  syllabus: SyllabusEntry[];
  onRefreshData: () => Promise<void>;
}

const SYLLABUS_TERMS: SyllabusTerm[] = [
  'Term 1',
  'Half Yearly',
  'Term 2',
  'Final Exam',
  'Annual',
];

const SYLLABUS_STATUSES: SyllabusStatus[] = ['Pending', 'In Progress', 'Completed'];

const ACADEMIC_MONTHS = [
  'April',
  'May',
  'June - July',
  'August',
  'September',
  'October',
  'November',
  'December',
  'January',
  'February',
  'March',
];

interface StarterChapterSeed {
  subject: string;
  unitNo: string;
  chapterTitle: string;
  topics: string;
  term: SyllabusTerm;
  targetMonth: string;
  bookName: string;
  periodsRequired: number;
}

/**
 * Generates an authentic, class-appropriate NCERT/CBSE starter syllabus tailored to the
 * exact class level (Nursery, LKG, UKG, Primary 1-5, Middle 6-8, Secondary 9-10)
 * when the Super Admin explicitly clicks "Load Starter Syllabus".
 */
function buildClassStarterChapters(
  className: string,
  configuredSubjects: string[]
): StarterChapterSeed[] {
  const norm = normalizeClassName(className);
  const subjectsLower = new Set(configuredSubjects.map((s) => s.trim().toLowerCase()));
  const hasSubject = (key: string) =>
    subjectsLower.size === 0 ||
    Array.from(subjectsLower).some((s) => s.includes(key));

  if (norm === 'NURSERY') {
    return [
      {
        subject: 'English',
        unitNo: 'Unit 1',
        chapterTitle: 'Pre-Writing Strokes & Capital Letters (A - M)',
        topics: 'Standing, sleeping & slanting lines, curves, recognition and tracing of letters A to M, phonics sounds',
        term: 'Half Yearly',
        targetMonth: 'April - August',
        bookName: 'My First ABC Picture Book',
        periodsRequired: 18,
      },
      {
        subject: 'English',
        unitNo: 'Unit 2',
        chapterTitle: 'Capital Letters (N - Z) & Rhymes',
        topics: 'Letter tracing N to Z, picture-to-letter matching, Twinkle Twinkle, Johnny Johnny, Baa Baa Black Sheep',
        term: 'Final Exam',
        targetMonth: 'October - February',
        bookName: 'My First ABC Picture Book',
        periodsRequired: 18,
      },
      {
        subject: 'Hindi',
        unitNo: 'इकाई 1',
        chapterTitle: 'स्वर पहचान एवं लेखन (अ से अः)',
        topics: 'चित्र देखकर स्वर पहचानना, बिंदु मिलाकर लिखना, बालगीत (मछली जल की रानी है)',
        term: 'Half Yearly',
        targetMonth: 'April - September',
        bookName: 'अक्षर ज्ञान (नर्सरी)',
        periodsRequired: 16,
      },
      {
        subject: 'Maths',
        unitNo: 'Unit 1',
        chapterTitle: 'Pre-Math Concepts & Counting (1 - 20)',
        topics: 'Big/Small, Tall/Short, Heavy/Light, oral & written counting 1 to 20, count and match objects',
        term: 'Half Yearly',
        targetMonth: 'April - September',
        bookName: 'Fun With Numbers (Nursery)',
        periodsRequired: 18,
      },
      {
        subject: 'Maths',
        unitNo: 'Unit 2',
        chapterTitle: 'Counting (21 - 50) & Basic Shapes',
        topics: 'Counting 21 to 50, missing numbers, circle, square, triangle & star identification',
        term: 'Final Exam',
        targetMonth: 'October - February',
        bookName: 'Fun With Numbers (Nursery)',
        periodsRequired: 16,
      },
      {
        subject: 'G.K',
        unitNo: 'Unit 1',
        chapterTitle: 'Myself, Colours, Fruits & Animals',
        topics: 'My name, body parts, primary colours, common fruits, vegetables, domestic & wild animals',
        term: 'Annual',
        targetMonth: 'April - February',
        bookName: 'Picture Dictionary',
        periodsRequired: 12,
      },
    ];
  }

  if (norm === 'CLASS L.K.G' || norm === 'CLASS U.K.G') {
    const isUkg = norm === 'CLASS U.K.G';
    return [
      {
        subject: 'English',
        unitNo: 'Unit 1',
        chapterTitle: isUkg
          ? 'Cursive Writing, Vowels & Three-Letter Words'
          : 'Capital & Small Letters (Aa - Zz) & Phonics',
        topics: isUkg
          ? 'A, E, I, O, U vowel sound words, use of a/an, this/that, reading simple sentences'
          : 'Cursive strokes, matching capital to small letters, two-letter sight words, rhymes',
        term: 'Half Yearly',
        targetMonth: 'April - September',
        bookName: isUkg ? 'English Primer (UKG)' : 'English Workbook (LKG)',
        periodsRequired: 20,
      },
      {
        subject: 'English',
        unitNo: 'Unit 2',
        chapterTitle: isUkg
          ? 'Action Words, Opposites & Short Sentences'
          : 'Three-Letter Phonics Words & Picture Reading',
        topics: isUkg
          ? 'One and Many, in/on/under, opposite words, Days of the week, My School (5 lines)'
          : 'CVC words (cat, bat, pen, sun), rhyming words, oral storytelling & rhymes',
        term: 'Final Exam',
        targetMonth: 'October - February',
        bookName: isUkg ? 'English Primer (UKG)' : 'English Workbook (LKG)',
        periodsRequired: 20,
      },
      {
        subject: 'Hindi',
        unitNo: 'इकाई 1',
        chapterTitle: isUkg
          ? 'मात्रा ज्ञान (आ, इ, ई, उ, ऊ) एवं शब्द रचना'
          : 'स्वर और व्यंजन (अ से ज्ञ) पहचान व लेखन',
        topics: isUkg
          ? 'दो, तीन व चार अक्षर वाले शब्द, मात्रा लगाकर शब्द बनाना एवं वाक्य पढ़ना'
          : 'क से ज्ञ तक व्यंजन लेखन, दो अक्षर के बिना मात्रा वाले शब्द, कविता पाठ',
        term: 'Half Yearly',
        targetMonth: 'April - September',
        bookName: isUkg ? 'शब्द माधुरी (UKG)' : 'अक्षर माला (LKG)',
        periodsRequired: 18,
      },
      {
        subject: 'Maths',
        unitNo: 'Unit 1',
        chapterTitle: isUkg
          ? 'Numbers (1 - 200), Number Names & Place Value'
          : 'Counting (1 - 100), Before/After/Between',
        topics: isUkg
          ? 'Forward & backward counting, Tens & Ones, Greater/Smaller/Equal signs, Skip counting by 2s & 5s'
          : 'Counting 1 to 100, number names 1 to 20, what comes before/after/between, basic shapes',
        term: 'Half Yearly',
        targetMonth: 'April - September',
        bookName: isUkg ? 'Step-by-Step Maths (UKG)' : 'Number Magic (LKG)',
        periodsRequired: 20,
      },
      {
        subject: 'Maths',
        unitNo: 'Unit 2',
        chapterTitle: isUkg
          ? 'Simple Addition, Subtraction & Time Basics'
          : 'Single-Digit Addition & Picture Subtraction',
        topics: isUkg
          ? 'Single & two-digit addition/subtraction without carry, reading o-clock time, tables of 2 & 3'
          : 'Adding objects up to 10, subtracting objects, patterns, money coins introduction',
        term: 'Final Exam',
        targetMonth: 'October - February',
        bookName: isUkg ? 'Step-by-Step Maths (UKG)' : 'Number Magic (LKG)',
        periodsRequired: 20,
      },
      {
        subject: 'E.V.S',
        unitNo: 'Unit 1',
        chapterTitle: 'My Family, Seasons, Transport & Good Habits',
        topics: 'Parts of body, family members, community helpers, modes of transport, seasons & cleanliness',
        term: 'Annual',
        targetMonth: 'April - February',
        bookName: 'My World Picture Book',
        periodsRequired: 14,
      },
    ];
  }

  const classNumMatch = norm.match(/CLASS\s+(\d+)/);
  const classNum = classNumMatch ? Number(classNumMatch[1]) : 1;

  // Primary Classes 1 - 5
  if (classNum >= 1 && classNum <= 5) {
    const seeds: StarterChapterSeed[] = [
      {
        subject: 'English',
        unitNo: 'Ch-1',
        chapterTitle: `Prose, Poem & Comprehension (Level ${classNum})`,
        topics: 'Reading comprehension, new vocabulary, question-answers, sentence framing & pronunciation',
        term: 'Term 1',
        targetMonth: 'April - May',
        bookName: `NCERT Marigold / Santoor - Class ${classNum}`,
        periodsRequired: 12,
      },
      {
        subject: 'English',
        unitNo: 'Ch-2',
        chapterTitle: 'English Grammar: Nouns, Pronouns & Verbs',
        topics: 'Parts of speech, singular-plural, gender, punctuation, short paragraph & letter writing',
        term: 'Half Yearly',
        targetMonth: 'July - September',
        bookName: `Grammar & Composition - Class ${classNum}`,
        periodsRequired: 14,
      },
      {
        subject: 'English',
        unitNo: 'Ch-3',
        chapterTitle: 'Tenses, Adjectives & Story Writing',
        topics: 'Simple present/past/future tense, describing words, prepositions, unseen passage & application',
        term: 'Final Exam',
        targetMonth: 'November - February',
        bookName: `NCERT Marigold / Santoor - Class ${classNum}`,
        periodsRequired: 14,
      },
      {
        subject: 'Hindi',
        unitNo: 'पाठ-1',
        chapterTitle: `कविता एवं कहानी पाठ (कक्षा ${classNum})`,
        topics: 'शब्दार्थ, प्रश्नोत्तर, शुद्ध उच्चारण, सुलेख एवं पाठ आधारित अभ्यास कार्य',
        term: 'Half Yearly',
        targetMonth: 'April - August',
        bookName: `रिमझिम / वीणा - कक्षा ${classNum}`,
        periodsRequired: 14,
      },
      {
        subject: 'Hindi',
        unitNo: 'पाठ-2',
        chapterTitle: 'हिंदी व्याकरण: संज्ञा, सर्वनाम, विलोम व निबंध',
        topics: 'भाषा और वर्ण, लिंग, वचन, पर्यायवाची, मुहावरे, पत्र लेखन एवं अनुच्छेद लेखन',
        term: 'Final Exam',
        targetMonth: 'October - February',
        bookName: `हिंदी व्याकरण - कक्षा ${classNum}`,
        periodsRequired: 14,
      },
      {
        subject: 'Maths',
        unitNo: 'Ch-1',
        chapterTitle:
          classNum <= 2
            ? 'Numbers, Place Value, Addition & Subtraction'
            : 'Large Numbers, Four Operations & Word Problems',
        topics:
          classNum <= 2
            ? 'Expanded form, carry-over addition, borrowing subtraction, mental math & tables'
            : 'Indian & International place value, multiplication, division, BODMAS & multi-step word problems',
        term: 'Half Yearly',
        targetMonth: 'April - August',
        bookName: `NCERT Maths Magic - Class ${classNum}`,
        periodsRequired: 18,
      },
      {
        subject: 'Maths',
        unitNo: 'Ch-2',
        chapterTitle:
          classNum <= 2
            ? 'Shapes, Measurement, Time & Money'
            : 'Fractions, Decimals, Geometry, Perimeter & Area',
        topics:
          classNum <= 2
            ? '2D/3D shapes, length/weight/capacity basics, reading clock, calendar & Indian currency'
            : 'Types of fractions, decimal operations, angles, triangles, perimeter, area & data handling',
        term: 'Final Exam',
        targetMonth: 'October - February',
        bookName: `NCERT Maths Magic - Class ${classNum}`,
        periodsRequired: 18,
      },
    ];

    if (hasSubject('evs') || hasSubject('e.v.s') || classNum <= 3) {
      seeds.push({
        subject: hasSubject('science') && classNum >= 4 ? 'Science' : 'E.V.S',
        unitNo: 'Ch-1',
        chapterTitle: 'Living World, Plants, Animals & Human Body',
        topics: 'Parts of plants, food & nutrition, shelter, water conservation, our environment & hygiene',
        term: 'Half Yearly',
        targetMonth: 'April - September',
        bookName: `Looking Around (EVS) - Class ${classNum}`,
        periodsRequired: 14,
      });
    }
    if (classNum >= 4 || hasSubject('science')) {
      seeds.push({
        subject: 'Science',
        unitNo: 'Ch-2',
        chapterTitle: 'Matter, Force, Energy & Solar System',
        topics: 'States of matter, simple machines, light & shadow, earth & solar system, natural resources',
        term: 'Final Exam',
        targetMonth: 'October - February',
        bookName: `Living Science - Class ${classNum}`,
        periodsRequired: 14,
      });
    }
    if (classNum >= 3 || hasSubject('social')) {
      seeds.push({
        subject: 'Social Science',
        unitNo: 'Ch-1',
        chapterTitle: 'Our Country India, Maps & Civic Duties',
        topics: 'Physical divisions of India, states & capitals, transport, communication & good citizenship',
        term: 'Annual',
        targetMonth: 'July - January',
        bookName: `Our Social World - Class ${classNum}`,
        periodsRequired: 12,
      });
    }
    if (hasSubject('computer')) {
      seeds.push({
        subject: 'Computer',
        unitNo: 'Ch-1',
        chapterTitle: 'Computer Basics, MS Paint, Word & Internet Safety',
        topics: 'Input/Output devices, keyboard shortcuts, drawing & formatting documents, cyber awareness',
        term: 'Annual',
        targetMonth: 'April - February',
        bookName: `IT & Computer Planet - Class ${classNum}`,
        periodsRequired: 10,
      });
    }
    if (hasSubject('g.k') || hasSubject('gk')) {
      seeds.push({
        subject: 'G.K',
        unitNo: 'Unit 1',
        chapterTitle: 'India Heritage, Science Facts & Current Affairs',
        topics: 'National symbols, famous personalities, sports, monuments, quizzes & logical reasoning',
        term: 'Annual',
        targetMonth: 'April - February',
        bookName: `Knowledge Quest - Class ${classNum}`,
        periodsRequired: 10,
      });
    }
    return seeds;
  }

  // Middle & Secondary Classes 6 - 10
  const isSecondary = classNum >= 9;
  const upperSeeds: StarterChapterSeed[] = [
    {
      subject: 'English',
      unitNo: 'Unit 1',
      chapterTitle: isSecondary
        ? 'Literature Reader, Poetry & Analytical Unseen Passages'
        : 'Prose, Poetry & Reading Comprehension',
      topics: isSecondary
        ? 'Theme analysis, poetic devices, reference-to-context, discursive & factual comprehension passages'
        : 'Detailed prose lessons, poem appreciation, vocabulary enrichment, comprehension & summary writing',
      term: 'Half Yearly',
      targetMonth: 'April - September',
      bookName: isSecondary ? `NCERT Beehive / First Flight - Class ${classNum}` : `NCERT Honeysuckle / Poorvi - Class ${classNum}`,
      periodsRequired: 18,
    },
    {
      subject: 'English',
      unitNo: 'Unit 2',
      chapterTitle: 'Applied Grammar, Formal Letters & Analytical Writing',
      topics: 'Tenses, modals, active-passive voice, reported speech, determiners, formal letters & essays',
      term: 'Final Exam',
      targetMonth: 'October - February',
      bookName: `English Grammar & Composition - Class ${classNum}`,
      periodsRequired: 16,
    },
    {
      subject: 'Hindi',
      unitNo: 'खंड-क',
      chapterTitle: isSecondary
        ? 'गद्य-पद्य संकलन (क्षितिज / कृतिका) एवं रचनात्मक लेखन'
        : 'वसंत / मल्हार पाठ संकलन एवं व्याकरण',
      topics: 'संदर्भ सहित व्याख्या, समास, संधि, अलंकार, वाक्य भेद, औपचारिक पत्र एवं निबंध लेखन',
      term: 'Annual',
      targetMonth: 'April - February',
      bookName: isSecondary ? `NCERT क्षितिज भाग - कक्षा ${classNum}` : `NCERT वसंत - कक्षा ${classNum}`,
      periodsRequired: 18,
    },
    {
      subject: 'Maths',
      unitNo: 'Ch-1',
      chapterTitle: isSecondary
        ? 'Number Systems, Polynomials & Linear/Quadratic Equations'
        : 'Integers, Fractions, Rational Numbers & Algebraic Expressions',
      topics: isSecondary
        ? 'Real numbers, Euclid/prime factorization, zeroes of polynomials, algebraic identities & pair of linear equations'
        : 'Properties of rational numbers, exponents & powers, algebraic identities, linear equations in one variable',
      term: 'Half Yearly',
      targetMonth: 'April - September',
      bookName: `NCERT Mathematics - Class ${classNum}`,
      periodsRequired: 24,
    },
    {
      subject: 'Maths',
      unitNo: 'Ch-2',
      chapterTitle: isSecondary
        ? 'Geometry, Trigonometry, Mensuration, Statistics & Probability'
        : 'Geometry, Mensuration, Comparing Quantities & Data Handling',
      topics: isSecondary
        ? 'Triangles, circles, coordinate geometry, trigonometric ratios, surface area & volume, mean/median/mode & probability'
        : 'Lines & angles, congruence of triangles, percentage/profit-loss, area & volume, bar graphs & pie charts',
      term: 'Final Exam',
      targetMonth: 'October - February',
      bookName: `NCERT Mathematics - Class ${classNum}`,
      periodsRequired: 24,
    },
    {
      subject: 'Science',
      unitNo: 'Unit 1',
      chapterTitle: isSecondary
        ? 'Physics & Chemistry: Chemical Reactions, Acids-Bases, Motion & Optics'
        : 'Nutrition, Materials, Heat, Light & Electric Circuits',
      topics: isSecondary
        ? 'Balanced chemical equations, metals & non-metals, laws of motion / reflection & refraction, electricity & magnetism'
        : 'Physical & chemical changes, acids/bases/salts, light reflection, electric current & effects, force & pressure',
      term: 'Half Yearly',
      targetMonth: 'April - September',
      bookName: `NCERT Science - Class ${classNum}`,
      periodsRequired: 22,
    },
    {
      subject: 'Science',
      unitNo: 'Unit 2',
      chapterTitle: isSecondary
        ? 'Biology & Environment: Life Processes, Control, Heredity & Ecology'
        : 'Cell Structure, Microorganisms, Reproduction & Conservation',
      topics: isSecondary
        ? 'Cell / tissues, nutrition, respiration, circulation, nervous system, genetics & sustainable environment'
        : 'Microorganisms friend & foe, crop production, conservation of plants & animals, pollution control',
      term: 'Final Exam',
      targetMonth: 'October - February',
      bookName: `NCERT Science - Class ${classNum}`,
      periodsRequired: 20,
    },
    {
      subject: 'Social Science',
      unitNo: 'Unit 1',
      chapterTitle: 'History & Civics: Modern India, Constitution & Democracy',
      topics: isSecondary
        ? 'Nationalism in India & Europe, Constitutional Design, Electoral Politics, Federalism & Democratic Rights'
        : 'Ancient/Medieval/Modern Indian History, Indian Constitution, Parliament, Judiciary & Local Governance',
      term: 'Half Yearly',
      targetMonth: 'April - September',
      bookName: `NCERT History & Civics - Class ${classNum}`,
      periodsRequired: 18,
    },
    {
      subject: 'Social Science',
      unitNo: 'Unit 2',
      chapterTitle: 'Geography & Economics: Resources, Climate, Agriculture & Economy',
      topics: 'Natural resources, drainage, climate, agriculture, industries, map work & Indian economy fundamentals',
      term: 'Final Exam',
      targetMonth: 'October - February',
      bookName: `NCERT Geography & Economics - Class ${classNum}`,
      periodsRequired: 18,
    },
  ];

  if (hasSubject('sanskrit')) {
    upperSeeds.push({
      subject: 'Sanskrit',
      unitNo: 'पाठ-1',
      chapterTitle: `सुभाषितानि, गद्य पाठ एवं संस्कृत व्याकरण (कक्षा ${classNum})`,
      topics: 'श्लोक अर्थ, धातु रूप, शब्द रूप, संधि, प्रत्यय, उपसर्ग एवं सरल अनुवाद',
      term: 'Annual',
      targetMonth: 'April - February',
      bookName: `NCERT रुचिरा / शेमुषी - कक्षा ${classNum}`,
      periodsRequired: 14,
    });
  }

  if (hasSubject('computer')) {
    upperSeeds.push({
      subject: 'Computer',
      unitNo: 'Unit 1',
      chapterTitle: isSecondary
        ? 'IT Fundamentals, Spreadsheets, RDBMS & Python/HTML Basics'
        : 'HTML, Spreadsheets, Algorithms & Cyber Security',
      topics: isSecondary
        ? 'Digital documentation, formulas & charts, SQL/database tables, coding logic & digital ethics'
        : 'Web page tags, Excel formulas, flowcharts, networking basics & internet safety',
      term: 'Annual',
      targetMonth: 'April - February',
      bookName: `Information Technology - Class ${classNum}`,
      periodsRequired: 12,
    });
  }

  return upperSeeds;
}

const NEXT_STATUS_MAP: Record<SyllabusStatus, SyllabusStatus> = {
  Pending: 'In Progress',
  'In Progress': 'Completed',
  Completed: 'Pending',
};

function statusStyles(status: SyllabusStatus): string {
  if (status === 'Completed') {
    return 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100';
  }
  if (status === 'In Progress') {
    return 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100';
  }
  return 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200';
}

export const SyllabusView: React.FC<SyllabusViewProps> = ({
  authUser,
  classes,
  teachers,
  settings,
  syllabus,
  onRefreshData,
}) => {
  const isSuperAdmin = authUser.role === 'super_admin';

  // Ordered complete list of classes
  const availableClasses = useMemo(() => {
    if (!isSuperAdmin) {
      return [normalizeClassName(authUser.assignedClass)];
    }
    const base =
      classes.length > 0
        ? [...classes].sort((a, b) => a.order - b.order).map((c) => normalizeClassName(c.name))
        : DEFAULT_CLASS_NAMES.map((n) => normalizeClassName(n));
    const set = new Set<string>(base);
    DEFAULT_CLASS_NAMES.forEach((n) => set.add(normalizeClassName(n)));
    syllabus.forEach((s) => s.className && set.add(normalizeClassName(s.className)));
    return Array.from(set).filter(Boolean);
  }, [isSuperAdmin, authUser.assignedClass, classes, syllabus]);

  const [selectedClass, setSelectedClass] = useState<string>(
    () => availableClasses[0] || 'CLASS 1'
  );

  useEffect(() => {
    if (availableClasses.length > 0 && !availableClasses.includes(selectedClass)) {
      setSelectedClass(availableClasses[0]);
    }
  }, [availableClasses, selectedClass]);

  const [subjectFilter, setSubjectFilter] = useState<string>('ALL');
  const [termFilter, setTermFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<'grouped' | 'table'>('grouped');

  // Add/Edit Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formSubject, setFormSubject] = useState('');
  const [customSubject, setCustomSubject] = useState('');
  const [formUnitNo, setFormUnitNo] = useState('');
  const [formChapterTitle, setFormChapterTitle] = useState('');
  const [formTopics, setFormTopics] = useState('');
  const [formTerm, setFormTerm] = useState<SyllabusTerm>('Term 1');
  const [formMonth, setFormMonth] = useState('April');
  const [formBook, setFormBook] = useState('');
  const [formPeriods, setFormPeriods] = useState<number>(6);
  const [formTeacher, setFormTeacher] = useState('');
  const [formStatus, setFormStatus] = useState<SyllabusStatus>('Pending');
  const [formRemarks, setFormRemarks] = useState('');

  // Copy to class modal & clear confirmation
  const [copyModalOpen, setCopyModalOpen] = useState(false);
  const [copyTargetClass, setCopyTargetClass] = useState('');
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [confirmDeleteEntry, setConfirmDeleteEntry] = useState<SyllabusEntry | null>(null);

  const [saving, setSaving] = useState(false);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const showToast = (tone: 'success' | 'error', text: string) => {
    setToast({ tone, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  };

  // Per-class summary stats for the Class Switcher sidebar
  const classStatsMap = useMemo(() => {
    const map = new Map<string, { total: number; completed: number; subjects: number }>();
    const subjSetMap = new Map<string, Set<string>>();
    for (const item of syllabus) {
      const cn = normalizeClassName(item.className);
      const cur = map.get(cn) || { total: 0, completed: 0, subjects: 0 };
      cur.total += 1;
      if (item.status === 'Completed') cur.completed += 1;
      map.set(cn, cur);
      const set = subjSetMap.get(cn) || new Set<string>();
      set.add(item.subject.trim());
      subjSetMap.set(cn, set);
    }
    subjSetMap.forEach((set, cn) => {
      const cur = map.get(cn);
      if (cur) cur.subjects = set.size;
    });
    return map;
  }, [syllabus]);

  // Active class metadata & configured subjects
  const activeClassObj = useMemo(
    () => classes.find((c) => normalizeClassName(c.name) === selectedClass) || null,
    [classes, selectedClass]
  );

  const classEntries = useMemo(
    () => syllabus.filter((item) => normalizeClassName(item.className) === selectedClass),
    [syllabus, selectedClass]
  );

  const activeClassSubjects = useMemo(() => {
    const { configs } = getClassSubjectConfigs(selectedClass, classes, settings.passPercentage);
    const set = new Set<string>(configs.map((c) => c.name));
    classEntries.forEach((e) => e.subject && set.add(e.subject));
    return Array.from(set);
  }, [selectedClass, classes, settings.passPercentage, classEntries]);

  // Filtered entries for display
  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return classEntries.filter((item) => {
      if (subjectFilter !== 'ALL' && item.subject !== subjectFilter) return false;
      if (termFilter !== 'ALL' && item.term !== termFilter) return false;
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (q) {
        const hay = `${item.subject} ${item.unitNo} ${item.chapterTitle} ${item.topics} ${item.bookName} ${item.teacherName} ${item.targetMonth}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [classEntries, subjectFilter, termFilter, statusFilter, searchQuery]);

  // Grouped by subject
  const groupedBySubject = useMemo(() => {
    const map = new Map<string, SyllabusEntry[]>();
    for (const item of filteredEntries) {
      const list = map.get(item.subject) || [];
      list.push(item);
      map.set(item.subject, list);
    }
    return Array.from(map.entries()).sort((a, b) => {
      const ia = activeClassSubjects.indexOf(a[0]);
      const ib = activeClassSubjects.indexOf(b[0]);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a[0].localeCompare(b[0]);
    });
  }, [filteredEntries, activeClassSubjects]);

  // Active class KPI metrics
  const classSummary = useMemo(() => {
    const total = classEntries.length;
    const completed = classEntries.filter((e) => e.status === 'Completed').length;
    const inProgress = classEntries.filter((e) => e.status === 'In Progress').length;
    const pending = total - completed - inProgress;
    const subjectsCovered = new Set(classEntries.map((e) => e.subject)).size;
    const totalPeriods = classEntries.reduce((sum, e) => sum + (e.periodsRequired || 0), 0);
    const completionPct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return {
      total,
      completed,
      inProgress,
      pending,
      subjectsCovered,
      totalPeriods,
      completionPct,
    };
  }, [classEntries]);

  const openAddModal = (presetSubject?: string) => {
    const defaultSubj = presetSubject || (subjectFilter !== 'ALL' ? subjectFilter : activeClassSubjects[0] || 'English');
    const existingForSubj = classEntries.filter((e) => e.subject === defaultSubj).length;
    setEditingId(null);
    setFormSubject(activeClassSubjects.includes(defaultSubj) ? defaultSubj : '__CUSTOM__');
    setCustomSubject(activeClassSubjects.includes(defaultSubj) ? '' : defaultSubj);
    setFormUnitNo(`Ch-${existingForSubj + 1}`);
    setFormChapterTitle('');
    setFormTopics('');
    setFormTerm(termFilter !== 'ALL' ? (termFilter as SyllabusTerm) : 'Term 1');
    setFormMonth('April');
    setFormBook('');
    setFormPeriods(6);
    setFormTeacher(activeClassObj?.classTeacher || '');
    setFormStatus('Pending');
    setFormRemarks('');
    setModalOpen(true);
  };

  const openEditModal = (entry: SyllabusEntry) => {
    setEditingId(entry.id);
    if (activeClassSubjects.includes(entry.subject)) {
      setFormSubject(entry.subject);
      setCustomSubject('');
    } else {
      setFormSubject('__CUSTOM__');
      setCustomSubject(entry.subject);
    }
    setFormUnitNo(entry.unitNo);
    setFormChapterTitle(entry.chapterTitle);
    setFormTopics(entry.topics);
    setFormTerm(entry.term);
    setFormMonth(entry.targetMonth || 'April');
    setFormBook(entry.bookName);
    setFormPeriods(entry.periodsRequired || 6);
    setFormTeacher(entry.teacherName);
    setFormStatus(entry.status);
    setFormRemarks(entry.remarks);
    setModalOpen(true);
  };

  const handleSaveChapter = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedSubject =
      formSubject === '__CUSTOM__' ? customSubject.trim() : formSubject.trim();
    if (!resolvedSubject) {
      showToast('error', 'Please select or enter a subject name.');
      return;
    }
    if (!formChapterTitle.trim()) {
      showToast('error', 'Please enter a chapter or unit title.');
      return;
    }

    setSaving(true);
    try {
      await saveSyllabusEntryApi({
        id: editingId || undefined,
        className: selectedClass,
        subject: resolvedSubject,
        unitNo: formUnitNo.trim(),
        chapterTitle: formChapterTitle.trim(),
        topics: formTopics.trim(),
        term: formTerm,
        targetMonth: formMonth.trim(),
        bookName: formBook.trim(),
        periodsRequired: Math.max(1, Number(formPeriods) || 6),
        status: formStatus,
        teacherName: formTeacher.trim(),
        remarks: formRemarks.trim(),
        session: settings.defaultSession || '2026-27',
      });
      await onRefreshData();
      setModalOpen(false);
      showToast(
        'success',
        editingId
          ? `Updated chapter in ${selectedClass} (${resolvedSubject}).`
          : `Added chapter to ${selectedClass} (${resolvedSubject}).`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to save syllabus chapter.');
    } finally {
      setSaving(false);
    }
  };

  const handleCycleStatus = async (entry: SyllabusEntry) => {
    if (updatingStatusId) return;
    const nextStatus = NEXT_STATUS_MAP[entry.status] || 'In Progress';
    setUpdatingStatusId(entry.id);
    try {
      await updateSyllabusStatusApi(entry.id, nextStatus);
      await onRefreshData();
      showToast('success', `${entry.chapterTitle} marked as ${nextStatus}.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to update status.');
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteEntry) return;
    setSaving(true);
    try {
      await deleteSyllabusEntryApi(confirmDeleteEntry.id);
      await onRefreshData();
      showToast('success', `Deleted "${confirmDeleteEntry.chapterTitle}" from ${selectedClass}.`);
      setConfirmDeleteEntry(null);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to delete chapter.');
    } finally {
      setSaving(false);
    }
  };

  const handleLoadStarterSyllabus = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const seeds = buildClassStarterChapters(selectedClass, activeClassSubjects);
      await saveSyllabusBulkApi(
        seeds.map((s) => ({
          className: selectedClass,
          subject: s.subject,
          unitNo: s.unitNo,
          chapterTitle: s.chapterTitle,
          topics: s.topics,
          term: s.term,
          targetMonth: s.targetMonth,
          bookName: s.bookName,
          periodsRequired: s.periodsRequired,
          status: 'Pending' as SyllabusStatus,
          teacherName: activeClassObj?.classTeacher || '',
          remarks: '',
          session: settings.defaultSession || '2026-27',
        }))
      );
      await onRefreshData();
      showToast(
        'success',
        `Loaded ${seeds.length} NCERT/CBSE starter syllabus chapters for ${selectedClass}.`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to load starter syllabus.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopySyllabusToClass = async () => {
    if (!copyTargetClass || copyTargetClass === selectedClass || classEntries.length === 0) return;
    setSaving(true);
    try {
      await saveSyllabusBulkApi(
        classEntries.map((item) => ({
          className: copyTargetClass,
          subject: item.subject,
          unitNo: item.unitNo,
          chapterTitle: item.chapterTitle,
          topics: item.topics,
          term: item.term,
          targetMonth: item.targetMonth,
          bookName: item.bookName,
          periodsRequired: item.periodsRequired,
          status: 'Pending' as SyllabusStatus,
          teacherName: '',
          remarks: item.remarks,
          session: settings.defaultSession || '2026-27',
        }))
      );
      await onRefreshData();
      setCopyModalOpen(false);
      showToast(
        'success',
        `Copied ${classEntries.length} chapters from ${selectedClass} to ${copyTargetClass}.`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Failed to copy syllabus.');
    } finally {
      setSaving(false);
    }
  };

  const handleClearClassSyllabus = async () => {
    setSaving(true);
    try {
      const res = await deleteClassSyllabusApi(selectedClass);
      await onRefreshData();
      setConfirmClearOpen(false);
      showToast('success', `Cleared ${res.deletedCount} syllabus chapters for ${selectedClass}.`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to clear class syllabus.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportClassExcel = (allClassesWorkbook: boolean) => {
    const wb = XLSX.utils.book_new();
    const toSheetRows = (rows: SyllabusEntry[]) =>
      rows.map((r, idx) => ({
        'S.No': idx + 1,
        Class: r.className,
        Subject: r.subject,
        'Unit / Ch.': r.unitNo || '-',
        'Chapter Title': r.chapterTitle,
        'Topics Covered': r.topics || '-',
        Term: r.term,
        'Target Month': r.targetMonth || '-',
        'Book Name': r.bookName || '-',
        Periods: r.periodsRequired,
        Teacher: r.teacherName || '-',
        Status: r.status,
        Session: r.session,
      }));

    if (allClassesWorkbook && isSuperAdmin) {
      let sheetsAdded = 0;
      for (const cn of availableClasses) {
        const list = syllabus.filter((s) => normalizeClassName(s.className) === cn);
        if (list.length === 0) continue;
        const ws = XLSX.utils.json_to_sheet(toSheetRows(list));
        const safeName = cn.replace(/[\\/?*[\]]/g, '').slice(0, 31) || 'Class';
        XLSX.utils.book_append_sheet(wb, ws, safeName);
        sheetsAdded += 1;
      }
      if (sheetsAdded === 0) {
        showToast('error', 'No syllabus chapters found to export.');
        return;
      }
      XLSX.writeFile(wb, `SV_Gurukulam_All_Classes_Syllabus_${todayIsoDate()}.xlsx`);
      showToast('success', `Exported All-Classes Syllabus workbook (${sheetsAdded} class sheets).`);
      return;
    }

    if (filteredEntries.length === 0) {
      showToast('error', `No chapters available to export for ${selectedClass}.`);
      return;
    }
    const ws = XLSX.utils.json_to_sheet(toSheetRows(filteredEntries));
    const safeName = selectedClass.replace(/[\\/?*[\]]/g, '').slice(0, 31) || 'Syllabus';
    XLSX.utils.book_append_sheet(wb, ws, safeName);
    XLSX.writeFile(
      wb,
      `SV_Gurukulam_Syllabus_${selectedClass.replace(/\s+/g, '_')}_${todayIsoDate()}.xlsx`
    );
    showToast('success', `Downloaded Excel syllabus for ${selectedClass}.`);
  };

  return (
    <div className="space-y-5">
      {/* Inline Toast Feedback */}
      {toast && (
        <div
          className={`no-print rounded-2xl px-4 py-3 border text-xs sm:text-sm font-bold flex items-center justify-between gap-3 ${
            toast.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {toast.text}
          </span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-xs underline opacity-80 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top Header Strip */}
      <div className="no-print bg-white border border-slate-200/90 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5 sm:gap-4">
        <div className="flex items-start justify-between gap-3 min-w-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#0b245b] text-[#e5a91f] flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-lg sm:text-2xl font-black text-[#0b245b] tracking-tight leading-tight">
                <span className="sm:hidden">Syllabus</span>
                <span className="hidden sm:inline">Class-Wise Academic Syllabus</span>
              </h1>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 font-medium tabular-nums">
                <span>{selectedClass}</span>
                <span aria-hidden="true">·</span>
                <span>{settings.defaultSession || '2026-27'}</span>
                {activeClassObj?.classTeacher && (
                  <span className="hidden sm:inline">
                    · Class Teacher: {activeClassObj.classTeacher}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Mobile Compact Actions: Add + 3-Dots */}
          <div className="flex sm:hidden items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openAddModal()}
              className="inline-flex items-center gap-1 h-10 px-3 rounded-xl bg-[#e5a91f] hover:bg-[#f2ba34] text-[#0b245b] text-xs font-extrabold cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add
            </button>
            <MobileActionMenu
              label="Syllabus options"
              items={[
                {
                  id: 'print-syllabus',
                  label: 'Print A4 Syllabus',
                  icon: <Printer className="w-4 h-4 text-[#0b245b]" />,
                  disabled: filteredEntries.length === 0,
                  onClick: () => window.print(),
                },
                {
                  id: 'export-class-excel',
                  label: `Export ${selectedClass} Excel`,
                  icon: <FileSpreadsheet className="w-4 h-4 text-emerald-700" />,
                  tone: 'emerald',
                  disabled: filteredEntries.length === 0,
                  onClick: () => handleExportClassExcel(false),
                },
                {
                  id: 'export-all-excel',
                  label: 'Export All Classes Excel',
                  icon: <Download className="w-4 h-4 text-[#0b245b]" />,
                  hidden: !isSuperAdmin || syllabus.length === 0,
                  onClick: () => handleExportClassExcel(true),
                },
              ]}
            />
          </div>
        </div>

        {/* Desktop Full Actions */}
        <div className="hidden sm:flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => window.print()}
            disabled={filteredEntries.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-45 text-[#0b245b] text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Print A4
          </button>

          <button
            type="button"
            onClick={() => handleExportClassExcel(false)}
            disabled={filteredEntries.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-45 text-emerald-900 text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            Export {selectedClass}
          </button>

          {isSuperAdmin && syllabus.length > 0 && (
            <button
              type="button"
              onClick={() => handleExportClassExcel(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[#0b245b] text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              All Classes Excel
            </button>
          )}

          <button
            type="button"
            onClick={() => openAddModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#e5a91f] hover:bg-[#f2ba34] text-[#0b245b] text-xs font-extrabold cursor-pointer whitespace-nowrap shadow-2xs"
          >
            <Plus className="w-4 h-4" />
            Add Chapter
          </button>
        </div>
      </div>

      {/* Main Responsive Split: Separate Class Selector Rail + Selected Class Syllabus Workspace */}
      <div className="no-print grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-5 items-start">
        {/* Left Rail: Separate Syllabus Picker for Every Class */}
        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 bg-[#0b245b] text-white flex items-center justify-between">
            <span className="text-xs font-extrabold tracking-wide uppercase">
              Select Class ({availableClasses.length})
            </span>
            <Layers className="w-4 h-4 text-[#e5a91f]" />
          </div>

          <div className="p-2 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-x-visible lg:max-h-[640px] lg:overflow-y-auto">
            {availableClasses.map((cn) => {
              const stat = classStatsMap.get(cn);
              const isActive = selectedClass === cn;
              const pct = stat && stat.total > 0 ? Math.round((stat.completed / stat.total) * 100) : 0;
              return (
                <button
                  key={cn}
                  type="button"
                  onClick={() => {
                    setSelectedClass(cn);
                    setSubjectFilter('ALL');
                    setTermFilter('ALL');
                    setStatusFilter('ALL');
                    setSearchQuery('');
                  }}
                  className={`shrink-0 lg:w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#0b245b] text-white shadow-xs'
                      : 'hover:bg-slate-50 text-[#0b245b]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold truncate">{cn}</div>
                    <div
                      className={`text-[10.5px] font-semibold tabular-nums mt-0.5 ${
                        isActive ? 'text-blue-200' : 'text-slate-500'
                      }`}
                    >
                      {stat ? `${stat.total} ch · ${stat.subjects} subj` : 'No syllabus yet'}
                    </div>
                  </div>
                  {stat && stat.total > 0 && (
                    <span
                      className={`text-[10px] font-black tabular-nums px-1.5 py-0.5 rounded-md shrink-0 ${
                        isActive
                          ? 'bg-[#e5a91f] text-[#0b245b]'
                          : pct === 100
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {pct}%
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Workspace: Active Class Syllabus Details */}
        <div className="space-y-4 min-w-0">
          {/* Active Class KPI Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Total Chapters
              </div>
              <div className="mt-1 font-display text-2xl font-black text-[#0b245b] tabular-nums">
                {classSummary.total}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                {classSummary.totalPeriods} total periods
              </div>
            </div>

            <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Subjects Mapped
              </div>
              <div className="mt-1 font-display text-2xl font-black text-[#0b245b] tabular-nums">
                {classSummary.subjectsCovered}
                <span className="text-sm font-bold text-slate-400">
                  {' '}
                  / {activeClassSubjects.length}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">For {selectedClass}</div>
            </div>

            <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Completed
              </div>
              <div className="mt-1 font-display text-2xl font-black text-emerald-700 tabular-nums">
                {classSummary.completionPct}%
              </div>
              <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-emerald-600 rounded-full transition-all"
                  style={{ width: `${classSummary.completionPct}%` }}
                />
              </div>
            </div>

            <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                In Progress / Pending
              </div>
              <div className="mt-1 font-display text-2xl font-black text-amber-600 tabular-nums">
                {classSummary.inProgress}
                <span className="text-sm font-bold text-slate-400">
                  {' '}
                  / {classSummary.pending}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Click status to update</div>
            </div>
          </div>

          {/* Filter & Action Toolbar */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              <label className="space-y-1">
                <span className="block text-[11px] font-bold text-slate-500">Subject</span>
                <select
                  value={subjectFilter}
                  onChange={(e) => setSubjectFilter(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-bold text-[#0b245b]"
                >
                  <option value="ALL">All Subjects ({activeClassSubjects.length})</option>
                  {activeClassSubjects.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="block text-[11px] font-bold text-slate-500">Exam Term</span>
                <select
                  value={termFilter}
                  onChange={(e) => setTermFilter(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-bold text-[#0b245b]"
                >
                  <option value="ALL">All Terms</option>
                  {SYLLABUS_TERMS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="block text-[11px] font-bold text-slate-500">Completion Status</span>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-bold text-[#0b245b]"
                >
                  <option value="ALL">All Statuses</option>
                  {SYLLABUS_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="block text-[11px] font-bold text-slate-500">Search Topic / Chapter</span>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Chapter, topic, book..."
                    className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-semibold text-[#0b245b]"
                  />
                </div>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#eef1f6]">
                <button
                  type="button"
                  onClick={() => setViewMode('grouped')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    viewMode === 'grouped'
                      ? 'bg-[#0b245b] text-white'
                      : 'text-slate-600 hover:text-[#0b245b]'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  Subject-Wise View
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    viewMode === 'table'
                      ? 'bg-[#0b245b] text-white'
                      : 'text-slate-600 hover:text-[#0b245b]'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  Table View
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(subjectFilter !== 'ALL' ||
                  termFilter !== 'ALL' ||
                  statusFilter !== 'ALL' ||
                  searchQuery.trim() !== '') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSubjectFilter('ALL');
                      setTermFilter('ALL');
                      setStatusFilter('ALL');
                      setSearchQuery('');
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-600 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset Filters
                  </button>
                )}

                {isSuperAdmin && classEntries.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const firstOther =
                          availableClasses.find((c) => c !== selectedClass) || '';
                        setCopyTargetClass(firstOther);
                        setCopyModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-bold text-[#0b245b] cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copy to Class
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmClearOpen(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-bold text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Clear {selectedClass}
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Empty State vs Subject-Wise Cards vs Table */}
          {classEntries.length === 0 ? (
            <div className="bg-white border border-slate-200/90 rounded-2xl py-12 px-6 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-[#eef1f6] text-[#0b245b] mx-auto flex items-center justify-center">
                <FolderPlus className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h2 className="font-display text-lg font-black text-[#0b245b]">
                  No Syllabus Added Yet for {selectedClass}
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 max-w-lg mx-auto">
                  Har class ka alag syllabus yahan manage hota hai. Aap {selectedClass} ke liye
                  manual chapters add kar sakte hain ya 1 click me standard NCERT/CBSE syllabus
                  template load karke edit kar sakte hain.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => openAddModal()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0b245b] hover:bg-[#081b45] text-white text-xs font-extrabold cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-[#e5a91f]" />
                  Add First Chapter for {selectedClass}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleLoadStarterSyllabus}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#e5a91f] hover:bg-[#f2ba34] disabled:opacity-50 text-[#0b245b] text-xs font-extrabold cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  {saving ? 'Loading Syllabus...' : `Load ${selectedClass} Starter Syllabus`}
                </button>
              </div>
            </div>
          ) : filteredEntries.length === 0 ? (
            <div className="bg-white border border-slate-200/90 rounded-2xl py-10 px-6 text-center space-y-2">
              <div className="text-sm font-extrabold text-[#0b245b]">
                No chapters match the current filter in {selectedClass}
              </div>
              <button
                type="button"
                onClick={() => {
                  setSubjectFilter('ALL');
                  setTermFilter('ALL');
                  setStatusFilter('ALL');
                  setSearchQuery('');
                }}
                className="px-4 py-2 rounded-lg bg-[#0b245b] text-white text-xs font-bold cursor-pointer"
              >
                Show All {classEntries.length} Chapters
              </button>
            </div>
          ) : viewMode === 'grouped' ? (
            <div className="space-y-4">
              {groupedBySubject.map(([subjectName, rows]) => {
                const subCompleted = rows.filter((r) => r.status === 'Completed').length;
                const subPct = rows.length > 0 ? Math.round((subCompleted / rows.length) * 100) : 0;
                return (
                  <div
                    key={subjectName}
                    className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden"
                  >
                    <div className="px-4 sm:px-5 py-3.5 bg-[#f8fafc] border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-[#0b245b] text-[#e5a91f] flex items-center justify-center font-display text-sm font-black shrink-0">
                          {subjectName.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="font-display text-base font-black text-[#0b245b] truncate">
                            {subjectName}
                          </div>
                          <div className="text-[11px] font-semibold text-slate-500 tabular-nums">
                            {rows.length} {rows.length === 1 ? 'Chapter' : 'Chapters'} ·{' '}
                            {subCompleted} Completed ({subPct}%)
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="hidden sm:block w-28 h-2 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className="h-full bg-emerald-600 rounded-full transition-all"
                            style={{ width: `${subPct}%` }}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => openAddModal(subjectName)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-[#0b245b] hover:text-white text-[#0b245b] text-xs font-bold transition-colors cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add Chapter
                        </button>
                      </div>
                    </div>

                    <div className="divide-y divide-slate-100">
                      {rows.map((entry) => (
                        <div
                          key={entry.id}
                          className="p-4 sm:px-5 flex flex-col md:flex-row md:items-start md:justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                        >
                          <div className="space-y-1.5 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              {entry.unitNo && (
                                <span className="px-2 py-0.5 rounded-md bg-[#eef1f6] text-[#0b245b] text-[11px] font-black">
                                  {entry.unitNo}
                                </span>
                              )}
                              <h3 className="text-sm font-extrabold text-[#0b245b]">
                                {entry.chapterTitle}
                              </h3>
                              <span className="px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-sky-900 text-[10.5px] font-bold">
                                {entry.term}
                              </span>
                            </div>

                            {entry.topics && (
                              <p className="text-xs text-slate-600 leading-relaxed">
                                {entry.topics}
                              </p>
                            )}

                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-semibold text-slate-500 pt-0.5">
                              {entry.targetMonth && (
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-slate-400" />
                                  {entry.targetMonth}
                                </span>
                              )}
                              {entry.bookName && <span>Book: {entry.bookName}</span>}
                              <span className="tabular-nums">{entry.periodsRequired} Periods</span>
                              {entry.teacherName && <span>Teacher: {entry.teacherName}</span>}
                              {entry.remarks && (
                                <span className="text-slate-400">Note: {entry.remarks}</span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={updatingStatusId === entry.id}
                              onClick={() => handleCycleStatus(entry)}
                              title="Click to cycle status: Pending → In Progress → Completed"
                              className={`px-3 py-1.5 rounded-lg border text-[11px] font-extrabold transition-colors cursor-pointer whitespace-nowrap ${statusStyles(
                                entry.status
                              )}`}
                            >
                              {updatingStatusId === entry.id ? 'Saving...' : entry.status}
                            </button>

                            <button
                              type="button"
                              onClick={() => openEditModal(entry)}
                              title="Edit Chapter"
                              className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-[#0b245b] hover:text-white text-[#0b245b] transition-colors cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>

                            <button
                              type="button"
                              onClick={() => setConfirmDeleteEntry(entry)}
                              title="Delete Chapter"
                              className="p-2 rounded-lg border border-rose-200 bg-white hover:bg-rose-600 hover:text-white text-rose-600 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#0b245b] text-white text-[11px] uppercase tracking-wider">
                      <th className="px-4 py-3 font-extrabold">Subject</th>
                      <th className="px-4 py-3 font-extrabold">Unit / Chapter &amp; Topics</th>
                      <th className="px-4 py-3 font-extrabold">Term &amp; Month</th>
                      <th className="px-4 py-3 font-extrabold">Book / Periods</th>
                      <th className="px-4 py-3 font-extrabold">Status</th>
                      <th className="px-4 py-3 font-extrabold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredEntries.map((entry) => (
                      <tr key={entry.id} className="hover:bg-slate-50/80">
                        <td className="px-4 py-3 font-extrabold text-[#0b245b] whitespace-nowrap">
                          {entry.subject}
                        </td>
                        <td className="px-4 py-3 min-w-[260px]">
                          <div className="font-bold text-[#0b245b]">
                            {entry.unitNo ? `${entry.unitNo}: ` : ''}
                            {entry.chapterTitle}
                          </div>
                          {entry.topics && (
                            <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                              {entry.topics}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-bold text-[#0b245b]">{entry.term}</div>
                          <div className="text-[11px] text-slate-500">{entry.targetMonth || '—'}</div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-slate-700">{entry.bookName || '—'}</div>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            {entry.periodsRequired} Periods
                            {entry.teacherName ? ` · ${entry.teacherName}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <button
                            type="button"
                            disabled={updatingStatusId === entry.id}
                            onClick={() => handleCycleStatus(entry)}
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-extrabold cursor-pointer ${statusStyles(
                              entry.status
                            )}`}
                          >
                            {entry.status}
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(entry)}
                              className="p-1.5 rounded-lg border border-slate-200 hover:bg-[#0b245b] hover:text-white text-[#0b245b] cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteEntry(entry)}
                              className="p-1.5 rounded-lg border border-rose-200 hover:bg-rose-600 hover:text-white text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Print-Only Official A4 Class Syllabus Document */}
      <div className="hidden print:block bg-white text-[#0f1b33] p-6">
        <div className="flex items-center justify-between border-b-2 border-[#0b245b] pb-4 mb-5">
          <div className="flex items-center gap-3">
            <img
              src={SCHOOL_EMBLEM_URL}
              alt="School Logo"
              className="w-14 h-14 object-contain"
            />
            <div>
              <div className="font-display text-xl font-black text-[#0b245b]">
                {settings.schoolName || 'Swami Vivekanand Gurukulam Residential School'}
              </div>
              <div className="text-xs text-slate-600">{settings.address}</div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-base font-black text-[#0b245b]">
              ACADEMIC SYLLABUS — {selectedClass}
            </div>
            <div className="text-xs font-bold text-slate-600">
              Session: {settings.defaultSession || '2026-27'}
              {termFilter !== 'ALL' ? ` · ${termFilter}` : ''}
            </div>
          </div>
        </div>

        <table className="w-full border-collapse border border-slate-300 text-xs">
          <thead>
            <tr className="bg-[#0b245b] text-white">
              <th className="border border-slate-300 px-2.5 py-2 text-left">Subject</th>
              <th className="border border-slate-300 px-2.5 py-2 text-left">Unit</th>
              <th className="border border-slate-300 px-2.5 py-2 text-left">Chapter &amp; Topics</th>
              <th className="border border-slate-300 px-2.5 py-2 text-left">Term / Month</th>
              <th className="border border-slate-300 px-2.5 py-2 text-left">Book</th>
              <th className="border border-slate-300 px-2.5 py-2 text-center">Status</th>
            </tr>
          </thead>
          <tbody>
            {filteredEntries.map((entry) => (
              <tr key={entry.id}>
                <td className="border border-slate-300 px-2.5 py-2 font-bold">{entry.subject}</td>
                <td className="border border-slate-300 px-2.5 py-2">{entry.unitNo || '—'}</td>
                <td className="border border-slate-300 px-2.5 py-2">
                  <div className="font-bold">{entry.chapterTitle}</div>
                  {entry.topics && <div className="text-[11px] text-slate-600">{entry.topics}</div>}
                </td>
                <td className="border border-slate-300 px-2.5 py-2">
                  <div>{entry.term}</div>
                  <div className="text-[10.5px] text-slate-600">{entry.targetMonth}</div>
                </td>
                <td className="border border-slate-300 px-2.5 py-2">{entry.bookName || '—'}</td>
                <td className="border border-slate-300 px-2.5 py-2 text-center font-semibold">
                  {entry.status}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Add / Edit Chapter Modal */}
      {modalOpen && (
        <div
          className="no-print fixed inset-0 z-50 bg-[#071940]/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !saving && setModalOpen(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-[#0b245b] text-white flex items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-black">
                  {editingId ? 'Edit Syllabus Chapter' : 'Add Syllabus Chapter'}
                </h2>
                <div className="text-xs text-blue-200 font-semibold">
                  Class: {selectedClass} · Session {settings.defaultSession || '2026-27'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => !saving && setModalOpen(false)}
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveChapter} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="space-y-1">
                  <span className="block text-xs font-bold text-[#0b245b]">Subject *</span>
                  <select
                    value={formSubject}
                    onChange={(e) => setFormSubject(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-bold text-[#0b245b]"
                  >
                    {activeClassSubjects.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                    <option value="__CUSTOM__">+ Custom Subject Name</option>
                  </select>
                </label>

                {formSubject === '__CUSTOM__' ? (
                  <label className="space-y-1">
                    <span className="block text-xs font-bold text-[#0b245b]">
                      Custom Subject Name *
                    </span>
                    <input
                      type="text"
                      required
                      value={customSubject}
                      onChange={(e) => setCustomSubject(e.target.value)}
                      placeholder="e.g., Moral Science / Urdu"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-semibold text-[#0b245b]"
                    />
                  </label>
                ) : (
                  <label className="space-y-1">
                    <span className="block text-xs font-bold text-[#0b245b]">
                      Unit / Chapter No.
                    </span>
                    <input
                      type="text"
                      value={formUnitNo}
                      onChange={(e) => setFormUnitNo(e.target.value)}
                      placeholder="e.g., Ch-1, Unit 2, पाठ-1"
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-semibold text-[#0b245b]"
                    />
                  </label>
                )}
              </div>

              {formSubject === '__CUSTOM__' && (
                <label className="block space-y-1">
                  <span className="block text-xs font-bold text-[#0b245b]">Unit / Chapter No.</span>
                  <input
                    type="text"
                    value={formUnitNo}
                    onChange={(e) => setFormUnitNo(e.target.value)}
                    placeholder="e.g., Ch-1, Unit 2"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-semibold text-[#0b245b]"
                  />
                </label>
              )}

              <label className="block space-y-1">
                <span className="block text-xs font-bold text-[#0b245b]">Chapter / Unit Title *</span>
                <input
                  type="text"
                  required
                  value={formChapterTitle}
                  onChange={(e) => setFormChapterTitle(e.target.value)}
                  placeholder="e.g., Fractions & Decimals"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-semibold text-[#0b245b]"
                />
              </label>

              <label className="block space-y-1">
                <span className="block text-xs font-bold text-[#0b245b]">
                  Topics / Sub-Topics Covered
                </span>
                <textarea
                  rows={3}
                  value={formTopics}
                  onChange={(e) => setFormTopics(e.target.value)}
                  placeholder="List key topics, exercises, practicals, or grammar skills..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-medium text-[#0b245b]"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="block text-xs font-bold text-[#0b245b]">Exam Term</span>
                  <select
                    value={formTerm}
                    onChange={(e) => setFormTerm(e.target.value as SyllabusTerm)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-bold text-[#0b245b]"
                  >
                    {SYLLABUS_TERMS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="block text-xs font-bold text-[#0b245b]">Target Month</span>
                  <input
                    list="syllabus-months-list"
                    value={formMonth}
                    onChange={(e) => setFormMonth(e.target.value)}
                    placeholder="e.g., April - May"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-semibold text-[#0b245b]"
                  />
                  <datalist id="syllabus-months-list">
                    {ACADEMIC_MONTHS.map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                </label>

                <label className="space-y-1">
                  <span className="block text-xs font-bold text-[#0b245b]">Status</span>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as SyllabusStatus)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-bold text-[#0b245b]"
                  >
                    {SYLLABUS_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="space-y-1">
                  <span className="block text-xs font-bold text-[#0b245b]">Prescribed Book</span>
                  <input
                    type="text"
                    value={formBook}
                    onChange={(e) => setFormBook(e.target.value)}
                    placeholder="e.g., NCERT Science"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-semibold text-[#0b245b]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="block text-xs font-bold text-[#0b245b]">Periods Required</span>
                  <input
                    type="number"
                    min={1}
                    max={200}
                    value={formPeriods}
                    onChange={(e) => setFormPeriods(Number(e.target.value) || 1)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-bold text-[#0b245b]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="block text-xs font-bold text-[#0b245b]">Subject Teacher</span>
                  <input
                    list="syllabus-teachers-list"
                    value={formTeacher}
                    onChange={(e) => setFormTeacher(e.target.value)}
                    placeholder="Teacher name"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-semibold text-[#0b245b]"
                  />
                  <datalist id="syllabus-teachers-list">
                    {teachers.map((t) => (
                      <option key={t.id} value={t.name} />
                    ))}
                  </datalist>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="block text-xs font-bold text-[#0b245b]">
                  Remarks / Activity / Practical Note (Optional)
                </span>
                <input
                  type="text"
                  value={formRemarks}
                  onChange={(e) => setFormRemarks(e.target.value)}
                  placeholder="e.g., Include map activity & weekly class test"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-medium text-[#0b245b]"
                />
              </label>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-lg bg-[#0b245b] hover:bg-[#081b45] disabled:opacity-50 text-white text-xs font-extrabold cursor-pointer"
                >
                  {saving ? 'Saving...' : editingId ? 'Update Chapter' : 'Save Chapter'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Copy Syllabus to Another Class Modal */}
      {copyModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 bg-[#071940]/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !saving && setCopyModalOpen(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-md p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-black text-[#0b245b]">
                Copy Syllabus to Another Class
              </h3>
              <button
                type="button"
                onClick={() => !saving && setCopyModalOpen(false)}
                className="p-1 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Copy all <strong>{classEntries.length} chapters</strong> from{' '}
              <strong>{selectedClass}</strong> into another class so you can customize them
              independently.
            </p>
            <label className="block space-y-1">
              <span className="block text-xs font-bold text-[#0b245b]">Target Class</span>
              <select
                value={copyTargetClass}
                onChange={(e) => setCopyTargetClass(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-[#f8fafc] text-xs font-bold text-[#0b245b]"
              >
                {availableClasses
                  .filter((c) => c !== selectedClass)
                  .map((cn) => (
                    <option key={cn} value={cn}>
                      {cn}
                    </option>
                  ))}
              </select>
            </label>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCopyModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || !copyTargetClass}
                onClick={handleCopySyllabusToClass}
                className="px-4 py-2 rounded-lg bg-[#0b245b] hover:bg-[#081b45] disabled:opacity-50 text-white text-xs font-extrabold cursor-pointer"
              >
                {saving ? 'Copying...' : `Copy to ${copyTargetClass}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Single Chapter Confirmation Modal */}
      {confirmDeleteEntry && (
        <div
          className="no-print fixed inset-0 z-50 bg-[#071940]/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !saving && setConfirmDeleteEntry(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-sm p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-base font-black text-[#0b245b]">
              Delete Syllabus Chapter?
            </h3>
            <p className="text-xs text-slate-600">
              Remove <strong>{confirmDeleteEntry.chapterTitle}</strong> ({confirmDeleteEntry.subject})
              from <strong>{confirmDeleteEntry.className}</strong>?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteEntry(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-extrabold cursor-pointer"
              >
                {saving ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear Entire Class Syllabus Confirmation Modal */}
      {confirmClearOpen && (
        <div
          className="no-print fixed inset-0 z-50 bg-[#071940]/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !saving && setConfirmClearOpen(false)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-sm p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-base font-black text-rose-700">
              Clear All Syllabus for {selectedClass}?
            </h3>
            <p className="text-xs text-slate-600">
              This will permanently remove all <strong>{classEntries.length} chapters</strong> saved
              under <strong>{selectedClass}</strong>. Other classes will not be affected.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleClearClassSyllabus}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-extrabold cursor-pointer"
              >
                {saving ? 'Clearing...' : 'Yes, Clear Class'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
