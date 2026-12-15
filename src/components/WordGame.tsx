import { useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Edit3,
  Eye,
  Gamepad2,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  X,
  XCircle,
} from 'lucide-react'
import { speakEnglish, unlockAudioPlayback } from '../lib/audio'
import {
  buildClozeFromCard,
  makeFirstLetterHint,
  normalizePhraseKey,
} from '../lib/diagnostics'
import {
  buildDailyReviewQueue,
  createInitialFsrsState,
  isCardDue,
  isCardNew,
  reviewCard,
} from '../lib/fsrs'
import { enrichVocabWithAi } from '../lib/openai'
import { createCardsFromRows, parseBulkVocabInput } from '../lib/parsers'
import type {
  AppSettings,
  PhraseRegister,
  VocabCard,
  VocabCategory,
} from '../types'

interface WordGameProps {
  cards: VocabCard[]
  newLearnedToday: number
  settings: AppSettings
  onUpdateCards: (next: VocabCard[]) => void
  onReviewCompleted: (wasNew: boolean) => void
  onOpenSettings: () => void
  onNotify: (kind: 'success' | 'error' | 'info', text: string) => void
  onBack: () => void
  onGoToPlan: () => void
}

export type ExerciseModePref = 'auto' | 'quiz-ru' | 'quiz-cloze' | 'build-en'
export type GameCategoryFilter = 'all' | 'mine' | VocabCategory

interface McOption {
  id: string
  label: string
  isCorrect: boolean
}

interface FrozenAnswerState {
  card: VocabCard
  exerciseKind: 'quiz-ru' | 'quiz-cloze' | 'build-en'
  cloze: ReturnType<typeof buildClozeFromCard>
  mcOptions: McOption[]
  correct: boolean
  chosenText: string
  chosenOptionId?: string
  nextLabel: string
  nextStage: number
}

export function getCardStage(card: VocabCard): number {
  if (typeof card.stage === 'number') return Math.max(0, Math.min(4, card.stage))
  if (card.fsrs.state === 2 && card.fsrs.stability >= 7) return 4
  if (card.fsrs.reps >= 3) return 3
  if (card.fsrs.reps === 2) return 2
  if (card.fsrs.reps === 1) return 1
  return 0
}

export function formatNextReviewHuman(card: VocabCard): string {
  if (isCardNew(card.fsrs) && getCardStage(card) === 0) return 'Ещё не учил'
  const dueMs = new Date(card.fsrs.due).getTime()
  const diffMs = dueMs - Date.now()
  if (diffMs <= 0) return 'Повтор: сейчас'
  const mins = Math.round(diffMs / 60000)
  if (mins < 60) return `Повтор: через ${mins} мин`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `Повтор: через ${hours} ч`
  const days = Math.max(1, Math.round(hours / 24))
  return `Повтор: через ${days} дн.`
}

