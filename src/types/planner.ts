export type SubjectKey = 'physics' | 'informatics' | 'math' | 'russian';

export type ExamSubjectKey = 'russian' | 'math' | 'physics' | 'informatics';

export type Priority = 'high' | 'medium' | 'low';

export type LessonStatus = 'planned' | 'done';

export type LessonGroupKey = 'overdue' | 'today' | 'tomorrow' | 'week' | 'later' | 'nodate' | 'done';

export type NavTab =
  | 'planner'
  | 'calendar'
  | 'review'
  | 'materials'
  | 'exams'
  | 'codifier'
  | 'universities'
  | 'stats';

export type FileType =
  | 'pdf'
  | 'image'
  | 'doc'
  | 'sheet'
  | 'slides'
  | 'text'
  | 'archive'
  | 'video'
  | 'audio'
  | 'file';

export interface Subtask {
  text: string;
  done: boolean;
}

export interface LessonFile {
  name: string;
  url: string;
  type: FileType;
}

export interface LessonSheetBaseline {
  title: string;
  date: string;
  startTime: string;
  duration: string;
  status: LessonStatus;
  priority: Priority;
  notes: string;
  platform: string;
  link: string;
  subjects: SubjectKey[];
  subtasksKey: string;
  filesKey: string;
}

export interface Lesson {
  id: string;
  title: string;
  link?: string;
  platform?: string;
  duration?: number | string;
  date?: string;
  startTime?: string;
  subjects: SubjectKey[];
  priority: Priority;
  notes: string;
  subtasks: Subtask[];
  files: LessonFile[];
  status: LessonStatus;
  completedAt?: string;
  createdAt: number;
  isDemo?: boolean;
  source?: 'local' | 'sheet';
  sheetStatus?: LessonStatus;
  sheetRowId?: string;
  sheetBaseline?: LessonSheetBaseline;
  reviewInterval?: number;
}

export interface DriveFolderSource {
  id: string;
  url: string;
  label?: string;
  subject?: SubjectKey;
}

export interface UserProfile {
  totalDone: number;
  dailyGoal: number;
  dailyCapacityMinutes: number;
  focusSessions: number;
  focusMinutes: number;
  focusBySubject: Partial<Record<SubjectKey, number>>;
  sheetsCsvUrl?: string;
  sheetsExamsCsvUrl?: string;
  sheetsAppsScriptUrl?: string;
  sheetsAutoSync?: boolean;
  sheetsLastSyncAt?: number;
  deletedSheetLessonIds?: string[];
  deletedSheetExamIds?: string[];
  driveFolders?: DriveFolderSource[];
  driveAppsScriptUrl?: string;
  driveLastSyncAt?: number;
  created: number;
}

export interface ExamAttemptSheetBaseline {
  date: string;
  note: string;
  planned: boolean;
  primary: number;
  secondary: number;
  totalMinutes?: number;
  taskScoresKey: string;
}

export interface ExamAttempt {
  id: string;
  date: string;
  note: string;
  planned: boolean;
  taskScores: number[];
  taskMinutes?: number[];
  totalMinutes?: number;
  primary: number;
  secondary: number;
  source?: 'local' | 'sheet';
  sheetRowId?: string;
  sheetBaseline?: ExamAttemptSheetBaseline;
}

export interface ExamSubjectState {
  attempts: ExamAttempt[];
  goal: number | null;
}

export type ExamsData = Partial<Record<ExamSubjectKey, ExamSubjectState>>;

export interface FocusState {
  duration: number;
  remaining: number;
  running: boolean;
  startedAt: number | null;
  totalSessions: number;
  totalMinutes: number;
  subject: SubjectKey | null;
  lessonId?: string | null;
  lessonTitle?: string | null;
}

export interface ToastItem {
  id: string;
  message: string;
  type?: 'info' | 'success' | 'warning' | 'error';
  onUndo?: () => void;
}

export interface MistakeItem {
  id: string;
  subject: SubjectKey;
  taskNum?: string;
  title: string;
  note: string;
  nextReviewDate: string;
  intervalDays: number;
  reviewsCount: number;
  mastered: boolean;
  createdAt: number;
}

export type MaterialKind = 'cheatsheet' | 'link' | 'note' | 'file';

export interface MaterialFolder {
  id: string;
  name: string;
  parentId: string | null;
  subject?: SubjectKey;
  taskNum?: string;
  source?: 'local' | 'gdrive';
  driveId?: string;
  driveUrl?: string;
  createdAt: number;
}

export interface MaterialItem {
  id: string;
  subject: SubjectKey;
  kind: MaterialKind;
  title: string;
  content: string;
  url?: string;
  folderId?: string | null;
  fileDataUrl?: string;
  thumbnailUrl?: string;
  fileName?: string;
  fileSize?: number;
  mimeType?: string;
  source?: 'local' | 'gdrive';
  driveId?: string;
  createdAt: number;
}

export interface UniversityTarget {
  id: string;
  university: string;
  program: string;
  city?: string;
  subjects: ExamSubjectKey[];
  passingScore: number;
  paidScore?: number;
  budgetPlaces?: number;
  note?: string;
  createdAt: number;
}

export type WeeklyBlockKind = 'school' | 'tutor' | 'course' | 'sport' | 'other';

export interface WeeklyBlock {
  id: string;
  weekday: number; // 0 = Пн .. 6 = Вс
  title: string;
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  kind: WeeklyBlockKind;
  subject?: SubjectKey;
}

export type CodifierStatus = 'not_started' | 'theory' | 'mastered';

export interface CodifierTopic {
  id: string;
  subject: ExamSubjectKey;
  section: string;
  code: string;
  title: string;
  egeTaskNums?: string;
  level?: 'Б' | 'П' | 'В' | 'БУ/УУ';
  status: CodifierStatus;
  custom?: boolean;
}


