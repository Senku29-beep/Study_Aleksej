import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  ArrowRight,
  Check,
  ImagePlus,
  Keyboard,
  Layers,
  ListChecks,
  Pencil,
  Plus,
  RotateCw,
  Trash2,
  X,
} from 'lucide-react';
import { SUBJECTS } from '../constants/planner';
import type { FlashcardItem, FlashcardKind, SubjectKey } from '../types/planner';
import { compressImageFile, formatDate, getSubjectInfo, todayISO } from '../utils/helpers';

interface FlashcardsViewProps {
  flashcards: FlashcardItem[];
  subjectFilter: SubjectKey | '';
  onSubjectFilterChange: (s: SubjectKey | '') => void;
  onAddFlashcard: (
    data: Omit<FlashcardItem, 'id' | 'nextReviewDate' | 'intervalDays' | 'reviewsCount' | 'createdAt'>
  ) => void;
  onUpdateFlashcard: (id: string, patch: Partial<FlashcardItem>) => void;
  onRateFlashcard: (id: string, rating: 'again' | 'hard' | 'easy') => void;
  onRemoveFlashcard: (id: string) => void;
}

type StudyMode = 'flip' | 'quiz' | 'write';

const KIND_LABELS: Record<FlashcardKind, string> = {
  formula: 'Формула',
  word: 'Словарное слово',
  rule: 'Правило / термин',
};

