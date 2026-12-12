import type {
  CodifierTopic,
  DriveFolderSource,
  ExamSubjectKey,
  LessonGroupKey,
  Priority,
  SubjectKey,
  UniversityTarget,
  UserProfile,
} from '../types/planner';

export const STORAGE_KEYS = {
  LESSONS: 'lessons_v1',
  PROFILE: 'profile_v1',
  THEME: 'theme_v1',
  WINTER: 'winter_theme_v1',
  DEMO: 'demo_shown_v1',
  FOCUS: 'focus_v1',
  SOUND: 'sound_v1',
  EXAMS: 'exams_v1',
  MISTAKES: 'mistakes_v1',
  MATERIALS: 'materials_v1',
  MATERIAL_FOLDERS: 'material_folders_v1',
  UNIVERSITIES: 'universities_v1',
  SCHEDULE: 'schedule_v1',
  CODIFIER: 'codifier_v2',
  CODIFIER_LEGACY: 'codifier_v1',
  QUOTE_HIDDEN: 'quote_hidden',
  LAST_CONFETTI: 'last_confetti',
  PENDING_SHEET_OPS: 'pending_sheet_ops_v1',
} as const;

export const DEFAULT_SHEETS_CSV_URL =
  'https://docs.google.com/spreadsheets/d/e/2PACX-1vRStEOz0yo1xWxR9byLXjv7RO4ypdXJ5ZSgX3CeMdyjF-1kUNRZoOIH_JRGJnBo6Q/pub?output=csv';

export const DEFAULT_DRIVE_FOLDERS: DriveFolderSource[] = [];

export const DEFAULT_PROFILE: UserProfile = {
  totalDone: 0,
  dailyGoal: 3,
  dailyCapacityMinutes: 180,
  focusSessions: 0,
  focusMinutes: 0,
  focusBySubject: {},
  sheetsCsvUrl: DEFAULT_SHEETS_CSV_URL,
  driveFolders: DEFAULT_DRIVE_FOLDERS,
  created: Date.now(),
};

export interface SubjectConfig {
  key: SubjectKey;
  label: string;
  short: string;
  color: string;
  bgSoft: string;
  textClass: string;
  gradient: [string, string];
}

export const SUBJECTS: SubjectConfig[] = [
  {
    key: 'physics',
    label: 'Физика',
    short: 'Физ',
    color: '#7c3aed',
    bgSoft: 'bg-violet-500/10 text-violet-700 dark:text-violet-300',
    textClass: 'text-violet-600 dark:text-violet-400',
    gradient: ['#a78bfa', '#7c3aed'],
  },
  {
    key: 'informatics',
    label: 'Информатика',
    short: 'Инф',
    color: '#4f46e5',
    bgSoft: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300',
    textClass: 'text-indigo-600 dark:text-indigo-400',
    gradient: ['#818cf8', '#4f46e5'],
  },
  {
    key: 'math',
    label: 'Профильная математика',
    short: 'Мат',
    color: '#d97706',
    bgSoft: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
    textClass: 'text-amber-600 dark:text-amber-400',
    gradient: ['#fbbf24', '#d97706'],
  },
  {
    key: 'russian',
    label: 'Русский язык',
    short: 'Рус',
    color: '#e11d48',
    bgSoft: 'bg-rose-500/10 text-rose-700 dark:text-rose-300',
    textClass: 'text-rose-600 dark:text-rose-400',
    gradient: ['#fb7185', '#e11d48'],
  },
];

export const PRIORITIES: { key: Priority; label: string; color: string; textClass: string }[] = [
  { key: 'high', label: 'Высокий', color: '#e11d48', textClass: 'text-rose-600 dark:text-rose-400' },
  { key: 'medium', label: 'Средний', color: '#d97706', textClass: 'text-amber-600 dark:text-amber-400' },
  { key: 'low', label: 'Низкий', color: '#4f46e5', textClass: 'text-indigo-600 dark:text-indigo-400' },
];

export const GROUP_META: Record<LessonGroupKey, { title: string; order: number }> = {
  overdue: { title: 'Просрочено', order: 0 },
  today: { title: 'Сегодня', order: 1 },
  tomorrow: { title: 'Завтра', order: 2 },
  week: { title: 'На этой неделе', order: 3 },
  later: { title: 'Позже', order: 4 },
  nodate: { title: 'Без даты', order: 5 },
  done: { title: 'Сделано', order: 6 },
};

export interface ExamSubjectConfig {
  key: ExamSubjectKey;
  label: string;
  short: string;
  color: string;
}

export const EXAM_SUBJECTS: ExamSubjectConfig[] = [
  { key: 'russian', label: 'Русский язык', short: 'Рус', color: '#e11d48' },
  { key: 'math', label: 'Профильная математика', short: 'Мат', color: '#d97706' },
  { key: 'physics', label: 'Физика', short: 'Физ', color: '#7c3aed' },
  { key: 'informatics', label: 'Информатика', short: 'Инф', color: '#4f46e5' },
];

export const EXAM_SCHEMA: Record<
  ExamSubjectKey,
  { taskWeights: number[]; primaryToSecondary: [number, number][] }
