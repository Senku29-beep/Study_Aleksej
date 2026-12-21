import { useCallback, useEffect, useState } from 'react';
import { CalendarView } from './components/CalendarView';
import { CodifierView } from './components/CodifierView';
import { CommandPalette } from './components/CommandPalette';
import { ConfettiBurst } from './components/ConfettiBurst';
import { ExamsView } from './components/ExamsView';
import { FocusWidget } from './components/FocusWidget';
import { LessonDetailModal } from './components/LessonDetailModal';
import { LessonFormModal } from './components/LessonFormModal';
import { MaterialsView } from './components/MaterialsView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PlannerView } from './components/PlannerView';
import { ReviewView } from './components/ReviewView';
import { SettingsModal } from './components/SettingsModal';
import { Sidebar } from './components/Sidebar';
import { StatsView } from './components/StatsView';
import { ToastStack } from './components/ToastStack';
import { TopBar } from './components/TopBar';
import { TourOverlay } from './components/TourOverlay';
import { UniversitiesView } from './components/UniversitiesView';
import { WinterOverlay } from './components/WinterOverlay';
import { DEFAULT_DRIVE_FOLDERS } from './constants/planner';
import { usePlannerStore } from './hooks/usePlannerStore';
import type { ExamSubjectKey, Lesson, NavTab, SubjectKey } from './types/planner';
import { exportFullPlannerToExcel, importPlannerDataFromExcel } from './utils/excel';
import { todayISO } from './utils/helpers';
import { buildSmartWindowPlan } from './utils/smartSchedule';