function normalizeAnswer(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ')
    .replace(/[«»"'`]/g, '');
}

function deterministicHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function shiftRussianStress(word: string, altIndex: number): string | null {
  const vowels = new Set(['а', 'е', 'ё', 'и', 'о', 'у', 'ы', 'э', 'ю', 'я']);
  const chars = Array.from(word);
  const upperIdx = chars.findIndex((ch) => /[А-ЯЁ]/.test(ch) && vowels.has(ch.toLowerCase()));
  if (upperIdx === -1) return null;
  const vowelIndices = chars
    .map((ch, idx) => (vowels.has(ch.toLowerCase()) ? idx : -1))
    .filter((idx) => idx !== -1 && idx !== upperIdx);
  if (vowelIndices.length === 0) return null;
  const targetIdx = vowelIndices[altIndex % vowelIndices.length];
  return chars
    .map((ch, idx) => {
      if (idx === upperIdx) return ch.toLowerCase();
      if (idx === targetIdx) return ch.toUpperCase();
      return ch;
    })
    .join('');
}

function generateSmartDistractors(card: FlashcardItem): string[] {
  const ans = card.back.trim();
  const out: string[] = [];
  const pushUnique = (cand: string | null | undefined) => {
    const clean = (cand || '').trim();
    if (clean && clean !== ans && !out.includes(clean)) {
      out.push(clean);
    }
  };

  // 1. Russian stress-marked words (e.g., "звонИт, договОр, квартАл")
  if (card.subject === 'russian' && /[а-яё][АЕЁИОУЫЭЮЯ]|[АЕЁИОУЫЭЮЯ][а-яё]/.test(ans)) {
    const parts = ans.split(',').map((p) => p.trim());
    if (parts.length > 1) {
      for (let variant = 0; variant < 5; variant++) {
        const mutated = parts.map((w, wi) => shiftRussianStress(w, variant + wi) || w);
        pushUnique(mutated.join(', '));
      }
    } else {
      for (let variant = 0; variant < 4; variant++) {
        pushUnique(shiftRussianStress(ans, variant));
      }
    }
  }

  // 2. Math / Physics / Informatics formulas & numeric rules
  if (ans.includes('cos') || ans.includes('sin')) {
    pushUnique(
      ans
        .replace(/cos²α\s*[−-]\s*sin²α/, 'cos²α + sin²α')
        .replace(/2cos²α\s*[−-]\s*1/, '1 − 2cos²α')
        .replace(/1\s*[−-]\s*2sin²α/, '2sin²α − 1')
    );
    pushUnique(
      ans
        .replace(/cos\(2α\)/, 'cos(2α)')
        .replace(/cos²α\s*[−-]\s*sin²α/, '2sinα · cosα')
        .replace(/2cos²α\s*[−-]\s*1/, 'cos²α − 1')
        .replace(/1\s*[−-]\s*2sin²α/, '1 − sin²α')
    );
    pushUnique(ans.replace(/sin\(α\)/g, 'cos(α)').replace(/cos²α/g, 'sin²α'));
    pushUnique(ans.replace(/sin\(α\)/g, 'tg(α)').replace(/−/g, '+'));
  }

  if (ans.includes('=')) {
    // Flip multiplication/division or coefficients in equations
    if (ans.includes('·') && ans.includes('/')) {
      pushUnique(ans.replace(/\(m \/ M\)/, '(M / m)'));
      pushUnique(ans.replace(/p · V/, 'p / V'));
      pushUnique(ans.replace(/ν · R · T/, 'R · T / ν'));
    }
    if (/2\s*[·*]\s*/.test(ans) || /\s*\/\s*2/.test(ans)) {
      pushUnique(ans.replace(/\/\s*2/g, '· 2'));
    } else {
      pushUnique(ans.replace(/=\s*/, '= 2 · '));
      pushUnique(ans.replace(/=\s*/, '= ½ · '));
    }
  }

  if (ans.includes('2ⁿ')) {
    pushUnique(ans.replace('2ⁿ', '2ⁿ⁻¹'));
    pushUnique(ans.replace('2ⁿ', '2ⁿ⁺¹'));
    pushUnique(ans.replace('2ⁿ', 'n²'));
  }

  // Generic formula sign/operator tweak
  if (ans.includes(' + ')) pushUnique(ans.replace(' + ', ' − '));
  if (ans.includes(' − ')) pushUnique(ans.replace(' − ', ' + '));

  return out;
}

export function FlashcardsView({
  flashcards,
  subjectFilter,
  onSubjectFilterChange,
  onAddFlashcard,
  onUpdateFlashcard,
  onRateFlashcard,
  onRemoveFlashcard,
}: FlashcardsViewProps) {
  const [tab, setTab] = useState<'study' | 'list'>('study');
  const [studyMode, setStudyMode] = useState<StudyMode>('flip');
  const [kindFilter, setKindFilter] = useState<FlashcardKind | ''>('');
  const [studyScope, setStudyScope] = useState<'due' | 'all'>('due');

  const [flipped, setFlipped] = useState(false);
  const [cardIndex, setCardIndex] = useState(0);

  // Quizlet Multiple Choice state
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  // Quizlet Write state
  const [typedAnswer, setTypedAnswer] = useState('');
  const [writeChecked, setWriteChecked] = useState<{
    submitted: string;
    isCorrect: boolean;
  } | null>(null);

  // Session counters for Quiz / Write
  const [sessionRight, setSessionRight] = useState(0);
  const [sessionWrong, setSessionWrong] = useState(0);

  // Create / Edit card form
  const [editingId, setEditingId] = useState<string | null>(null);
  const [newSubject, setNewSubject] = useState<SubjectKey>(subjectFilter || 'russian');
  const [newKind, setNewKind] = useState<FlashcardKind>('formula');
  const [newFront, setNewFront] = useState('');
  const [newBack, setNewBack] = useState('');
  const [newFrontImage, setNewFrontImage] = useState<string | undefined>(undefined);
  const [newBackImage, setNewBackImage] = useState<string | undefined>(undefined);
  const [newWrongOptionsText, setNewWrongOptionsText] = useState('');

  const [lightboxImg, setLightboxImg] = useState<{ src: string; title: string } | null>(null);

  const frontImgRef = useRef<HTMLInputElement>(null);
  const backImgRef = useRef<HTMLInputElement>(null);

  const today = todayISO();

  const filteredAll = useMemo(() => {
    return flashcards.filter((c) => {
      if (subjectFilter && c.subject !== subjectFilter) return false;
      if (kindFilter && c.kind !== kindFilter) return false;
      return true;
    });
  }, [flashcards, subjectFilter, kindFilter]);

  const dueCards = useMemo(
    () => filteredAll.filter((c) => c.nextReviewDate <= today),
    [filteredAll, today]
  );

  const studyDeck = studyScope === 'due' ? dueCards : filteredAll;
  const activeCard = studyDeck[cardIndex % Math.max(1, studyDeck.length)] || null;

  useEffect(() => {
    setFlipped(false);
    setCardIndex(0);
    setSelectedChoice(null);
    setTypedAnswer('');
    setWriteChecked(null);
  }, [subjectFilter, kindFilter, studyScope, tab, studyMode]);

  // Build 4 multiple-choice options strictly within the card's subject/domain
  const quizOptions = useMemo(() => {
    if (!activeCard) return [];
    const seen = new Set<string>([activeCard.back.trim()]);
    const distractors: string[] = [];

    // 1. Custom wrong options attached to the card
    (activeCard.wrongOptions || []).forEach((opt) => {
      const clean = opt.trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        distractors.push(clean);
      }
    });

    // 2. Smart domain-aware distractors (shifted stress, altered formulas, etc.)
    if (distractors.length < 3) {
      generateSmartDistractors(activeCard).forEach((cand) => {
        if (distractors.length < 3 && !seen.has(cand)) {
          seen.add(cand);
          distractors.push(cand);
        }
      });
    }

    // 3. Other cards strictly from the SAME subject (preferring same kind first)
    if (distractors.length < 3) {
      const sameSubjectSameKind = flashcards.filter(
        (c) =>
          c.id !== activeCard.id &&
          c.subject === activeCard.subject &&
          c.kind === activeCard.kind
      );
      const sameSubjectOtherKind = flashcards.filter(
        (c) =>
          c.id !== activeCard.id &&
          c.subject === activeCard.subject &&
          c.kind !== activeCard.kind
      );

      const sortByHash = (arr: FlashcardItem[]) =>
        arr.slice().sort(
          (a, b) =>
            deterministicHash(`${activeCard.id}:${a.id}`) -
            deterministicHash(`${activeCard.id}:${b.id}`)
        );

      const pool = [...sortByHash(sameSubjectSameKind), ...sortByHash(sameSubjectOtherKind)];
      for (const c of pool) {
        if (distractors.length >= 3) break;
        const candidate = c.back.trim();
        if (candidate && !seen.has(candidate)) {
          seen.add(candidate);
          distractors.push(candidate);
        }
      }
    }

    // 4. Neutral fallback if deck still lacks enough same-subject cards
    const fallbacks = [
      'Ни один из перечисленных вариантов',
      'Зависит от условий задачи',
      'Требуется дополнительное уточнение',
    ];
    for (const fb of fallbacks) {
      if (distractors.length >= 3) break;
      if (!seen.has(fb)) {
        seen.add(fb);
        distractors.push(fb);
      }
    }

    const combined = [activeCard.back.trim(), ...distractors.slice(0, 3)];
    return combined.sort(
      (a, b) =>
        deterministicHash(`${activeCard.id}:${a}`) -
        deterministicHash(`${activeCard.id}:${b}`)
    );
  }, [activeCard, flashcards]);

  const advanceCard = (rating: 'again' | 'hard' | 'easy') => {
    if (!activeCard) return;
    onRateFlashcard(activeCard.id, rating);
    setFlipped(false);
    setSelectedChoice(null);
    setTypedAnswer('');
    setWriteChecked(null);
    if (studyScope === 'all' || rating === 'again') {
      setCardIndex((i) => (i + 1) % Math.max(1, studyDeck.length));
    }
  };

  const handleSelectQuizChoice = (choice: string) => {
    if (!activeCard || selectedChoice !== null) return;
    setSelectedChoice(choice);
    const ok = choice === activeCard.back.trim();
    if (ok) setSessionRight((n) => n + 1);
    else setSessionWrong((n) => n + 1);
  };

  const handleCheckWrite = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCard || !typedAnswer.trim() || writeChecked) return;
    const isCorrect = normalizeAnswer(typedAnswer) === normalizeAnswer(activeCard.back);
    setWriteChecked({ submitted: typedAnswer.trim(), isCorrect });
    if (isCorrect) setSessionRight((n) => n + 1);
    else setSessionWrong((n) => n + 1);
  };

  // Keyboard shortcuts
  useEffect(() => {
    if (tab !== 'study' || !activeCard) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (studyMode === 'flip') {
        if (e.code === 'Space') {
          e.preventDefault();
          setFlipped((v) => !v);
        } else if (flipped && e.key === '1') {
          advanceCard('again');
        } else if (flipped && e.key === '2') {
          advanceCard('hard');
        } else if (flipped && e.key === '3') {
          advanceCard('easy');
        }
      } else if (studyMode === 'quiz') {
        if (selectedChoice === null && ['1', '2', '3', '4'].includes(e.key)) {
          const opt = quizOptions[Number(e.key) - 1];
          if (opt) handleSelectQuizChoice(opt);
        } else if (selectedChoice !== null && (e.key === 'Enter' || e.code === 'Space')) {
          e.preventDefault();
          advanceCard(selectedChoice === activeCard.back.trim() ? 'easy' : 'again');
        }
      } else if (studyMode === 'write') {
        if (writeChecked && (e.key === 'Enter' || e.code === 'Space')) {
          e.preventDefault();
          advanceCard(writeChecked.isCorrect ? 'easy' : 'again');
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const handlePickImage = async (file: File, side: 'front' | 'back') => {
    if (!file.type.startsWith('image/')) return;
    const compressed = await compressImageFile(file, 960, 0.78);
    if (side === 'front') setNewFrontImage(compressed);
    else setNewBackImage(compressed);
  };

  const resetForm = () => {
    setEditingId(null);
    setNewFront('');
    setNewBack('');
    setNewFrontImage(undefined);
    setNewBackImage(undefined);
    setNewWrongOptionsText('');
  };

  const startEditCard = (c: FlashcardItem) => {
    setEditingId(c.id);
    setNewSubject(c.subject);
    setNewKind(c.kind);
    setNewFront(c.front);
    setNewBack(c.back);
    setNewFrontImage(c.frontImage);
    setNewBackImage(c.backImage);
    setNewWrongOptionsText((c.wrongOptions || []).join('\n'));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    if ((!newFront.trim() && !newFrontImage) || !newBack.trim()) return;
    const wrongOptions = newWrongOptionsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    if (editingId) {
      onUpdateFlashcard(editingId, {
        subject: newSubject,
        kind: newKind,
        front: newFront.trim() || 'Вопрос по изображению',
        back: newBack.trim(),
        frontImage: newFrontImage,
        backImage: newBackImage,
        wrongOptions: wrongOptions.length ? wrongOptions : undefined,
      });
    } else {
      onAddFlashcard({
        subject: newSubject,
        kind: newKind,
        front: newFront.trim() || 'Вопрос по изображению',
        back: newBack.trim(),
        frontImage: newFrontImage,
        backImage: newBackImage,
        wrongOptions: wrongOptions.length ? wrongOptions : undefined,
      });
    }
    resetForm();
  };

  return (
    <div data-tour="flashcards-board" className="space-y-5">
      {/* Top Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => setTab('study')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                tab === 'study'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              Тренировка ({dueCards.length} к повтору)
            </button>
            <button
              type="button"
              onClick={() => setTab('list')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                tab === 'list'
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
              }`}
            >
              Все карточки ({filteredAll.length})
            </button>
          </div>

          <select
            value={subjectFilter}
            onChange={(e) => onSubjectFilterChange(e.target.value as SubjectKey | '')}
            aria-label="Предмет"
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <option value="">Все предметы</option>
            {SUBJECTS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>

          <select
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as FlashcardKind | '')}
            aria-label="Тип карточки"
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <option value="">Формулы и слова</option>
            <option value="formula">Только формулы</option>
            <option value="word">Словарные слова</option>
            <option value="rule">Правила / термины</option>
          </select>
        </div>

        {tab === 'study' && (
          <div className="flex flex-wrap items-center gap-2">
            {/* Quizlet Mode Selector */}
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setStudyMode('flip')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                  studyMode === 'flip'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Карточки</span>
              </button>
              <button
                type="button"
                onClick={() => setStudyMode('quiz')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                  studyMode === 'quiz'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                <ListChecks className="h-3.5 w-3.5" />
                <span>Выбор ответа</span>
              </button>
              <button
                type="button"
                onClick={() => setStudyMode('write')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                  studyMode === 'write'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                }`}
              >
                <Keyboard className="h-3.5 w-3.5" />
                <span>Ввод</span>
              </button>
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setStudyScope('due')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                  studyScope === 'due'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-500'
                }`}
              >
                На сегодня ({dueCards.length})
              </button>
              <button
                type="button"
                onClick={() => setStudyScope('all')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                  studyScope === 'all'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-500'
                }`}
              >
                Вся колода ({filteredAll.length})
              </button>
            </div>
          </div>
        )}
      </div>

      {tab === 'study' ? (
        activeCard ? (
          <div className="mx-auto max-w-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <div className="flex items-center gap-3">
                <span>
                  Карточка{' '}
                  <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {(cardIndex % studyDeck.length) + 1}
                  </strong>{' '}
                  из{' '}
                  <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {studyDeck.length}
                  </strong>
                </span>
                {(studyMode === 'quiz' || studyMode === 'write') &&
                  (sessionRight > 0 || sessionWrong > 0) && (
                    <span className="font-mono tabular-nums">
                      ·{' '}
                      <span className="text-emerald-600 dark:text-emerald-400">
                        {sessionRight} верно
                      </span>{' '}
                      /{' '}
                      <span className="text-rose-600 dark:text-rose-400">
                        {sessionWrong} ош.
                      </span>
                    </span>
                  )}
              </div>
              <span>
                {studyMode === 'flip'
                  ? 'Пробел — перевернуть · 1 / 2 / 3 — оценить'
                  : studyMode === 'quiz'
                    ? 'Клавиши 1–4 — выбрать ответ'
                    : 'Enter — проверить ответ'}
              </span>
            </div>
{/* MODE 1: Classic Flip Card */}
            {studyMode === 'flip' && (
              <>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setFlipped((v) => !v)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') setFlipped((v) => !v);
                  }}
                  className="winter-top-block flex min-h-[260px] w-full cursor-pointer flex-col justify-between rounded-2xl border border-slate-200 bg-white p-7 text-left transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
                >
                  <div className="flex w-full items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="flex items-center gap-2">
                      <span
                        className="font-semibold"
                        style={{ color: getSubjectInfo(activeCard.subject)?.color }}
                      >
                        {getSubjectInfo(activeCard.subject)?.label}
                      </span>
                      <span>·</span>
                      <span>{KIND_LABELS[activeCard.kind]}</span>
                    </span>
                    <span className="font-mono text-[11px] tabular-nums">
                      {flipped ? 'Ответ и объяснение' : 'Задание / вопрос'}
                    </span>
                  </div>

                  <div className="my-6 w-full space-y-4 text-center">
                    {!flipped ? (
                      <>
                        <p className="font-display text-xl font-bold text-slate-900 sm:text-2xl dark:text-slate-100">
                          {activeCard.front}
                        </p>
                        {activeCard.frontImage && (
                          <div className="flex justify-center">
                            <img
                              src={activeCard.frontImage}
                              alt="Изображение к вопросу"
                              referrerPolicy="no-referrer"
                              onClick={(e) => {
                                e.stopPropagation();
                                setLightboxImg({
                                  src: activeCard.frontImage!,
                                  title: activeCard.front,
                                });
                              }}
                              className="max-h-56 cursor-zoom-in rounded-xl border border-slate-200 object-contain dark:border-slate-700"
                            />
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="space-y-3">
                        <p className="text-xs text-slate-400">{activeCard.front}</p>
                        <p className="font-mono text-xl font-extrabold text-emerald-600 sm:text-2xl dark:text-emerald-400">
                          {activeCard.back}
                        </p>
                        {activeCard.backImage && (
                          <div className="flex justify-center pt-1">
                            <img
                              src={activeCard.backImage}
                              alt="Фото объяснения"
                              referrerPolicy="no-referrer"
                              onClick={(e) => {
                                e.stopPropagation();
                                setLightboxImg({
                                  src: activeCard.backImage!,
                                  title: activeCard.back,
                                });
                              }}
                              className="max-h-60 cursor-zoom-in rounded-xl border border-slate-200 object-contain dark:border-slate-700"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex w-full items-center justify-center gap-1.5 text-xs text-slate-400">
                    <RotateCw className="h-3.5 w-3.5" />
                    <span>
                      {flipped ? 'Нажмите, чтобы скрыть ответ' : 'Нажмите, чтобы проверить себя'}
                    </span>
                  </div>
                </div>

                {flipped ? (
                  <div className="grid grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      onClick={() => advanceCard('again')}
                      className="rounded-xl border border-rose-200 bg-rose-50/70 py-3 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                    >
                      Не знаю (снова)
                    </button>
                    <button
                      type="button"
                      onClick={() => advanceCard('hard')}
                      className="rounded-xl border border-amber-200 bg-amber-50/70 py-3 text-xs font-semibold text-amber-700 hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
                    >
                      Сложно (+1 дн.)
                    </button>
                    <button
                      type="button"
                      onClick={() => advanceCard('easy')}
                      className="rounded-xl border border-emerald-200 bg-emerald-50/70 py-3 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                    >
                      Знаю (+{activeCard.intervalDays <= 1 ? 4 : Math.min(30, activeCard.intervalDays * 2)} дн.)
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setFlipped(true)}
                    className="w-full rounded-xl bg-slate-900 py-3 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
                  >
                    Показать ответ
                  </button>
                )}
              </>
            )}

            {/* MODE 2: Quizlet Multiple Choice */}
            {studyMode === 'quiz' && (
              <div className="winter-top-block space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className="flex items-center gap-2">
                    <span
                      className="font-semibold"
                      style={{ color: getSubjectInfo(activeCard.subject)?.color }}
                    >
                      {getSubjectInfo(activeCard.subject)?.label}
                    </span>
                    <span>·</span>
                    <span>{KIND_LABELS[activeCard.kind]}</span>
                  </span>
                  <span>Выберите правильный ответ</span>
                </div>

                <div className="space-y-3 py-2">
                  <p className="font-display text-lg font-bold text-slate-900 sm:text-xl dark:text-slate-100">
                    {activeCard.front}
                  </p>
                  {activeCard.frontImage && (
                    <img
                      src={activeCard.frontImage}
                      alt="Фото задания"
                      referrerPolicy="no-referrer"
                      onClick={() =>
                        setLightboxImg({ src: activeCard.frontImage!, title: activeCard.front })
                      }
                      className="max-h-56 cursor-zoom-in rounded-xl border border-slate-200 object-contain dark:border-slate-700"
                    />
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {quizOptions.map((opt, idx) => {
                    const isCorrectOpt = opt === activeCard.back.trim();
                    const isPicked = selectedChoice === opt;
                    let cls =
                      'border-slate-200 bg-slate-50/70 text-slate-800 hover:border-emerald-400 hover:bg-white dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200 dark:hover:border-emerald-500/50';
                    if (selectedChoice !== null) {
                      if (isCorrectOpt) {
                        cls =
                          'border-emerald-500 bg-emerald-50 text-emerald-900 dark:border-emerald-500 dark:bg-emerald-500/15 dark:text-emerald-200';
                      } else if (isPicked) {
                        cls =
                          'border-rose-500 bg-rose-50 text-rose-900 dark:border-rose-500 dark:bg-rose-500/15 dark:text-rose-200';
                      } else {
                        cls =
                          'border-slate-200 bg-slate-50/40 text-slate-400 opacity-60 dark:border-slate-800 dark:bg-slate-950/40';
                      }
                    }

                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={selectedChoice !== null}
                        onClick={() => handleSelectQuizChoice(opt)}
                        className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-left text-sm font-medium transition-colors ${cls}`}
                      >
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border border-current/25 font-mono text-[11px] font-bold">
                          {idx + 1}
                        </span>
                        <span className="break-words">{opt}</span>
                      </button>
                    );
                  })}
                </div>

                {selectedChoice !== null && (
                  <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                    <div
                      className={`text-xs font-semibold ${
                        selectedChoice === activeCard.back.trim()
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {selectedChoice === activeCard.back.trim()
                        ? 'Верно! Карточка закреплена.'
                        : `Ошибка. Правильный ответ: ${activeCard.back}`}
                    </div>

                    {activeCard.backImage && (
                      <img
                        src={activeCard.backImage}
                        alt="Фото объяснения"
                        referrerPolicy="no-referrer"
                        onClick={() =>
                          setLightboxImg({ src: activeCard.backImage!, title: activeCard.back })
                        }
                        className="max-h-56 cursor-zoom-in rounded-xl border border-slate-200 object-contain dark:border-slate-700"
                      />
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        advanceCard(selectedChoice === activeCard.back.trim() ? 'easy' : 'again')
                      }
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                    >
                      <span>Следующая карточка</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* MODE 3: Quizlet Write / Type Answer */}
            {studyMode === 'write' && (
              <div className="winter-top-block space-y-4 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span className="flex items-center gap-2">
                    <span
                      className="font-semibold"
                      style={{ color: getSubjectInfo(activeCard.subject)?.color }}
                    >
                      {getSubjectInfo(activeCard.subject)?.label}
                    </span>
                    <span>·</span>
                    <span>{KIND_LABELS[activeCard.kind]}</span>
                  </span>
                  <span>Впишите ответ по памяти</span>
                </div>

                <div className="space-y-3 py-2">
                  <p className="font-display text-lg font-bold text-slate-900 sm:text-xl dark:text-slate-100">
                    {activeCard.front}
                  </p>
                  {activeCard.frontImage && (
                    <img
                      src={activeCard.frontImage}
                      alt="Фото задания"
                      referrerPolicy="no-referrer"
                      onClick={() =>
                        setLightboxImg({ src: activeCard.frontImage!, title: activeCard.front })
                      }
                      className="max-h-56 cursor-zoom-in rounded-xl border border-slate-200 object-contain dark:border-slate-700"
                    />
                  )}
                </div>

                <form onSubmit={handleCheckWrite} className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    autoFocus
                    disabled={Boolean(writeChecked)}
                    value={typedAnswer}
                    onChange={(e) => setTypedAnswer(e.target.value)}
                    placeholder="Введите ответ…"
                    className="h-11 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  {!writeChecked && (
                    <button
                      type="submit"
                      className="h-11 rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700 whitespace-nowrap dark:bg-emerald-500 dark:text-slate-950"
                    >
                      Проверить
                    </button>
                  )}
                </form>

                {writeChecked && (
                  <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                    <div
                      className={`rounded-xl border p-3.5 text-sm ${
                        writeChecked.isCorrect
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200'
                          : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200'
                      }`}
                    >
                      <div className="font-semibold">
                        {writeChecked.isCorrect ? 'Правильно!' : 'Есть расхождение с эталоном'}
                      </div>
                      <div className="mt-1 font-mono text-xs">
                        Эталон: <strong>{activeCard.back}</strong>
                      </div>
                    </div>

                    {activeCard.backImage && (
                      <img
                        src={activeCard.backImage}
                        alt="Фото объяснения"
                        referrerPolicy="no-referrer"
                        onClick={() =>
                          setLightboxImg({ src: activeCard.backImage!, title: activeCard.back })
                        }
                        className="max-h-56 cursor-zoom-in rounded-xl border border-slate-200 object-contain dark:border-slate-700"
                      />
                    )}

                    <div className="flex flex-wrap gap-2">
                      {!writeChecked.isCorrect && (
                        <button
                          type="button"
                          onClick={() => {
                            setSessionRight((n) => n + 1);
                            setSessionWrong((n) => Math.max(0, n - 1));
                            advanceCard('easy');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-4 py-2.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50 dark:border-emerald-500/40 dark:bg-slate-950 dark:text-emerald-300"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Засчитать как верно</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          advanceCard(writeChecked.isCorrect ? 'easy' : 'again')
                        }
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
                      >
                        <span>Следующая карточка</span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="winter-top-block rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-slate-700 dark:bg-slate-900">
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
              {filteredAll.length === 0
                ? 'В этой выборке пока нет карточек'
                : 'На сегодня все карточки повторены!'}
            </h3>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {filteredAll.length === 0
                ? 'Добавьте свои формулы, словарные слова или фото заданий во вкладке «Все карточки».'
                : 'Можете переключиться на «Вся колода» для тренировки в режиме выбора ответа или ввода.'}
            </p>
            <div className="mt-5 flex justify-center gap-2">
              {filteredAll.length > 0 && (
                <button
                  type="button"
                  onClick={() => setStudyScope('all')}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                >
                  Повторить всю колоду
                </button>
              )}
              <button
                type="button"
                onClick={() => setTab('list')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Добавить карточку</span>
              </button>
            </div>
          </div>
        )
      ) : (
        /* Deck Management & Create / Edit Form with Photos */
        <div className="space-y-5">
          <form
            onSubmit={handleSubmitForm}
            className="winter-top-block space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
                {editingId ? 'Редактировать флеш-карточку' : 'Новая флеш-карточка'}
              </h3>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  Отменить редактирование
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <select
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value as SubjectKey)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
              >
                {SUBJECTS.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
              <select
                value={newKind}
                onChange={(e) => setNewKind(e.target.value as FlashcardKind)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200"
              >
                <option value="formula">Формула</option>
                <option value="word">Словарное слово / ударение</option>
                <option value="rule">Правило / определение</option>
              </select>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {/* Front Side + Photo */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Задание / вопрос
                </label>
                <input
                  type="text"
                  required={!newFrontImage}
                  value={newFront}
                  onChange={(e) => setNewFront(e.target.value)}
                  onPaste={(e) => {
                    const imgItem = Array.from(e.clipboardData.items).find((it) =>
                      it.type.startsWith('image/')
                    );
                    const f = imgItem?.getAsFile();
                    if (f) void handlePickImage(f, 'front');
                  }}
                  placeholder="Текст вопроса или Ctrl+V скриншота…"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => frontImgRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:text-slate-300"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    <span>{newFrontImage ? 'Заменить фото задания' : 'Фото в задание'}</span>
                  </button>
                  {newFrontImage && (
                    <button
                      type="button"
                      onClick={() => setNewFrontImage(undefined)}
                      className="text-xs text-rose-600 hover:underline dark:text-rose-400"
                    >
                      Удалить фото
                    </button>
                  )}
                  <input
                    ref={frontImgRef}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handlePickImage(file, 'front');
                      e.target.value = '';
                    }}
                  />
                </div>
                {newFrontImage && (
                  <img
                    src={newFrontImage}
                    alt="Превью вопроса"
                    referrerPolicy="no-referrer"
                    className="max-h-36 rounded-lg border border-slate-200 object-contain dark:border-slate-700"
                  />
                )}
              </div>

              {/* Back Side + Photo */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Ответ и объяснение
                </label>
                <input
                  type="text"
                  required
                  value={newBack}
                  onChange={(e) => setNewBack(e.target.value)}
                  onPaste={(e) => {
                    const imgItem = Array.from(e.clipboardData.items).find((it) =>
                      it.type.startsWith('image/')
                    );
                    const f = imgItem?.getAsFile();
                    if (f) void handlePickImage(f, 'back');
                  }}
                  placeholder="Правильный ответ / формула (можно Ctrl+V фото разбора)…"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => backImgRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 hover:border-emerald-500 hover:text-emerald-700 dark:border-slate-700 dark:text-slate-300"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    <span>{newBackImage ? 'Заменить фото объяснения' : 'Фото в объяснение'}</span>
                  </button>
                  {newBackImage && (
                    <button
                      type="button"
                      onClick={() => setNewBackImage(undefined)}
                      className="text-xs text-rose-600 hover:underline dark:text-rose-400"
                    >
                      Удалить фото
                    </button>
                  )}
                  <input
                    ref={backImgRef}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handlePickImage(file, 'back');
                      e.target.value = '';
                    }}
                  />
                </div>
                {newBackImage && (
                  <img
                    src={newBackImage}
                    alt="Превью объяснения"
                    referrerPolicy="no-referrer"
                    className="max-h-36 rounded-lg border border-slate-200 object-contain dark:border-slate-700"
                  />
                )}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-500 dark:text-slate-400">
                Свои неверные варианты для режима «Выбор ответа» (по одному на строке, необязательно)
              </label>
              <textarea
                rows={2}
                value={newWrongOptionsText}
                onChange={(e) => setNewWrongOptionsText(e.target.value)}
                placeholder="Если оставить пустым, варианты подберутся автоматически из других карточек"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{editingId ? 'Сохранить изменения' : 'Добавить карточку'}</span>
              </button>
            </div>
          </form>

          <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredAll.length === 0 ? (
                <div className="px-6 py-10 text-center text-sm text-slate-400">
                  Карточек нет
                </div>
              ) : (
                filteredAll.map((c) => {
                  const subj = getSubjectInfo(c.subject);
                  return (
                    <div
                      key={c.id}
                      style={
                        subj
                          ? ({ '--subj-color': subj.color } as CSSProperties)
                          : undefined
                      }
                      className="subject-hover-card flex flex-wrap items-center justify-between gap-3 border border-transparent px-5 py-3.5"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500 dark:text-slate-400">
                          {subj && (
                            <span className="font-semibold" style={{ color: subj.color }}>
                              {subj.label}
                            </span>
                          )}
                          <span>·</span>
                          <span>{KIND_LABELS[c.kind]}</span>
                          <span>·</span>
                          <span className="font-mono tabular-nums">
                            {c.nextReviewDate <= today
                              ? 'повторить сегодня'
                              : `повтор ${formatDate(c.nextReviewDate)}`}
                          </span>
                          {(c.frontImage || c.backImage) && (
                            <>
                              <span>·</span>
                              <span className="text-indigo-600 dark:text-indigo-400">с фото</span>
                            </>
                          )}
                        </div>
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {c.front}
                        </div>
                        <div className="font-mono text-xs text-emerald-600 dark:text-emerald-400">
                          {c.back}
                        </div>
                        {(c.frontImage || c.backImage) && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {c.frontImage && (
                              <img
                                src={c.frontImage}
                                alt="Задание"
                                referrerPolicy="no-referrer"
                                onClick={() =>
                                  setLightboxImg({ src: c.frontImage!, title: c.front })
                                }
                                className="h-14 w-20 cursor-zoom-in rounded border border-slate-200 object-cover dark:border-slate-700"
                              />
                            )}
                            {c.backImage && (
                              <img
                                src={c.backImage}
                                alt="Объяснение"
                                referrerPolicy="no-referrer"
                                onClick={() =>
                                  setLightboxImg({ src: c.backImage!, title: c.back })
                                }
                                className="h-14 w-20 cursor-zoom-in rounded border border-slate-200 object-cover dark:border-slate-700"
                              />
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => startEditCard(c)}
                          aria-label="Редактировать карточку"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveFlashcard(c.id)}
                          aria-label="Удалить карточку"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10 dark:hover:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      )}

      {/* Lightbox Image Modal */}
      {lightboxImg && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
          onClick={() => setLightboxImg(null)}
        >
          <div
            className="relative max-h-[92vh] max-w-4xl overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between gap-4 px-1">
              <span className="truncate text-sm font-semibold text-slate-100">
                {lightboxImg.title}
              </span>
              <button
                type="button"
                onClick={() => setLightboxImg(null)}
                aria-label="Закрыть просмотр"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={lightboxImg.src}
              alt={lightboxImg.title}
              referrerPolicy="no-referrer"
              className="max-h-[80vh] w-auto rounded-lg object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
