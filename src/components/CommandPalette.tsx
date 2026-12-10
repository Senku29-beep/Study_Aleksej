import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  Clock,
  FileSpreadsheet,
  HelpCircle,
  Layers,
  ListChecks,
  Maximize2,
  Moon,
  Plus,
  RefreshCw,
  RotateCw,
  Search,
  Settings,
  Snowflake,
  Target,
  Volume2,
} from 'lucide-react';
import type { Lesson, NavTab } from '../types/planner';
import { formatDate } from '../utils/helpers';

interface CommandPaletteProps {
  open: boolean;
  lessons: Lesson[];
  onClose: () => void;
  onSelectTab: (tab: NavTab) => void;
  onOpenNewLesson: () => void;
  onOpenLessonDetail: (lesson: Lesson) => void;
  onToggleFocus: () => void;
  onEnterFullscreenFocus: () => void;
  onToggleTheme: () => void;
  onToggleWinter: () => void;
  onToggleSound: () => void;
  onSyncSheets: () => void;
  onExportExcel: () => void;
  onOpenSettings: () => void;
  onOpenTour: () => void;
}

interface CommandItem {
  id: string;
  group: 'Команды' | 'Уроки';
  title: string;
  subtitle: string;
  icon: typeof Plus;
  run: () => void;
}

