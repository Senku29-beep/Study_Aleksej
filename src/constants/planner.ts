import type {
  CodifierTopic,
  ExamSubjectKey,
  LessonGroupKey,
  Priority,
  SubjectKey,
  UniversityTarget,
  UserProfile,
} from '../types/planner';

export const STORAGE_KEYS = {
  LESSONS: 'lessons_v5',
  PROFILE: 'profile_v2',
  THEME: 'theme_v1',
  WINTER: 'winter_theme_v1',
  DEMO: 'demo_shown_v3',
  FOCUS: 'focus_v1',
  SOUND: 'sound_v1',
  EXAMS: 'exams_v1',
  MISTAKES: 'mistakes_v1',
  MATERIALS: 'materials_v1',
  MATERIAL_FOLDERS: 'material_folders_v1',
  FLASHCARDS: 'flashcards_v1',
  UNIVERSITIES: 'universities_v1',
  SCHEDULE: 'schedule_v1',
  CODIFIER: 'codifier_v2',
  CODIFIER_LEGACY: 'codifier_v1',
  QUOTE_HIDDEN: 'quote_hidden',
  LAST_CONFETTI: 'last_confetti',
} as const;

export const DEFAULT_SHEETS_CSV_URL =
  'https://docs.google.com/spreadsheets/d/e/2PACX-1vRStEOz0yo1xWxR9byLXjv7RO4ypdXJ5ZSgX3CeMdyjF-1kUNRZoOIH_JRGJnBo6Q/pub?output=csv';

export const DEFAULT_DRIVE_FOLDERS = [
  {
    id: 'drv_init_1',
    url: 'https://drive.google.com/drive/folders/1F3qYESWPLtcZ-85Q6MNRmqVxNlrtIRrI?usp=sharing',
  },
  {
    id: 'drv_init_2',
    url: 'https://drive.google.com/drive/folders/1EeF9bs91tH2ku03TdRHgDKcOkBH80wZQ?usp=sharing',
  },
  {
    id: 'drv_init_3',
    url: 'https://drive.google.com/drive/folders/1EkgLuVrA_7dyOujo6YQYp43LwLysAhT8?usp=sharing',
  },
  {
    id: 'drv_init_4',
    url: 'https://drive.google.com/drive/folders/1F4RlPspkusAtk4UoAlqUM_p6nOdkIDR_?usp=sharing',
  },
];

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
    taskWeights: [1, 1, 1, 1, 2, 2, 1, 1, 2, 2, 1, 1, 1, 2, 2, 1, 2, 2, 1, 1, 3, 2, 2, 3, 3, 4],
    primaryToSecondary: [
      [1, 5], [2, 9], [3, 14], [4, 18], [5, 23], [6, 27], [7, 32], [8, 36], [9, 39], [10, 41],
      [11, 43], [12, 44], [13, 46], [14, 48], [15, 49], [16, 51], [17, 53], [18, 54], [19, 56], [20, 58],
      [21, 59], [22, 61], [23, 62], [24, 64], [25, 65], [26, 67], [27, 68], [28, 70], [29, 71], [30, 73],
      [31, 74], [32, 76], [33, 77], [34, 79], [35, 80], [36, 82], [37, 84], [38, 86], [39, 88], [40, 90],
      [41, 92], [42, 94], [43, 96], [44, 98], [45, 100],
    ],
  },
  informatics: {
    taskWeights: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2],
    primaryToSecondary: [
      [1, 7], [2, 14], [3, 20], [4, 27], [5, 34], [6, 40], [7, 43], [8, 46], [9, 48], [10, 51],
      [11, 54], [12, 56], [13, 59], [14, 62], [15, 64], [16, 67], [17, 70], [18, 72], [19, 75], [20, 78],
      [21, 80], [22, 83], [23, 85], [24, 88], [25, 90], [26, 93], [27, 95], [28, 98], [29, 100],
    ],
  },
};

