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

export function WordGame({
  cards,
  newLearnedToday,
  settings,
  onUpdateCards,
  onReviewCompleted,
  onOpenSettings,
  onNotify,
  onBack,
}: WordGameProps) {
  const [view, setView] = useState<'play' | 'list'>('play')
  const [listFilter, setListFilter] = useState<'learning' | 'mastered' | 'mine' | 'all'>('all')
  const [search, setSearch] = useState('')
  const [extraBonus, setExtraBonus] = useState(0)

  // Active game turn state
  const [answered, setAnswered] = useState<{
    correct: boolean
    chosenText: string
    nextLabel: string
    nextStage: number
  } | null>(null)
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

  const queueInfo = useMemo(
    () => buildDailyReviewQueue(activeCards, settings.dailyNewLimit, newLearnedToday, extraBonus),
    [activeCards, settings.dailyNewLimit, newLearnedToday, extraBonus],
  )

  const currentCard = queueInfo.queue[0]
  const currentStage = currentCard ? getCardStage(currentCard) : 0

  // Determine clear exercise mode based on word mastery stage (0 -> Quiz RU, 1 -> Cloze Quiz EN, 2-3 -> Build/Type EN)
  const exerciseKind = useMemo<'quiz-ru' | 'quiz-cloze' | 'build-en'>(() => {
    if (!currentCard) return 'quiz-ru'
    if (currentStage === 0) return 'quiz-ru'
    if (currentStage === 1) return 'quiz-cloze'
    return 'build-en'
  }, [currentCard, currentStage])

  const cloze = useMemo(() => (currentCard ? buildClozeFromCard(currentCard) : null), [currentCard])

  // Build 4 realistic multiple-choice options
  const mcOptions = useMemo(() => {
    if (!currentCard) return []
    const pool = activeCards.filter(
      (c) => c.id !== currentCard.id && (exerciseKind === 'quiz-ru' ? !!c.ru.trim() : !!c.en.trim()),
    )
    const sameCat = pool.filter((c) => c.category === currentCard.category)
    const distractors = shuffleWithSeed(
      sameCat.length >= 3 ? sameCat : pool,
      `${currentCard.id}-${currentCard.fsrs.reps}`,
    ).slice(0, 3)

    const items = [
      {
        id: currentCard.id,
        label: exerciseKind === 'quiz-ru' ? currentCard.ru || currentCard.en : currentCard.en,
        isCorrect: true,
      },
      ...distractors.map((d) => ({
        id: d.id,
        label: exerciseKind === 'quiz-ru' ? d.ru || d.en : d.en,
        isCorrect: false,
      })),
    ]
    return shuffleWithSeed(items, `opt-${currentCard.id}-${currentCard.fsrs.reps}`)
  }, [currentCard, activeCards, exerciseKind])

  // Word tiles for Stage 2-3 assembly (clean tokens + 2 decoy words)
  const targetCleanEn = currentCard ? currentCard.en.replace(/\s*\([^)]*\)\s*/g, '').trim() : ''
  const targetTokens = useMemo(() => targetCleanEn.split(/\s+/).filter(Boolean), [targetCleanEn])
  const useTileBuilder = targetTokens.length >= 2 && targetTokens.length <= 6

  const tileBank = useMemo(() => {
    if (!currentCard || !useTileBuilder) return []
    const decoys = ['from', 'about', 'make', 'very', 'into', 'for'].filter(
      (w) => !targetTokens.map((t) => t.toLowerCase()).includes(w),
    )
    const all = [...targetTokens, ...decoys.slice(0, 2)]
    return shuffleWithSeed(
      all.map((word, idx) => ({ word, idx })),
      `tiles-${currentCard.id}-${currentCard.fsrs.reps}`,
    )
  }, [currentCard, useTileBuilder, targetTokens])

  const commitGrade = (isCorrect: boolean, chosenText: string) => {
    if (!currentCard || answered) return
    const wasNew = isCardNew(currentCard.fsrs)
    const nextFsrs = reviewCard(currentCard.fsrs, isCorrect ? 'good' : 'again')
    const prevStage = getCardStage(currentCard)
    const nextStage = isCorrect ? Math.min(4, prevStage + 1) : Math.max(0, prevStage - 1)

    const updated = cards.map((c) =>
      c.id === currentCard.id ? { ...c, stage: nextStage, fsrs: nextFsrs } : c,
    )
    onUpdateCards(updated)
    onReviewCompleted(wasNew)
    setSessionStats((s) => ({ done: s.done + 1, right: s.right + (isCorrect ? 1 : 0) }))

    const nextLabel = isCorrect
      ? formatNextReviewHuman({ ...currentCard, stage: nextStage, fsrs: nextFsrs })
      : 'Вернём это слово через пару карточек, чтобы точно запомнил'

    setAnswered({ correct: isCorrect, chosenText, nextLabel, nextStage })
    if (settings.autoSpeak) {
      unlockAudioPlayback()
      void speakEnglish(currentCard.en, settings)
    }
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
          return c.category === 'teacher' || c.source === 'Добавлено вручную'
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

  // Add/Edit + AI fill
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
      onNotify('success', 'Слово добавлено в игру!')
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

  return (
    <div className="flex h-full flex-col">
      {/* Clear top bar: Back + Switch (Играть | Мои слова) + Add */}
      <div className="shrink-0 border-b border-zinc-800/80 bg-zinc-950 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-zinc-300 ring-1 ring-zinc-800"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <div className="grid flex-1 grid-cols-2 gap-1 rounded-xl bg-zinc-900 p-1">
            <button
              type="button"
              onClick={() => setView('play')}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold ${
                view === 'play' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
              }`}
            >
              <Gamepad2 className="h-3.5 w-3.5" />
              Игра ({queueInfo.queue.length})
            </button>
            <button
              type="button"
              onClick={() => setView('list')}
              className={`rounded-lg py-1.5 text-xs font-bold ${
                view === 'list' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400'
              }`}
            >
              Мои слова ({activeCards.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowImport(true)}
            title="Вставить список от препода"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-zinc-300 ring-1 ring-zinc-800"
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
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-zinc-950"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* VIEW 1: INTERACTIVE 4-STAGE WORD GAME */}
      {view === 'play' && (
        <div className="flex min-h-0 flex-1 flex-col gap-3 px-3.5 py-3">
          {currentCard ? (
            <>
              {/* Clear Word Progress Header */}
              <div className="flex shrink-0 items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-zinc-300">Уровень слова:</span>
                  <div className="flex gap-1">
                    {[0, 1, 2, 3].map((step) => {
                      const activeStage = answered ? answered.nextStage : currentStage
                      return (
                        <span
                          key={step}
                          className={`h-2 w-5 rounded-full transition-colors ${
                            step < activeStage ? 'bg-emerald-400' : 'bg-zinc-800'
                          }`}
                        />
                      )
                    })}
                  </div>
                  <span className="font-mono text-[11px] font-bold text-emerald-400">
                    {answered ? answered.nextStage : currentStage}/4
                  </span>
                </div>
                <span className="font-mono text-[11px] text-zinc-500">
                  Осталось: {queueInfo.queue.length}
                </span>
              </div>

              {/* Game Card */}
              <div
                key={`${currentCard.id}-${currentCard.fsrs.reps}`}
                className="animate-card-in flex min-h-0 flex-1 flex-col overflow-y-auto rounded-3xl border border-zinc-800 bg-zinc-900 p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                    {exerciseKind === 'quiz-ru'
                      ? 'Шаг 1/4 · Выбери перевод'
                      : exerciseKind === 'quiz-cloze'
                        ? 'Шаг 2/4 · Вставь в предложение'
                        : 'Шаг 3–4/4 · Собери фразу сам'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      unlockAudioPlayback()
                      void speakEnglish(currentCard.en, settings)
                    }}
                    className="flex items-center gap-1 rounded-xl bg-zinc-800 px-2.5 py-1 text-xs font-semibold text-zinc-200"
                  >
                    <Volume2 className="h-3.5 w-3.5 text-amber-400" />
                    Озвучить
                  </button>
                </div>

                {/* Question Prompt */}
                <div className="mt-4">
                  {exerciseKind === 'quiz-ru' && (
                    <>
                      <div className="text-2xl font-extrabold text-zinc-50">{currentCard.en}</div>
                      {currentCard.phonetic && (
                        <div className="mt-0.5 font-mono text-xs text-zinc-400">
                          /{currentCard.phonetic}/
                        </div>
                      )}
                      {currentCard.examples[0] && (
                        <p className="mt-2.5 rounded-xl bg-zinc-950/70 px-3 py-2 text-xs italic text-zinc-400">
                          «{currentCard.examples[0]}»
                        </p>
                      )}
                    </>
                  )}

                  {exerciseKind === 'quiz-cloze' && (
                    <>
                      <p className="text-lg font-bold leading-relaxed text-zinc-100">
                        «{cloze ? cloze.maskedSentence : currentCard.ru}»
                      </p>
                      <div className="mt-2 rounded-xl bg-zinc-950/80 px-3 py-2 text-xs text-zinc-300">
                        Нужный смысл: <b className="text-amber-300">{currentCard.ru}</b>
                      </div>
                    </>
                  )}

                  {exerciseKind === 'build-en' && (
                    <>
                      <div className="text-xs text-zinc-400">Скажи / собери по-английски:</div>
                      <div className="mt-1 text-xl font-extrabold text-zinc-50">
                        {currentCard.ru}
                      </div>
                      {cloze && (
                        <p className="mt-2 rounded-xl bg-zinc-950/70 px-3 py-2 text-xs text-zinc-400">
                          Контекст: «{cloze.maskedSentence}»
                        </p>
                      )}
                    </>
                  )}
                </div>

                {/* Interactive Answer Area */}
                {!answered && (exerciseKind === 'quiz-ru' || exerciseKind === 'quiz-cloze') && (
                  <div className="mt-5 space-y-2">
                    {mcOptions.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => commitGrade(opt.isCorrect, opt.label)}
                        className="w-full rounded-2xl border border-zinc-800 bg-zinc-950 px-4 py-3.5 text-left text-sm font-semibold text-zinc-100 transition active:scale-[0.98] active:border-amber-500 active:bg-zinc-800"
                      >
                        {opt.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => commitGrade(false, 'Не знаю')}
                      className="w-full py-2 text-center text-xs font-semibold text-zinc-500 active:text-zinc-300"
                    >
                      Не знаю — покажи ответ
                    </button>
                  </div>
                )}

                {!answered && exerciseKind === 'build-en' && (
                  <div className="mt-4 space-y-3">
                    {useTileBuilder ? (
                      <>
                        {/* Assembled drop zone */}
                        <div className="min-h-[52px] rounded-2xl border border-dashed border-zinc-700 bg-zinc-950 p-2.5">
                          {assembledWords.length === 0 ? (
                            <span className="text-xs text-zinc-600">
                              Нажимай слова ниже по порядку...
                            </span>
                          ) : (
                            <div className="flex flex-wrap gap-1.5">
                              {assembledWords.map((idx) => {
                                const item = tileBank.find((t) => t.idx === idx)
                                return (
                                  <button
                                    key={idx}
                                    type="button"
                                    onClick={() =>
                                      setAssembledWords((prev) => prev.filter((x) => x !== idx))
                                    }
                                    className="rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-zinc-950"
                                  >
                                    {item?.word}
                                  </button>
                                )
                              })}
                            </div>
                          )}
                        </div>

                        {/* Word bank */}
                        <div className="flex flex-wrap gap-1.5">
                          {tileBank.map((t) => {
                            const used = assembledWords.includes(t.idx)
                            return (
                              <button
                                key={t.idx}
                                type="button"
                                disabled={used}
                                onClick={() => setAssembledWords((prev) => [...prev, t.idx])}
                                className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${
                                  used
                                    ? 'bg-zinc-900 text-zinc-700'
                                    : 'bg-zinc-800 text-zinc-100 active:scale-95'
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
                        className="w-full rounded-2xl border border-zinc-700 bg-zinc-950 px-3.5 py-3 text-zinc-100 focus:border-amber-500 focus:outline-none"
                      />
                    )}

                    <div className="flex items-center justify-between gap-2">
                      {showHint ? (
                        <span className="font-mono text-xs text-amber-300">
                          {makeFirstLetterHint(targetCleanEn)}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setShowHint(true)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-400"
                        >
                          <Eye className="h-3.5 w-3.5 text-amber-400" />
                          Подсказка
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => commitGrade(false, 'Не помню')}
                        className="text-xs font-semibold text-zinc-500"
                      >
                        Не помню
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={useTileBuilder ? assembledWords.length === 0 : !typedInput.trim()}
                      onClick={checkBuildAnswer}
                      className="w-full rounded-2xl bg-amber-500 py-3 text-sm font-bold text-zinc-950 disabled:opacity-40"
                    >
                      Проверить ответ
                    </button>
                  </div>
                )}

                {/* Crystal-clear Result Banner (explains WHAT happened & WHEN it repeats!) */}
                {answered && (
                  <div className="mt-4 space-y-2.5 border-t border-zinc-800 pt-4">
                    <div
                      className={`rounded-2xl border p-3.5 ${
                        answered.correct
                          ? 'border-emerald-500/40 bg-emerald-500/10'
                          : 'border-rose-500/40 bg-rose-500/10'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-sm font-extrabold">
                        {answered.correct ? (
                          <>
                            <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                            <span className="text-emerald-300">Верно! Уровень: {answered.nextStage}/4</span>
                          </>
                        ) : (
                          <>
                            <XCircle className="h-5 w-5 text-rose-400" />
                            <span className="text-rose-300">Ошибка — запомни:</span>
                          </>
                        )}
                      </div>

                      <div className="mt-2 text-base font-extrabold text-zinc-50">
                        {currentCard.en} — <span className="text-amber-300">{currentCard.ru}</span>
                      </div>
                      {currentCard.phonetic && (
                        <div className="font-mono text-xs text-zinc-400">
                          /{currentCard.phonetic}/
                        </div>
                      )}

                      <div className="mt-2 text-xs font-semibold text-zinc-200">
                        📅 {answered.nextLabel}
                      </div>
                    </div>

                    {currentCard.nuance && (
                      <p className="rounded-xl bg-zinc-950 p-3 text-xs leading-relaxed text-zinc-300">
                        {currentCard.nuance}
                      </p>
                    )}

                    {currentCard.trap && (
                      <div className="flex items-start gap-2 rounded-xl border border-rose-500/25 bg-rose-500/8 px-3 py-2 text-[11px] text-rose-200">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                        <span>{currentCard.trap}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {answered && (
                <button
                  type="button"
                  onClick={handleNextCard}
                  className="h-13 w-full shrink-0 rounded-2xl bg-amber-500 text-sm font-bold text-zinc-950 active:scale-[0.99]"
                >
                  Дальше →
                </button>
              )}
            </>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center rounded-3xl border border-zinc-800 bg-zinc-900 p-6 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
                <Check className="h-7 w-7" />
              </div>
              <div className="mt-3 text-lg font-extrabold text-zinc-100">
                Слова на сегодня сделаны!
              </div>
              {sessionStats.done > 0 && (
                <div className="mt-2 rounded-xl bg-zinc-950 px-3.5 py-2 font-mono text-xs text-emerald-300">
                  Решено: {sessionStats.done} · Точность:{' '}
                  {Math.round((sessionStats.right / sessionStats.done) * 100)}%
                </div>
              )}
              <p className="mt-2 text-xs leading-relaxed text-zinc-400">
                Алгоритм сам запомнил, что далось легко, а что нужно вернуть завтра. Иди в
                «Грамматику от препода» или «Голос».
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {queueInfo.totalNewRemaining > 0 && (
                  <button
                    type="button"
                    onClick={() => setExtraBonus((n) => n + 5)}
                    className="rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-bold text-zinc-950"
                  >
                    + Ещё 5 новых слов
                  </button>
                )}
                <button
                  type="button"
                  onClick={onBack}
                  className="rounded-xl bg-zinc-800 px-4 py-2.5 text-xs font-semibold text-zinc-200"
                >
                  К плану дня
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: CRYSTAL-CLEAR WORD LIST (Shows stage 0..4 + exact next review!) */}
      {view === 'list' && (
        <div className="flex min-h-0 flex-1 flex-col gap-2.5 px-3.5 py-3">
          <div className="grid shrink-0 grid-cols-4 gap-1">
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
                className={`rounded-xl py-1.5 text-[11px] font-bold ${
                  listFilter === f.id
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'bg-zinc-900 text-zinc-400 ring-1 ring-zinc-800'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="relative shrink-0">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Найти слово..."
              className="w-full rounded-xl border border-zinc-800 bg-zinc-900 py-2 pr-3 pl-9 text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto pb-2">
            {libraryList.map((card) => {
              const st = getCardStage(card)
              const dueNow = !isCardNew(card.fsrs) && isCardDue(card.fsrs)
              return (
                <div
                  key={card.id}
                  className="rounded-2xl border border-zinc-800 bg-zinc-900 p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-zinc-100">{card.en}</div>
                      <div className="text-xs text-amber-300/90">{card.ru || 'Без перевода'}</div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="flex gap-0.5">
                          {[0, 1, 2, 3].map((i) => (
                            <span
                              key={i}
                              className={`h-1.5 w-3.5 rounded-full ${
                                i < st ? 'bg-emerald-400' : 'bg-zinc-800'
                              }`}
                            />
                          ))}
                        </div>
                        <span
                          className={`text-[10px] font-semibold ${
                            st >= 4
                              ? 'text-emerald-400'
                              : dueNow
                                ? 'text-amber-300'
                                : 'text-zinc-500'
                          }`}
                        >
                          {st >= 4 ? 'Выучено ✓ · ' : ''}
                          {formatNextReviewHuman(card)}
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          unlockAudioPlayback()
                          void speakEnglish(card.en, settings)
                        }}
                        className="rounded-lg p-2 text-zinc-400"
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
                        className="rounded-lg p-2 text-zinc-400"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateCards(
                            cards.map((c) =>
                              c.id === card.id ? { ...c, deletedAt: Date.now() } : c,
                            ),
                          )
                          onNotify('info', 'Слово удалено')
                        }}
                        className="rounded-lg p-2 text-zinc-500 active:text-rose-400"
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

      {/* Add / Edit Single Word Modal */}
      {editor && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-2 sm:items-center"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditor(null)
          }}
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-zinc-800 bg-zinc-950 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {editor.id ? 'Редактировать слово' : 'Добавить своё слово'}
              </h3>
              <button type="button" onClick={() => setEditor(null)} className="p-1 text-zinc-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-3 space-y-3">
              <input
                value={editor.en}
                onChange={(e) => setEditor({ ...editor, en: e.target.value })}
                placeholder="Английское слово или фраза"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-zinc-100 focus:border-amber-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={aiBusy}
                onClick={() => void handleAiFill()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500/15 py-2.5 text-xs font-bold text-amber-300 ring-1 ring-amber-500/30"
              >
                {aiBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                Заполнить перевод и примеры через ИИ
              </button>
              <input
                value={editor.ru}
                onChange={(e) => setEditor({ ...editor, ru: e.target.value })}
                placeholder="Перевод на русский"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-zinc-100 focus:border-amber-500 focus:outline-none"
              />
              <textarea
                rows={2}
                value={editor.nuance}
                onChange={(e) => setEditor({ ...editor, nuance: e.target.value })}
                placeholder="Когда используется (необязательно)"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-100 focus:border-amber-500 focus:outline-none"
              />
              <textarea
                rows={2}
                value={editor.examplesText}
                onChange={(e) => setEditor({ ...editor, examplesText: e.target.value })}
                placeholder="Пример предложения (чтобы работал режим вставки)"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-100 focus:border-amber-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={!editor.en.trim()}
                onClick={handleSaveEditor}
                className="w-full rounded-2xl bg-amber-500 py-3 text-sm font-bold text-zinc-950 disabled:opacity-40"
              >
                Сохранить
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Import Modal (260 words from teacher) */}
      {showImport && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-2 sm:items-center"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowImport(false)
          }}
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-zinc-800 bg-zinc-950 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Импорт слов от препода</h3>
              <button type="button" onClick={() => setShowImport(false)} className="p-1 text-zinc-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              Вставь список построчно (<code className="text-zinc-200">слово - перевод</code>,
              табуляция Quizlet, CSV или JSON).
            </p>
            <div className="mt-3 flex gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 ring-1 ring-zinc-800">
                <Upload className="h-4 w-4 text-amber-400" />
                Файл
                <input
                  type="file"
                  accept=".txt,.csv,.tsv,.json"
                  onChange={async (e) => {
                    const f = e.target.files?.[0]
                    if (f) setImportText(await f.text())
                    e.target.value = ''
                  }}
                  className="hidden"
                />
              </label>
              <select
                value={importCat}
                onChange={(e) => setImportCat(e.target.value as VocabCategory)}
                className="flex-1 rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-zinc-100"
              >
                <option value="teacher">От препода</option>
                <option value="sound">Звук / Рим</option>
                <option value="ielts">IELTS</option>
                <option value="mentalist">Сериалы / Тачки</option>
              </select>
            </div>
            <textarea
              rows={7}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder={`avoid doing - избегать чего-то\nmake someone do - заставить кого-то`}
              className="mt-3 w-full rounded-xl border border-zinc-800 bg-zinc-900 p-3 text-zinc-100 focus:border-amber-500 focus:outline-none"
            />
            <div className="mt-2 flex items-center justify-between text-xs text-zinc-400">
              <span>Найдено слов:</span>
              <span className="font-mono font-bold text-amber-300">{parsedImport.length}</span>
            </div>
            <button
              type="button"
              disabled={parsedImport.length === 0}
              onClick={handleCommitImport}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-500 py-3 text-sm font-bold text-zinc-950 disabled:opacity-40"
            >
              <RotateCcw className="h-4 w-4" />
              Добавить ({parsedImport.length}) в игру
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