export default function App() {
  const store = usePlannerStore();

  const [activeTab, setActiveTab] = useState<NavTab>('planner');
  const [subjectFilter, setSubjectFilter] = useState<SubjectKey | ''>('');
  const [dayFilter, setDayFilter] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingLesson, setEditingLesson] = useState<Lesson | null>(null);
  const [presetDate, setPresetDate] = useState<string | undefined>(undefined);
  const [presetStartTime, setPresetStartTime] = useState<string | undefined>(undefined);
  const [presetDuration, setPresetDuration] = useState<number | undefined>(undefined);
  const [presetSubject, setPresetSubject] = useState<SubjectKey | undefined>(undefined);

  const [detailLessonId, setDetailLessonId] = useState<string | null>(null);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [focusOpen, setFocusOpen] = useState(false);
  const [focusFullscreen, setFocusFullscreen] = useState(false);

  const detailLesson = detailLessonId
    ? store.lessons.find((l) => l.id === detailLessonId) || null
    : null;

  const today = todayISO();
  const dueReviewCount = store.mistakes.filter(
    (m) => !m.mastered && m.nextReviewDate <= today
  ).length;

  // Global shortcuts (Cmd/Ctrl+K, N, Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
        return;
      }
      if (e.key === 'Escape') {
        if (tourOpen) setTourOpen(false);
        else if (cmdOpen) setCmdOpen(false);
        else if (focusFullscreen) setFocusFullscreen(false);
        else if (formOpen) setFormOpen(false);
        else if (detailLessonId) setDetailLessonId(null);
        else if (settingsOpen) setSettingsOpen(false);
        return;
      }
      if (e.key.toLowerCase() === 'n' && !mod) {
        const tag = (document.activeElement?.tagName || '').toUpperCase();
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
          e.preventDefault();
          setEditingLesson(null);
          setPresetDate(dayFilter || todayISO());
          setPresetStartTime(undefined);
          setPresetDuration(undefined);
          setPresetSubject(undefined);
          setFormOpen(true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tourOpen, cmdOpen, focusFullscreen, formOpen, detailLessonId, settingsOpen, dayFilter]);

  const openNewLesson = (
    date?: string,
    subject?: SubjectKey,
    startTime?: string,
    duration?: number
  ) => {
    setEditingLesson(null);
    setPresetDate(date ?? (dayFilter || todayISO()));
    setPresetStartTime(startTime);
    setPresetDuration(duration);
    setPresetSubject(subject);
    setFormOpen(true);
  };

  const openEditLesson = (lesson: Lesson) => {
    setEditingLesson(lesson);
    setPresetDate(undefined);
    setPresetStartTime(undefined);
    setPresetDuration(undefined);
    setPresetSubject(undefined);
    setFormOpen(true);
  };

  const handleSaveForm = (
    data: Omit<Lesson, 'id' | 'status' | 'createdAt'>,
    editingId?: string
  ) => {
    if (editingId) {
      store.updateLesson(editingId, data);
      store.showToast('Урок обновлён', { type: 'success' });
    } else {
      store.addLesson(data);
    }
  };

  const handleExportExcel = async () => {
    try {
      await exportFullPlannerToExcel({
        lessons: store.lessons,
        exams: store.exams,
        codifierTopics: store.codifierTopics,
        mistakes: store.mistakes,
        materials: store.materials,
        materialFolders: store.materialFolders,
        scheduleBlocks: store.scheduleBlocks,
        universities: store.universities,
        profile: store.profile,
      });
      store.showToast('Полная Excel-таблица (8 вкладок) скачана', { type: 'success' });
    } catch (err) {
      console.error(err);
      store.showToast('Не удалось сформировать Excel-файл', { type: 'error' });
    }
  };

  const handleExportJson = () => {
    const payload = {
      version: 2,
      exportedAt: new Date().toISOString(),
      lessons: store.lessons,
      exams: store.exams,
      profile: store.profile,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `study-planner-${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    store.showToast('JSON-бэкап скачан', { type: 'success' });
  };

  const handleImportJsonFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) {
        store.importLessonsMerge(parsed as Lesson[]);
      } else if (parsed && typeof parsed === 'object') {
        store.importFullBackup(parsed);
      } else {
        store.showToast('Неверный формат JSON', { type: 'error' });
      }
    } catch {
      store.showToast('Не удалось прочитать JSON-файл', { type: 'error' });
    }
  };

  const handleImportExcelFile = async (file: File) => {
    try {
      const { lessons: importedLessons, exams: importedExams } =
        await importPlannerDataFromExcel(file);
      if (!importedLessons.length && !importedExams.length) {
        store.showToast('В таблице не найдены уроки или пробники', { type: 'info' });
        return;
      }
      if (importedLessons.length > 0) {
        store.importLessonsMerge(importedLessons);
      }
      if (importedExams.length > 0) {
        store.importExamsMerge(importedExams);
      }
    } catch {
      store.showToast('Не удалось прочитать Excel/CSV-файл', { type: 'error' });
    }
  };

  const handleEnsurePlanner = useCallback(() => {
    setActiveTab('planner');
  }, []);

  const handleScheduleWeakTask = useCallback(
    (
      subj: ExamSubjectKey,
      taskNum: number,
      specTitle: string,
      lostPoints: number,
      sourceNote?: string
    ) => {
      const plan = buildSmartWindowPlan({
        blocks: store.scheduleBlocks,
        lessons: store.lessons,
        exams: store.exams,
        mistakes: store.mistakes,
        dailyCapacityMinutes: store.profile.dailyCapacityMinutes || 180,
        subjectFilter: subj,
        spreadMode: 'even',
      });
      const matched =
        plan.suggestions.find(
          (s) => s.kind === 'weak_task' && s.subject === subj && s.taskNum === taskNum
        ) || plan.suggestions.find((s) => s.subject === subj);
      const targetDate = matched?.date || todayISO();
      store.addLesson({
        title: `Отработка №${taskNum}: ${specTitle}`,
        date: targetDate,
        startTime: matched?.startTime,
        duration: matched?.durationMin || 45,
        subjects: [subj],
        priority: lostPoints >= 2 ? 'high' : 'medium',
        notes:
          sourceNote ||
          (lostPoints > 0
            ? `Добавлено из трекера ошибок (потеряно ${lostPoints} б. в пробниках)`
            : 'Добавлено из матрицы заданий ЕГЭ'),
        subtasks: [],
        files: [],
      });
      if (matched) {
        store.showToast(
          `Поставлено в расписание: ${matched.dateLabel} · ${matched.startTime}`,
          { type: 'success' }
        );
      }
    },
    [store]
  );

  return (
    <div
      className={`flex min-h-screen overflow-x-clip text-slate-900 transition-colors dark:text-slate-100 ${
        store.winterMode
          ? 'bg-sky-50/75 dark:bg-[#060d1c]'
          : 'bg-slate-50 dark:bg-slate-950'
      }`}
    >
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        selectedSubjectFilter={subjectFilter}
        onSelectSubjectFilter={setSubjectFilter}
        lessons={store.lessons}
        dueReviewCount={dueReviewCount}
        profile={store.profile}
        onOpenSettings={() => setSettingsOpen(true)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          activeTab={activeTab}
          theme={store.theme}
          winterMode={store.winterMode}
          soundEnabled={store.soundEnabled}
          isSyncing={store.isSyncing}
          focus={store.focus}
          onToggleTheme={store.toggleTheme}
          onToggleWinter={store.toggleWinterMode}
          onToggleSound={store.toggleSound}
          onSyncSheets={() => void store.syncSheets(false)}
          onToggleFocus={() => setFocusOpen((v) => !v)}
          onOpenCommandPalette={() => setCmdOpen(true)}
          onOpenNewLesson={() => openNewLesson(dayFilter || todayISO())}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenTour={() => setTourOpen(true)}
        />

        <main className="mx-auto w-full max-w-[1380px] flex-1 p-3 sm:p-6">
          <div key={activeTab} className="animate-view-enter">
          {activeTab === 'planner' && (
            <PlannerView
              lessons={store.lessons}
              profile={store.profile}
              subjectFilter={subjectFilter}
              dayFilter={dayFilter}
              onDayFilterChange={setDayFilter}
              onSubjectFilterChange={setSubjectFilter}
              onToggleLesson={store.toggleLesson}
              onToggleSubtask={store.toggleSubtask}
              onPostponeLesson={store.postponeLesson}
              onDuplicateLesson={store.duplicateLesson}
              onRemoveLesson={store.removeLesson}
              onReorderLessons={store.reorderLessons}
              onOpenNewLesson={(d) => openNewLesson(d)}
              onEditLesson={openEditLesson}
              onOpenLessonDetail={(l) => setDetailLessonId(l.id)}
              onQuickAdd={(title, date) =>
                store.addLesson({
                  title,
                  date: date || todayISO(),
                  subjects: subjectFilter ? [subjectFilter] : [],
                  priority: 'medium',
                  notes: '',
                  subtasks: [],
                  files: [],
                })
              }
              onPostponeAllOverdue={store.postponeAllOverdue}
              onDistributeOverdue={store.distributeOverdue}
              onDeleteAllDone={store.deleteAllDone}
              onDeleteAllLessons={store.deleteAllLessons}
              onClearDemo={store.clearDemo}
              onStartFocusForLesson={(l) => {
                store.startFocusForLesson(l);
                setFocusOpen(true);
              }}
              onExportExcel={() => void handleExportExcel()}
              onExportJson={handleExportJson}
              onImportJsonFile={(f) => void handleImportJsonFile(f)}
              onImportExcelFile={(f) => void handleImportExcelFile(f)}
              onUpdateDailyGoal={(goal) => store.updateProfile({ dailyGoal: goal })}
              onOpenCalendar={() => setActiveTab('calendar')}
            />
          )}

          {activeTab === 'review' && (
            <ReviewView
              mistakes={store.mistakes}
              lessons={store.lessons}
              exams={store.exams}
              subjectFilter={subjectFilter}
              onAddMistake={store.addMistake}
              onMarkReviewed={store.markMistakeReviewed}
              onToggleMastered={store.toggleMistakeMastered}
              onRemoveMistake={store.removeMistake}
              onScheduleLessonReview={store.scheduleReview}
              onOpenLessonDetail={(l) => setDetailLessonId(l.id)}
            />
          )}

          {activeTab === 'materials' && (
            <MaterialsView
              materials={store.materials}
              folders={store.materialFolders}
              lessons={store.lessons}
              subjectFilter={subjectFilter}
              driveFolders={store.profile.driveFolders ?? DEFAULT_DRIVE_FOLDERS}
              driveAppsScriptUrl={store.profile.driveAppsScriptUrl}
              driveLastSyncAt={store.profile.driveLastSyncAt}
              driveNeedsAuth={store.driveNeedsAuth}
              driveUserEmail={store.driveUserEmail}
              isDriveSyncing={store.isDriveSyncing}
              driveSyncError={store.driveSyncError}
              onSubjectFilterChange={setSubjectFilter}
              onAddMaterial={store.addMaterial}
              onRemoveMaterial={store.removeMaterial}
              onMoveMaterialToFolder={store.moveMaterialToFolder}
              onAddFolder={store.addMaterialFolder}
              onRenameFolder={store.renameMaterialFolder}
              onRemoveFolder={store.removeMaterialFolder}
              onOpenLessonDetail={(l) => setDetailLessonId(l.id)}
              onConnectGoogleDrive={() => void store.connectAndSyncGoogleDrive()}
              onDisconnectGoogleDrive={() => void store.disconnectGoogleDrive()}
              onSyncDriveFolders={() => void store.syncDriveFolders(false)}
              onAutoSyncDriveFolders={() => void store.syncDriveFolders(true)}
              onSaveDriveAppsScriptUrl={(u) => void store.saveDriveAppsScriptUrl(u)}
              onAddDriveFolderSource={(url, subj) => void store.addDriveFolderSource(url, subj)}
              onUpdateDriveFolderSource={store.updateDriveFolderSource}
              onRemoveDriveFolderSource={(id) => void store.removeDriveFolderSource(id)}
              onShowToast={store.showToast}
            />
          )}

          {activeTab === 'calendar' && (
            <CalendarView
              lessons={store.lessons}
              blocks={store.scheduleBlocks}
              dailyCapacityMinutes={store.profile.dailyCapacityMinutes || 180}
              exams={store.exams}
              mistakes={store.mistakes}
              onMoveLessonToDate={store.moveLessonToDate}
              onResizeLesson={(id, duration) => store.updateLesson(id, { duration })}
              onOpenLessonDetail={(l) => setDetailLessonId(l.id)}
              onOpenNewLesson={(iso, startTime, duration) =>
                openNewLesson(iso, undefined, startTime, duration)
              }
              onOpenDayInPlanner={(iso) => {
                setDayFilter(iso);
                setActiveTab('planner');
              }}
              onAddBlocks={store.addScheduleBlocks}
              onUpdateBlock={store.updateScheduleBlock}
              onRemoveBlock={store.removeScheduleBlock}
              onSyncCapacity={(minutes) => {
                store.updateProfile({ dailyCapacityMinutes: minutes });
                store.showToast('Дневной лимит нагрузки обновлён по свободным окнам', {
                  type: 'success',
                });
              }}
              onAddLesson={store.addLesson}
              onToggleLesson={store.toggleLesson}
              onRemoveLesson={store.removeLesson}
              onShowToast={store.showToast}
            />
          )}

          {activeTab === 'exams' && (
            <ExamsView
              exams={store.exams}
              mistakes={store.mistakes}
              soundEnabled={store.soundEnabled}
              onSaveAttempt={store.saveExamAttempt}
              onDeleteAttempt={store.deleteExamAttempt}
              onSetGoal={store.setExamGoal}
              onAddMistake={store.addMistake}
              onScheduleWeakTask={(subj, taskNum, specTitle, lostPoints) =>
                handleScheduleWeakTask(subj, taskNum, specTitle, lostPoints)
              }
              onShowToast={store.showToast}
            />
          )}

          {activeTab === 'codifier' && (
            <CodifierView
              topics={store.codifierTopics}
              onSetStatus={store.setCodifierStatus}
              onAddTopic={store.addCodifierTopic}
              onRemoveTopic={store.removeCodifierTopic}
              onSendToPlanner={(title, subject) => {
                store.addLesson({
                  title,
                  date: todayISO(),
                  subjects: [subject],
                  priority: 'medium',
                  notes: 'Добавлено из кодификатора ЕГЭ',
                  subtasks: [],
                  files: [],
                });
              }}
            />
          )}

          {activeTab === 'universities' && (
            <UniversitiesView
              universities={store.universities}
              exams={store.exams}
              mistakes={store.mistakes}
              lessons={store.lessons}
              onAddUniversity={store.addUniversity}
              onUpdateUniversity={store.updateUniversity}
              onRemoveUniversity={store.removeUniversity}
              onOpenExams={() => setActiveTab('exams')}
              onScheduleWeakTask={(subj, taskNum, specTitle, lostPoints) =>
                handleScheduleWeakTask(
                  subj,
                  taskNum,
                  specTitle,
                  lostPoints,
                  'Добавлено из оценки добора баллов для вуза'
                )
              }
            />
          )}

          {activeTab === 'stats' && (
            <StatsView lessons={store.lessons} profile={store.profile} />
          )}
          </div>
        </main>
      </div>

      <FocusWidget
        open={focusOpen}
        fullscreen={focusFullscreen}
        focus={store.focus}
        onOpen={() => setFocusOpen(true)}
        onClose={() => setFocusOpen(false)}
        onEnterFullscreen={() => {
          setFocusOpen(false);
          setFocusFullscreen(true);
        }}
        onExitFullscreen={() => setFocusFullscreen(false)}
        onToggle={store.toggleFocus}
        onReset={store.resetFocus}
        onSelectPreset={store.setFocusPreset}
        onSelectSubject={store.setFocusSubject}
        onClearLesson={store.clearFocusLesson}
      />

      <LessonFormModal
        open={formOpen}
        editingLesson={editingLesson}
        presetDate={presetDate}
        presetStartTime={presetStartTime}
        presetDuration={presetDuration}
        presetSubject={presetSubject}
        onClose={() => setFormOpen(false)}
        onSave={handleSaveForm}
      />

      <LessonDetailModal
        lesson={detailLesson}
        onClose={() => setDetailLessonId(null)}
        onEdit={openEditLesson}
        onToggleLesson={store.toggleLesson}
        onToggleSubtask={store.toggleSubtask}
        onAddSubtask={store.addSubtask}
        onUpdateNotes={(id, notes) => store.updateLesson(id, { notes })}
        onScheduleReview={store.scheduleReview}
        onStartFocus={(l) => {
          store.startFocusForLesson(l);
          setFocusOpen(true);
        }}
      />

      <CommandPalette
        open={cmdOpen}
        lessons={store.lessons}
        onClose={() => setCmdOpen(false)}
        onSelectTab={setActiveTab}
        onOpenNewLesson={() => openNewLesson(todayISO())}
        onOpenLessonDetail={(l) => setDetailLessonId(l.id)}
        onToggleFocus={() => setFocusOpen((v) => !v)}
        onEnterFullscreenFocus={() => setFocusFullscreen(true)}
        onToggleTheme={store.toggleTheme}
        onToggleWinter={store.toggleWinterMode}
        onToggleSound={store.toggleSound}
        onSyncSheets={() => void store.syncSheets(false)}
        onExportExcel={() => void handleExportExcel()}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenTour={() => setTourOpen(true)}
      />

      <SettingsModal
        open={settingsOpen}
        lessons={store.lessons}
        exams={store.exams}
        profile={store.profile}
        isSyncing={store.isSyncing}
        pendingSheetOpsCount={store.pendingSheetOpsCount}
        sheetsSyncError={store.sheetsSyncError}
        sheetsScriptVersionOutdated={store.sheetsScriptVersionOutdated}
        isDriveSyncing={store.isDriveSyncing}
        driveSyncError={store.driveSyncError}
        driveNeedsAuth={store.driveNeedsAuth}
        driveUserEmail={store.driveUserEmail}
        winterMode={store.winterMode}
        onClose={() => setSettingsOpen(false)}
        onUpdateProfile={store.updateProfile}
        onToggleWinter={store.toggleWinterMode}
        onSyncSheets={(urlOverride, examsUrlOverride, scriptUrlOverride) =>
          void store.syncSheets(false, urlOverride, examsUrlOverride, scriptUrlOverride)
        }
        onPushAllToSheets={(scriptUrlOverride, csvUrlOverride) =>
          void store.pushAllToGoogleSheets(scriptUrlOverride, csvUrlOverride)
        }
        onDedupeDuplicates={(scriptUrlOverride, csvUrlOverride) =>
          void store.dedupeDuplicates(scriptUrlOverride, csvUrlOverride)
        }
        onConnectGoogleDrive={() => void store.connectAndSyncGoogleDrive()}
        onDisconnectGoogleDrive={() => void store.disconnectGoogleDrive()}
        onSyncDriveFolders={() => void store.syncDriveFolders(false)}
        onExportExcel={() => void handleExportExcel()}
        onImportLessonsMerge={store.importLessonsMerge}
        onImportExamsMerge={store.importExamsMerge}
        onImportFullBackup={store.importFullBackup}
        onDeleteAllLessons={store.deleteAllLessons}
        onShowToast={store.showToast}
      />

      <TourOverlay
        open={tourOpen}
        onClose={() => setTourOpen(false)}
        onEnsurePlanner={handleEnsurePlanner}
        onSelectTab={setActiveTab}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <WinterOverlay active={store.winterMode} soundEnabled={store.soundEnabled} />
      <OfflineIndicator />
      <ToastStack toasts={store.toasts} onDismiss={store.dismissToast} />
      <ConfettiBurst triggerKey={store.confettiKey} />
    </div>
  );
}
