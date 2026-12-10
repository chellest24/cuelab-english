import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  Edit3,
  Eye,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  X,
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
  isCardMastered,
  isCardNew,
  previewIntervals,
  reviewCard,
  type ReviewRatingKey,
} from '../lib/fsrs'
import { enrichVocabWithAi } from '../lib/openai'
import { createCardsFromRows, parseBulkVocabInput } from '../lib/parsers'
import type {
  AppRoute,
  AppSettings,
  PhraseRegister,
  VocabCard,
  VocabCategory,
} from '../types'

interface VocabTabProps {
  routeSub?: string
  cards: VocabCard[]
  newLearnedToday: number
  settings: AppSettings
  onUpdateCards: (next: VocabCard[]) => void
  onUpdateSettings: (next: AppSettings) => void
  onNavigate: (route: AppRoute) => void
  onReviewCompleted: (wasNew: boolean) => void
  onOpenSettings: () => void
  onNotify: (kind: 'success' | 'error' | 'info', text: string) => void
}

const CATEGORY_LABELS: Record<VocabCategory | 'all', string> = {
  all: 'Все',
  sound: 'Звук / Рим',
  ielts: 'IELTS',
  mentalist: 'Сериалы',
  teacher: 'Препод',
  general: 'Общие',
}

const REGISTER_META: Record<PhraseRegister, { label: string; cls: string }> = {
  studio: { label: 'Студия / Pro', cls: 'bg-amber-500/15 text-amber-300' },
  formal: { label: 'Формальный / IELTS', cls: 'bg-sky-500/15 text-sky-300' },
  casual: { label: 'Разговорный', cls: 'bg-emerald-500/15 text-emerald-300' },
  slang: { label: 'Сленг (не для Writing)', cls: 'bg-violet-500/15 text-violet-300' },
}

type VocabSubTab = 'review' | 'list' | 'trash'

