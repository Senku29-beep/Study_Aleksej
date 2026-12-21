import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  Download,
  FileSpreadsheet,
  Globe,
  LogOut,
  RefreshCw,
  Snowflake,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { DEFAULT_DRIVE_FOLDERS, DEFAULT_SHEETS_CSV_URL } from '../constants/planner';
import type { ExamsData, Lesson, UserProfile } from '../types/planner';
import { downloadLessonsTemplateExcel, importPlannerDataFromExcel } from '../utils/excel';
import {
  generateSheetsTemplateCsv,
  normalizeGoogleSheetsCsvUrl,
  todayISO,
  type MappedSheetExam,
} from '../utils/helpers';
import { buildSheetsAppsScriptCode } from '../utils/sheetsSync';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsModalProps {
  open: boolean;
  lessons: Lesson[];
  exams: ExamsData;
  profile: UserProfile;
  isSyncing: boolean;
  pendingSheetOpsCount?: number;
  sheetsSyncError?: string | null;
  sheetsScriptVersionOutdated?: boolean;
  isDriveSyncing: boolean;
  driveSyncError?: string | null;
  driveNeedsAuth: boolean;
  driveUserEmail: string | null;
  winterMode: boolean;
  onClose: () => void;
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
  onToggleWinter: () => void;
  onSyncSheets: (urlOverride?: string, examsUrlOverride?: string, scriptUrlOverride?: string) => void;
  onPushAllToSheets?: (scriptUrlOverride?: string, csvUrlOverride?: string) => void;
  onDedupeDuplicates?: (scriptUrlOverride?: string, csvUrlOverride?: string) => void;
  onConnectGoogleDrive: () => void;
  onDisconnectGoogleDrive: () => void;
  onSyncDriveFolders: () => void;
  onExportExcel: () => void;
  onImportLessonsMerge: (lessons: Lesson[]) => void;
  onImportExamsMerge: (exams: MappedSheetExam[]) => void;
  onImportFullBackup: (data: {
    lessons?: Lesson[];
    exams?: ExamsData;
    profile?: Partial<UserProfile>;
  }) => void;
  onDeleteAllLessons: () => void;
  onShowToast: (msg: string, opts?: { type?: 'info' | 'success' | 'warning' | 'error' }) => void;
}

