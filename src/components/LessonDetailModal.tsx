import { useState } from 'react';
import { Check, ExternalLink, Play, Plus, Repeat, X } from 'lucide-react';
import type { Lesson } from '../types/planner';
import {
  fileTypeLabel,
  formatDateLong,
  formatDuration,
  getSubjectInfo,
  isHttpUrl,
  subtaskProgress,
} from '../utils/helpers';

interface LessonDetailModalProps {
  lesson: Lesson | null;
  onClose: () => void;
  onEdit: (lesson: Lesson) => void;
  onToggleLesson: (id: string) => void;
  onToggleSubtask: (lessonId: string, idx: number) => void;
  onAddSubtask: (lessonId: string, text: string) => void;
  onUpdateNotes: (id: string, notes: string) => void;
  onScheduleReview: (lesson: Lesson, daysOffset: number) => void;
  onStartFocus: (lesson: Lesson) => void;
}

export function LessonDetailModal({
  lesson,
  onClose,
  onEdit,
  onToggleLesson,
  onToggleSubtask,
  onAddSubtask,
  onUpdateNotes,
  onScheduleReview,
  onStartFocus,
}: LessonDetailModalProps) {
  const [newSubtaskText, setNewSubtaskText] = useState('');

  if (!lesson) return null;

  const isDone = lesson.status === 'done';
  const prog = subtaskProgress(lesson);
  const subjects = lesson.subjects.map((k) => getSubjectInfo(k)).filter(Boolean);

  const handleAddSubtask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubtaskText.trim()) return;
    onAddSubtask(lesson.id, newSubtaskText);
    setNewSubtaskText('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-2.5 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-enter flex max-h-[90dvh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
          <div className="min-w-0">
            <h3 className="font-display text-lg font-bold leading-snug text-slate-900 dark:text-slate-100">
              {lesson.title}
            </h3>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
              {isDone && (
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  Выполнено
                </span>
              )}
              {subjects.map((s) => (
                <span
                  key={s!.key}
                  className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300"
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: s!.color }} />
                  {s!.label}
                </span>
              ))}
              {lesson.date && <span>{formatDateLong(lesson.date)}</span>}
              {lesson.startTime && (
                <span className="font-mono tabular-nums">{lesson.startTime}</span>
              )}
              {lesson.duration && (
                <span className="font-mono tabular-nums">{formatDuration(lesson.duration)}</span>
              )}
              {lesson.platform && <span>{lesson.platform}</span>}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
          {/* Subtasks + inline add */}
          <div>
            <div className="mb-2 flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
              <span>Подзадачи</span>
              {lesson.subtasks.length > 0 && (
                <span className="font-mono tabular-nums">
                  {prog.done}/{prog.total}
                </span>
              )}
            </div>
            <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
              {lesson.subtasks.map((st, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onToggleSubtask(lesson.id, idx)}
                  className="flex w-full items-start gap-2.5 rounded-lg px-2 py-1 text-left text-sm hover:bg-white dark:hover:bg-slate-900"
                >
                  <span
                    className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                      st.done
                        ? 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-slate-950'
                        : 'border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    {st.done && <Check className="h-2.5 w-2.5 stroke-[3]" />}
                  </span>
                  <span
                    className={
                      st.done
                        ? 'text-slate-400 line-through'
                        : 'text-slate-800 dark:text-slate-200'
                    }
                  >
                    {st.text}
                  </span>
                </button>
              ))}
              <form onSubmit={handleAddSubtask} className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={newSubtaskText}
                  onChange={(e) => setNewSubtaskText(e.target.value)}
                  placeholder="Добавить подзадачу…"
                  className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  aria-label="Добавить подзадачу"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          </div>

          {/* Files */}
          {lesson.files.some((f) => isHttpUrl(f.url)) && (
            <div>
              <div className="mb-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                Материалы
              </div>
              <div className="space-y-1.5">
                {lesson.files
                  .filter((f) => isHttpUrl(f.url))
                  .map((f, idx) => (
                    <a
                      key={idx}
                      href={f.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-800 transition-colors hover:border-indigo-400 hover:bg-indigo-50/50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200 dark:hover:border-indigo-500/40 dark:hover:bg-indigo-500/10"
                    >
                      <span className="truncate">
                        <span className="mr-2 font-mono text-xs text-slate-400">
                          [{fileTypeLabel(f.type)}]
                        </span>
                        {f.name}
                      </span>
                      <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    </a>
                  ))}
              </div>
            </div>
          )}

          {/* Notes */}
          <div>
            <label className="mb-2 block text-xs font-semibold text-slate-500 dark:text-slate-400">
              Заметки
            </label>
            <textarea
              rows={3}
              value={lesson.notes}
              onChange={(e) => onUpdateNotes(lesson.id, e.target.value)}
              placeholder="Добавь заметки, формулы или выводы…"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          {/* Spaced Repetition Scheduler */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <Repeat className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Интервальное повторение</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {[1, 3, 7, 14].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onScheduleReview(lesson, d)}
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs font-medium text-slate-700 hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:text-emerald-300"
                >
                  +{d} дн.
                </button>
              ))}
            </div>
          </div>

          {/* Video Link */}
          {lesson.link && isHttpUrl(lesson.link) && (
            <a
              href={lesson.link}
              target="_blank"
              rel="noopener noreferrer"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-3 text-sm font-semibold text-white transition-colors hover:bg-indigo-700"
            >
              <ExternalLink className="h-4 w-4" />
              <span>Открыть видеоурок</span>
            </a>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              onStartFocus(lesson);
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Play className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Запустить фокус</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onToggleLesson(lesson.id);
                onClose();
              }}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {isDone ? 'Вернуть в план' : 'Выполнено'}
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit(lesson);
              }}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
            >
              Редактировать
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