> = {
  russian: {
    taskWeights: [1, 1, 1, 1, 1, 1, 1, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 1, 1, 1, 1, 22],
    primaryToSecondary: [
      [0, 0], [1, 3], [2, 5], [3, 8], [4, 10], [5, 12], [6, 15], [7, 17], [8, 20], [9, 22],
      [10, 24], [11, 27], [12, 29], [13, 32], [14, 34], [15, 36], [16, 37], [17, 39], [18, 40], [19, 42],
      [20, 43], [21, 45], [22, 46], [23, 48], [24, 49], [25, 51], [26, 52], [27, 54], [28, 55], [29, 57],
      [30, 58], [31, 60], [32, 61], [33, 63], [34, 64], [35, 66], [36, 67], [37, 69], [38, 70], [39, 72],
      [40, 73], [41, 75], [42, 78], [43, 81], [44, 83], [45, 86], [46, 89], [47, 91], [48, 94], [49, 97],
      [50, 100],
    ],
  },
  math: {
    taskWeights: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 3, 2, 2, 3, 4, 4],
    primaryToSecondary: [
      [1, 6], [2, 11], [3, 17], [4, 22], [5, 27], [6, 34], [7, 40], [8, 46], [9, 52], [10, 58],
      [11, 62], [12, 66], [13, 70], [14, 72], [15, 74], [16, 76], [17, 78], [18, 80], [19, 82], [20, 84],
      [21, 86], [22, 88], [23, 90], [24, 92], [25, 94], [26, 95], [27, 96], [28, 97], [29, 98], [30, 99],
      [31, 100], [32, 100], [33, 100],
    ],
  },
  physics: {
    // ЕГЭ 2027 ФИПИ: 26 заданий; Ч1 (№1–20) = 28 б., Ч2 (№21–26) = 17 б., итого 45 б.
    taskWeights: [1, 1, 1, 1, 2, 2, 1, 1, 2, 2, 1, 1, 1, 2, 2, 1, 2, 2, 1, 1, 3, 2, 2, 3, 3, 4],
    primaryToSecondary: [
      [0, 0], [1, 5], [2, 9], [3, 14], [4, 18], [5, 23], [6, 27], [7, 32], [8, 36], [9, 39],
      [10, 41], [11, 43], [12, 44], [13, 46], [14, 48], [15, 49], [16, 51], [17, 53], [18, 54], [19, 56],
      [20, 58], [21, 59], [22, 61], [23, 62], [24, 64], [25, 65], [26, 67], [27, 68], [28, 70], [29, 71],
      [30, 73], [31, 74], [32, 76], [33, 77], [34, 79], [35, 80], [36, 82], [37, 84], [38, 86], [39, 88],
      [40, 90], [41, 92], [42, 94], [43, 96], [44, 98], [45, 100],
    ],
  },
  informatics: {
    // ЕГЭ 2027 ФИПИ: 27 заданий; №1–25 по 1 б., №26–27 по 2 б., итого 29 б.
    taskWeights: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2],
    primaryToSecondary: [
      [0, 0], [1, 7], [2, 14], [3, 20], [4, 27], [5, 34], [6, 40], [7, 43], [8, 46], [9, 48],
      [10, 51], [11, 54], [12, 56], [13, 59], [14, 62], [15, 64], [16, 67], [17, 70], [18, 72], [19, 75],
      [20, 78], [21, 80], [22, 83], [23, 85], [24, 88], [25, 90], [26, 93], [27, 95], [28, 98], [29, 100],
    ],
  },
};

export const EXAM_DURATION_MINUTES: Record<ExamSubjectKey, number> = {
  russian: 210, // 3 ч 30 мин
  math: 235, // 3 ч 55 мин
  physics: 235, // 3 ч 55 мин
  informatics: 235, // 3 ч 55 мин
};

const INFORMATICS_TASK_MINUTES = [
  3, 3, 3, 2, 4, 4, 5, 4, 6, 3, 3, 6, 3, 3, 3, 5, 14, 8, 6, 8, 11, 7, 8, 18, 20, 35, 40,
];

export function recommendedTaskMinutes(subject: ExamSubjectKey, idx: number): number {
  const num = idx + 1;
  if (subject === 'russian') {
    if (num === 27) return 115;
    if (num === 8 || num === 22 || num === 26) return 5;
    return 3;
  }
  if (subject === 'math') {
    if (num <= 12) return 4;
    if (num === 13 || num === 15 || num === 16) return 20;
    if (num === 14 || num === 17) return 25;
    return 40; // 18, 19
  }
  if (subject === 'informatics') {
    return INFORMATICS_TASK_MINUTES[idx] ?? 5;
  }
  // physics (26 tasks, 235 min total)
  if (num <= 20) {
    const w = EXAM_SCHEMA.physics.taskWeights[idx] ?? 1;
    return w === 2 ? 7 : 5;
  }
  if (num === 21) return 18;
  if (num === 22) return 13;
  if (num === 23) return 15;
  if (num === 24) return 22;
  if (num === 25) return 23;
  return 30; // 26
}

export function weightsTotal(k: ExamSubjectKey): number {
  const s = EXAM_SCHEMA[k];
  return s ? s.taskWeights.reduce((a, b) => a + b, 0) : 0;
}