export function CommandPalette({
  open,
  lessons,
  onClose,
  onSelectTab,
  onOpenNewLesson,
  onOpenLessonDetail,
  onToggleFocus,
  onEnterFullscreenFocus,
  onToggleTheme,
  onToggleWinter,
  onToggleSound,
  onSyncSheets,
  onExportExcel,
  onOpenSettings,
  onOpenTour,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIdx(0);
    }
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const q = query.trim().toLowerCase();
    const commands: CommandItem[] = [
      {
        id: 'new-lesson',
        group: 'Команды',
        title: 'Добавить урок',
        subtitle: 'Открыть форму создания',
        icon: Plus,
        run: () => {
          onClose();
          onOpenNewLesson();
        },
      },
      {
        id: 'tab-planner',
        group: 'Команды',
        title: 'Открыть планер',
        subtitle: 'Список уроков и цели дня',
        icon: Search,
        run: () => {
          onClose();
          onSelectTab('planner');
        },
      },
      {
        id: 'tab-review',
        group: 'Команды',
        title: 'Открыть повторение и ошибки',
        subtitle: 'Журнал ошибок и интервальное повторение',
        icon: RotateCw,
        run: () => {
          onClose();
          onSelectTab('review');
        },
      },
      {
        id: 'tab-materials',
        group: 'Команды',
        title: 'Открыть материалы и шпаргалки',
        subtitle: 'Ссылки, файлы уроков и конспекты',
        icon: BookOpen,
        run: () => {
          onClose();
          onSelectTab('materials');
        },
      },
      {
        id: 'tab-flashcards',
        group: 'Команды',
        title: 'Открыть флеш-карточки',
        subtitle: 'Формулы, ударения и словарные слова',
        icon: Layers,
        run: () => {
          onClose();
          onSelectTab('flashcards');
        },
      },
      {
        id: 'tab-calendar',
        group: 'Команды',
        title: 'Открыть календарь',
        subtitle: 'Сетка дня, недели и месяца, школа, окна и умный подбор',
        icon: Calendar,
        run: () => {
          onClose();
          onSelectTab('calendar');
        },
      },
      {
        id: 'tab-exams',
        group: 'Команды',
        title: 'Открыть пробники ЕГЭ',
        subtitle: 'Баллы, график и разбор заданий',
        icon: Target,
        run: () => {
          onClose();
          onSelectTab('exams');
        },
      },
      {
        id: 'tab-codifier',
        group: 'Команды',
        title: 'Открыть кодификатор тем ЕГЭ',
        subtitle: 'Чек-лист тем ФИПИ и прогресс по предметам',
        icon: ListChecks,
        run: () => {
          onClose();
          onSelectTab('codifier');
        },
      },
      {
        id: 'tab-universities',
        group: 'Команды',
        title: 'Открыть калькулятор вузов',
        subtitle: 'Сравнение суммы баллов с проходными',
        icon: Building2,
        run: () => {
          onClose();
          onSelectTab('universities');
        },
      },
      {
        id: 'tab-stats',
        group: 'Команды',
        title: 'Открыть статистику',
        subtitle: 'Аналитика недели и предметов',
        icon: BarChart3,
        run: () => {
          onClose();
          onSelectTab('stats');
        },
      },
      {
        id: 'focus',
        group: 'Команды',
        title: 'Таймер фокуса',
        subtitle: 'Открыть виджет Pomodoro',
        icon: Clock,
        run: () => {
          onClose();
          onToggleFocus();
        },
      },
      {
        id: 'focus-fs',
        group: 'Команды',
        title: 'Полноэкранный режим фокуса',
        subtitle: 'Режим концентрации без отвлечений',
        icon: Maximize2,
        run: () => {
          onClose();
          onEnterFullscreenFocus();
        },
      },
      {
        id: 'sync',
        group: 'Команды',
        title: 'Синхронизировать Google Таблицы',
        subtitle: 'Загрузить обновления по CSV',
        icon: RefreshCw,
        run: () => {
          onClose();
          onSyncSheets();
        },
      },
      {
        id: 'excel',
        group: 'Команды',
        title: 'Экспорт в Excel (.xlsx)',
        subtitle: 'Скачать расписание уроков',
        icon: FileSpreadsheet,
        run: () => {
          onClose();
          onExportExcel();
        },
      },
      {
        id: 'theme',
        group: 'Команды',
        title: 'Переключить тему',
        subtitle: 'Светлая / тёмная',
        icon: Moon,
        run: () => {
          onClose();
          onToggleTheme();
        },
      },
      {
        id: 'winter',
        group: 'Команды',
        title: 'Зимняя новогодняя тема',
        subtitle: 'Снег, ёлка, снеговик и снегоуборщик',
        icon: Snowflake,
        run: () => {
          onClose();
          onToggleWinter();
        },
      },
      {
        id: 'sound',
        group: 'Команды',
        title: 'Звуки вкл/выкл',
        subtitle: 'Аудиообратная связь',
        icon: Volume2,
        run: () => {
          onClose();
          onToggleSound();
        },
      },
      {
        id: 'settings',
        group: 'Команды',
        title: 'Настройки и бэкап',
        subtitle: 'JSON, Excel, URL Google Таблиц',
        icon: Settings,
        run: () => {
          onClose();
          onOpenSettings();
        },
      },
      {
        id: 'tour',
        group: 'Команды',
        title: 'Показать обучение (тур)',
        subtitle: 'Интерактивный обзор всех функций',
        icon: HelpCircle,
        run: () => {
          onClose();
          onOpenTour();
        },
      },
    ];

    const filteredCommands = commands.filter(
      (c) =>
        !q ||
        c.title.toLowerCase().includes(q) ||
        c.subtitle.toLowerCase().includes(q)
    );

    const matchedLessons: CommandItem[] = q
      ? lessons
          .filter(
            (l) =>
              l.title.toLowerCase().includes(q) ||
              (l.platform || '').toLowerCase().includes(q) ||
              (l.notes || '').toLowerCase().includes(q)
          )
          .slice(0, 6)
          .map((l) => ({
            id: l.id,
            group: 'Уроки',
            title: l.title,
            subtitle: `${l.date ? formatDate(l.date) + ' · ' : ''}${
              l.status === 'done' ? 'сделано' : 'запланировано'
            }`,
            icon: Search,
            run: () => {
              onClose();
              onOpenLessonDetail(l);
            },
          }))
      : [];

    return [...filteredCommands, ...matchedLessons];
  }, [
    query,
    lessons,
    onClose,
    onOpenNewLesson,
    onSelectTab,
    onToggleFocus,
    onEnterFullscreenFocus,
    onSyncSheets,
    onExportExcel,
    onToggleTheme,
    onToggleWinter,
    onToggleSound,
    onOpenSettings,
    onOpenTour,
    onOpenLessonDetail,
  ]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 px-4 pt-[12vh]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-enter w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <Search className="h-4 w-4 shrink-0 text-slate-400" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIdx((i) => Math.min(items.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && items[selectedIdx]) {
                e.preventDefault();
                items[selectedIdx].run();
              } else if (e.key === 'Escape') {
                onClose();
              }
            }}
            placeholder="Найти урок или выполнить команду…"
            className="flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100"
          />
          <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-400 dark:border-slate-700 dark:bg-slate-800">
            ESC
          </kbd>
        </div>

        <div className="max-h-96 overflow-y-auto p-2">
          {items.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">Ничего не найдено</div>
          ) : (
            items.map((item, idx) => {
              const Icon = item.icon;
              const prevGroup = idx > 0 ? items[idx - 1].group : null;
              const selected = idx === selectedIdx;
              return (
                <div key={item.id}>
                  {item.group !== prevGroup && (
                    <div className="px-3 pt-2 pb-1 text-[11px] font-semibold text-slate-400">
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setSelectedIdx(idx)}
                    onClick={item.run}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors ${
                      selected
                        ? 'bg-emerald-50 text-emerald-950 dark:bg-emerald-500/15 dark:text-slate-100'
                        : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                        selected
                          ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold">{item.title}</div>
                      <div className="truncate text-xs text-slate-400">{item.subtitle}</div>
                    </div>
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