export function SettingsModal({
  open,
  lessons,
  exams,
  profile,
  isSyncing,
  pendingSheetOpsCount = 0,
  sheetsSyncError,
  sheetsScriptVersionOutdated = false,
  isDriveSyncing,
  driveSyncError,
  driveNeedsAuth,
  driveUserEmail,
  winterMode,
  onClose,
  onUpdateProfile,
  onToggleWinter,
  onSyncSheets,
  onPushAllToSheets,
  onDedupeDuplicates,
  onConnectGoogleDrive,
  onDisconnectGoogleDrive,
  onSyncDriveFolders,
  onExportExcel,
  onImportLessonsMerge,
  onImportExamsMerge,
  onImportFullBackup,
  onDeleteAllLessons,
  onShowToast,
}: SettingsModalProps) {
  const [sheetsUrl, setSheetsUrl] = useState(profile.sheetsCsvUrl ?? DEFAULT_SHEETS_CSV_URL);
  const [sheetsExamsUrl, setSheetsExamsUrl] = useState(profile.sheetsExamsCsvUrl ?? '');
  const [sheetsScriptUrl, setSheetsScriptUrl] = useState(profile.sheetsAppsScriptUrl ?? '');
  const [scriptGuideOpen, setScriptGuideOpen] = useState(false);
  const [autoSync, setAutoSync] = useState(profile.sheetsAutoSync !== false);
  const [dailyGoal, setDailyGoal] = useState(String(profile.dailyGoal || 3));
  const [capacity, setCapacity] = useState(String(profile.dailyCapacityMinutes || 180));
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);

  useEffect(() => {
    if (open) {
      setSheetsUrl(profile.sheetsCsvUrl ?? DEFAULT_SHEETS_CSV_URL);
      setSheetsExamsUrl(profile.sheetsExamsCsvUrl ?? '');
      setSheetsScriptUrl(profile.sheetsAppsScriptUrl ?? '');
      setAutoSync(profile.sheetsAutoSync !== false);
      setDailyGoal(String(profile.dailyGoal || 3));
      setCapacity(String(profile.dailyCapacityMinutes || 180));
      setConfirmDeleteAll(false);
    }
  }, [
    open,
    profile.sheetsCsvUrl,
    profile.sheetsExamsCsvUrl,
    profile.sheetsAppsScriptUrl,
    profile.sheetsAutoSync,
    profile.dailyGoal,
    profile.dailyCapacityMinutes,
  ]);

  const jsonInputRef = useRef<HTMLInputElement>(null);
  const excelInputRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const sheetLessonsCount = lessons.filter((l) => l.id.startsWith('sheet-')).length;
  const sheetExamsCount = Object.values(exams)
    .flatMap((subjectState) => subjectState?.attempts ?? [])
    .filter((a) => a.source === 'sheet' || a.id.startsWith('sheet-ex-')).length;
  const normalizedPreview = normalizeGoogleSheetsCsvUrl(sheetsUrl);
  const normalizedExamsPreview = normalizeGoogleSheetsCsvUrl(sheetsExamsUrl);

  const handleSavePrefs = () => {
    const goal = Math.max(1, Math.min(50, parseInt(dailyGoal, 10) || 3));
    const cap = Math.max(30, Math.min(720, parseInt(capacity, 10) || 180));
    const cleanedUrl = sheetsUrl.trim();
    const cleanedExamsUrl = sheetsExamsUrl.trim();
    const cleanedScriptUrl = sheetsScriptUrl.trim();
    onUpdateProfile({
      sheetsCsvUrl: cleanedUrl,
      sheetsExamsCsvUrl: cleanedExamsUrl,
      sheetsAppsScriptUrl: cleanedScriptUrl,
      sheetsAutoSync: autoSync,
      dailyGoal: goal,
      dailyCapacityMinutes: cap,
    });
    if (cleanedUrl || cleanedExamsUrl || cleanedScriptUrl) {
      onSyncSheets(cleanedUrl, cleanedExamsUrl, cleanedScriptUrl);
    } else {
      onShowToast('Настройки сохранены', { type: 'success' });
    }
  };

  const handleCopySheetsScript = async () => {
    const code = buildSheetsAppsScriptCode();
    try {
      await navigator.clipboard.writeText(code);
      onShowToast('Код Apps Script скопирован в буфер обмена', { type: 'success' });
    } catch {
      onShowToast('Не удалось автоматически скопировать — попробуйте ещё раз', { type: 'warning' });
    }
  };

  const handleDownloadTemplate = () => {
    const csv = generateSheetsTemplateCsv();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ege-planner-sheets-template.csv';
    a.click();
    URL.revokeObjectURL(url);
    onShowToast('Шаблон CSV скачан — каждая колонка и ячейка открывается отдельно', { type: 'success' });
  };

  const handleDownloadExcelTemplate = async () => {
    try {
      await downloadLessonsTemplateExcel();
      onShowToast('Красивый шаблон Excel (.xlsx) скачан', { type: 'success' });
    } catch {
      onShowToast('Не удалось создать Excel-шаблон', { type: 'error' });
    }
  };

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      lessons,
      exams,
      profile,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `study-backup-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onShowToast('Полная резервная копия JSON скачана', { type: 'success' });
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        onImportLessonsMerge(parsed);
      } else if (parsed && typeof parsed === 'object') {
        onImportFullBackup(parsed);
      } else {
        throw new Error('Invalid format');
      }
    } catch {
      onShowToast('Ошибка чтения JSON файла', { type: 'error' });
    } finally {
      e.target.value = '';
    }
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { lessons: importedLessons, exams: importedExams } =
        await importPlannerDataFromExcel(file);
      if (!importedLessons.length && !importedExams.length) {
        onShowToast('Не найдено строк уроков или пробников для импорта', { type: 'warning' });
      } else {
        if (importedLessons.length > 0) onImportLessonsMerge(importedLessons);
        if (importedExams.length > 0) onImportExamsMerge(importedExams);
      }
    } catch {
      onShowToast('Ошибка чтения Excel/CSV файла', { type: 'error' });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-2.5 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-enter flex max-h-[92dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
            Настройки и синхронизация
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {/* Goals & Capacity */}
          <section className="space-y-3">
            <h4 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
              Ежедневная нагрузка
            </h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
                  Уроков в день (цель)
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={dailyGoal}
                  onChange={(e) => setDailyGoal(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
                  Лимит времени в день (мин)
                </label>
                <input
                  type="number"
                  min={30}
                  max={720}
                  value={capacity}
                  onChange={(e) => setCapacity(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={onToggleWinter}
              className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition-colors ${
                winterMode
                  ? 'border-sky-400 bg-sky-50 text-sky-800 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <Snowflake className="h-4 w-4 text-sky-500" />
                <span>Новогодняя зимняя тема (снег, ёлка, снеговик, снегоуборщик)</span>
              </span>
              <span className="font-mono text-[11px]">{winterMode ? 'ВКЛ' : 'ВЫКЛ'}</span>
            </button>
          </section>

          {/* Google Sheets Sync */}
          <section className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                Синхронизация с Google Таблицей
              </h4>
              <span className="font-mono text-[11px] tabular-nums text-slate-400">
                {sheetLessonsCount} ур. · {sheetExamsCount} пробн.
                {profile.sheetsLastSyncAt
                  ? ` · ${new Date(profile.sheetsLastSyncAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`
                  : ''}
              </span>
            </div>

            {sheetsSyncError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
                Ошибка синхронизации: {sheetsSyncError}. Проверьте доступ к таблице («Все, у кого есть ссылка») или подключение к интернету.
              </div>
            )}

            <div className="space-y-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Основная таблица (уроки и/или пробники по колонке «Тип»)
                </label>
                <input
                  type="url"
                  value={sheetsUrl}
                  onChange={(e) => setSheetsUrl(e.target.value)}
                  placeholder="Вставьте обычную ссылку на Google Таблицу или ссылку CSV…"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
                />
                {sheetsUrl.trim() && normalizedPreview !== sheetsUrl.trim() && (
                  <div className="mt-1 truncate font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                    CSV-адрес: {normalizedPreview}
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Отдельный лист с пробниками (необязательно)
                </label>
                <input
                  type="url"
                  value={sheetsExamsUrl}
                  onChange={(e) => setSheetsExamsUrl(e.target.value)}
                  placeholder="Ссылка на отдельный лист Google Таблицы с пробниками (если храните отдельно)…"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
                />
                {sheetsExamsUrl.trim() && normalizedExamsPreview !== sheetsExamsUrl.trim() && (
                  <div className="mt-1 truncate font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                    CSV пробников: {normalizedExamsPreview}
                  </div>
                )}
              </div>
            </div>

            <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <input
                type="checkbox"
                checked={autoSync}
                onChange={(e) => setAutoSync(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 accent-emerald-600"
              />
              <span>Автосинхронизация (при открытии, разблокировке экрана, возврате сети и каждые 2 мин)</span>
            </label>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleSavePrefs}
                className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
              >
                Сохранить и применить
              </button>
              <button
                type="button"
                disabled={isSyncing}
                onClick={() =>
                  onSyncSheets(sheetsUrl.trim(), sheetsExamsUrl.trim(), sheetsScriptUrl.trim())
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>Синхронизировать</span>
              </button>
              {onDedupeDuplicates && (
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={() => {
                    onUpdateProfile({
                      sheetsCsvUrl: sheetsUrl.trim(),
                      sheetsExamsCsvUrl: sheetsExamsUrl.trim(),
                      sheetsAppsScriptUrl: sheetsScriptUrl.trim(),
                      sheetsAutoSync: autoSync,
                    });
                    onDedupeDuplicates(sheetsScriptUrl.trim(), sheetsUrl.trim());
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300 dark:hover:bg-amber-500/20"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Убрать дубликаты</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleDownloadTemplate}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Шаблон CSV</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadExcelTemplate()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Шаблон Excel (.xlsx)</span>
              </button>
            </div>

            {/* Two-way Google Sheets sync (Apps Script) */}
            <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/50 p-3.5 dark:border-emerald-500/25 dark:bg-emerald-500/5">
              <button
                type="button"
                onClick={() => setScriptGuideOpen((v) => !v)}
                className="flex w-full items-center justify-between gap-2 text-left"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      Двусторонняя запись в Google Таблицу (Apps Script)
                    </span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                        sheetsScriptUrl.trim()
                          ? 'bg-emerald-600/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                          : 'bg-slate-200/80 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {sheetsScriptUrl.trim() ? 'Запись активна' : 'Только чтение CSV'}
                    </span>
                    {pendingSheetOpsCount > 0 && (
                      <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                        В очереди: {pendingSheetOpsCount}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Чтобы время начала, длительность, переносы, статусы, новые уроки и пробники с сайта сразу сохранялись обратно в Google Таблицу.
                  </p>
                </div>
                {scriptGuideOpen ? (
                  <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                )}
              </button>

              {(scriptGuideOpen || Boolean(sheetsScriptUrl.trim())) && (
                <div className="mt-3 space-y-2.5 border-t border-emerald-200/70 pt-3 dark:border-emerald-500/20">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      URL веб-приложения Apps Script для вашей таблицы
                    </label>
                    <input
                      type="url"
                      value={sheetsScriptUrl}
                      onChange={(e) => setSheetsScriptUrl(e.target.value)}
                      placeholder="https://script.google.com/macros/s/…/exec"
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </div>

                  {sheetsScriptVersionOutdated && (
                    <div className="rounded-xl border border-rose-300 bg-rose-50 p-2.5 text-[11px] leading-relaxed text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-200">
                      <div className="font-semibold">
                        В Google Таблице всё ещё работает старая версия скрипта!
                      </div>
                      <p className="mt-0.5">
                        Автозапись приостановлена, чтобы не создавать дубликаты. Нажмите{' '}
                        <strong>«Скопировать код для таблицы»</strong>, замените код в{' '}
                        <strong>Расширения → Apps Script</strong>, сохраните (Ctrl+S), затем нажмите{' '}
                        <strong>Начать развёртывание → Управление развёртываниями → Редактировать (карандаш) → Новая версия → Развернуть</strong>{' '}
                        (ссылка останется прежней). После этого нажмите{' '}
                        <strong>«Убрать дубликаты»</strong>.
                      </p>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopySheetsScript()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Copy className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Скопировать код для таблицы</span>
                    </button>

                    {onPushAllToSheets && (
                      <button
                        type="button"
                        disabled={isSyncing || !sheetsScriptUrl.trim()}
                        onClick={() => {
                          onUpdateProfile({
                            sheetsCsvUrl: sheetsUrl.trim(),
                            sheetsExamsCsvUrl: sheetsExamsUrl.trim(),
                            sheetsAppsScriptUrl: sheetsScriptUrl.trim(),
                            sheetsAutoSync: autoSync,
                          });
                          onPushAllToSheets(sheetsScriptUrl.trim(), sheetsUrl.trim());
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950"
                      >
                        <ArrowUpRight className="h-3.5 w-3.5" />
                        <span>Выгрузить всё в таблицу</span>
                      </button>
                    )}
                  </div>

                  {scriptGuideOpen && (
                    <ol className="list-inside list-decimal space-y-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                      <li>
                        Откройте вашу Google Таблицу → меню{' '}
                        <strong className="text-slate-800 dark:text-slate-200">
                          Расширения → Apps Script
                        </strong>
                        .
                      </li>
                      <li>
                        Удалите весь шаблонный код, вставьте скопированный код и нажмите сохранить (Ctrl+S).
                      </li>
                      <li>
                        Если скрипт уже был развёрнут, нажмите{' '}
                        <strong className="text-slate-800 dark:text-slate-200">
                          Начать развёртывание → Управление развёртываниями → Редактировать → Новая версия → Развернуть
                        </strong>{' '}
                        (ссылка не изменится). Если впервые —{' '}
                        <strong className="text-slate-800 dark:text-slate-200">
                          Новое развёртывание → Веб-приложение
                        </strong>
                        , в пункте «Кто имеет доступ» выберите{' '}
                        <strong className="text-slate-800 dark:text-slate-200">Все</strong> и вставьте
                        ссылку выше.
                      </li>
                    </ol>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                Как подключить единую таблицу уроков и пробников:
              </div>
              <ol className="list-inside list-decimal space-y-0.5">
                <li>Скачай обновлённый «Шаблон CSV» (или «Шаблон Excel») и загрузи в Google Таблицы.</li>
                <li>Открой доступ «Все, у кого есть ссылка — Читатель» (или Файл → Опубликовать в интернете → CSV).</li>
                <li>В столбце «Тип» пиши «Урок» или «Пробник» — добавления, статусы и результаты пробников подтянутся на всех устройствах (включая телефон).</li>
              </ol>
              <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] dark:border-slate-800 dark:bg-slate-900">
                <div>
                  <span className="font-semibold text-slate-700 dark:text-slate-200">Колонки единого шаблона:</span>{' '}
                  Тип · Дата · Время начала · Длительность (мин) · Статус · Предмет · Название · Платформа · Приоритет · Первичный балл · Вторичный балл · Баллы по заданиям · Ссылка · Подзадачи · Файлы · Выполнено · Заметки · ID
                </div>
                <div className="mt-1 text-slate-500 dark:text-slate-400">
                  Для пробника: Тип = Пробник, Первичный/Вторичный балл (можно заполнить только один), Баллы по заданиям: «1:1, 2:0, 13:2».
                </div>
              </div>
            </div>
          </section>

          {/* Google Drive Sync */}
          <section className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cloud className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                <h4 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                  Синхронизация с Google Диском
                </h4>
              </div>
              <span className="font-mono text-[11px] tabular-nums text-slate-400">
                {(profile.driveFolders ?? DEFAULT_DRIVE_FOLDERS).length} пап.
                {profile.driveLastSyncAt
                  ? ` · ${new Date(profile.driveLastSyncAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}`
                  : ''}
              </span>
            </div>

            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Папки с доступом «Все, у кого есть ссылка» синхронизируются автоматически без входа в Google.
              Добавлять новые ссылки можно в разделе «Материалы и шпаргалки → Google Диск» (для GitHub Pages используйте Apps Script в той же панели).
            </p>

            {driveSyncError && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                {driveSyncError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isDriveSyncing}
                onClick={onSyncDriveFolders}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 dark:bg-emerald-500 dark:text-slate-950"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isDriveSyncing ? 'animate-spin' : ''}`} />
                <span>{isDriveSyncing ? 'Синхронизация…' : 'Синхронизировать по ссылкам'}</span>
              </button>
              {!driveNeedsAuth && (
                <button
                  type="button"
                  onClick={onDisconnectGoogleDrive}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Выйти ({driveUserEmail || 'Google'})</span>
                </button>
              )}
            </div>
          </section>

          {/* Install as App (PWA) */}
          <section className="space-y-2.5 border-t border-slate-200 pt-5 dark:border-slate-800">
            <h4 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
              Приложение для телефона и ПК (PWA)
            </h4>
            <PWAInstallButton variant="settings" />
          </section>

          {/* GitHub Pages Deployment */}
          <section className="space-y-2 border-t border-slate-200 pt-5 dark:border-slate-800">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              <Globe className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <h4 className="font-display">Сайт на GitHub Pages</h4>
            </div>
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Проект уже настроен для GitHub Pages: залей репозиторий на GitHub и в{' '}
              <strong className="text-slate-700 dark:text-slate-200">
                Settings → Pages → Build and deployment
              </strong>{' '}
              выбери <strong className="text-slate-700 dark:text-slate-200">GitHub Actions</strong>.
              Сайт соберётся и обновится автоматически.
            </p>
          </section>

          {/* Import / Export */}
          <section className="space-y-3 border-t border-slate-200 pt-5 dark:border-slate-800">
            <h4 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
              Резервное копирование и Excel
            </h4>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={handleExportJson}
                className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Экспорт JSON (бэкап)</span>
              </button>
              <button
                type="button"
                onClick={() => jsonInputRef.current?.click()}
                className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Импорт JSON</span>
              </button>
              <button
                type="button"
                onClick={onExportExcel}
                className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Экспорт Excel (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={() => excelInputRef.current?.click()}
                className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Upload className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Импорт Excel / CSV</span>
              </button>
            </div>
            <input
              ref={jsonInputRef}
              type="file"
              accept=".json"
              hidden
              onChange={handleImportJson}
            />
            <input
              ref={excelInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              hidden
              onChange={handleImportExcel}
            />
          </section>

          {/* Safe app cache reset (preserves localStorage data) */}
          <section className="space-y-2 border-t border-slate-200 pt-5 dark:border-slate-800">
            <h4 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
              Обновление приложения и кэш
            </h4>
            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              Если сайт не обновляется, нажмите кнопку ниже — она сбросит старый кэш и Service Worker, но{' '}
              <strong className="text-slate-700 dark:text-slate-200">
                не удалит ваши уроки, пробники и настройки
              </strong>
              .
            </p>
            <button
              type="button"
              onClick={async () => {
                try {
                  if ('serviceWorker' in navigator) {
                    const regs = await navigator.serviceWorker.getRegistrations();
                    await Promise.all(regs.map((r) => r.unregister()));
                  }
                  if ('caches' in window) {
                    const keys = await caches.keys();
                    await Promise.all(keys.map((k) => caches.delete(k)));
                  }
                } catch {
                  // ignore cache cleanup errors
                }
                const nextUrl = new URL(window.location.href);
                nextUrl.searchParams.set('_refresh', String(Date.now()));
                window.location.replace(nextUrl.toString());
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RefreshCw className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Сбросить кэш и обновить сайт</span>
            </button>
          </section>

          {/* Danger zone */}
          {lessons.length > 0 && (
            <section className="border-t border-slate-200 pt-5 dark:border-slate-800">
              {!confirmDeleteAll ? (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteAll(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3.5 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-500/30 dark:text-rose-400 dark:hover:bg-rose-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Удалить все уроки ({lessons.length})</span>
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 py-2.5 dark:border-rose-500/30 dark:bg-rose-500/10">
                  <span className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                    Удалить все {lessons.length} уроков?
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteAllLessons();
                      setConfirmDeleteAll(false);
                      onClose();
                    }}
                    className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                  >
                    Да, удалить
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAll(false)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  >
                    Отмена
                  </button>
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
