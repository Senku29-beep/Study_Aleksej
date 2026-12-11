import { useEffect, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { PRIORITIES, SUBJECTS } from '../constants/planner';
import type { Lesson, LessonFile, Priority, SubjectKey, Subtask } from '../types/planner';
import {
  addDays,
  fileNameFromUrl,
  fileTypeLabel,
  guessFileType,
  isHttpUrl,
  todayISO,
} from '../utils/helpers';
import { minutesToHHMM, SCHEDULE_DAY_END_MIN, timeToMinutes } from '../utils/smartSchedule';

interface LessonFormModalProps {
  open: boolean;
  editingLesson: Lesson | null;
  presetDate?: string;
  presetStartTime?: string;
  presetDuration?: number;
  presetSubject?: SubjectKey;
  onClose: () => void;
  onSave: (
    data: Omit<Lesson, 'id' | 'status' | 'createdAt'>,
    editingId?: string
  ) => void;
}

export function LessonFormModal({
  open,
  editingLesson,
  presetDate,
  presetStartTime,
  presetDuration,
  presetSubject,
  onClose,
  onSave,
}: LessonFormModalProps) {
  const [title, setTitle] = useState('');
  const [link, setLink] = useState('');
  const [platform, setPlatform] = useState('');
  const [duration, setDuration] = useState('');
  const [date, setDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [notes, setNotes] = useState('');
  const [subjects, setSubjects] = useState<SubjectKey[]>([]);
  const [priority, setPriority] = useState<Priority>('medium');
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);
  const [files, setFiles] = useState<LessonFile[]>([]);
  const [newFileName, setNewFileName] = useState('');
  const [newFileUrl, setNewFileUrl] = useState('');
  const [fileErr, setFileErr] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingLesson) {
      setTitle(editingLesson.title || '');
      setLink(editingLesson.link || '');
      setPlatform(editingLesson.platform || '');
      setDuration(String(editingLesson.duration ?? ''));
      setDate(editingLesson.date || '');
      setStartTime(editingLesson.startTime || '');
      setNotes(editingLesson.notes || '');
      setSubjects(editingLesson.subjects || []);
      setPriority(editingLesson.priority || 'medium');
      setSubtasks((editingLesson.subtasks || []).map((s) => ({ ...s })));
      setFiles((editingLesson.files || []).map((f) => ({ ...f })));
    } else {
      setTitle('');
      setLink('');
      setPlatform('');
      setDuration(presetDuration ? String(presetDuration) : '');
      setDate(presetDate ?? todayISO());
      setStartTime(presetStartTime ?? '');
      setNotes('');
      setSubjects(presetSubject ? [presetSubject] : []);
      setPriority('medium');
      setSubtasks([]);
      setFiles([]);
    }
    setNewFileName('');
    setNewFileUrl('');
    setFileErr('');
  }, [open, editingLesson, presetDate, presetStartTime, presetDuration, presetSubject]);

  if (!open) return null;

  const toggleSubject = (key: SubjectKey) => {
    setSubjects((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleAddFile = () => {
    const url = newFileUrl.trim();
    if (!url) return;
    if (!isHttpUrl(url)) {
      setFileErr('Ссылка должна начинаться с http:// или https://');
      return;
    }
    if (files.some((f) => f.url === url)) {
      setFileErr('Этот файл уже добавлен');
      return;
    }
    const name = newFileName.trim() || fileNameFromUrl(url);
    const detectedType = guessFileType(url);
    setFiles((prev) => [
      ...prev,
      { name, url, type: detectedType !== 'file' ? detectedType : guessFileType(name) },
    ]);
    setNewFileName('');
    setNewFileUrl('');
    setFileErr('');
  };

  const buildPayload = () => {
    const cleanSubtasks = subtasks
      .filter((s) => s.text.trim())
      .map((s) => ({ text: s.text.trim(), done: Boolean(s.done) }));

    return {
      title: title.trim(),
      link: link.trim(),
      platform: platform.trim(),
      duration: duration.trim(),
      date,
      startTime: startTime.trim() || undefined,
      notes: notes.trim(),
      subjects,
      priority,
      subtasks: cleanSubtasks,
      files: files.map((f) => ({ ...f, name: f.name.trim() || fileNameFromUrl(f.url) })),
    };
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onSave(buildPayload(), editingLesson?.id);
    onClose();
  };

  const handleSaveAndContinue = () => {
    if (!title.trim()) return;
    onSave(buildPayload());
    setTitle('');
    setLink('');
    setDuration('');
    setStartTime('');
    setNotes('');
    setSubtasks([]);
    setFiles([]);
    setNewFileName('');
    setNewFileUrl('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-2.5 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-enter flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
            {editingLesson ? 'Редактировать урок' : 'Новый урок'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Тема или название урока
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Например: Электромагнитная индукция + 10 задач"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 dark:focus:bg-slate-900"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:col-span-2 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Платформа
                  </label>
                  <input
                    type="text"
                    value={platform}
                    onChange={(e) => setPlatform(e.target.value)}
                    placeholder="100балльный, Вебиум…"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Длительность (мин)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    placeholder="45"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Время начала
                  </label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-mono text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 dark:[color-scheme:dark]"
                  />
                  {(() => {
                    if (!startTime) return null;
                    const durNum = Number(duration);
                    if (!Number.isFinite(durNum) || durNum <= 0) return null;
                    const absEnd = timeToMinutes(startTime) + durNum;
                    if (absEnd <= SCHEDULE_DAY_END_MIN) return null;
                    const extraDays = Math.floor((absEnd - 1) / SCHEDULE_DAY_END_MIN);
                    const endClock =
                      absEnd % SCHEDULE_DAY_END_MIN === 0
                        ? '00:00'
                        : minutesToHHMM(absEnd % SCHEDULE_DAY_END_MIN);
                    return (
                      <div className="mt-1 font-mono text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                        После 00:00 перейдёт на +{extraDays} дн. (до {endClock})
                      </div>
                    );
                  })()}
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Ссылка на видеоурок
                </label>
                <input
                  type="url"
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  placeholder="https://…"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>

            {/* Subjects */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-500 dark:text-slate-400">
                Предметы
              </label>
              <div className="flex flex-wrap gap-1.5">
                {SUBJECTS.map((s) => {
                  const selected = subjects.includes(s.key);
                  return (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() => toggleSubject(s.key)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                        selected
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: s.color }}
                      />
                      <span>{s.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Priority + Date */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[200px_1fr]">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Приоритет
                </label>
                <div className="flex gap-1.5">
                  {PRIORITIES.map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => setPriority(p.key)}
                      className={`flex-1 rounded-lg border py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        priority === p.key
                          ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="min-w-0">
                <label className="mb-1.5 block text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Дата
                </label>
                <div className="flex flex-wrap items-center gap-1.5 sm:flex-nowrap">
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="h-9 w-full min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none sm:flex-1 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 dark:[color-scheme:dark]"
                  />
                  <button
                    type="button"
                    onClick={() => setDate(todayISO())}
                    className="h-9 shrink-0 whitespace-nowrap rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Сег.
                  </button>
                  <button
                    type="button"
                    onClick={() => setDate(addDays(todayISO(), 1))}
                    className="h-9 shrink-0 whitespace-nowrap rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Завтра
                  </button>
                  <button
                    type="button"
                    onClick={() => setDate(addDays(todayISO(), 3))}
                    className="h-9 shrink-0 whitespace-nowrap rounded-lg border border-slate-200 px-2.5 font-mono text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    +3д
                  </button>
                  <button
                    type="button"
                    onClick={() => setDate('')}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:border-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    title="Убрать дату"
                    aria-label="Убрать дату"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Notes */}
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-500 dark:text-slate-400">
                Заметки
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Что повторить, номера задач из ДЗ…"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            {/* Subtasks */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Подзадачи
                </span>
                <button
                  type="button"
                  onClick={() => setSubtasks((prev) => [...prev, { text: '', done: false }])}
                  className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-300"
                >
                  <Plus className="h-3 w-3" />
                  <span>Добавить</span>
                </button>
              </div>
              {subtasks.length === 0 ? (
                <p className="text-xs text-slate-400">Нет подзадач.</p>
              ) : (
                <div className="space-y-1.5">
                  {subtasks.map((st, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={st.text}
                        onChange={(e) =>
                          setSubtasks((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, text: e.target.value } : x))
                          )
                        }
                        placeholder="Шаг подготовки…"
                        className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setSubtasks((prev) => prev.filter((_, i) => i !== idx))
                        }
                        aria-label="Удалить подзадачу"
                        className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Files */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="mb-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                Ссылки на материалы (PDF, конспекты)
              </div>
              <p className="mb-2.5 text-[11px] text-slate-400">
                Яндекс.Диск, Google Drive или OneDrive — вставь ссылку и при необходимости отредактируй название.
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1.4fr_auto]">
                <input
                  type="text"
                  value={newFileName}
                  onChange={(e) => setNewFileName(e.target.value)}
                  placeholder="Название (Конспект…)"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                />
                <input
                  type="text"
                  value={newFileUrl}
                  onChange={(e) => setNewFileUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddFile();
                    }
                  }}
                  placeholder="https://disk.yandex.ru/…"
                  className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={handleAddFile}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Прикрепить
                </button>
              </div>
              {fileErr && <p className="mt-1.5 text-xs text-rose-600">{fileErr}</p>}
              {files.length > 0 && (
                <div className="mt-2.5 space-y-1.5">
                  {files.map((f, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900"
                    >
                      <span className="shrink-0 font-mono text-[10px] text-slate-400">
                        [{fileTypeLabel(f.type)}]
                      </span>
                      <input
                        type="text"
                        value={f.name}
                        onChange={(e) => {
                          const val = e.target.value;
                          const guessed = guessFileType(val);
                          setFiles((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, name: val, type: guessed !== 'file' ? guessed : item.type }
                                : item
                            )
                          );
                        }}
                        className="min-w-0 flex-1 rounded border border-transparent bg-transparent px-1 py-0.5 font-medium text-slate-700 hover:border-slate-200 focus:border-indigo-500 focus:bg-slate-50 focus:outline-none dark:text-slate-200 dark:hover:border-slate-700 dark:focus:bg-slate-950"
                      />
                      <button
                        type="button"
                        onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                        className="shrink-0 text-slate-400 hover:text-rose-600"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-4 py-3.5 sm:px-6 sm:py-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Отмена
            </button>
            {!editingLesson && (
              <button
                type="button"
                onClick={handleSaveAndContinue}
                className="rounded-lg border border-emerald-600 px-4 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500/40 dark:text-emerald-300 dark:hover:bg-emerald-500/10"
              >
                Добавить и ещё
              </button>
            )}
            <button
              type="submit"
              className="rounded-lg bg-emerald-600 px-5 py-2 text-sm font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
            >
              {editingLesson ? 'Сохранить изменения' : 'Добавить урок'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