function cleanPhraseForTokens(raw: string): string {
  return raw
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/[.,!?;:"]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function shuffleWithSeed<T>(arr: T[], seedStr: string): T[] {
  const copy = [...arr]
  let h = 2166136261
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  for (let i = copy.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 15), 2246822519)
    const j = Math.abs(h) % (i + 1)
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

export function resolveActiveWordCard(
  queue: VocabCard[],
  retryIds: string[],
  activeCards: VocabCard[],
): VocabCard | undefined {
  if (queue.length > 0) return queue[0]
  if (retryIds.length > 0) {
    return activeCards.find((c) => c.id === retryIds[0])
  }
  return undefined
}

const CAT_FILTER_OPTIONS: Array<{ id: GameCategoryFilter; label: string }> = [
  { id: 'all', label: 'Все темы' },
  { id: 'mine', label: 'От препода / Мои' },
  { id: 'sound', label: 'Звук / Рим' },
  { id: 'ielts', label: 'IELTS' },
  { id: 'mentalist', label: 'Сериалы / Тачки' },
]

const MODE_OPTIONS: Array<{ id: ExerciseModePref; label: string }> = [
  { id: 'auto', label: 'Авто (по уровню)' },
  { id: 'quiz-ru', label: 'Выбор перевода' },
  { id: 'quiz-cloze', label: 'Вставить в фразу' },
  { id: 'build-en', label: 'Собрать самому' },
]

export function WordGame({
  cards,
  newLearnedToday,
  settings,
  onUpdateCards,
  onReviewCompleted,
  onOpenSettings,
  onNotify,
  onBack,
  onGoToPlan,
}: WordGameProps) {
  const [view, setView] = useState<'play' | 'list'>('play')
  const [listFilter, setListFilter] = useState<'learning' | 'mastered' | 'mine' | 'all'>('all')
  const [search, setSearch] = useState('')
  const [extraBonus, setExtraBonus] = useState(0)

  // Clear exercise setup controls
  const [showSetup, setShowSetup] = useState(false)
  const [catFilter, setCatFilter] = useState<GameCategoryFilter>('all')
  const [modePref, setModePref] = useState<ExerciseModePref>('auto')

  // Session retry queue so failed words come back cleanly in this session
  const [retryIds, setRetryIds] = useState<string[]>([])

  // CRITICAL: Frozen answer snapshot so the card NEVER shifts to the next word before user taps "Дальше"
  const [answered, setAnswered] = useState<FrozenAnswerState | null>(null)
  const [typedInput, setTypedInput] = useState('')
  const [assembledWords, setAssembledWords] = useState<number[]>([])
  const [showHint, setShowHint] = useState(false)
  const [sessionStats, setSessionStats] = useState({ done: 0, right: 0 })

  // Add / Edit & Bulk Import modals
  const [editor, setEditor] = useState<{
    id?: string
    en: string
    ru: string
    nuance: string
    trap: string
    examplesText: string
    category: VocabCategory
  } | null>(null)
  const [aiBusy, setAiBusy] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const [importText, setImportText] = useState('')
  const [importCat, setImportCat] = useState<VocabCategory>('teacher')

  const activeCards = useMemo(() => cards.filter((c) => !c.deletedAt), [cards])
  const activeIdSet = useMemo(() => new Set(activeCards.map((c) => c.id)), [activeCards])
  const liveRetryIds = useMemo(
    () => retryIds.filter((id) => activeIdSet.has(id)),
    [retryIds, activeIdSet],
  )

  const queueInfo = useMemo(
    () =>
      buildDailyReviewQueue(
        activeCards,
        settings.dailyNewLimit,
        newLearnedToday,
        extraBonus,
        new Date(),
        catFilter,
      ),
    [activeCards, settings.dailyNewLimit, newLearnedToday, extraBonus, catFilter],
  )

  const nextCard = useMemo(
    () => resolveActiveWordCard(queueInfo.queue, liveRetryIds, activeCards),
    [queueInfo.queue, liveRetryIds, activeCards],
  )

  // While `answered` is non-null, ALWAYS display the frozen card that was just answered!
  const displayCard = answered ? answered.card : nextCard
  const currentStage = displayCard ? getCardStage(displayCard) : 0

  const liveCloze = useMemo(
    () => (nextCard ? buildClozeFromCard(nextCard) : null),
    [nextCard],
  )

  const liveExerciseKind = useMemo<'quiz-ru' | 'quiz-cloze' | 'build-en'>(() => {
    if (!nextCard) return 'quiz-ru'
    const hasRu = nextCard.ru.trim().length > 0
    if (modePref === 'quiz-ru') return hasRu ? 'quiz-ru' : liveCloze ? 'quiz-cloze' : 'build-en'
    if (modePref === 'quiz-cloze') return liveCloze ? 'quiz-cloze' : hasRu ? 'quiz-ru' : 'build-en'
    if (modePref === 'build-en') return hasRu || liveCloze ? 'build-en' : 'quiz-ru'
    const st = getCardStage(nextCard)
    if (st === 0) return hasRu ? 'quiz-ru' : liveCloze ? 'quiz-cloze' : 'build-en'
    if (st === 1) return liveCloze ? 'quiz-cloze' : hasRu ? 'quiz-ru' : 'build-en'
    return hasRu || liveCloze ? 'build-en' : 'quiz-ru'
  }, [nextCard, modePref, liveCloze])

  const exerciseKind = answered ? answered.exerciseKind : liveExerciseKind
  const cloze = answered ? answered.cloze : liveCloze

  // Build 4 realistic multiple-choice options for the live card
  const liveMcOptions = useMemo<McOption[]>(() => {
    if (!nextCard) return []
    const pool = activeCards.filter(
      (c) =>
        c.id !== nextCard.id &&
        (liveExerciseKind === 'quiz-ru' ? !!c.ru.trim() : !!c.en.trim()),
    )
    const sameCat = pool.filter((c) => c.category === nextCard.category)
    const distractors = shuffleWithSeed(
      sameCat.length >= 3 ? sameCat : pool,
      `${nextCard.id}-${nextCard.fsrs.reps}`,
    ).slice(0, 3)

    const items: McOption[] = [
      {
        id: nextCard.id,
        label: liveExerciseKind === 'quiz-ru' ? nextCard.ru || nextCard.en : nextCard.en,
        isCorrect: true,
      },
      ...distractors.map((d) => ({
        id: d.id,
        label: liveExerciseKind === 'quiz-ru' ? d.ru || d.en : d.en,
        isCorrect: false,
      })),
    ]
    return shuffleWithSeed(items, `opt-${nextCard.id}-${nextCard.fsrs.reps}`)
  }, [nextCard, activeCards, liveExerciseKind])

  const mcOptions = answered ? answered.mcOptions : liveMcOptions

  // Clean word tiles for Stage 2-3 assembly (stripped punctuation + 2 decoys)
  const targetCleanEn = displayCard ? cleanPhraseForTokens(displayCard.en) : ''
  const targetTokens = useMemo(() => targetCleanEn.split(/\s+/).filter(Boolean), [targetCleanEn])
  const useTileBuilder = targetTokens.length >= 2 && targetTokens.length <= 6

  const tileBank = useMemo(() => {
    if (!displayCard || !useTileBuilder) return []
    const lowerSet = new Set(targetTokens.map((t) => t.toLowerCase()))
    const decoys = ['from', 'about', 'make', 'very', 'into', 'for', 'with', 'over'].filter(
      (w) => !lowerSet.has(w),
    )
    const all = [...targetTokens, ...decoys.slice(0, 2)]
    return shuffleWithSeed(
      all.map((word, idx) => ({ word, idx })),
      `tiles-${displayCard.id}-${displayCard.fsrs.reps}`,
    )
  }, [displayCard, useTileBuilder, targetTokens])

  const totalRemainingCount =
    queueInfo.queue.length +
    liveRetryIds.filter((id) => !queueInfo.queue.some((q) => q.id === id)).length

  const commitGrade = (isCorrect: boolean, chosenText: string, chosenOptionId?: string) => {
    if (!nextCard || answered) return

    const frozenCard = nextCard
    const frozenKind = liveExerciseKind
    const frozenCloze = liveCloze
    const frozenOptions = liveMcOptions

    const wasNew = isCardNew(frozenCard.fsrs)
    const nextFsrs = reviewCard(frozenCard.fsrs, isCorrect ? 'good' : 'again')
    const prevStage = getCardStage(frozenCard)
    const nextStage = isCorrect ? Math.min(4, prevStage + 1) : Math.max(0, prevStage - 1)

    const updated = cards.map((c) =>
      c.id === frozenCard.id ? { ...c, stage: nextStage, fsrs: nextFsrs } : c,
    )
    onUpdateCards(updated)
    onReviewCompleted(wasNew)
    setSessionStats((s) => ({ done: s.done + 1, right: s.right + (isCorrect ? 1 : 0) }))

    if (isCorrect) {
      setRetryIds((prev) => prev.filter((id) => id !== frozenCard.id))
    } else {
      setRetryIds((prev) => [...prev.filter((id) => id !== frozenCard.id), frozenCard.id])
    }

    const nextLabel = isCorrect
      ? formatNextReviewHuman({ ...frozenCard, stage: nextStage, fsrs: nextFsrs })
      : 'Вернём это слово в конце текущей сессии, чтобы закрепить'

    setAnswered({
      card: frozenCard,
      exerciseKind: frozenKind,
      cloze: frozenCloze,
      mcOptions: frozenOptions,
      correct: isCorrect,
      chosenText,
      chosenOptionId,
      nextLabel,
      nextStage,
    })

    if (settings.autoSpeak) {
      unlockAudioPlayback()
      void speakEnglish(frozenCard.en, settings)
    }
  }

  const handleAlreadyKnow = () => {
    if (!nextCard || answered) return
    const target = nextCard
    const wasNew = isCardNew(target.fsrs)
    // Mark as mastered (stage 4, scheduled far out via Easy)
    const nextFsrs = reviewCard(reviewCard(target.fsrs, 'easy'), 'easy')
    const updated = cards.map((c) =>
      c.id === target.id ? { ...c, stage: 4, fsrs: nextFsrs } : c,
    )
    onUpdateCards(updated)
    onReviewCompleted(wasNew)
    setRetryIds((prev) => prev.filter((id) => id !== target.id))
    setTypedInput('')
    setAssembledWords([])
    setShowHint(false)
    onNotify('success', `«${target.en}» отмечено как выученное (4/4)`)
  }

  const handleNextCard = () => {
    setAnswered(null)
    setTypedInput('')
    setAssembledWords([])
    setShowHint(false)
  }

  const checkBuildAnswer = () => {
    const built = useTileBuilder
      ? assembledWords.map((i) => tileBank.find((t) => t.idx === i)?.word ?? '').join(' ')
      : typedInput.trim()
    if (!built) return
    const ok = normalizePhraseKey(built) === normalizePhraseKey(targetCleanEn)
    commitGrade(ok, built)
  }

  // Filtered library list
  const libraryList = useMemo(() => {
    const q = search.trim().toLowerCase()
    return activeCards
      .filter((c) => {
        const st = getCardStage(c)
        if (listFilter === 'learning') return st > 0 && st < 4
        if (listFilter === 'mastered') return st >= 4
        if (listFilter === 'mine')
          return (
            c.category === 'teacher' ||
            c.source === 'Добавлено вручную' ||
            c.source === 'От препода'
          )
        return true
      })
      .filter((c) =>
        q ? c.en.toLowerCase().includes(q) || c.ru.toLowerCase().includes(q) : true,
      )
      .sort((a, b) => b.createdAt - a.createdAt)
  }, [activeCards, listFilter, search])

  const masteredTotal = useMemo(
    () => activeCards.filter((c) => getCardStage(c) >= 4).length,
    [activeCards],
  )
  const learningTotal = useMemo(
    () => activeCards.filter((c) => getCardStage(c) > 0 && getCardStage(c) < 4).length,
    [activeCards],
  )

  const handleAiFill = async () => {
    if (!editor) return
    const seed = editor.en.trim() || editor.ru.trim()
    if (!seed) return
    if (!settings.apiKey.trim()) {
      onOpenSettings()
      return
    }
    setAiBusy(true)
    try {
      const res = await enrichVocabWithAi(settings.apiKey, settings.model, seed)
      setEditor({
        ...editor,
        en: res.en || editor.en,
        ru: res.ru || editor.ru,
        nuance: res.nuance || editor.nuance,
        trap: res.trap || editor.trap,
        examplesText: (res.examples ?? []).join('\n'),
        category: res.category || editor.category,
      })
      onNotify('success', 'ИИ заполнил перевод, нюанс и примеры')
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Ошибка ИИ')
    } finally {
      setAiBusy(false)
    }
  }

  const handleSaveEditor = () => {
    if (!editor || !editor.en.trim()) return
    const examples = editor.examplesText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)

    if (editor.id) {
      onUpdateCards(
        cards.map((c) =>
          c.id === editor.id
            ? {
                ...c,
                en: editor.en.trim(),
                ru: editor.ru.trim(),
                nuance: editor.nuance.trim(),
                trap: editor.trap.trim() || undefined,
                examples,
                category: editor.category,
              }
            : c,
        ),
      )
      onNotify('success', 'Слово обновлено')
    } else {
      const key = normalizePhraseKey(editor.en)
      if (activeCards.some((c) => normalizePhraseKey(c.en) === key)) {
        onNotify('info', 'Такое слово уже есть')
        return
      }
      const newCard: VocabCard = {
        id: `card-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        en: editor.en.trim(),
        ru: editor.ru.trim(),
        nuance: editor.nuance.trim(),
        trap: editor.trap.trim() || undefined,
        register: 'casual' as PhraseRegister,
        examples,
        category: editor.category,
        source: 'Добавлено вручную',
        createdAt: Date.now(),
        stage: 0,
        fsrs: createInitialFsrsState(),
      }
      onUpdateCards([newCard, ...cards])
      onNotify('success', 'Слово добавлено — оно уже первым в очереди!')
    }
    setEditor(null)
  }

  const parsedImport = useMemo(
    () => parseBulkVocabInput(importText, importCat),
    [importText, importCat],
  )

  const handleCommitImport = () => {
    if (parsedImport.length === 0) return
    const existing = new Set(activeCards.map((c) => normalizePhraseKey(c.en)))
    const fresh = parsedImport.filter((r) => !existing.has(normalizePhraseKey(r.en)))
    const newCards = createCardsFromRows(fresh, importCat === 'teacher' ? 'От препода' : 'Импорт')
    onUpdateCards([...newCards, ...cards])
    setImportText('')
    setShowImport(false)
    onNotify('success', `Добавлено слов: ${newCards.length}`)
  }

  const hasCustomFilter = catFilter !== 'all' || modePref !== 'auto'

  return (
    <div className="flex h-full flex-col">
      {/* Crisp top bar */}
      <div className="shrink-0 border-b border-[#1E2332] bg-[#0B0D13]/95 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="flex h-10 shrink-0 items-center gap-1 rounded-xl border border-[#252B3B] bg-[#151924] px-3 text-xs font-semibold text-[#E2E8F0] active:bg-[#1E2436]"
          >
            <ArrowLeft className="h-4 w-4" />
            Назад
          </button>

          <div className="grid flex-1 grid-cols-2 gap-1 rounded-xl border border-[#1E2332] bg-[#121620] p-1">
            <button
              type="button"
              onClick={() => setView('play')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition ${
                view === 'play'
                  ? 'bg-[#F5A623] text-[#0B0D13] shadow-sm'
                  : 'text-[#94A3B8]'
              }`}
            >
              <Gamepad2 className="h-3.5 w-3.5" />
              Игра ({totalRemainingCount})
            </button>
            <button
              type="button"
              onClick={() => setView('list')}
              className={`rounded-lg py-1.5 text-xs font-bold transition ${
                view === 'list' ? 'bg-[#252B3B] text-[#F8FAFC]' : 'text-[#94A3B8]'
              }`}
            >
              Словарь ({activeCards.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowImport(true)}
            title="Импорт списка от препода"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#252B3B] bg-[#151924] text-[#CBD5E1] active:bg-[#1E2436]"
          >
            <Upload className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() =>
              setEditor({
                en: '',
                ru: '',
                nuance: '',
                trap: '',
                examplesText: '',
                category: 'teacher',
              })
            }
            title="Добавить слово"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F5A623] text-[#0B0D13] shadow-sm active:scale-95"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
          </button>
        </div>
      </div>

      {/* VIEW 1: INTERACTIVE 4-STAGE WORD GAME */}
      {view === 'play' && (
        <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 py-3.5">
          {/* Compact exercise setup bar */}
          <div className="flex shrink-0 items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowSetup((s) => !s)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                showSetup || hasCustomFilter
                  ? 'border-[#F5A623]/50 bg-[#F5A623]/12 text-[#FCD34D]'
                  : 'border-[#252B3B] bg-[#151924] text-[#CBD5E1]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Настройка
              {hasCustomFilter && (
                <span className="h-1.5 w-1.5 rounded-full bg-[#F5A623]" />
              )}
            </button>

            {displayCard && (
              <div className="flex items-center gap-2">
                <div className="flex gap-1">
                  {[0, 1, 2, 3].map((step) => {
                    const shownStage = answered ? answered.nextStage : currentStage
                    return (
                      <span
                        key={step}
                        className={`h-2 w-5 rounded-full transition-colors ${
                          step < shownStage ? 'bg-emerald-400' : 'bg-[#252B3B]'
                        }`}
                      />
                    )
                  })}
                </div>
                <span className="font-mono text-xs font-bold text-emerald-400">
                  {answered ? answered.nextStage : currentStage}/4
                </span>
              </div>
            )}
          </div>

          {/* Expandable Exercise Setup Drawer */}
          {showSetup && (
            <div className="shrink-0 space-y-3 rounded-2xl border border-[#252B3B] bg-[#151924] p-3.5 shadow-lg">
              <div>
                <div className="mb-1.5 text-xs font-bold text-[#CBD5E1]">Какие слова учить:</div>
                <div className="flex flex-wrap gap-1.5">
                  {CAT_FILTER_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setCatFilter(opt.id)
                        setAnswered(null)
                        setTypedInput('')
                        setAssembledWords([])
                      }}
                      className={`rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
                        catFilter === opt.id
                          ? 'bg-[#F5A623] text-[#0B0D13]'
                          : 'border border-[#252B3B] bg-[#0E1119] text-[#CBD5E1]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-xs font-bold text-[#CBD5E1]">Формат задания:</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {MODE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setModePref(opt.id)
                        setAnswered(null)
                        setTypedInput('')
                        setAssembledWords([])
                      }}
                      className={`rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
                        modePref === opt.id
                          ? 'bg-indigo-500 text-white'
                          : 'border border-[#252B3B] bg-[#0E1119] text-[#CBD5E1]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {displayCard ? (
            <>
              {/* Main Game Card — locked to `displayCard.id` until user taps Next! */}
              <div
                key={`${displayCard.id}-${exerciseKind}`}
                className="animate-card-in flex min-h-0 flex-1 flex-col overflow-y-auto rounded-3xl border border-[#252B3B] bg-[#151924] p-5 shadow-xl shadow-black/30"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-indigo-500/15 px-3 py-1 text-xs font-bold text-indigo-300">
                    {exerciseKind === 'quiz-ru'
                      ? 'Выбери перевод'
                      : exerciseKind === 'quiz-cloze'
                        ? 'Вставь в фразу'
                        : 'Собери фразу'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {!answered && (
                      <button
                        type="button"
                        onClick={handleAlreadyKnow}
                        title="Уже знаю это слово — убрать из повторов"
                        className="rounded-xl border border-[#252B3B] bg-[#0E1119] px-2.5 py-1.5 text-xs font-semibold text-[#94A3B8] active:text-emerald-300"
                      >
                        Уже знаю ✓
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        unlockAudioPlayback()
                        void speakEnglish(displayCard.en, settings)
                      }}
                      className="flex items-center gap-1.5 rounded-xl border border-[#252B3B] bg-[#1C2130] px-3 py-1.5 text-xs font-semibold text-[#F1F5F9] active:bg-[#252B3B]"
                    >
                      <Volume2 className="h-4 w-4 text-[#F5A623]" />
                      Слушать
                    </button>
                  </div>
                </div>

                {/* Question Prompt */}
                <div className="mt-5">
                  {exerciseKind === 'quiz-ru' && (
                    <>
                      <div className="text-2xl font-extrabold tracking-tight text-[#F8FAFC]">
                        {displayCard.en}
                      </div>
                      {displayCard.phonetic && (
                        <div className="mt-1 font-mono text-xs text-[#94A3B8]">
                          /{displayCard.phonetic}/
                        </div>
                      )}
                      {displayCard.examples[0] && (
                        <p className="mt-3 rounded-2xl border border-[#22283A] bg-[#0E1119] px-3.5 py-2.5 text-sm leading-relaxed text-[#CBD5E1]">
                          «{displayCard.examples[0]}»
                        </p>
                      )}
                    </>
                  )}

                  {exerciseKind === 'quiz-cloze' && (
                    <>
                      <p className="text-lg font-bold leading-relaxed text-[#F8FAFC]">
                        «{cloze ? cloze.maskedSentence : displayCard.ru}»
                      </p>
                      <div className="mt-3 rounded-2xl border border-[#22283A] bg-[#0E1119] px-3.5 py-2.5 text-sm text-[#CBD5E1]">
                        Смысл: <b className="text-[#FCD34D]">{displayCard.ru}</b>
                      </div>
                    </>
                  )}

                  {exerciseKind === 'build-en' && (
                    <>
                      <div className="text-xs font-semibold uppercase tracking-wide text-[#94A3B8]">
                        Собери по-английски
                      </div>
                      <div className="mt-1.5 text-xl font-extrabold text-[#F8FAFC]">
                        {displayCard.ru}
                      </div>
                      {cloze && (
                        <p className="mt-3 rounded-2xl border border-[#22283A] bg-[#0E1119] px-3.5 py-2.5 text-sm leading-relaxed text-[#CBD5E1]">
                          «{cloze.maskedSentence}»
                        </p>
                      )}
                    </>
                  )}
                </div>

                {/* Multiple Choice Options — STAY VISIBLE after answering with crisp green/red feedback! */}
                {(exerciseKind === 'quiz-ru' || exerciseKind === 'quiz-cloze') && (
                  <div className="mt-5 space-y-2.5">
                    {mcOptions.map((opt) => {
                      const isPicked = answered?.chosenOptionId === opt.id
                      let btnStyle =
                        'border-[#262D40] bg-[#0E1119] text-[#F1F5F9] active:scale-[0.99] active:border-[#F5A623]'
                      if (answered) {
                        if (opt.isCorrect) {
                          btnStyle =
                            'border-emerald-500/80 bg-emerald-500/15 text-emerald-200'
                        } else if (isPicked && !opt.isCorrect) {
                          btnStyle = 'border-rose-500/80 bg-rose-500/15 text-rose-200'
                        } else {
                          btnStyle = 'border-[#1E2332] bg-[#0E1119]/40 text-[#64748B]'
                        }
                      }
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={!!answered}
                          onClick={() => commitGrade(opt.isCorrect, opt.label, opt.id)}
                          className={`flex w-full items-center justify-between gap-2 rounded-2xl border px-4 py-3.5 text-left text-[15px] font-semibold transition ${btnStyle}`}
                        >
                          <span>{opt.label}</span>
                          {answered && opt.isCorrect && (
                            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                          )}
                          {answered && isPicked && !opt.isCorrect && (
                            <XCircle className="h-5 w-5 shrink-0 text-rose-400" />
                          )}
                        </button>
                      )
                    })}

                    {!answered && (
                      <button
                        type="button"
                        onClick={() => commitGrade(false, 'Не знаю')}
                        className="w-full py-2 text-center text-xs font-semibold text-[#94A3B8] active:text-[#F1F5F9]"
                      >
                        Не знаю — показать ответ
                      </button>
                    )}
                  </div>
                )}

                {/* Phrase Builder / Typing for Stage 2-3 */}
                {!answered && exerciseKind === 'build-en' && (
                  <div className="mt-5 space-y-3">
                    {useTileBuilder ? (
                      <>
                        <div className="min-h-[56px] rounded-2xl border border-dashed border-[#343C54] bg-[#0E1119] p-3">
                          {assembledWords.length === 0 ? (
                            <span className="text-sm text-[#64748B]">
                              Нажимай слова ниже по порядку...
                            </span>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              {assembledWords.map((idx) => {
                                const item = tileBank.find((t) => t.idx === idx)
                                return (
                                  <button
                                    key={idx}
                                    type="button"
                                    onClick={() =>
                                      setAssembledWords((prev) => prev.filter((x) => x !== idx))
                                    }
                                    className="rounded-xl bg-[#F5A623] px-3 py-1.5 text-sm font-bold text-[#0B0D13]"
                                  >
                                    {item?.word}
                                  </button>
                                )
                              })}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {tileBank.map((t) => {
                            const used = assembledWords.includes(t.idx)
                            return (
                              <button
                                key={t.idx}
                                type="button"
                                disabled={used}
                                onClick={() => setAssembledWords((prev) => [...prev, t.idx])}
                                className={`rounded-xl border px-3.5 py-2 text-sm font-semibold transition ${
                                  used
                                    ? 'border-[#1E2332] bg-[#0E1119] text-[#334155]'
                                    : 'border-[#2E364D] bg-[#1C2130] text-[#F1F5F9] active:scale-95'
                                }`}
                              >
                                {t.word}
                              </button>
                            )
                          })}
                        </div>
                      </>
                    ) : (
                      <input
                        value={typedInput}
                        onChange={(e) => setTypedInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') checkBuildAnswer()
                        }}
                        placeholder="Впиши английскую фразу..."
                        className="w-full rounded-2xl border border-[#2E364D] bg-[#0E1119] px-4 py-3.5 text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#F5A623] focus:outline-none"
                      />
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1">
                      {showHint ? (
                        <span className="font-mono text-xs text-[#FCD34D]">
                          {makeFirstLetterHint(targetCleanEn)}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setShowHint(true)}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#94A3B8]"
                        >
                          <Eye className="h-4 w-4 text-[#F5A623]" />
                          Подсказка
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => commitGrade(false, 'Не помню')}
                        className="text-xs font-semibold text-[#94A3B8]"
                      >
                        Не помню
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={useTileBuilder ? assembledWords.length === 0 : !typedInput.trim()}
                      onClick={checkBuildAnswer}
                      className="w-full rounded-2xl bg-[#F5A623] py-3.5 text-sm font-extrabold text-[#0B0D13] shadow-md disabled:opacity-40"
                    >
                      Проверить ответ
                    </button>
                  </div>
                )}

                {/* Crystal-clear Result Banner — GUARANTEED to belong to `answered.card`! */}
                {answered && (
                  <div className="mt-5 space-y-2.5 border-t border-[#252B3B] pt-4">
                    <div
                      className={`rounded-2xl border p-4 ${
                        answered.correct
                          ? 'border-emerald-500/40 bg-emerald-500/10'
                          : 'border-rose-500/40 bg-rose-500/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm font-extrabold">
                          {answered.correct ? (
                            <>
                              <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                              <span className="text-emerald-300">
                                Верно! Уровень {answered.nextStage}/4
                              </span>
                            </>
                          ) : (
                            <>
                              <XCircle className="h-5 w-5 text-rose-400" />
                              <span className="text-rose-300">Запомни правильный вариант:</span>
                            </>
                          )}
                        </div>
                      </div>

                      {!answered.correct &&
                        answered.chosenText &&
                        answered.chosenText !== 'Не знаю' &&
                        answered.chosenText !== 'Не помню' && (
                          <div className="mt-1.5 text-xs text-rose-200/90">
                            Твой ответ: <span className="line-through">{answered.chosenText}</span>
                          </div>
                        )}

                      <div className="mt-2 text-base font-extrabold text-[#F8FAFC]">
                        {answered.card.en}
                        {answered.card.ru ? (
                          <>
                            {' '}— <span className="text-[#FCD34D]">{answered.card.ru}</span>
                          </>
                        ) : null}
                      </div>

                      <div className="mt-2 text-xs font-semibold text-[#CBD5E1]">
                        📅 {answered.nextLabel}
                      </div>
                    </div>

                    {answered.card.nuance && (
                      <p className="rounded-2xl border border-[#22283A] bg-[#0E1119] p-3.5 text-sm leading-relaxed text-[#CBD5E1]">
                        {answered.card.nuance}
                      </p>
                    )}

                    {answered.card.trap && (
                      <div className="flex items-start gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-rose-200">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                        <span>{answered.card.trap}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {answered && (
                <button
                  type="button"
                  onClick={handleNextCard}
                  className="h-13 w-full shrink-0 rounded-2xl bg-[#F5A623] text-[15px] font-extrabold text-[#0B0D13] shadow-lg shadow-[#F5A623]/15 active:scale-[0.99]"
                >
                  {totalRemainingCount > 0 ? 'Дальше →' : 'Завершить раунд ✓'}
                </button>
              )}
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center rounded-3xl border border-[#252B3B] bg-[#151924] p-6 text-center shadow-xl">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
                <Check className="h-7 w-7" />
              </div>
              <div className="mt-3 text-lg font-extrabold text-[#F8FAFC]">
                {catFilter === 'all'
                  ? 'Слова на сегодня сделаны!'
                  : 'В этой теме на сегодня всё пройдено!'}
              </div>
              {sessionStats.done > 0 && (
                <div className="mt-2 rounded-xl border border-[#252B3B] bg-[#0E1119] px-3.5 py-2 font-mono text-xs text-emerald-300">
                  Решено: {sessionStats.done} · Точность:{' '}
                  {Math.round((sessionStats.right / sessionStats.done) * 100)}%
                </div>
              )}
              <p className="mt-2.5 max-w-xs text-sm leading-relaxed text-[#94A3B8]">
                Алгоритм сам запомнил, когда вернуть каждое слово. Переходи к грамматике от препода
                или практике голоса.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {queueInfo.totalNewRemaining > 0 && (
                  <button
                    type="button"
                    onClick={() => setExtraBonus((n) => n + 5)}
                    className="rounded-xl bg-[#F5A623] px-4 py-2.5 text-xs font-extrabold text-[#0B0D13]"
                  >
                    + Ещё 5 слов
                  </button>
                )}
                {catFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setCatFilter('all')}
                    className="rounded-xl border border-[#252B3B] bg-[#1C2130] px-4 py-2.5 text-xs font-semibold text-[#F1F5F9]"
                  >
                    Показать все темы
                  </button>
                )}
                <button
                  type="button"
                  onClick={onGoToPlan}
                  className="rounded-xl border border-[#252B3B] bg-[#0E1119] px-4 py-2.5 text-xs font-semibold text-[#E2E8F0]"
                >
                  К плану дня
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: CRYSTAL-CLEAR WORD LIBRARY */}
      {view === 'list' && (
        <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 py-3.5">
          <div className="grid shrink-0 grid-cols-4 gap-1.5">
            {(
              [
                { id: 'all', label: `Все (${activeCards.length})` },
                { id: 'learning', label: `Учу (${learningTotal})` },
                { id: 'mastered', label: `Выучил (${masteredTotal})` },
                { id: 'mine', label: 'Мои' },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setListFilter(f.id)}
                className={`rounded-xl py-2 text-xs font-bold transition ${
                  listFilter === f.id
                    ? 'bg-[#F8FAFC] text-[#0B0D13]'
                    : 'border border-[#252B3B] bg-[#151924] text-[#94A3B8]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="relative shrink-0">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Найти слово..."
              className="w-full rounded-xl border border-[#252B3B] bg-[#151924] py-2.5 pr-3 pl-10 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#F5A623] focus:outline-none"
            />
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto pb-2">
            {libraryList.map((card) => {
              const st = getCardStage(card)
              const dueNow = !isCardNew(card.fsrs) && isCardDue(card.fsrs)
              return (
                <div
                  key={card.id}
                  className="rounded-2xl border border-[#252B3B] bg-[#151924] p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[15px] font-bold text-[#F8FAFC]">{card.en}</span>
                        <div className="flex gap-1">
                          {[0, 1, 2, 3].map((step) => (
                            <span
                              key={step}
                              className={`h-1.5 w-3 rounded-full ${
                                step < st ? 'bg-emerald-400' : 'bg-[#252B3B]'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                      <div className="mt-1 text-sm text-[#FCD34D]">{card.ru}</div>
                      <div
                        className={`mt-1.5 text-xs font-medium ${
                          st >= 4
                            ? 'text-emerald-400'
                            : dueNow
                              ? 'text-[#F5A623]'
                              : 'text-[#94A3B8]'
                        }`}
                      >
                        {st >= 4 ? 'Выучено ✓ · ' : ''}
                        {formatNextReviewHuman(card)}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          unlockAudioPlayback()
                          void speakEnglish(card.en, settings)
                        }}
                        className="rounded-xl bg-[#1C2130] p-2 text-[#CBD5E1]"
                      >
                        <Volume2 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEditor({
                            id: card.id,
                            en: card.en,
                            ru: card.ru,
                            nuance: card.nuance,
                            trap: card.trap ?? '',
                            examplesText: card.examples.join('\n'),
                            category: card.category,
                          })
                        }
                        className="rounded-xl bg-[#1C2130] p-2 text-[#CBD5E1]"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateCards(
                            cards.map((c) =>
                              c.id === card.id
                                ? { ...c, stage: 0, fsrs: createInitialFsrsState() }
                                : c,
                            ),
                          )
                          onNotify('info', 'Прогресс слова сброшен — появится в игре')
                        }}
                        title="Учить заново"
                        className="rounded-xl bg-[#1C2130] p-2 text-[#94A3B8]"
                      >
                        <RotateCcw className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (answered?.card.id === card.id) setAnswered(null)
                          setRetryIds((prev) => prev.filter((id) => id !== card.id))
                          onUpdateCards(
                            cards.map((c) =>
                              c.id === card.id ? { ...c, deletedAt: Date.now() } : c,
                            ),
                          )
                          onNotify('info', 'Слово удалено')
                        }}
                        className="rounded-xl bg-[#1C2130] p-2 text-[#94A3B8] active:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* ADD / EDIT WORD MODAL */}
      {editor && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-2 sm:items-center"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditor(null)
          }}
        >
          <div className="max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto rounded-3xl border border-[#252B3B] bg-[#121620] p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#F8FAFC]">
                {editor.id ? 'Редактировать слово' : 'Новое слово'}
              </h3>
              <button type="button" onClick={() => setEditor(null)} className="text-[#94A3B8]">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex gap-2">
              <input
                value={editor.en}
                onChange={(e) => setEditor({ ...editor, en: e.target.value })}
                placeholder="Английское слово или фраза..."
                className="flex-1 rounded-xl border border-[#252B3B] bg-[#0B0D13] px-3.5 py-2.5 text-[#F8FAFC] focus:border-[#F5A623] focus:outline-none"
              />
              <button
                type="button"
                disabled={aiBusy || (!editor.en.trim() && !editor.ru.trim())}
                onClick={() => void handleAiFill()}
                className="flex shrink-0 items-center gap-1.5 rounded-xl bg-indigo-500/20 px-3 text-xs font-bold text-indigo-300 ring-1 ring-indigo-500/40 disabled:opacity-40"
              >
                {aiBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                ИИ
              </button>
            </div>

            <input
              value={editor.ru}
              onChange={(e) => setEditor({ ...editor, ru: e.target.value })}
              placeholder="Перевод по-русски"
              className="w-full rounded-xl border border-[#252B3B] bg-[#0B0D13] px-3.5 py-2.5 text-[#F8FAFC] focus:border-[#F5A623] focus:outline-none"
            />

            <textarea
              rows={2}
              value={editor.nuance}
              onChange={(e) => setEditor({ ...editor, nuance: e.target.value })}
              placeholder="Нюанс / когда используют (необязательно)"
              className="w-full rounded-xl border border-[#252B3B] bg-[#0B0D13] px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#F5A623] focus:outline-none"
            />

            <textarea
              rows={2}
              value={editor.examplesText}
              onChange={(e) => setEditor({ ...editor, examplesText: e.target.value })}
              placeholder="Пример предложения на английском"
              className="w-full rounded-xl border border-[#252B3B] bg-[#0B0D13] px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#F5A623] focus:outline-none"
            />

            <select
              value={editor.category}
              onChange={(e) =>
                setEditor({ ...editor, category: e.target.value as VocabCategory })
              }
              className="w-full rounded-xl border border-[#252B3B] bg-[#0B0D13] px-3.5 py-2.5 text-sm text-[#F8FAFC]"
            >
              <option value="teacher">От препода / Мои слова</option>
              <option value="sound">Звук / Saint Louis</option>
              <option value="ielts">IELTS</option>
              <option value="mentalist">Сериалы / Тачки</option>
              <option value="general">Общее B1→B2</option>
            </select>

            <button
              type="button"
              disabled={!editor.en.trim()}
              onClick={handleSaveEditor}
              className="w-full rounded-2xl bg-[#F5A623] py-3 text-sm font-extrabold text-[#0B0D13] disabled:opacity-40"
            >
              Сохранить слово
            </button>
          </div>
        </div>
      )}

      {/* BULK IMPORT MODAL */}
      {showImport && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-2 sm:items-center"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowImport(false)
          }}
        >
          <div className="max-h-[90vh] w-full max-w-md space-y-3 overflow-y-auto rounded-3xl border border-[#252B3B] bg-[#121620] p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#F8FAFC]">Список слов от препода</h3>
              <button type="button" onClick={() => setShowImport(false)} className="text-[#94A3B8]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs leading-relaxed text-[#94A3B8]">
              Вставь строки в формате <code className="text-[#FCD34D]">фраза - перевод</code> (или
              из Quizlet / CSV). Свои слова попадут в начало очереди.
            </p>
            <textarea
              rows={6}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder={'avoid doing - избегать делать\nmanage to - суметь / справиться'}
              className="w-full rounded-xl border border-[#252B3B] bg-[#0B0D13] p-3 text-sm text-[#F8FAFC] focus:border-[#F5A623] focus:outline-none"
            />
            <select
              value={importCat}
              onChange={(e) => setImportCat(e.target.value as VocabCategory)}
              className="w-full rounded-xl border border-[#252B3B] bg-[#0B0D13] px-3 py-2.5 text-sm text-[#F8FAFC]"
            >
              <option value="teacher">От препода</option>
              <option value="sound">Звук / Saint Louis</option>
              <option value="ielts">IELTS</option>
              <option value="mentalist">Сериалы / Тачки</option>
            </select>
            <button
              type="button"
              disabled={parsedImport.length === 0}
              onClick={handleCommitImport}
              className="w-full rounded-2xl bg-[#F5A623] py-3 text-sm font-extrabold text-[#0B0D13] disabled:opacity-40"
            >
              Добавить в игру ({parsedImport.length})
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
