import { useState } from 'react';
import { Clock, Coffee, Maximize2, Minimize2, Pause, Play, RotateCcw, X } from 'lucide-react';
import { SUBJECTS } from '../constants/planner';
import type { FocusState, SubjectKey } from '../types/planner';
import { getSubjectInfo } from '../utils/helpers';

interface FocusWidgetProps {
  open: boolean;
  fullscreen: boolean;
  focus: FocusState;
  onOpen: () => void;
  onClose: () => void;
  onEnterFullscreen: () => void;
  onExitFullscreen: () => void;
  onToggle: () => void;
  onReset: () => void;
  onSelectPreset: (minutes: number) => void;
  onSelectSubject: (subject: SubjectKey | null) => void;
  onClearLesson: () => void;
}

const WORK_PRESETS = [15, 25, 45, 60];
const BREAK_PRESETS = [5, 10];

export function FocusWidget({
  open,
  fullscreen,
  focus,
  onOpen,
  onClose,
  onEnterFullscreen,
  onExitFullscreen,
  onToggle,
  onReset,
  onSelectPreset,
  onSelectSubject,
  onClearLesson,
}: FocusWidgetProps) {
  const [customMin, setCustomMin] = useState('');

  const m = Math.floor(focus.remaining / 60);
  const s = focus.remaining % 60;
  const timeText = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;

  const subjInfo = getSubjectInfo(focus.subject);
  const accentColor = subjInfo ? subjInfo.color : '#059669';
  const secondaryColor = subjInfo ? subjInfo.color : '#10b981';
  const isBreakDuration = BREAK_PRESETS.includes(Math.round(focus.duration / 60));

  const radius = 78;
  const circumference = 2 * Math.PI * radius;
  const pct = 1 - focus.remaining / Math.max(1, focus.duration);
  const dashOffset = circumference * (1 - pct);

  const handleApplyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseInt(customMin, 10);
    if (!Number.isFinite(val) || val < 1 || val > 180) return;
    onSelectPreset(val);
    setCustomMin('');
  };

  if (fullscreen) {
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-50 p-4 sm:p-6 dark:bg-slate-950">
        <button
          type="button"
          onClick={onExitFullscreen}
          aria-label="Выйти из полноэкранного режима"
          className="absolute top-4 right-4 flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 sm:top-6 sm:right-6 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <Minimize2 className="h-4 w-4" />
        </button>

        <div className="max-w-xl text-center">
          {subjInfo && (
            <div className="mb-4 inline-flex items-center gap-2 text-sm font-semibold" style={{ color: subjInfo.color }}>
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: subjInfo.color }} />
              <span>{subjInfo.label}</span>
            </div>
          )}

          {focus.lessonTitle && (
            <p className="mb-4 text-base font-medium text-slate-600 dark:text-slate-300">
              {focus.lessonTitle}
            </p>
          )}

          <div
            className="font-mono text-6xl font-extrabold tracking-tight tabular-nums sm:text-9xl"
            style={{ color: accentColor }}
          >
            {timeText}
          </div>

          <div className="mt-4 text-xs font-semibold tracking-widest text-slate-400 uppercase">
            {isBreakDuration
              ? focus.running
                ? 'Идёт перерыв'
                : 'Перерыв'
              : focus.running
                ? 'Идёт сессия'
                : focus.remaining < focus.duration
                  ? 'Пауза'
                  : 'Готов к работе'}
          </div>

          <div className="mt-10 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={onToggle}
              className="inline-flex items-center gap-2 rounded-xl px-7 py-3.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
              style={{ backgroundColor: accentColor }}
            >
              {focus.running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              <span>{focus.running ? 'Пауза' : 'Старт'}</span>
            </button>
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Сброс</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!open) {
    const showRemaining = focus.running || focus.remaining < focus.duration;
    return (
      <button
        type="button"
        onClick={onOpen}
        aria-label="Открыть таймер фокуса"
        className={`fixed right-3 bottom-3 z-40 flex h-11 items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold shadow-lg transition-colors sm:right-5 sm:bottom-5 ${
          focus.running
            ? 'border-emerald-500/40 bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950'
            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
        }`}
      >
        <Clock className="h-4 w-4 shrink-0" />
        <span className="font-mono tabular-nums">
          {showRemaining ? timeText : 'Фокус'}
        </span>
      </button>
    );
  }

  return (
    <div className="fixed right-3 bottom-3 z-40 w-[340px] max-w-[calc(100vw-1.5rem)] rounded-2xl border border-slate-200 bg-white p-4 shadow-xl sm:right-5 sm:bottom-5 sm:p-5 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
            Таймер фокуса
          </h3>
          {isBreakDuration && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
              <Coffee className="h-3 w-3" />
              перерыв
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onEnterFullscreen}
            title="На весь экран"
            aria-label="На весь экран"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Свернуть таймер"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Linked Lesson */}
      {focus.lessonTitle && (
        <div className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-950">
          <span className="truncate font-medium text-slate-700 dark:text-slate-300">
            {focus.lessonTitle}
          </span>
          <button
            type="button"
            onClick={onClearLesson}
            aria-label="Отвязать урок"
            className="shrink-0 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Subject Selection */}
      <div className={`mb-4 flex flex-wrap justify-center gap-1 ${focus.running ? 'pointer-events-none opacity-60' : ''}`}>
        <button
          type="button"
          onClick={() => onSelectSubject(null)}
          className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
            !focus.subject
              ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
              : 'border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400'
          }`}
        >
          Общий
        </button>
        {SUBJECTS.map((sub) => (
          <button
            key={sub.key}
            type="button"
            onClick={() => onSelectSubject(sub.key)}
            className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
              focus.subject === sub.key
                ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                : 'border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400'
            }`}
          >
            {sub.short}
          </button>
        ))}
      </div>

      {/* Ring Timer with Subject SVG Gradient */}
      <div className="relative mx-auto mb-4 h-44 w-44">
        <svg viewBox="0 0 180 180" className="h-full w-full -rotate-90">
          <defs>
            <linearGradient id="focusRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={accentColor} />
              <stop offset="100%" stopColor={secondaryColor} stopOpacity={0.7} />
            </linearGradient>
          </defs>
          <circle
            cx="90"
            cy="90"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="8"
            className="text-slate-100 dark:text-slate-800"
          />
          <circle
            cx="90"
            cy="90"
            r={radius}
            fill="none"
            stroke="url(#focusRingGrad)"
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-[stroke-dashoffset] duration-300"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-3xl font-extrabold tabular-nums text-slate-900 dark:text-slate-100">
            {timeText}
          </span>
          <span className="mt-1 text-[11px] font-medium text-slate-400">
            {focus.running ? (isBreakDuration ? 'отдых' : 'в работе') : 'готов'}
          </span>
        </div>
      </div>

      {/* Work Presets */}
      <div className="mb-2 grid grid-cols-4 gap-1.5">
        {WORK_PRESETS.map((min) => (
          <button
            key={min}
            type="button"
            disabled={focus.running}
            onClick={() => onSelectPreset(min)}
            className={`rounded-lg border py-1.5 font-mono text-xs font-semibold tabular-nums transition-colors disabled:opacity-50 ${
              focus.duration === min * 60
                ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800'
            }`}
          >
            {min}м
          </button>
        ))}
      </div>

      {/* Break Presets + Custom Minutes */}
      <form onSubmit={handleApplyCustom} className="mb-4 flex items-center gap-1.5">
        {BREAK_PRESETS.map((min) => (
          <button
            key={min}
            type="button"
            disabled={focus.running}
            onClick={() => onSelectPreset(min)}
            title={`Перерыв ${min} минут`}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 font-mono text-xs font-medium tabular-nums transition-colors disabled:opacity-50 ${
              focus.duration === min * 60
                ? 'border-amber-500 bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-400 dark:hover:bg-slate-800'
            }`}
          >
            <Coffee className="h-3 w-3" />
            <span>{min}м</span>
          </button>
        ))}
        <input
          type="number"
          min={1}
          max={180}
          disabled={focus.running}
          value={customMin}
          onChange={(e) => setCustomMin(e.target.value)}
          placeholder="мин"
          aria-label="Своя длительность в минутах"
          className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none disabled:opacity-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
        />
        <button
          type="submit"
          disabled={focus.running || !customMin}
          className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          OK
        </button>
      </form>

      {/* Start / Reset */}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onToggle}
          className="flex-1 rounded-xl py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
          style={{ backgroundColor: accentColor }}
        >
          {focus.running ? 'Пауза' : 'Старт'}
        </button>
        <button
          type="button"
          onClick={onReset}
          className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
        >
          Сброс
        </button>
      </div>

      <div className="mt-3 flex items-center justify-center gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
        <span>
          Сессий: <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{focus.totalSessions}</strong>
        </span>
        <span>·</span>
        <span>
          Минут: <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{focus.totalMinutes}</strong>
        </span>
      </div>
    </div>
  );
}