export const EXAM_DURATION_MINUTES: Record<ExamSubjectKey, number> = {
  russian: 210, // 3 ч 30 мин
  math: 235, // 3 ч 55 мин
  physics: 235, // 3 ч 55 мин
  informatics: 235, // 3 ч 55 мин
};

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
  if (subject === 'physics') {
    if (num <= 20) {
      const w = EXAM_SCHEMA.physics.taskWeights[idx] ?? 1;
      return w >= 2 ? 5 : 3;
    }
    if (num <= 23) return 20;
    if (num <= 25) return 25;
    return 40; // 26
  }
  // informatics
  if (num <= 18) return 4;
  if (num <= 25) return 8;
  return 45; // 26, 27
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
  { key: 'physics', subject: 'Физика', shortDate: '10 июня', timestamp: new Date(2027, 5, 10, 10, 0).getTime(), color: '#7c3aed' },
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
    id: 'uni_itmo_pi',
    university: 'ИТМО',
    program: 'Программная инженерия',
    city: 'Санкт-Петербург',
    subjects: ['math', 'informatics', 'russian'],
    passingScore: 294,
    paidScore: 256,
    budgetPlaces: 120,
    note: 'Учитывает ИД до +10 баллов',
    createdAt: 1,
  },
  {
    id: 'uni_bmstu_iu',
    university: 'МГТУ им. Н. Э. Баумана',
    program: 'Информатика и вычислительная техника',
    city: 'Москва',
    subjects: ['math', 'informatics', 'russian'],
    passingScore: 274,
    paidScore: 220,
    budgetPlaces: 185,
    createdAt: 2,
  },
  {
    id: 'uni_mephi_pmf',
    university: 'НИЯУ МИФИ',
    program: 'Прикладная математика и физика',
    city: 'Москва',
    subjects: ['math', 'physics', 'russian'],
    passingScore: 271,
    paidScore: 215,
    budgetPlaces: 75,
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
    { taskNum: 1, title: 'Кинематика: равномерное и равноускоренное движение', codes: '1.1.5–1.1.6', level: 'Б', maxPoints: 1 },
    { taskNum: 2, title: 'Динамика: законы Ньютона, Гука, трения, тяготения', codes: '1.2.4, 1.2.6–1.2.8', level: 'Б', maxPoints: 1 },
    { taskNum: 3, title: 'Законы сохранения импульса и механической энергии', codes: '1.4.1–1.4.8', level: 'Б', maxPoints: 1 },
    { taskNum: 4, title: 'Статика, закон Архимеда, колебания и волны', codes: '1.3, 1.5', level: 'Б', maxPoints: 1 },
    { taskNum: 5, title: 'Анализ физических процессов в механике (выбор)', codes: '1', level: 'П', maxPoints: 2 },
    { taskNum: 6, title: 'Изменение величин и соответствие в механике', codes: '1', level: 'Б', maxPoints: 2 },
    { taskNum: 7, title: 'МКТ: идеальный газ, уравнение Менделеева — Клапейрона', codes: '2.1.8–2.1.12', level: 'Б', maxPoints: 1 },
    { taskNum: 8, title: 'Термодинамика: 1-й закон, теплота, работа, КПД', codes: '2.2.4–2.2.10', level: 'Б', maxPoints: 1 },
    { taskNum: 9, title: 'Анализ процессов в МКТ и термодинамике (выбор)', codes: '2', level: 'П', maxPoints: 2 },
    { taskNum: 10, title: 'Изменение величин и соответствие в МКТ и термодинамике', codes: '2', level: 'Б', maxPoints: 2 },
    { taskNum: 11, title: 'Электростатика и законы постоянного тока', codes: '3.1–3.2', level: 'Б', maxPoints: 1 },
    { taskNum: 12, title: 'Магнетизм и электромагнитная индукция', codes: '3.3–3.4', level: 'Б', maxPoints: 1 },
    { taskNum: 13, title: 'Колебательный контур, геометрическая оптика, линзы', codes: '3.5.1, 3.6.2–3.6.7', level: 'Б', maxPoints: 1 },
    { taskNum: 14, title: 'Анализ процессов в электродинамике (выбор)', codes: '3', level: 'П', maxPoints: 2 },
    { taskNum: 15, title: 'Изменение величин и соответствие в электродинамике', codes: '3', level: 'Б', maxPoints: 2 },
    { taskNum: 16, title: 'Квантовая, атомная и ядерная физика', codes: '4.2–4.3', level: 'Б', maxPoints: 1 },
    { taskNum: 17, title: 'Изменение величин и соответствие в квантовой физике', codes: '4', level: 'Б', maxPoints: 2 },
    { taskNum: 18, title: 'Анализ утверждений по всем разделам физики', codes: '1–4', level: 'Б', maxPoints: 2 },
    { taskNum: 19, title: 'Погрешности прямых измерений (приборы)', codes: 'Методология', level: 'Б', maxPoints: 1 },
    { taskNum: 20, title: 'Планирование эксперимента и отбор оборудования', codes: 'Методология', level: 'Б', maxPoints: 1 },
    { taskNum: 21, title: 'Качественная задача по электродинамике (2027)', codes: '3', level: 'П', maxPoints: 3 },
    { taskNum: 22, title: 'Расчётная задача по механике', codes: '1', level: 'П', maxPoints: 2 },
    { taskNum: 23, title: 'Расчётная задача по МКТ и термодинамике (2027)', codes: '2', level: 'П', maxPoints: 2 },
    { taskNum: 24, title: 'Сложная расчётная задача по МКТ / термодинамике', codes: '2', level: 'В', maxPoints: 3 },
    { taskNum: 25, title: 'Сложная расчётная задача по электродинамике', codes: '3', level: 'В', maxPoints: 3 },
    { taskNum: 26, title: 'Сложная задача по механике с обоснованием модели', codes: '1.1–1.4', level: 'В', maxPoints: 4 },
  ],
  informatics: [
    { taskNum: 1, title: 'Информационные модели: графы и таблицы', codes: '2.10', level: 'Б', maxPoints: 1 },
    { taskNum: 2, title: 'Алгебра логики и таблицы истинности', codes: '2.7', level: 'Б', maxPoints: 1 },
    { taskNum: 3, title: 'Поиск в реляционных базах данных (ПО)', codes: '4.5', level: 'Б', maxPoints: 1 },
    { taskNum: 4, title: 'Кодирование и декодирование, условие Фано', codes: '2.1', level: 'Б', maxPoints: 1 },
    { taskNum: 5, title: 'Исполнение и анализ простых алгоритмов', codes: '3.3', level: 'Б', maxPoints: 1 },
    { taskNum: 6, title: 'Исполнитель (Черепаха и др.) и циклы', codes: '3.3', level: 'Б', maxPoints: 1 },
    { taskNum: 7, title: 'Объём памяти графики и звука', codes: '2.6', level: 'Б', maxPoints: 1 },
    { taskNum: 8, title: 'Комбинаторика и подсчёт слов/кодов', codes: '2.2', level: 'Б', maxPoints: 1 },
    { taskNum: 9, title: 'Обработка чисел в электронных таблицах (ПО)', codes: '4.2', level: 'Б', maxPoints: 1 },
    { taskNum: 10, title: 'Поиск в текстовом процессоре (ПО)', codes: '4.6', level: 'Б', maxPoints: 1 },
    { taskNum: 11, title: 'Информационный объём сообщений и паролей', codes: '2.2', level: 'П', maxPoints: 1 },
    { taskNum: 12, title: 'Исполнитель с фиксированным набором команд', codes: '3.3', level: 'П', maxPoints: 1 },
    { taskNum: 13, title: 'IP-адресация и маска подсети', codes: '1.2', level: 'П', maxPoints: 1 },
    { taskNum: 14, title: 'Позиционные системы счисления', codes: '2.3', level: 'П', maxPoints: 1 },
    { taskNum: 15, title: 'Законы математической логики', codes: '2.7', level: 'П', maxPoints: 1 },
    { taskNum: 16, title: 'Рекуррентные выражения (ПО)', codes: '3.7', level: 'П', maxPoints: 1 },
    { taskNum: 17, title: 'Обработка числовых последовательностей (ПО)', codes: '3.10', level: 'П', maxPoints: 1 },
    { taskNum: 18, title: 'Динамическое программирование в таблицах (ПО)', codes: '4.2, 4.5', level: 'П', maxPoints: 1 },
    { taskNum: 19, title: 'Теория игр — 1-й ход', codes: '2.15', level: 'Б', maxPoints: 1 },
    { taskNum: 20, title: 'Теория игр — выигрышная стратегия', codes: '2.15', level: 'П', maxPoints: 1 },
    { taskNum: 21, title: 'Теория игр — дерево игры и стратегия', codes: '2.15', level: 'В', maxPoints: 1 },
    { taskNum: 22, title: 'Многопроцессорные системы и параллельные вычисления (ПО)', codes: '1.1', level: 'П', maxPoints: 1 },
    { taskNum: 23, title: 'Динамический подсчёт программ исполнителя', codes: '3.3', level: 'П', maxPoints: 1 },
    { taskNum: 24, title: 'Обработка символьных строк (ПО)', codes: '3.9', level: 'В', maxPoints: 1 },
    { taskNum: 25, title: 'Обработка целых чисел, делители, маски (ПО)', codes: '3.4', level: 'В', maxPoints: 1 },
    { taskNum: 26, title: 'Сортировка и жадные алгоритмы (ПО)', codes: '3.10', level: 'В', maxPoints: 2 },
    { taskNum: 27, title: 'Анализ данных / кластеризация, 1 файл (2027, ПО)', codes: '4.1', level: 'В', maxPoints: 2 },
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
  { id: 'cod_phys_27_1', subject: 'physics', section: '1. Механика', code: '1.1', title: 'Кинематика: равномерное, равноускоренное и криволинейное движение', egeTaskNums: '№1, 5–6, 26', level: 'Б', status: 'not_started' },
  { id: 'cod_phys_27_2', subject: 'physics', section: '1. Механика', code: '1.2', title: 'Динамика: законы Ньютона, упругость, трение, всемирное тяготение', egeTaskNums: '№2, 5–6, 22, 26', level: 'Б', status: 'not_started' },
  { id: 'cod_phys_27_3', subject: 'physics', section: '1. Механика', code: '1.3', title: 'Статика, моменты сил, давление и закон Архимеда', egeTaskNums: '№4–6, 22', level: 'Б', status: 'not_started' },
  { id: 'cod_phys_27_4', subject: 'physics', section: '1. Механика', code: '1.4', title: 'Законы сохранения импульса и механической энергии', egeTaskNums: '№3, 5–6, 22, 26', level: 'П', status: 'not_started' },
  { id: 'cod_phys_27_5', subject: 'physics', section: '1. Механика', code: '1.5', title: 'Механические колебания и волны, математический и пружинный маятники', egeTaskNums: '№4–6', level: 'Б', status: 'not_started' },
  { id: 'cod_phys_27_6', subject: 'physics', section: '2. Молекулярная физика и термодинамика', code: '2.1', title: 'МКТ идеального газа, изопроцессы, влажность и насыщенный пар', egeTaskNums: '№7, 9–10, 23–24', level: 'Б', status: 'not_started' },
  { id: 'cod_phys_27_7', subject: 'physics', section: '2. Молекулярная физика и термодинамика', code: '2.2', title: 'Первый закон термодинамики, тепловой баланс, тепловые машины и КПД', egeTaskNums: '№8–10, 23–24', level: 'П', status: 'not_started' },
  { id: 'cod_phys_27_8', subject: 'physics', section: '3. Электродинамика', code: '3.1', title: 'Электростатика: закон Кулона, напряжённость, потенциал, конденсаторы', egeTaskNums: '№11, 14–15, 21, 25', level: 'Б', status: 'not_started' },
  { id: 'cod_phys_27_9', subject: 'physics', section: '3. Электродинамика', code: '3.2', title: 'Законы постоянного тока: Ома, Джоуля — Ленца, мощность, цепи', egeTaskNums: '№11, 14–15, 21, 25', level: 'П', status: 'not_started' },
  { id: 'cod_phys_27_10', subject: 'physics', section: '3. Электродинамика', code: '3.3–3.4', title: 'Магнитное поле (Ампер, Лоренц) и электромагнитная индукция, самоиндукция', egeTaskNums: '№12, 14–15, 21, 25', level: 'П', status: 'not_started' },
  { id: 'cod_phys_27_11', subject: 'physics', section: '3. Электродинамика', code: '3.5', title: 'Электромагнитные колебания (контур Томсона) и волны', egeTaskNums: '№13–15, 21', level: 'П', status: 'not_started' },
  { id: 'cod_phys_27_12', subject: 'physics', section: '3. Электродинамика', code: '3.6', title: 'Геометрическая и волновая оптика (линзы, преломление, интерференция)', egeTaskNums: '№13–15, 21', level: 'Б', status: 'not_started' },
  { id: 'cod_phys_27_13', subject: 'physics', section: '4. Квантовая физика и методология', code: '4.1–4.3', title: 'Фотоэффект, постулаты Бора, спектры, ядерные реакции и период полураспада', egeTaskNums: '№16–17', level: 'Б', status: 'not_started' },
  { id: 'cod_phys_27_14', subject: 'physics', section: '4. Квантовая физика и методология', code: '1–4', title: 'Методы научного познания: погрешности измерений и планирование опыта', egeTaskNums: '№18–20', level: 'Б', status: 'not_started' },

  // Информатика (Кодификатор ФИПИ ЕГЭ 2027)
  { id: 'cod_inf_27_1', subject: 'informatics', section: '1. Цифровая грамотность и сети', code: '1.1–1.2', title: 'Многопроцессорные системы и IP-адресация (маски подсетей)', egeTaskNums: '№13, 22', level: 'П', status: 'not_started' },
  { id: 'cod_inf_27_2', subject: 'informatics', section: '2. Теоретические основы информатики', code: '2.1', title: 'Кодирование и декодирование данных, условие Фано', egeTaskNums: '№4', level: 'Б', status: 'not_started' },
  { id: 'cod_inf_27_3', subject: 'informatics', section: '2. Теоретические основы информатики', code: '2.2, 2.6', title: 'Комбинаторика, информационный объём графики, звука и паролей', egeTaskNums: '№7, 8, 11', level: 'Б', status: 'not_started' },
  { id: 'cod_inf_27_4', subject: 'informatics', section: '2. Теоретические основы информатики', code: '2.3', title: 'Позиционные системы счисления и арифметика в них', egeTaskNums: '№14', level: 'П', status: 'not_started' },
  { id: 'cod_inf_27_5', subject: 'informatics', section: '2. Теоретические основы информатики', code: '2.7', title: 'Алгебра логики, таблицы истинности и логические уравнения', egeTaskNums: '№2, 15', level: 'П', status: 'not_started' },
  { id: 'cod_inf_27_6', subject: 'informatics', section: '2. Теоретические основы информатики', code: '2.10', title: 'Информационные модели: графы и весовые матрицы', egeTaskNums: '№1', level: 'Б', status: 'not_started' },
  { id: 'cod_inf_27_7', subject: 'informatics', section: '2. Теоретические основы информатики', code: '2.15', title: 'Теория игр: выигрышные стратегии и деревья игр', egeTaskNums: '№19–21', level: 'В', status: 'not_started' },
  { id: 'cod_inf_27_8', subject: 'informatics', section: '3. Алгоритмы и программирование', code: '3.3', title: 'Исполнители (Черепаха, Редактор) и динамический подсчёт программ', egeTaskNums: '№5, 6, 12, 23', level: 'П', status: 'not_started' },
  { id: 'cod_inf_27_9', subject: 'informatics', section: '3. Алгоритмы и программирование', code: '3.4', title: 'Обработка целых чисел, поиск делителей и масок чисел', egeTaskNums: '№25', level: 'В', status: 'not_started' },
  { id: 'cod_inf_27_10', subject: 'informatics', section: '3. Алгоритмы и программирование', code: '3.7', title: 'Рекурсивные алгоритмы и мемоизация', egeTaskNums: '№16', level: 'П', status: 'not_started' },
  { id: 'cod_inf_27_11', subject: 'informatics', section: '3. Алгоритмы и программирование', code: '3.9', title: 'Обработка символьных строк и регулярные подпоследовательности', egeTaskNums: '№24', level: 'В', status: 'not_started' },
  { id: 'cod_inf_27_12', subject: 'informatics', section: '3. Алгоритмы и программирование', code: '3.10', title: 'Обработка последовательностей, сортировка и жадные алгоритмы', egeTaskNums: '№17, 26', level: 'В', status: 'not_started' },
  { id: 'cod_inf_27_13', subject: 'informatics', section: '4. Информационные технологии', code: '4.1', title: 'Анализ данных и кластеризация точек (1 файл, 2027)', egeTaskNums: '№27', level: 'В', status: 'not_started' },
  { id: 'cod_inf_27_14', subject: 'informatics', section: '4. Информационные технологии', code: '4.2, 4.5–4.6', title: 'Электронные таблицы, базы данных и поиск в текстовом процессоре', egeTaskNums: '№3, 9, 10, 18', level: 'Б', status: 'not_started' },
];