export function primaryToSecondary(k: ExamSubjectKey, p: number): number {
  const schema = EXAM_SCHEMA[k];
  if (!schema) return 0;
  const table = schema.primaryToSecondary;
  let lo = 0;
  let hi = table.length - 1;
  let best = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (table[mid][0] <= p) {
      best = table[mid][1];
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

export const EGE_DATES: { key: ExamSubjectKey; subject: string; shortDate: string; timestamp: number; color: string }[] = [
  { key: 'russian', subject: 'Русский язык', shortDate: '4 июня', timestamp: new Date(2027, 5, 4, 10, 0).getTime(), color: '#e11d48' },
  { key: 'math', subject: 'Профильная математика', shortDate: '7 июня', timestamp: new Date(2027, 5, 7, 10, 0).getTime(), color: '#d97706' },
  { key: 'physics', subject: 'Физика', shortDate: '11 июня', timestamp: new Date(2027, 5, 11, 10, 0).getTime(), color: '#7c3aed' },
  { key: 'informatics', subject: 'Информатика', shortDate: '18 июня', timestamp: new Date(2027, 5, 18, 10, 0).getTime(), color: '#4f46e5' },
];

export const QUOTES = [
  { text: 'Успех — это сумма маленьких усилий, повторяемых день за днём.', author: 'Роберт Кольер' },
  { text: 'Дисциплина — это выбор между тем, что хочешь сейчас, и тем, что хочешь больше всего.', author: 'Огастес Хоуторн' },
  { text: 'Ты не обязан быть великим, чтобы начать. Но нужно начать, чтобы стать великим.', author: 'Зиг Зиглар' },
  { text: 'Учёба — это не спринт, а марафон. Важна не скорость, а постоянство.', author: 'Народная мудрость' },
  { text: 'Лучшее время посадить дерево было 20 лет назад. Следующее лучшее — сейчас.', author: 'Китайская пословица' },
  { text: 'Не бойся медленно идти, бойся стоять на месте.', author: 'Китайская пословица' },
  { text: 'Если ты устал — отдохни, но не сдавайся.', author: 'Народная мудрость' },
  { text: 'Каждый эксперт когда-то был новичком.', author: 'Народная мудрость' },
];

export const DEFAULT_UNIVERSITIES: UniversityTarget[] = [
  {
    id: 'uni_mipt_pmf',
    university: 'МФТИ',
    program: 'Прикладная математика и физика',
    city: 'Долгопрудный / Москва',
    subjects: ['math', 'physics', 'russian'],
    passingScore: 289,
    paidScore: 255,
    budgetPlaces: 120,
    note: 'Профильная математика + Физика + Русский',
    createdAt: 1,
  },
  {
    id: 'uni_hse_pmi',
    university: 'НИУ ВШЭ',
    program: 'Прикладная математика и информатика',
    city: 'Москва',
    subjects: ['math', 'informatics', 'russian'],
    passingScore: 295,
    paidScore: 260,
    budgetPlaces: 140,
    note: 'Профильная математика + Информатика + Русский',
    createdAt: 2,
  },
  {
    id: 'uni_itmo_se',
    university: 'Университет ИТМО',
    program: 'Программная инженерия',
    city: 'Санкт-Петербург',
    subjects: ['math', 'informatics', 'russian'],
    passingScore: 282,
    paidScore: 235,
    budgetPlaces: 110,
    note: 'Учитывает ИД до +10 баллов',
    createdAt: 3,
  },
];

export interface ExamTaskSpec {
  taskNum: number;
  title: string;
  codes: string;
  level: 'Б' | 'П' | 'В';
  maxPoints: number;
}

export const EXAM_TASK_SPECS: Record<ExamSubjectKey, ExamTaskSpec[]> = {
  russian: [
    { taskNum: 1, title: 'Логико-смысловые отношения между предложениями', codes: '1.2', level: 'Б', maxPoints: 1 },
    { taskNum: 2, title: 'Лексический анализ слова в контексте', codes: '3.3.1', level: 'Б', maxPoints: 1 },
    { taskNum: 3, title: 'Стилистический анализ текста', codes: '2.1–2.5', level: 'П', maxPoints: 1 },
    { taskNum: 4, title: 'Орфоэпические нормы (ударение)', codes: '3.2.3', level: 'Б', maxPoints: 1 },
    { taskNum: 5, title: 'Лексические нормы (паронимы)', codes: '3.3.3', level: 'Б', maxPoints: 1 },
    { taskNum: 6, title: 'Лексические нормы (плеоназм, тавтология)', codes: '3.3.3', level: 'Б', maxPoints: 1 },
    { taskNum: 7, title: 'Морфологические и словообразовательные нормы', codes: '3.4.2, 3.5.2–3.5.6', level: 'Б', maxPoints: 1 },
    { taskNum: 8, title: 'Синтаксические нормы в предложениях', codes: '3.6.3–3.6.7', level: 'Б', maxPoints: 2 },
    { taskNum: 9, title: 'Правописание гласных и согласных в корне', codes: '3.7.2', level: 'Б', maxPoints: 1 },
    { taskNum: 10, title: 'Правописание приставок, Ъ и Ь, Ы–И', codes: '3.7.3–3.7.4', level: 'Б', maxPoints: 1 },
    { taskNum: 11, title: 'Правописание суффиксов разных частей речи', codes: '3.7.5', level: 'Б', maxPoints: 1 },
    { taskNum: 12, title: 'Личные окончания глаголов и суффиксы причастий', codes: '3.7.5, 3.7.8', level: 'Б', maxPoints: 1 },
    { taskNum: 13, title: 'Правописание НЕ и НИ с разными частями речи', codes: '3.7.7', level: 'Б', maxPoints: 1 },
    { taskNum: 14, title: 'Слитное, дефисное и раздельное написание слов', codes: '3.7.9', level: 'Б', maxPoints: 1 },
    { taskNum: 15, title: 'Правописание -Н- и -НН- в разных частях речи', codes: '3.7.6', level: 'Б', maxPoints: 1 },
    { taskNum: 16, title: 'Знаки препинания при однородных членах и в ССП', codes: '3.8.4, 3.8.7', level: 'Б', maxPoints: 1 },
    { taskNum: 17, title: 'Знаки препинания при обособлении', codes: '3.8.5', level: 'Б', maxPoints: 1 },
    { taskNum: 18, title: 'Знаки препинания при вводных словах и обращениях', codes: '3.8.6', level: 'Б', maxPoints: 1 },
    { taskNum: 19, title: 'Знаки препинания в сложноподчинённом предложении', codes: '3.8.7', level: 'Б', maxPoints: 1 },
    { taskNum: 20, title: 'Знаки препинания в сложном предложении с разными видами связи', codes: '3.8.8', level: 'Б', maxPoints: 1 },
    { taskNum: 21, title: 'Пунктуационный анализ текста', codes: '3.8.1', level: 'П', maxPoints: 1 },
    { taskNum: 22, title: 'Изобразительно-выразительные средства языка', codes: '3.2.2, 3.3.2, 3.6.2', level: 'П', maxPoints: 2 },
    { taskNum: 23, title: 'Смысловая и функциональная переработка текста', codes: '1.4', level: 'Б', maxPoints: 1 },
    { taskNum: 24, title: 'Функционально-смысловые типы речи', codes: '1.3', level: 'Б', maxPoints: 1 },
    { taskNum: 25, title: 'Лексический анализ (синонимы, антонимы, фразеологизмы)', codes: '3.3.1', level: 'Б', maxPoints: 1 },
    { taskNum: 26, title: 'Средства связи предложений в тексте', codes: '1.2', level: 'Б', maxPoints: 1 },
    { taskNum: 27, title: 'Сочинение по прочитанному тексту', codes: '1.4, 1.5', level: 'Б', maxPoints: 22 },
  ],
  math: [
    { taskNum: 1, title: 'Планиметрия (углы, площади, треугольники, окружности)', codes: '7.1', level: 'Б', maxPoints: 1 },
    { taskNum: 2, title: 'Векторы и скалярное произведение', codes: '7.5', level: 'Б', maxPoints: 1 },
    { taskNum: 3, title: 'Стереометрия (объёмы и площади поверхностей)', codes: '7.3, 7.4', level: 'Б', maxPoints: 1 },
    { taskNum: 4, title: 'Начала теории вероятностей', codes: '6.2', level: 'Б', maxPoints: 1 },
    { taskNum: 5, title: 'Вероятности сложных событий', codes: '6.2', level: 'П', maxPoints: 1 },
    { taskNum: 6, title: 'Простейшие уравнения', codes: '2.1–2.4', level: 'Б', maxPoints: 1 },
    { taskNum: 7, title: 'Вычисления и преобразования выражений', codes: '1.3–1.8', level: 'Б', maxPoints: 1 },
    { taskNum: 8, title: 'Производная и первообразная (графики)', codes: '4.1–4.3', level: 'Б', maxPoints: 1 },
    { taskNum: 9, title: 'Прикладные задачи с формулами', codes: '2.1–2.9', level: 'П', maxPoints: 1 },
    { taskNum: 10, title: 'Текстовые задачи (движение, работа, проценты)', codes: '2.1', level: 'П', maxPoints: 1 },
    { taskNum: 11, title: 'Графики функций', codes: '3.1–3.5', level: 'П', maxPoints: 1 },
    { taskNum: 12, title: 'Наибольшее/наименьшее значение и экстремумы функции', codes: '4.2', level: 'П', maxPoints: 1 },
    { taskNum: 13, title: 'Уравнения (смешанные/тригонометрические) с отбором корней', codes: '2.1–2.4', level: 'П', maxPoints: 2 },
    { taskNum: 14, title: 'Стереометрия: углы, расстояния, сечения', codes: '7.2–7.5', level: 'П', maxPoints: 3 },
    { taskNum: 15, title: 'Неравенства (рациональные, показательные, логарифмические)', codes: '2.5–2.9', level: 'П', maxPoints: 2 },
    { taskNum: 16, title: 'Экономическая задача (кредиты, вклады, оптимизация)', codes: '3.8', level: 'П', maxPoints: 2 },
    { taskNum: 17, title: 'Планиметрия повышенной сложности', codes: '7.1', level: 'П', maxPoints: 3 },
    { taskNum: 18, title: 'Задачи с параметром', codes: '2.10, 3.2', level: 'В', maxPoints: 4 },
    { taskNum: 19, title: 'Числа и их свойства', codes: '1.1, 1.2, 3.7', level: 'В', maxPoints: 4 },
  ],
  physics: [
    { taskNum: 1, title: 'Кинематика: равномерное и равноускоренное движение, графики', codes: '1.1.5, 1.1.6', level: 'Б', maxPoints: 1 },
    { taskNum: 2, title: 'Динамика: законы Ньютона и силы в механике', codes: '1.2.4, 1.2.6–1.2.8', level: 'Б', maxPoints: 1 },
    { taskNum: 3, title: 'Законы сохранения в механике (импульс, работа, энергия)', codes: '1.4.1, 1.4.3–1.4.8', level: 'Б', maxPoints: 1 },
    { taskNum: 4, title: 'Статика, гидростатика и механические колебания и волны', codes: '1.3.1–1.3.6, 1.5.2–1.5.5', level: 'Б', maxPoints: 1 },
    { taskNum: 5, title: 'Механика: анализ физических процессов (множественный выбор)', codes: '1.1–1.5', level: 'П', maxPoints: 2 },
    { taskNum: 6, title: 'Механика: изменение физических величин (соответствие)', codes: '1.1–1.5', level: 'Б', maxPoints: 2 },
    { taskNum: 7, title: 'Молекулярная физика и уравнение состояния идеального газа', codes: '2.1.8–2.1.12', level: 'Б', maxPoints: 1 },
    { taskNum: 8, title: 'Термодинамика: первый закон и КПД тепловых двигателей', codes: '2.2.4–2.2.10', level: 'Б', maxPoints: 1 },
    { taskNum: 9, title: 'МКТ и термодинамика: анализ процессов (множественный выбор)', codes: '2.1–2.2', level: 'П', maxPoints: 2 },
    { taskNum: 10, title: 'МКТ и термодинамика: изменение величин (соответствие)', codes: '2.1–2.2', level: 'Б', maxPoints: 2 },
    { taskNum: 11, title: 'Электростатика и законы постоянного тока', codes: '3.1.2, 3.2.1–3.2.9', level: 'Б', maxPoints: 1 },
    { taskNum: 12, title: 'Магнитное поле и электромагнитная индукция', codes: '3.3.3–3.4.7', level: 'Б', maxPoints: 1 },
    { taskNum: 13, title: 'Электромагнитные колебания и геометрическая/волновая оптика', codes: '3.5.1, 3.6.2–3.6.7', level: 'Б', maxPoints: 1 },
    { taskNum: 14, title: 'Электродинамика: анализ явлений (множественный выбор)', codes: '3.1–3.6', level: 'П', maxPoints: 2 },
    { taskNum: 15, title: 'Электродинамика: изменение величин и графики (соответствие)', codes: '3.1–3.6', level: 'Б', maxPoints: 2 },
    { taskNum: 16, title: 'Физика атома и атомного ядра, радиоактивный распад', codes: '4.2.1, 4.3.1–4.3.4', level: 'Б', maxPoints: 1 },
    { taskNum: 17, title: 'Квантовая физика: фотоэффект, уровни энергии и ядерные реакции', codes: '4.1–4.3', level: 'Б', maxPoints: 2 },
    { taskNum: 18, title: 'Физический смысл законов и явлений (множественный выбор)', codes: '1–4', level: 'Б', maxPoints: 2 },
    { taskNum: 19, title: 'Погрешности прямых измерений по показаниям приборов', codes: '1–3', level: 'Б', maxPoints: 1 },
    { taskNum: 20, title: 'Планирование эксперимента и подбор оборудования', codes: '1–4', level: 'Б', maxPoints: 1 },
    { taskNum: 21, title: 'Качественная задача с развёрнутым объяснением (электродинамика)', codes: '3.1–3.6', level: 'П', maxPoints: 3 },
    { taskNum: 22, title: 'Расчётная задача повышенного уровня (механика)', codes: '1.1–1.5', level: 'П', maxPoints: 2 },
    { taskNum: 23, title: 'Расчётная задача повышенного уровня (МКТ и термодинамика)', codes: '2.1–2.2', level: 'П', maxPoints: 2 },
    { taskNum: 24, title: 'Расчётная задача высокого уровня (МКТ и термодинамика)', codes: '2.1–2.2', level: 'В', maxPoints: 3 },
    { taskNum: 25, title: 'Расчётная задача высокого уровня (электродинамика)', codes: '3.1–3.6', level: 'В', maxPoints: 3 },
    { taskNum: 26, title: 'Задача высокого уровня (механика) с обоснованием применимости законов', codes: '1.1–1.4', level: 'В', maxPoints: 4 },
  ],
  informatics: [
    { taskNum: 1, title: 'Анализ информационных моделей (графы и весовые матрицы)', codes: '2.10', level: 'Б', maxPoints: 1 },
    { taskNum: 2, title: 'Таблицы истинности и логические выражения', codes: '2.7', level: 'Б', maxPoints: 1 },
    { taskNum: 3, title: 'Поиск и фильтрация в реляционных базах данных', codes: '4.5', level: 'Б', maxPoints: 1 },
    { taskNum: 4, title: 'Кодирование и декодирование информации (условие Фано)', codes: '2.1', level: 'Б', maxPoints: 1 },
    { taskNum: 5, title: 'Анализ и выполнение алгоритмов для формальных исполнителей', codes: '3.3', level: 'Б', maxPoints: 1 },
    { taskNum: 6, title: 'Определение результатов работы алгоритмов (Черепаха и др.)', codes: '3.3', level: 'Б', maxPoints: 1 },
    { taskNum: 7, title: 'Кодирование графической и звуковой информации', codes: '2.6', level: 'Б', maxPoints: 1 },
    { taskNum: 8, title: 'Комбинаторика: подсчёт количества кодовых слов и чисел', codes: '2.2', level: 'Б', maxPoints: 1 },
    { taskNum: 9, title: 'Обработка числовой информации в электронных таблицах', codes: '4.2', level: 'Б', maxPoints: 1 },
    { taskNum: 10, title: 'Поиск информации в текстовом документе', codes: '4.6', level: 'Б', maxPoints: 1 },
    { taskNum: 11, title: 'Вычисление объёма памяти для идентификаторов и паролей', codes: '2.2', level: 'П', maxPoints: 1 },
    { taskNum: 12, title: 'Выполнение алгоритмов для исполнителя (Редактор / Машина Тьюринга)', codes: '3.3', level: 'П', maxPoints: 1 },
    { taskNum: 13, title: 'Компьютерные сети: IP-адреса, маски подсети и адресация', codes: '1.2', level: 'П', maxPoints: 1 },
    { taskNum: 14, title: 'Позиционные системы счисления и арифметические выражения', codes: '2.3', level: 'П', maxPoints: 1 },
    { taskNum: 15, title: 'Истинность логических выражений с делителями и поразрядной конъюнкцией', codes: '2.7', level: 'П', maxPoints: 1 },
    { taskNum: 16, title: 'Вычисление значений рекурсивных функций', codes: '3.7', level: 'П', maxPoints: 1 },
    { taskNum: 17, title: 'Обработка числовых последовательностей из файла (пары/тройки)', codes: '3.10', level: 'П', maxPoints: 1 },
    { taskNum: 18, title: 'Динамическое программирование в электронных таблицах (Робот)', codes: '4.5', level: 'П', maxPoints: 1 },
    { taskNum: 19, title: 'Теория игр: выигрышная стратегия (1-й ход)', codes: '2.15', level: 'Б', maxPoints: 1 },
    { taskNum: 20, title: 'Теория игр: выигрышная стратегия (2-й ход)', codes: '2.15', level: 'П', maxPoints: 1 },
    { taskNum: 21, title: 'Теория игр: полный анализ выигрышных стратегий', codes: '2.15', level: 'В', maxPoints: 1 },
    { taskNum: 22, title: 'Параллельные процессы и диаграмма выполнения задач', codes: '1.1', level: 'П', maxPoints: 1 },
    { taskNum: 23, title: 'Динамическое программирование: подсчёт числа программ', codes: '3.3', level: 'П', maxPoints: 1 },
    { taskNum: 24, title: 'Обработка символьных строк из файла', codes: '3.9', level: 'В', maxPoints: 1 },
    { taskNum: 25, title: 'Обработка целых чисел: делители и маски чисел', codes: '3.4', level: 'В', maxPoints: 1 },
    { taskNum: 26, title: 'Сортировка и жадные алгоритмы для данных из файла', codes: '3.10', level: 'В', maxPoints: 2 },
    { taskNum: 27, title: 'Анализ больших данных и кластеризация (файлы А и Б)', codes: '4.1', level: 'В', maxPoints: 2 },
  ],
};

export const DEFAULT_CODIFIER_TOPICS: CodifierTopic[] = [
  // Русский язык (Кодификатор ФИПИ ЕГЭ 2027)
  { id: 'cod_rus_27_1', subject: 'russian', section: '1. Текст и смысловой анализ', code: '1.2', title: 'Логико-смысловые отношения и средства связи предложений в тексте', egeTaskNums: '№1, 26', level: 'Б', status: 'not_started' },
  { id: 'cod_rus_27_2', subject: 'russian', section: '1. Текст и смысловой анализ', code: '1.3', title: 'Функционально-смысловые типы речи (описание, повествование, рассуждение)', egeTaskNums: '№24', level: 'Б', status: 'not_started' },
  { id: 'cod_rus_27_3', subject: 'russian', section: '1. Текст и смысловой анализ', code: '1.4–1.5', title: 'Смысловая переработка текста и сочинение ЕГЭ (комментарий, позиция, аргументация)', egeTaskNums: '№23, 27', level: 'Б', status: 'not_started' },
  { id: 'cod_rus_27_4', subject: 'russian', section: '2. Функциональная стилистика', code: '2.1–2.5', title: 'Функциональные стили речи и стилистический анализ текста', egeTaskNums: '№3', level: 'П', status: 'not_started' },
  { id: 'cod_rus_27_5', subject: 'russian', section: '3. Нормы языка, фонетика и лексика', code: '3.2.3', title: 'Орфоэпические нормы современного русского языка (ударение)', egeTaskNums: '№4', level: 'Б', status: 'not_started' },
  { id: 'cod_rus_27_6', subject: 'russian', section: '3. Нормы языка, фонетика и лексика', code: '3.3.1', title: 'Лексическое значение слова, синонимы, антонимы, фразеологизмы', egeTaskNums: '№2, 25', level: 'Б', status: 'not_started' },
  { id: 'cod_rus_27_7', subject: 'russian', section: '3. Нормы языка, фонетика и лексика', code: '3.3.3', title: 'Лексические нормы: паронимы, плеоназм, тавтология, сочетаемость', egeTaskNums: '№5–6', level: 'Б', status: 'not_started' },
  { id: 'cod_rus_27_8', subject: 'russian', section: '3. Нормы языка, фонетика и лексика', code: '3.2.2, 3.3.2, 3.6.2', title: 'Изобразительно-выразительные средства языка (тропы и фигуры речи)', egeTaskNums: '№22', level: 'П', status: 'not_started' },
  { id: 'cod_rus_27_9', subject: 'russian', section: '3. Морфология и синтаксис', code: '3.4.2, 3.5.2–3.5.6', title: 'Морфологические и словообразовательные нормы частей речи', egeTaskNums: '№7', level: 'Б', status: 'not_started' },
  { id: 'cod_rus_27_10', subject: 'russian', section: '3. Морфология и синтаксис', code: '3.6.3–3.6.7', title: 'Синтаксические нормы (согласование, управление, однородные, причастный/деепричастный обороты)', egeTaskNums: '№8', level: 'Б', status: 'not_started' },
  { id: 'cod_rus_27_11', subject: 'russian', section: '3.7. Орфография', code: '3.7.2', title: 'Правописание гласных и согласных в корне слова', egeTaskNums: '№9', level: 'Б', status: 'not_started' },
  { id: 'cod_rus_27_12', subject: 'russian', section: '3.7. Орфография', code: '3.7.3–3.7.4', title: 'Правописание приставок, Ъ и Ь, Ы–И после приставок', egeTaskNums: '№10', level: 'Б', status: 'not_started' },
  { id: 'cod_rus_27_13', subject: 'russian', section: '3.7. Орфография', code: '3.7.5, 3.7.8', title: 'Правописание суффиксов и личных окончаний глаголов / причастий', egeTaskNums: '№11–12', level: 'Б', status: 'not_started' },
  { id: 'cod_rus_27_14', subject: 'russian', section: '3.7. Орфография', code: '3.7.7', title: 'Правописание НЕ и НИ с различными частями речи', egeTaskNums: '№13', level: 'Б', status: 'not_started' },
  { id: 'cod_rus_27_15', subject: 'russian', section: '3.7. Орфография', code: '3.7.9', title: 'Слитное, дефисное и раздельное написание слов', egeTaskNums: '№14', level: 'Б', status: 'not_started' },
  { id: 'cod_rus_27_16', subject: 'russian', section: '3.7. Орфография', code: '3.7.6', title: 'Правописание -Н- и -НН- в разных частях речи', egeTaskNums: '№15', level: 'Б', status: 'not_started' },
  { id: 'cod_rus_27_17', subject: 'russian', section: '3.8. Пунктуация', code: '3.8.4, 3.8.7', title: 'Знаки препинания при однородных членах и в ССП', egeTaskNums: '№16', level: 'Б', status: 'not_started' },
  { id: 'cod_rus_27_18', subject: 'russian', section: '3.8. Пунктуация', code: '3.8.5', title: 'Знаки препинания при обособленных членах предложения', egeTaskNums: '№17', level: 'Б', status: 'not_started' },
  { id: 'cod_rus_27_19', subject: 'russian', section: '3.8. Пунктуация', code: '3.8.6', title: 'Знаки препинания при вводных словах, обращениях, междометиях', egeTaskNums: '№18', level: 'Б', status: 'not_started' },
  { id: 'cod_rus_27_20', subject: 'russian', section: '3.8. Пунктуация', code: '3.8.7–3.8.8', title: 'Знаки препинания в СПП и сложных предложениях с разными видами связи', egeTaskNums: '№19–20', level: 'Б', status: 'not_started' },
  { id: 'cod_rus_27_21', subject: 'russian', section: '3.8. Пунктуация', code: '3.8.1', title: 'Пунктуационный анализ текста (тире, двоеточие, запятая)', egeTaskNums: '№21', level: 'П', status: 'not_started' },

  // Профильная математика (Кодификатор ФИПИ ЕГЭ 2027)
  { id: 'cod_math_27_1', subject: 'math', section: '1. Числа и вычисления', code: '1.1–1.2', title: 'Целые числа, делимость, остатки и теория чисел', egeTaskNums: '№19', level: 'В', status: 'not_started' },
  { id: 'cod_math_27_2', subject: 'math', section: '1. Числа и вычисления', code: '1.3–1.8', title: 'Степени, корни, логарифмы и тригонометрические преобразования', egeTaskNums: '№7', level: 'Б', status: 'not_started' },
  { id: 'cod_math_27_3', subject: 'math', section: '2. Уравнения и неравенства', code: '2.1', title: 'Текстовые задачи (движение, работа, проценты, смеси)', egeTaskNums: '№10', level: 'П', status: 'not_started' },
  { id: 'cod_math_27_4', subject: 'math', section: '2. Уравнения и неравенства', code: '2.1–2.4', title: 'Рациональные, иррациональные, показательные, логарифмические и тригонометрические уравнения', egeTaskNums: '№6, 13', level: 'П', status: 'not_started' },
  { id: 'cod_math_27_5', subject: 'math', section: '2. Уравнения и неравенства', code: '2.5–2.9', title: 'Неравенства: метод интервалов, метод рационализации, прикладные модели', egeTaskNums: '№9, 15', level: 'П', status: 'not_started' },
  { id: 'cod_math_27_6', subject: 'math', section: '2. Уравнения и неравенства', code: '2.10, 3.2', title: 'Уравнения, неравенства и системы с параметром', egeTaskNums: '№18', level: 'В', status: 'not_started' },
  { id: 'cod_math_27_7', subject: 'math', section: '3. Функции, графики и финансы', code: '3.1–3.5', title: 'Исследование и чтение графиков элементарных функций', egeTaskNums: '№11', level: 'П', status: 'not_started' },
  { id: 'cod_math_27_8', subject: 'math', section: '3. Функции, графики и финансы', code: '3.7', title: 'Числовые последовательности и прогрессии', egeTaskNums: '№19', level: 'В', status: 'not_started' },
  { id: 'cod_math_27_9', subject: 'math', section: '3. Функции, графики и финансы', code: '3.8', title: 'Экономические задачи: аннуитет, дифференцированные платежи, оптимизация', egeTaskNums: '№16', level: 'П', status: 'not_started' },
  { id: 'cod_math_27_10', subject: 'math', section: '4. Математический анализ', code: '4.1–4.3', title: 'Производная, касательная, первообразная, экстремумы и наибольшее/наименьшее', egeTaskNums: '№8, 12', level: 'П', status: 'not_started' },
  { id: 'cod_math_27_11', subject: 'math', section: '6. Вероятность и статистика', code: '6.1–6.3', title: 'Классическая вероятность и теоремы о вероятностях сложных событий', egeTaskNums: '№4–5', level: 'П', status: 'not_started' },
  { id: 'cod_math_27_12', subject: 'math', section: '7. Геометрия', code: '7.1', title: 'Планиметрия: треугольники, четырёхугольники, окружности, доказательство и счёт', egeTaskNums: '№1, 17', level: 'П', status: 'not_started' },
  { id: 'cod_math_27_13', subject: 'math', section: '7. Геометрия', code: '7.2–7.4', title: 'Стереометрия: объёмы, площади, углы, расстояния и сечения многогранников', egeTaskNums: '№3, 14', level: 'П', status: 'not_started' },
  { id: 'cod_math_27_14', subject: 'math', section: '7. Геометрия', code: '7.5', title: 'Векторы и координаты на плоскости и в пространстве', egeTaskNums: '№2, 14', level: 'Б', status: 'not_started' },

  // Физика (Кодификатор ФИПИ ЕГЭ 2027)
  { id: 'cod_phys_27_1', subject: 'physics', section: '1. Механика', code: '1.1', title: 'Кинематика: равномерное и равноускоренное движение, свободное падение, движение по окружности', egeTaskNums: '№1, 5–6, 22, 26', level: 'Б', status: 'not_started' },
  { id: 'cod_phys_27_2', subject: 'physics', section: '1. Механика', code: '1.2', title: 'Динамика: инерциальные системы отсчёта, законы Ньютона, силы тяжести, упругости и трения', egeTaskNums: '№2, 5–6, 22, 26', level: 'Б', status: 'not_started' },
  { id: 'cod_phys_27_3', subject: 'physics', section: '1. Механика', code: '1.3', title: 'Статика и гидростатика: момент силы, равновесие тел, давление, закон Архимеда', egeTaskNums: '№4, 5–6, 22, 26', level: 'Б', status: 'not_started' },
  { id: 'cod_phys_27_4', subject: 'physics', section: '1. Механика', code: '1.4', title: 'Законы сохранения в механике: импульс, механическая работа, мощность, кинетическая и потенциальная энергия', egeTaskNums: '№3, 5–6, 22, 26', level: 'П', status: 'not_started' },
  { id: 'cod_phys_27_5', subject: 'physics', section: '1. Механика', code: '1.5', title: 'Механические колебания и волны: маятники, период, частота, резонанс и звук', egeTaskNums: '№4–6, 18', level: 'Б', status: 'not_started' },

  { id: 'cod_phys_27_6', subject: 'physics', section: '2. Молекулярная физика и термодинамика', code: '2.1', title: 'МКТ: основное уравнение, идеальный газ, изопроцессы, насыщенный пар и влажность воздуха', egeTaskNums: '№7, 9–10, 23–24', level: 'Б', status: 'not_started' },
  { id: 'cod_phys_27_7', subject: 'physics', section: '2. Молекулярная физика и термодинамика', code: '2.2', title: 'Термодинамика: внутренняя энергия, работа газа, первый закон, теплоёмкость и цикл Карно', egeTaskNums: '№8–10, 23–24', level: 'П', status: 'not_started' },

  { id: 'cod_phys_27_8', subject: 'physics', section: '3. Электродинамика', code: '3.1', title: 'Электрическое поле: закон Кулона, напряжённость, потенциал, конденсаторы и энергия поля', egeTaskNums: '№11, 14–15, 21, 25', level: 'Б', status: 'not_started' },
  { id: 'cod_phys_27_9', subject: 'physics', section: '3. Электродинамика', code: '3.2', title: 'Законы постоянного тока: закон Ома для полной цепи, соединение проводников, работа и мощность', egeTaskNums: '№11, 14–15, 21, 25', level: 'П', status: 'not_started' },
  { id: 'cod_phys_27_10', subject: 'physics', section: '3. Электродинамика', code: '3.3', title: 'Магнитное поле: индукция, сила Ампера и сила Лоренца', egeTaskNums: '№12, 14–15, 21, 25', level: 'П', status: 'not_started' },
  { id: 'cod_phys_27_11', subject: 'physics', section: '3. Электродинамика', code: '3.4', title: 'Электромагнитная индукция: закон Фарадея, правило Ленца, самоиндукция и энергия магнитного поля', egeTaskNums: '№12, 14–15, 21, 25', level: 'В', status: 'not_started' },
  { id: 'cod_phys_27_12', subject: 'physics', section: '3. Электродинамика', code: '3.5', title: 'Электромагнитные колебания и волны: колебательный контур, формула Томсона и шкала волн', egeTaskNums: '№13–15, 21, 25', level: 'П', status: 'not_started' },
  { id: 'cod_phys_27_13', subject: 'physics', section: '3. Электродинамика', code: '3.6', title: 'Оптика: отражение и преломление света, тонкие линзы, интерференция и дифракция', egeTaskNums: '№13–15, 21, 25', level: 'П', status: 'not_started' },

  { id: 'cod_phys_27_14', subject: 'physics', section: '4. Квантовая физика', code: '4.1', title: 'Корпускулярно-волновой дуализм: фотоны, фотоэффект, уравнение Эйнштейна и импульс фотона', egeTaskNums: '№17–18', level: 'Б', status: 'not_started' },
  { id: 'cod_phys_27_15', subject: 'physics', section: '4. Квантовая физика', code: '4.2', title: 'Физика атома: планетарная модель, постулаты Бора, линейчатые спектры излучения и поглощения', egeTaskNums: '№16–18', level: 'Б', status: 'not_started' },
  { id: 'cod_phys_27_16', subject: 'physics', section: '4. Квантовая физика', code: '4.3', title: 'Физика атомного ядра: радиоактивный распад, период полураспада, дефект массы и ядерные реакции', egeTaskNums: '№16–18', level: 'Б', status: 'not_started' },

  // Информатика (Кодификатор ФИПИ ЕГЭ 2027)
  { id: 'cod_inf_27_1', subject: 'informatics', section: '1. Цифровая грамотность', code: '1.1–1.2', title: 'Параллельные процессы, диаграммы и адресация в компьютерных сетях (IPv4, маска подсети)', egeTaskNums: '№13, 22', level: 'П', status: 'not_started' },
  { id: 'cod_inf_27_2', subject: 'informatics', section: '2. Теоретические основы информатики', code: '2.1–2.2', title: 'Кодирование информации, условие Фано и комбинаторика (подсчёт числа слов и паролей)', egeTaskNums: '№4, 8, 11', level: 'Б', status: 'not_started' },
  { id: 'cod_inf_27_3', subject: 'informatics', section: '2. Теоретические основы информатики', code: '2.3, 2.6', title: 'Позиционные системы счисления, кодирование графических и звуковых данных', egeTaskNums: '№7, 14', level: 'Б', status: 'not_started' },
  { id: 'cod_inf_27_4', subject: 'informatics', section: '2. Теоретические основы информатики', code: '2.7', title: 'Алгебра логики: таблицы истинности, логические законы, делимость и поразрядная конъюнкция', egeTaskNums: '№2, 15', level: 'П', status: 'not_started' },
  { id: 'cod_inf_27_5', subject: 'informatics', section: '2. Теоретические основы информатики', code: '2.10', title: 'Информационное моделирование: графы, матрицы смежности и весовые таблицы', egeTaskNums: '№1', level: 'Б', status: 'not_started' },
  { id: 'cod_inf_27_6', subject: 'informatics', section: '2. Теоретические основы информатики', code: '2.15', title: 'Теория игр: деревья решений и выигрышные стратегии в играх с камнями', egeTaskNums: '№19–21', level: 'П', status: 'not_started' },
  { id: 'cod_inf_27_7', subject: 'informatics', section: '3. Алгоритмы и программирование', code: '3.3', title: 'Формальные исполнители, циклы и подсчёт числа программ динамическим программированием', egeTaskNums: '№5–6, 12, 23', level: 'П', status: 'not_started' },
  { id: 'cod_inf_27_8', subject: 'informatics', section: '3. Алгоритмы и программирование', code: '3.4, 3.7', title: 'Рекурсивные функции, теория чисел, поиск делителей и масок целых чисел', egeTaskNums: '№16, 25', level: 'П', status: 'not_started' },
  { id: 'cod_inf_27_9', subject: 'informatics', section: '3. Алгоритмы и программирование', code: '3.9', title: 'Обработка символьных и строковых данных из текстового файла', egeTaskNums: '№24', level: 'В', status: 'not_started' },
  { id: 'cod_inf_27_10', subject: 'informatics', section: '3. Алгоритмы и программирование', code: '3.10', title: 'Обработка массивов из файла: пары/тройки, сортировка и жадные алгоритмы', egeTaskNums: '№17, 26', level: 'В', status: 'not_started' },
  { id: 'cod_inf_27_11', subject: 'informatics', section: '4. Информационные технологии', code: '4.1', title: 'Анализ данных и кластеризация точек (файлы А и Б)', egeTaskNums: '№27', level: 'В', status: 'not_started' },
  { id: 'cod_inf_27_12', subject: 'informatics', section: '4. Информационные технологии', code: '4.2, 4.5–4.6', title: 'Электронные таблицы, реляционные базы данных и поиск в текстовых документах', egeTaskNums: '№3, 9–10, 18', level: 'Б', status: 'not_started' },
];