export function VocabTab({
  routeSub,
  cards,
  newLearnedToday,
  settings,
  onUpdateCards,
  onUpdateSettings,
  onNavigate,
  onReviewCompleted,
  onOpenSettings,
  onNotify,
}: VocabTabProps) {
  const subTab: VocabSubTab =
    routeSub === 'list' || routeSub === 'trash' ? routeSub : 'review'

  const [categoryFilter, setCategoryFilter] = useState<VocabCategory | 'all'>('all')
  const [onlyMissingAi, setOnlyMissingAi] = useState(false)
  const [search, setSearch] = useState('')
  const [revealed, setRevealed] = useState(false)
  const [showHint, setShowHint] = useState(false)
  const [extraNewBonus, setExtraNewBonus] = useState(0)
  const [sessionStats, setSessionStats] = useState({ done: 0, passed: 0, startedAt: Date.now() })

  // Add / Edit modal
  const [editorCard, setEditorCard] = useState<{
    id?: string
    en: string
    ru: string
    phonetic: string
    register: PhraseRegister
    nuance: string
    trap: string
    collocationsText: string
    examplesText: string
    category: VocabCategory
  } | null>(null)
  const [aiFilling, setAiFilling] = useState(false)
  const [aiError, setAiError] = useState<string | null>(null)
  const [enrichingCardId, setEnrichingCardId] = useState<string | null>(null)

  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number } | null>(null)
  const batchCancelRef = useRef(false)

  const [showImport, setShowImport] = useState(false)
  const [importText, setImportText] = useState('')
  const [importCategory, setImportCategory] = useState<VocabCategory>('teacher')

  const activeCards = useMemo(() => cards.filter((c) => !c.deletedAt), [cards])
  const trashedCards = useMemo(() => cards.filter((c) => !!c.deletedAt), [cards])

  const filteredActive = useMemo(
    () => activeCards.filter((c) => (categoryFilter === 'all' ? true : c.category === categoryFilter)),
    [activeCards, categoryFilter],
  )

  const queueInfo = useMemo(
    () =>
      buildDailyReviewQueue(
        filteredActive,
        settings.dailyNewLimit,
        newLearnedToday,
        extraNewBonus,
      ),
    [filteredActive, settings.dailyNewLimit, newLearnedToday, extraNewBonus],
  )

  const missingAiCards = useMemo(
    () => activeCards.filter((c) => !c.nuance.trim() || c.examples.length === 0),
    [activeCards],
  )

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase()
    return filteredActive
      .filter((c) => (onlyMissingAi ? !c.nuance.trim() || c.examples.length === 0 : true))
      .filter((c) =>
        q
          ? c.en.toLowerCase().includes(q) ||
            c.ru.toLowerCase().includes(q) ||
            c.nuance.toLowerCase().includes(q)
          : true,
      )
      .sort((a, b) => b.createdAt - a.createdAt)
  }, [filteredActive, onlyMissingAi, search])

  const currentDue = queueInfo.queue[0]

  const clozeData = useMemo(() => {
    if (!currentDue || settings.reviewDirection !== 'cloze') return null
    return buildClozeFromCard(currentDue)
  }, [currentDue, settings.reviewDirection])

  const isRuPrompt = useMemo(() => {
    if (!currentDue) return true
    if (settings.reviewDirection === 'ru-en') return !!currentDue.ru.trim()
    if (settings.reviewDirection === 'en-ru') return false
    return !!currentDue.ru.trim()
  }, [currentDue, settings.reviewDirection])

  const intervals = useMemo(() => {
    if (!currentDue) return null
    return previewIntervals(currentDue.fsrs)
  }, [currentDue])

  const handleReveal = useCallback(() => {
    if (!currentDue) return
    unlockAudioPlayback()
    setRevealed(true)
    setShowHint(false)
    if (settings.autoSpeak) {
      void speakEnglish(currentDue.en, settings)
    }
  }, [currentDue, settings])

  const handleRate = useCallback(
    (rating: ReviewRatingKey) => {
      if (!currentDue) return
      const wasNew = isCardNew(currentDue.fsrs)
      const nextFsrs = reviewCard(currentDue.fsrs, rating)
      const updated = cards.map((c) => (c.id === currentDue.id ? { ...c, fsrs: nextFsrs } : c))
      onUpdateCards(updated)
      setRevealed(false)
      setShowHint(false)
      setSessionStats((s) => ({
        done: s.done + 1,
        passed: s.passed + (rating === 'again' ? 0 : 1),
        startedAt: s.done === 0 ? Date.now() : s.startedAt,
      }))
      onReviewCompleted(wasNew)
    },
    [currentDue, cards, onUpdateCards, onReviewCompleted],
  )

  // Desktop / iPad keyboard shortcuts for lightning-fast FSRS review
  useEffect(() => {
    if (subTab !== 'review' || editorCard || showImport || !currentDue) return
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (!revealed && (e.code === 'Space' || e.key === 'Enter')) {
        e.preventDefault()
        handleReveal()
      } else if (revealed) {
        if (e.key === '1') handleRate('again')
        else if (e.key === '2') handleRate('hard')
        else if (e.key === '3') handleRate('good')
        else if (e.key === '4') handleRate('easy')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [subTab, editorCard, showImport, currentDue, revealed, handleReveal, handleRate])

  const handleSoftDelete = (id: string) => {
    onUpdateCards(cards.map((c) => (c.id === id ? { ...c, deletedAt: Date.now() } : c)))
    if (currentDue?.id === id) {
      setRevealed(false)
      setShowHint(false)
    }
    onNotify('info', 'Перемещено в корзину')
  }

  const handleRestore = (id: string) => {
    onUpdateCards(cards.map((c) => (c.id === id ? { ...c, deletedAt: undefined } : c)))
    onNotify('success', 'Карточка восстановлена')
  }

  const handlePurge = (id: string) => {
    onUpdateCards(cards.filter((c) => c.id !== id))
  }

  const openNewCard = () => {
    setAiError(null)
    setEditorCard({
      en: '',
      ru: '',
      phonetic: '',
      register: 'studio',
      nuance: '',
      trap: '',
      collocationsText: '',
      examplesText: '',
      category: categoryFilter === 'all' ? 'sound' : categoryFilter,
    })
  }

  const openEditCard = (card: VocabCard) => {
    setAiError(null)
    setEditorCard({
      id: card.id,
      en: card.en,
      ru: card.ru,
      phonetic: card.phonetic ?? '',
      register: card.register ?? 'casual',
      nuance: card.nuance,
      trap: card.trap ?? '',
      collocationsText: (card.collocations ?? []).join(', '),
      examplesText: card.examples.join('\n'),
      category: card.category,
    })
  }

  const handleAiFillInModal = async () => {
    if (!editorCard) return
    const seed = editorCard.en.trim() || editorCard.ru.trim()
    if (!seed) {
      setAiError('Введи сначала английскую фразу или русскую мысль.')
      return
    }
    if (!settings.apiKey.trim()) {
      onOpenSettings()
      return
    }
    setAiError(null)
    setAiFilling(true)
    try {
      const res = await enrichVocabWithAi(settings.apiKey, settings.model, seed)
      setEditorCard({
        ...editorCard,
        en: res.en || editorCard.en,
        ru: res.ru || editorCard.ru,
        phonetic: res.phonetic || editorCard.phonetic,
        register: res.register || editorCard.register,
        nuance: res.nuance || editorCard.nuance,
        trap: res.trap || editorCard.trap,
        collocationsText: (res.collocations ?? []).join(', '),
        examplesText: (res.examples ?? []).join('\n'),
        category: res.category || editorCard.category,
      })
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Ошибка ИИ.')
    } finally {
      setAiFilling(false)
    }
  }

  const handleSaveEditor = () => {
    if (!editorCard || !editorCard.en.trim()) return
    const examples = editorCard.examplesText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
    const collocations = editorCard.collocationsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)

    if (editorCard.id) {
      onUpdateCards(
        cards.map((c) =>
          c.id === editorCard.id
            ? {
                ...c,
                en: editorCard.en.trim(),
                ru: editorCard.ru.trim(),
                phonetic: editorCard.phonetic.trim() || undefined,
                register: editorCard.register,
                nuance: editorCard.nuance.trim(),
                trap: editorCard.trap.trim() || undefined,
                collocations: collocations.length ? collocations : undefined,
                examples,
                category: editorCard.category,
              }
            : c,
        ),
      )
      onNotify('success', 'Карточка обновлена')
    } else {
      const normKey = normalizePhraseKey(editorCard.en)
      if (activeCards.some((c) => normalizePhraseKey(c.en) === normKey)) {
        onNotify('info', 'Такая фраза уже есть в твоей базе')
        return
      }
      const newCard: VocabCard = {
        id: `card-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        en: editorCard.en.trim(),
        ru: editorCard.ru.trim(),
        phonetic: editorCard.phonetic.trim() || undefined,
        register: editorCard.register,
        nuance: editorCard.nuance.trim(),
        trap: editorCard.trap.trim() || undefined,
        collocations: collocations.length ? collocations : undefined,
        examples,
        category: editorCard.category,
        source: 'Добавлено вручную',
        createdAt: Date.now(),
        fsrs: createInitialFsrsState(),
      }
      onUpdateCards([newCard, ...cards])
      onNotify('success', 'Новая фраза добавлена в FSRS')
    }
    setEditorCard(null)
  }

  const handleQuickAiEnrich = async (card: VocabCard) => {
    if (!settings.apiKey.trim()) {
      onOpenSettings()
      return
    }
    setEnrichingCardId(card.id)
    try {
      const res = await enrichVocabWithAi(
        settings.apiKey,
        settings.model,
        card.ru ? `${card.en} (${card.ru})` : card.en,
      )
      onUpdateCards(
        cards.map((c) =>
          c.id === card.id
            ? {
                ...c,
                en: res.en || c.en,
                ru: res.ru || c.ru,
                phonetic: res.phonetic || c.phonetic,
                register: res.register || c.register,
                nuance: res.nuance || c.nuance,
                trap: res.trap || c.trap,
                collocations: res.collocations?.length ? res.collocations : c.collocations,
                examples: res.examples?.length ? res.examples : c.examples,
              }
            : c,
        ),
      )
      onNotify('success', `Разобрано: ${res.en || card.en}`)
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Ошибка ИИ')
    } finally {
      setEnrichingCardId(null)
    }
  }

  const handleBatchEnrich10 = async () => {
    if (!settings.apiKey.trim()) {
      onOpenSettings()
      return
    }
    const targets = missingAiCards.slice(0, 10)
    if (targets.length === 0) return

    batchCancelRef.current = false
    setBatchProgress({ done: 0, total: targets.length })
    let working = [...cards]
    let successCount = 0

    for (let i = 0; i < targets.length; i++) {
      if (batchCancelRef.current) break
      const item = targets[i]
      try {
        const res = await enrichVocabWithAi(
          settings.apiKey,
          settings.model,
          item.ru ? `${item.en} (${item.ru})` : item.en,
        )
        working = working.map((c) =>
          c.id === item.id
            ? {
                ...c,
                en: res.en || c.en,
                ru: res.ru || c.ru,
                phonetic: res.phonetic || c.phonetic,
                register: res.register || c.register,
                nuance: res.nuance || c.nuance,
                trap: res.trap || c.trap,
                collocations: res.collocations?.length ? res.collocations : c.collocations,
                examples: res.examples?.length ? res.examples : c.examples,
              }
            : c,
        )
        onUpdateCards(working)
        successCount++
      } catch {
        break
      }
      setBatchProgress({ done: i + 1, total: targets.length })
    }

    setBatchProgress(null)
    onNotify('success', `ИИ разобрал карточек: ${successCount} из ${targets.length}`)
  }

  const parsedPreview = useMemo(
    () => parseBulkVocabInput(importText, importCategory),
    [importText, importCategory],
  )

  const handleCommitImport = () => {
    if (parsedPreview.length === 0) return
    const existingKeys = new Set(activeCards.map((c) => normalizePhraseKey(c.en)))
    const freshRows = parsedPreview.filter((r) => !existingKeys.has(normalizePhraseKey(r.en)))
    const skipped = parsedPreview.length - freshRows.length
    const newCards = createCardsFromRows(freshRows, CATEGORY_LABELS[importCategory])
    onUpdateCards([...newCards, ...cards])
    setImportText('')
    setShowImport(false)
    onNavigate({ tab: 'vocab', sub: 'list' })
    onNotify(
      'success',
      `Импортировано ${newCards.length}${skipped > 0 ? `, дублей пропущено: ${skipped}` : ''}`,
    )
  }

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const text = await file.text()
    setImportText(text)
    e.target.value = ''
  }

  return (
    <div className="flex h-full flex-col">
      {/* Sub-navigation */}
      <div className="shrink-0 space-y-2 border-b border-zinc-800/80 bg-zinc-950/90 px-3 py-2.5">
        <div className="flex items-center gap-1.5">
          <div className="grid flex-1 grid-cols-3 gap-1 rounded-xl bg-zinc-900 p-1">
            <button
              type="button"
              onClick={() => onNavigate({ tab: 'vocab', sub: 'review' })}
              className={`rounded-lg py-1.5 text-xs font-bold transition ${
                subTab === 'review' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
              }`}
            >
              FSRS ({queueInfo.queue.length})
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ tab: 'vocab', sub: 'list' })}
              className={`rounded-lg py-1.5 text-xs font-bold transition ${
                subTab === 'list' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400'
              }`}
            >
              База ({activeCards.length})
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ tab: 'vocab', sub: 'trash' })}
              className={`rounded-lg py-1.5 text-xs font-bold transition ${
                subTab === 'trash' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400'
              }`}
            >
              Корзина ({trashedCards.length})
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowImport(true)}
            title="Массовый импорт (260 слов от препода)"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-zinc-300 ring-1 ring-zinc-800 active:bg-zinc-800"
          >
            <Upload className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={openNewCard}
            title="Добавить фразу"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-zinc-950 active:bg-amber-400"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        {subTab !== 'trash' && (
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
            {(Object.keys(CATEGORY_LABELS) as Array<VocabCategory | 'all'>).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategoryFilter(cat)
                  setRevealed(false)
                  setShowHint(false)
                }}
                className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  categoryFilter === cat
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'bg-zinc-900 text-zinc-400 ring-1 ring-zinc-800'
                }`}
              >
                {CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Body */}
      <div
        className={`min-h-0 flex-1 px-3.5 py-3 ${
          subTab === 'review' ? 'flex flex-col overflow-hidden' : 'overflow-y-auto'
        }`}
      >
        {subTab === 'review' && (
          <div className="mx-auto flex min-h-0 w-full max-w-lg flex-1 flex-col gap-2.5">
            {/* Queue summary + 3 active recall modes */}
            <div className="flex shrink-0 items-center justify-between gap-2 text-[11px] text-zinc-400">
              <div className="flex items-center gap-1.5 font-mono tabular-nums">
                <span className="text-emerald-400">{queueInfo.dueReviewCount} повт.</span>
                <span className="text-zinc-700">·</span>
                <span className="text-amber-300">{queueInfo.dueNewCount} новых</span>
              </div>
              <div className="flex gap-0.5 rounded-lg bg-zinc-900 p-0.5 ring-1 ring-zinc-800">
                {(
                  [
                    { id: 'ru-en', label: 'RU→EN' },
                    { id: 'cloze', label: 'Пропуск' },
                    { id: 'en-ru', label: 'EN→RU' },
                  ] as const
                ).map((dir) => (
                  <button
                    key={dir.id}
                    type="button"
                    onClick={() => {
                      onUpdateSettings({ ...settings, reviewDirection: dir.id })
                      setRevealed(false)
                      setShowHint(false)
                    }}
                    className={`rounded-md px-2 py-1 text-[10px] font-bold ${
                      settings.reviewDirection === dir.id
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'text-zinc-500'
                    }`}
                  >
                    {dir.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Session progress strip */}
            {sessionStats.done > 0 && currentDue && (
              <div className="h-1 w-full shrink-0 overflow-hidden rounded-full bg-zinc-900">
                <div
                  className="h-full bg-emerald-400 transition-all"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        (sessionStats.done / (sessionStats.done + queueInfo.queue.length)) * 100,
                      ),
                    )}%`,
                  }}
                />
              </div>
            )}

            {currentDue ? (
              <>
                <div
                  key={currentDue.id}
                  className="animate-card-in flex min-h-0 flex-1 flex-col overflow-y-auto rounded-3xl border border-zinc-800 border-t-zinc-700/60 bg-gradient-to-b from-zinc-900 via-zinc-900/95 to-zinc-950 p-4 shadow-xl"
                >
                  {/* Top metadata row */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-zinc-800 px-2.5 py-0.5 text-[10px] font-bold text-amber-300">
                        {CATEGORY_LABELS[currentDue.category]}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          isCardNew(currentDue.fsrs)
                            ? 'bg-sky-500/15 text-sky-300'
                            : isCardMastered(currentDue.fsrs)
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {isCardNew(currentDue.fsrs)
                          ? 'Новая'
                          : isCardMastered(currentDue.fsrs)
                            ? 'Закрепление'
                            : 'Повтор'}
                      </span>
                      {currentDue.register && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            REGISTER_META[currentDue.register].cls
                          }`}
                        >
                          {REGISTER_META[currentDue.register].label}
                        </span>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => openEditCard(currentDue)}
                        className="rounded-lg p-1.5 text-zinc-400 active:bg-zinc-800"
                        title="Редактировать"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSoftDelete(currentDue.id)}
                        className="rounded-lg p-1.5 text-zinc-500 active:bg-zinc-800 active:text-rose-400"
                        title="Удалить"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Vertically balanced Front Prompt when unflipped */}
                  <div
                    className={`flex flex-1 flex-col ${
                      revealed ? 'justify-start pt-4' : 'justify-center py-6'
                    }`}
                  >
                    {settings.reviewDirection === 'cloze' && clozeData ? (
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                          Вставь фразу в контекст (Active Production)
                        </div>
                        <p className="mt-2.5 text-lg font-bold leading-relaxed text-zinc-100">
                          «{clozeData.maskedSentence}»
                        </p>
                        {currentDue.ru && (
                          <div className="mt-2.5 rounded-xl bg-zinc-950/70 px-3 py-2 text-xs text-zinc-400">
                            Смысл: <span className="font-semibold text-zinc-200">{currentDue.ru}</span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                          {isRuPrompt ? 'Скажи фразу по-английски' : 'Вспомни смысл и контекст'}
                        </div>
                        <div className="mt-2 text-2xl font-extrabold leading-snug text-zinc-50">
                          {isRuPrompt ? currentDue.ru : currentDue.en}
                        </div>

                        {!isRuPrompt && (
                          <div className="mt-3 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                unlockAudioPlayback()
                                void speakEnglish(currentDue.en, settings)
                              }}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-zinc-200"
                            >
                              <Volume2 className="h-4 w-4 text-amber-400" />
                              Озвучить
                            </button>
                            {currentDue.phonetic && (
                              <span className="font-mono text-xs text-zinc-500">
                                /{currentDue.phonetic}/
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Partial retrieval cue before full reveal */}
                    {!revealed && (isRuPrompt || settings.reviewDirection === 'cloze') && (
                      <div className="mt-5">
                        {showHint ? (
                          <div className="inline-flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 font-mono text-xs font-bold text-amber-200">
                            {clozeData
                              ? clozeData.firstLetterHint
                              : makeFirstLetterHint(currentDue.en)}
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setShowHint(true)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-950/80 px-3 py-1.5 text-[11px] font-semibold text-zinc-400 ring-1 ring-zinc-800 active:text-zinc-200"
                          >
                            <Eye className="h-3.5 w-3.5 text-amber-400" />
                            Подсказка (первые буквы)
                          </button>
                        )}
                      </div>
                    )}

                    {/* Revealed Deep Context */}
                    {revealed && (
                      <div className="mt-4 space-y-3 border-t border-zinc-800 pt-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="select-text text-xl font-extrabold text-amber-300">
                              {isRuPrompt || settings.reviewDirection === 'cloze'
                                ? currentDue.en
                                : currentDue.ru || 'Нет перевода'}
                            </div>
                            {currentDue.phonetic && (
                              <div className="mt-0.5 font-mono text-xs text-zinc-400">
                                /{currentDue.phonetic}/
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              unlockAudioPlayback()
                              void speakEnglish(currentDue.en, settings)
                            }}
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-300 active:bg-amber-500/25"
                          >
                            <Volume2 className="h-5 w-5" />
                          </button>
                        </div>

                        {currentDue.nuance ? (
                          <p className="rounded-xl bg-zinc-950/80 p-3 text-xs leading-relaxed text-zinc-200">
                            {currentDue.nuance}
                          </p>
                        ) : (
                          <button
                            type="button"
                            disabled={enrichingCardId === currentDue.id}
                            onClick={() => void handleQuickAiEnrich(currentDue)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-300"
                          >
                            {enrichingCardId === currentDue.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="h-3.5 w-3.5" />
                            )}
                            Разобрать с ИИ (ударение, ловушка, примеры)
                          </button>
                        )}

                        {currentDue.trap && (
                          <div className="flex items-start gap-2 rounded-xl border border-rose-500/25 bg-rose-500/8 px-3 py-2 text-[11px] leading-relaxed text-rose-200">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-400" />
                            <span>{currentDue.trap}</span>
                          </div>
                        )}

                        {currentDue.collocations && currentDue.collocations.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {currentDue.collocations.map((col, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => {
                                  unlockAudioPlayback()
                                  void speakEnglish(col, settings)
                                }}
                                className="rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] font-medium text-zinc-300 active:bg-zinc-800"
                              >
                                {col}
                              </button>
                            ))}
                          </div>
                        )}

                        {currentDue.examples.length > 0 && (
                          <div className="space-y-1.5">
                            {currentDue.examples.map((ex, i) => (
                              <button
                                key={i}
                                type="button"
                                onClick={() => {
                                  unlockAudioPlayback()
                                  void speakEnglish(ex, settings)
                                }}
                                className="block w-full rounded-xl border border-zinc-800/80 bg-zinc-950/60 px-3 py-2 text-left text-xs leading-relaxed text-zinc-200 active:bg-zinc-800"
                              >
                                «{ex}»
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {!revealed ? (
                  <button
                    type="button"
                    onClick={handleReveal}
                    className="h-13 w-full shrink-0 rounded-2xl bg-amber-500 text-sm font-bold text-zinc-950 shadow-lg shadow-amber-500/15 active:scale-[0.99] active:bg-amber-400"
                  >
                    Показать ответ
                  </button>
                ) : (
                  <div className="grid shrink-0 grid-cols-4 gap-1.5">
                    {(
                      [
                        {
                          key: 'again',
                          label: 'Забыл',
                          cls: 'bg-rose-500/15 text-rose-300 ring-rose-500/30',
                        },
                        {
                          key: 'hard',
                          label: 'Тяжело',
                          cls: 'bg-orange-500/15 text-orange-300 ring-orange-500/30',
                        },
                        {
                          key: 'good',
                          label: 'Норм',
                          cls: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30',
                        },
                        {
                          key: 'easy',
                          label: 'Легко',
                          cls: 'bg-sky-500/15 text-sky-300 ring-sky-500/30',
                        },
                      ] as const
                    ).map((btn) => (
                      <button
                        key={btn.key}
                        type="button"
                        onClick={() => handleRate(btn.key)}
                        className={`flex flex-col items-center justify-center rounded-2xl py-3 ring-1 active:scale-[0.97] ${btn.cls}`}
                      >
                        <span className="text-xs font-bold">{btn.label}</span>
                        <span className="mt-0.5 font-mono text-[10px] tabular-nums opacity-80">
                          {intervals?.[btn.key]}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center rounded-3xl border border-zinc-800 bg-zinc-900/60 p-6 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
                  <Check className="h-6 w-6" />
                </div>
                <div className="mt-3 text-base font-bold text-zinc-100">
                  Дневная норма FSRS закрыта
                </div>
                {sessionStats.done > 0 && (
                  <div className="mt-2.5 flex items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-950 px-4 py-2 font-mono text-xs">
                    <span className="text-amber-300">{sessionStats.done} карт.</span>
                    <span className="text-zinc-700">·</span>
                    <span className="text-emerald-400">
                      {Math.round((sessionStats.passed / sessionStats.done) * 100)}% точность
                    </span>
                    <span className="text-zinc-700">·</span>
                    <span className="text-zinc-400">
                      {Math.max(1, Math.round((Date.now() - sessionStats.startedAt) / 60000))} мин
                    </span>
                  </div>
                )}
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                  Иди в «Голос → A/B Эхо» или интервью и проговори эти фразы ртом — пассивные
                  карточки не сдадут за тебя экзамен.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {queueInfo.totalNewRemaining > 0 && (
                    <button
                      type="button"
                      onClick={() => setExtraNewBonus((n) => n + 5)}
                      className="rounded-xl bg-amber-500/20 px-3.5 py-2 text-xs font-bold text-amber-300"
                    >
                      +5 новых сегодня ({queueInfo.totalNewRemaining} в запасе)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowImport(true)}
                    className="rounded-xl bg-zinc-800 px-3.5 py-2 text-xs font-semibold text-zinc-200"
                  >
                    Импорт 260 слов
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {subTab === 'list' && (
          <div className="space-y-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Поиск по английскому, переводу или нюансу..."
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 py-2.5 pr-3 pl-9 text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
              />
            </div>

            {missingAiCards.length > 0 && (
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3">
                <div className="min-w-0">
                  <div className="text-xs font-bold text-amber-200">
                    Без разбора ИИ: {missingAiCards.length} карт.
                  </div>
                  <div className="text-[11px] text-amber-200/70">
                    {batchProgress
                      ? `Обрабатываю ${batchProgress.done} / ${batchProgress.total}...`
                      : 'Заполнить перевод, ударение, ловушки и примеры пачкой'}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setOnlyMissingAi((v) => !v)}
                    className={`rounded-xl px-2.5 py-1.5 text-[11px] font-semibold ${
                      onlyMissingAi ? 'bg-zinc-100 text-zinc-950' : 'bg-zinc-900 text-zinc-300'
                    }`}
                  >
                    Фильтр
                  </button>
                  {batchProgress ? (
                    <button
                      type="button"
                      onClick={() => {
                        batchCancelRef.current = true
                      }}
                      className="rounded-xl bg-rose-500/20 px-2.5 py-1.5 text-[11px] font-bold text-rose-300"
                    >
                      Стоп
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleBatchEnrich10()}
                      className="flex items-center gap-1 rounded-xl bg-amber-500 px-2.5 py-1.5 text-[11px] font-bold text-zinc-950"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      ИИ ×10
                    </button>
                  )}
                </div>
              </div>
            )}

            {filteredList.length === 0 ? (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6 text-center text-xs text-zinc-400">
                Ничего не найдено.
              </div>
            ) : (
              <div className="space-y-2">
                {filteredList.map((card) => (
                  <div
                    key={card.id}
                    className="rounded-2xl border border-zinc-800 bg-zinc-900 p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1" onClick={() => openEditCard(card)}>
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-bold text-zinc-100">{card.en}</span>
                          {isCardMastered(card.fsrs) && (
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                          )}
                        </div>
                        <div className="mt-0.5 text-xs text-amber-300/90">
                          {card.ru || 'Без перевода — нажми звёздочку ИИ'}
                        </div>
                        {card.phonetic && (
                          <div className="mt-0.5 font-mono text-[10px] text-zinc-500">
                            /{card.phonetic}/
                          </div>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            unlockAudioPlayback()
                            void speakEnglish(card.en, settings)
                          }}
                          className="rounded-lg p-2 text-zinc-400 active:bg-zinc-800"
                        >
                          <Volume2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={enrichingCardId === card.id}
                          onClick={() => void handleQuickAiEnrich(card)}
                          title="Разобрать с ИИ"
                          className="rounded-lg p-2 text-amber-400 active:bg-zinc-800"
                        >
                          {enrichingCardId === card.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Sparkles className="h-4 w-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditCard(card)}
                          className="rounded-lg p-2 text-zinc-400 active:bg-zinc-800"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSoftDelete(card.id)}
                          className="rounded-lg p-2 text-zinc-500 active:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    {card.trap && (
                      <div className="mt-1.5 text-[11px] text-rose-300/80">⚠ {card.trap}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {subTab === 'trash' && (
          <div className="space-y-2">
            {trashedCards.length === 0 ? (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-6 text-center text-xs text-zinc-400">
                Корзина пуста.
              </div>
            ) : (
              trashedCards.map((card) => (
                <div
                  key={card.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-3"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-zinc-200">{card.en}</div>
                    <div className="truncate text-xs text-zinc-500">{card.ru}</div>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleRestore(card.id)}
                      className="flex items-center gap-1 rounded-xl bg-emerald-500/15 px-2.5 py-1.5 text-xs font-semibold text-emerald-300"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Вернуть
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePurge(card.id)}
                      className="rounded-xl bg-rose-500/15 px-2.5 py-1.5 text-xs font-semibold text-rose-300"
                    >
                      Стереть
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Add / Edit Bottom Sheet */}
      {editorCard && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-2 sm:items-center"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditorCard(null)
          }}
        >
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-3xl border border-zinc-800 bg-zinc-950 p-4">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-zinc-800 sm:hidden" />
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">
                {editorCard.id ? 'Редактировать карточку' : 'Новая фраза'}
              </h3>
              <button
                type="button"
                onClick={() => setEditorCard(null)}
                className="rounded-xl p-1.5 text-zinc-400"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 space-y-3">
              <div>
                <label className="text-xs text-zinc-400">Английская фраза / термин</label>
                <input
                  value={editorCard.en}
                  onChange={(e) => setEditorCard({ ...editorCard, en: e.target.value })}
                  placeholder="например: gain staging или jump to conclusions"
                  className="mt-1 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-zinc-100 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <button
                type="button"
                disabled={aiFilling}
                onClick={() => void handleAiFillInModal()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500/15 py-2.5 text-xs font-bold text-amber-300 ring-1 ring-amber-500/30"
              >
                {aiFilling ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                Заполнить всё с ИИ (ударение, ловушка, примеры)
              </button>

              {aiError && <div className="text-xs text-rose-300">{aiError}</div>}

              <div>
                <label className="text-xs text-zinc-400">Перевод</label>
                <input
                  value={editorCard.ru}
                  onChange={(e) => setEditorCard({ ...editorCard, ru: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-zinc-100 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-xs text-zinc-400">Произношение (ударение)</label>
                  <input
                    value={editorCard.phonetic}
                    onChange={(e) => setEditorCard({ ...editorCard, phonetic: e.target.value })}
                    placeholder="prok-SIM-ih-tee"
                    className="mt-1 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-100 focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-400">Регистр</label>
                  <select
                    value={editorCard.register}
                    onChange={(e) =>
                      setEditorCard({ ...editorCard, register: e.target.value as PhraseRegister })
                    }
                    className="mt-1 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-zinc-100"
                  >
                    <option value="studio">Студия / Pro</option>
                    <option value="formal">Формальный / IELTS</option>
                    <option value="casual">Разговорный</option>
                    <option value="slang">Сленг</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-xs text-zinc-400">Нюанс / когда уместно</label>
                <textarea
                  rows={2}
                  value={editorCard.nuance}
                  onChange={(e) => setEditorCard({ ...editorCard, nuance: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-100 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs text-zinc-400">Ловушка (частая ошибка русскоязычных)</label>
                <input
                  value={editorCard.trap}
                  onChange={(e) => setEditorCard({ ...editorCard, trap: e.target.value })}
                  placeholder="например: НЕ говори depend from — только depend ON"
                  className="mt-1 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-100 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs text-zinc-400">Коллокации (через запятую)</label>
                <input
                  value={editorCard.collocationsText}
                  onChange={(e) =>
                    setEditorCard({ ...editorCard, collocationsText: e.target.value })
                  }
                  placeholder="dial in the attack, carve out space"
                  className="mt-1 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-100 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs text-zinc-400">Примеры (по одному на строку)</label>
                <textarea
                  rows={3}
                  value={editorCard.examplesText}
                  onChange={(e) => setEditorCard({ ...editorCard, examplesText: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-100 focus:border-amber-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs text-zinc-400">Категория</label>
                <select
                  value={editorCard.category}
                  onChange={(e) =>
                    setEditorCard({ ...editorCard, category: e.target.value as VocabCategory })
                  }
                  className="mt-1 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-zinc-100"
                >
                  <option value="sound">Звук / Saint Louis</option>
                  <option value="ielts">IELTS</option>
                  <option value="mentalist">Сериалы / Сленг</option>
                  <option value="teacher">От преподавателя</option>
                  <option value="general">Общие</option>
                </select>
              </div>

              <button
                type="button"
                onClick={handleSaveEditor}
                disabled={!editorCard.en.trim()}
                className="w-full rounded-2xl bg-amber-500 py-3 text-sm font-bold text-zinc-950 disabled:opacity-40"
              >
                Сохранить карточку
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Import Bottom Sheet */}
      {showImport && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-2 sm:items-center"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowImport(false)
          }}
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-zinc-800 bg-zinc-950 p-4">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-zinc-800 sm:hidden" />
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Массовый импорт слов</h3>
              <button
                type="button"
                onClick={() => setShowImport(false)}
                className="rounded-xl p-1.5 text-zinc-400"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              Вставь 260 слов от препода, экспорт Quizlet, CSV или JSON. Новые слова будут выдаваться
              порциями по {settings.dailyNewLimit}/день, без завала.
            </p>

            <div className="mt-3 flex items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 ring-1 ring-zinc-800">
                <Upload className="h-4 w-4 text-amber-400" />
                Файл (.txt/.csv/.json)
                <input
                  type="file"
                  accept=".txt,.csv,.tsv,.json"
                  onChange={(e) => void handleImportFile(e)}
                  className="hidden"
                />
              </label>
              <select
                value={importCategory}
                onChange={(e) => setImportCategory(e.target.value as VocabCategory)}
                className="flex-1 rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-zinc-100"
              >
                <option value="teacher">От препода</option>
                <option value="sound">Звук / Рим</option>
                <option value="ielts">IELTS</option>
                <option value="mentalist">Сериалы / Сленг</option>
                <option value="general">Общие</option>
              </select>
            </div>

            <textarea
              rows={8}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder={`cut corners - халтурить, срезать углы\nphase cancellation - противофаза\n...`}
              className="mt-3 w-full rounded-xl border border-zinc-800 bg-zinc-900 p-3 text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none"
            />

            <div className="mt-3 flex items-center justify-between text-xs text-zinc-400">
              <span>Распознано уникальных строк:</span>
              <span className="font-mono font-bold text-amber-300">{parsedPreview.length}</span>
            </div>

            <button
              type="button"
              disabled={parsedPreview.length === 0}
              onClick={handleCommitImport}
              className="mt-3 w-full rounded-2xl bg-amber-500 py-3 text-sm font-bold text-zinc-950 disabled:opacity-40"
            >
              Импортировать {parsedPreview.length > 0 ? `(${parsedPreview.length})` : ''}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
