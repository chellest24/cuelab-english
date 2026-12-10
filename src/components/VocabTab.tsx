import { useMemo, useState } from 'react'
import {
  Check,
  Edit3,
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
import { speakEnglish } from '../lib/audio'
import {
  createInitialFsrsState,
  isCardDue,
  previewIntervals,
  reviewCard,
  type ReviewRatingKey,
} from '../lib/fsrs'
import { enrichVocabWithAi } from '../lib/openai'
import { createCardsFromRows, parseBulkVocabInput } from '../lib/parsers'
import type { AppSettings, VocabCard, VocabCategory } from '../types'

interface VocabTabProps {
  cards: VocabCard[]
  settings: AppSettings
  onUpdateCards: (next: VocabCard[]) => void
  onUpdateSettings: (next: AppSettings) => void
  onReviewCompleted: () => void
  onOpenSettings: () => void
}

const CATEGORY_LABELS: Record<VocabCategory | 'all', string> = {
  all: 'Все',
  sound: 'Звук / Рим',
  ielts: 'IELTS',
  mentalist: 'Сериалы / Сленг',
  teacher: 'От препода',
  general: 'Общие',
}

export function VocabTab({
  cards,
  settings,
  onUpdateCards,
  onUpdateSettings,
  onReviewCompleted,
  onOpenSettings,
}: VocabTabProps) {
  const [subTab, setSubTab] = useState<'review' | 'list' | 'trash'>('review')
  const [categoryFilter, setCategoryFilter] = useState<VocabCategory | 'all'>('all')
  const [search, setSearch] = useState('')
  const [revealed, setRevealed] = useState(false)

  // Add / Edit modal state
  const [editorCard, setEditorCard] = useState<{
    id?: string
    en: string
    ru: string
    nuance: string
    examplesText: string
    category: VocabCategory
  } | null>(null)
  const [aiFilling, setAiFilling] = useState(false)
  const [aiError, setAiError] = useState<string | null>(null)
  const [enrichingCardId, setEnrichingCardId] = useState<string | null>(null)

  // Bulk import modal
  const [showImport, setShowImport] = useState(false)
  const [importText, setImportText] = useState('')
  const [importCategory, setImportCategory] = useState<VocabCategory>('teacher')

  const activeCards = useMemo(() => cards.filter((c) => !c.deletedAt), [cards])
  const trashedCards = useMemo(() => cards.filter((c) => !!c.deletedAt), [cards])

  const dueCards = useMemo(() => {
    const now = new Date()
    return activeCards
      .filter((c) => (categoryFilter === 'all' ? true : c.category === categoryFilter))
      .filter((c) => isCardDue(c.fsrs, now))
      .sort((a, b) => new Date(a.fsrs.due).getTime() - new Date(b.fsrs.due).getTime())
  }, [activeCards, categoryFilter])

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase()
    return activeCards
      .filter((c) => (categoryFilter === 'all' ? true : c.category === categoryFilter))
      .filter((c) =>
        q
          ? c.en.toLowerCase().includes(q) ||
            c.ru.toLowerCase().includes(q) ||
            c.nuance.toLowerCase().includes(q)
          : true,
      )
      .sort((a, b) => b.createdAt - a.createdAt)
  }, [activeCards, categoryFilter, search])

  const currentDue = dueCards[0]

  const isRuPrompt = useMemo(() => {
    if (!currentDue) return true
    if (settings.reviewDirection === 'ru-en') return !!currentDue.ru.trim()
    if (settings.reviewDirection === 'en-ru') return false
    // mixed deterministic per card reps
    return (currentDue.fsrs.reps + currentDue.en.length) % 2 === 0 && !!currentDue.ru.trim()
  }, [currentDue, settings.reviewDirection])

  const intervals = useMemo(() => {
    if (!currentDue) return null
    return previewIntervals(currentDue.fsrs)
  }, [currentDue])

  const handleRate = (rating: ReviewRatingKey) => {
    if (!currentDue) return
    const nextFsrs = reviewCard(currentDue.fsrs, rating)
    const updated = cards.map((c) => (c.id === currentDue.id ? { ...c, fsrs: nextFsrs } : c))
    onUpdateCards(updated)
    setRevealed(false)
    onReviewCompleted()
  }

  const handleSoftDelete = (id: string) => {
    onUpdateCards(cards.map((c) => (c.id === id ? { ...c, deletedAt: Date.now() } : c)))
    if (currentDue?.id === id) setRevealed(false)
  }

  const handleRestore = (id: string) => {
    onUpdateCards(cards.map((c) => (c.id === id ? { ...c, deletedAt: undefined } : c)))
  }

  const handlePurge = (id: string) => {
    onUpdateCards(cards.filter((c) => c.id !== id))
  }

  const openNewCard = () => {
    setAiError(null)
    setEditorCard({
      en: '',
      ru: '',
      nuance: '',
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
      nuance: card.nuance,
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
        nuance: res.nuance || editorCard.nuance,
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

    if (editorCard.id) {
      onUpdateCards(
        cards.map((c) =>
          c.id === editorCard.id
            ? {
                ...c,
                en: editorCard.en.trim(),
                ru: editorCard.ru.trim(),
                nuance: editorCard.nuance.trim(),
                examples,
                category: editorCard.category,
              }
            : c,
        ),
      )
    } else {
      const newCard: VocabCard = {
        id: `card-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        en: editorCard.en.trim(),
        ru: editorCard.ru.trim(),
        nuance: editorCard.nuance.trim(),
        examples,
        category: editorCard.category,
        source: 'Добавлено вручную',
        createdAt: Date.now(),
        fsrs: createInitialFsrsState(),
      }
      onUpdateCards([newCard, ...cards])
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
                nuance: res.nuance || c.nuance,
                examples: res.examples?.length ? res.examples : c.examples,
              }
            : c,
        ),
      )
    } catch {
      // handled silently or via settings
    } finally {
      setEnrichingCardId(null)
    }
  }

  const parsedPreview = useMemo(
    () => parseBulkVocabInput(importText, importCategory),
    [importText, importCategory],
  )

  const handleCommitImport = () => {
    if (parsedPreview.length === 0) return
    const existingLower = new Set(activeCards.map((c) => c.en.toLowerCase()))
    const freshRows = parsedPreview.filter((r) => !existingLower.has(r.en.toLowerCase()))
    const newCards = createCardsFromRows(freshRows, CATEGORY_LABELS[importCategory])
    onUpdateCards([...newCards, ...cards])
    setImportText('')
    setShowImport(false)
    setSubTab('list')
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
      {/* Sub-navigation + actions */}
      <div className="shrink-0 space-y-2 border-b border-zinc-800/80 bg-zinc-950/90 px-3 py-2.5">
        <div className="flex items-center gap-1.5">
          <div className="grid flex-1 grid-cols-3 gap-1 rounded-xl bg-zinc-900 p-1">
            <button
              type="button"
              onClick={() => setSubTab('review')}
              className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                subTab === 'review' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
              }`}
            >
              FSRS ({dueCards.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('list')}
              className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                subTab === 'list' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400'
              }`}
            >
              Все ({activeCards.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('trash')}
              className={`rounded-lg py-1.5 text-xs font-semibold transition ${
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
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-zinc-300 ring-1 ring-zinc-800"
          >
            <Upload className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={openNewCard}
            title="Добавить слово"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-zinc-950"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>

        {/* Category pills */}
        {subTab !== 'trash' && (
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
            {(Object.keys(CATEGORY_LABELS) as Array<VocabCategory | 'all'>).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setCategoryFilter(cat)
                  setRevealed(false)
                }}
                className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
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

      {/* Main content */}
      <div className="flex-1 overflow-y-auto px-3 py-3">
        {subTab === 'review' && (
          <div className="mx-auto flex h-full max-w-lg flex-col justify-between gap-3">
            {/* Direction toggle */}
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span>Режим вызова (Active Recall):</span>
              <div className="flex gap-1 rounded-lg bg-zinc-900 p-0.5 ring-1 ring-zinc-800">
                {(['ru-en', 'en-ru', 'mixed'] as const).map((dir) => (
                  <button
                    key={dir}
                    type="button"
                    onClick={() => {
                      onUpdateSettings({ ...settings, reviewDirection: dir })
                      setRevealed(false)
                    }}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                      settings.reviewDirection === dir
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'text-zinc-500'
                    }`}
                  >
                    {dir === 'ru-en' ? 'RU → EN' : dir === 'en-ru' ? 'EN → RU' : 'Микс'}
                  </button>
                ))}
              </div>
            </div>

            {currentDue ? (
              <>
                <div className="flex flex-1 flex-col justify-between rounded-3xl border border-zinc-800 bg-zinc-900 p-5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="rounded-full bg-zinc-800 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
                        {CATEGORY_LABELS[currentDue.category]}
                      </span>
                      <div className="flex items-center gap-1">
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

                    <div className="mt-6">
                      <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                        {isRuPrompt ? 'Вспомни фразу по-английски' : 'Вспомни значение и контекст'}
                      </div>
                      <div className="mt-2 text-2xl font-bold leading-snug text-zinc-100">
                        {isRuPrompt ? currentDue.ru : currentDue.en}
                      </div>

                      {!isRuPrompt && (
                        <button
                          type="button"
                          onClick={() => void speakEnglish(currentDue.en, settings)}
                          className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200"
                        >
                          <Volume2 className="h-4 w-4 text-amber-400" />
                          Озвучить
                        </button>
                      )}
                    </div>

                    {revealed && (
                      <div className="mt-5 space-y-3 border-t border-zinc-800 pt-4">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-xl font-bold text-amber-300">
                              {isRuPrompt ? currentDue.en : currentDue.ru || 'Нет перевода'}
                            </div>
                            {currentDue.source && (
                              <div className="mt-0.5 text-[11px] text-zinc-500">
                                Источник: {currentDue.source}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => void speakEnglish(currentDue.en, settings)}
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-300"
                          >
                            <Volume2 className="h-5 w-5" />
                          </button>
                        </div>

                        {currentDue.nuance ? (
                          <p className="rounded-xl bg-zinc-950/80 p-3 text-xs leading-relaxed text-zinc-300">
                            {currentDue.nuance}
                          </p>
                        ) : (
                          <button
                            type="button"
                            disabled={enrichingCardId === currentDue.id}
                            onClick={() => void handleQuickAiEnrich(currentDue)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-300"
                          >
                            {enrichingCardId === currentDue.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Sparkles className="h-3.5 w-3.5" />
                            )}
                            Разобрать с ИИ (добавить нюанс и примеры)
                          </button>
                        )}

                        {currentDue.examples.length > 0 && (
                          <div className="space-y-1.5">
                            {currentDue.examples.map((ex, i) => (
                              <button
                                key={i}
                                type="button"
                                onClick={() => void speakEnglish(ex, settings)}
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

                {/* Reveal or FSRS 4-button rating */}
                {!revealed ? (
                  <button
                    type="button"
                    onClick={() => {
                      setRevealed(true)
                      if (settings.autoSpeak) {
                        void speakEnglish(currentDue.en, settings)
                      }
                    }}
                    className="h-13 w-full rounded-2xl bg-amber-500 text-sm font-bold text-zinc-950 active:bg-amber-400"
                  >
                    Показать ответ
                  </button>
                ) : (
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        { key: 'again', label: 'Забыл', cls: 'bg-rose-500/15 text-rose-300 ring-rose-500/30' },
                        { key: 'hard', label: 'Тяжело', cls: 'bg-orange-500/15 text-orange-300 ring-orange-500/30' },
                        { key: 'good', label: 'Норм', cls: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/30' },
                        { key: 'easy', label: 'Легко', cls: 'bg-sky-500/15 text-sky-300 ring-sky-500/30' },
                      ] as const
                    ).map((btn) => (
                      <button
                        key={btn.key}
                        type="button"
                        onClick={() => handleRate(btn.key)}
                        className={`flex flex-col items-center justify-center rounded-2xl py-3 ring-1 active:opacity-80 ${btn.cls}`}
                      >
                        <span className="text-xs font-bold">{btn.label}</span>
                        <span className="mt-0.5 text-[10px] opacity-80">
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
                  На сегодня все повторения закрыты
                </div>
                <p className="mt-1 text-xs text-zinc-400">
                  Не дрочи карточки сверх нормы. Иди во вкладку «Голос» или «IELTS» и проговори
                  эти фразы вслух — память закрепляется именно через Output.
                </p>
                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setShowImport(true)}
                    className="rounded-xl bg-zinc-800 px-3.5 py-2 text-xs font-semibold text-zinc-200"
                  >
                    Импорт 260 слов
                  </button>
                  <button
                    type="button"
                    onClick={openNewCard}
                    className="rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-zinc-950"
                  >
                    + Новая фраза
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
                placeholder="Поиск по английскому или переводу..."
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 py-2.5 pr-3 pl-9 text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
              />
            </div>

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
                        <div className="text-sm font-bold text-zinc-100">{card.en}</div>
                        <div className="mt-0.5 text-xs text-amber-300/90">
                          {card.ru || 'Без перевода — нажми «ИИ»'}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void speakEnglish(card.en, settings)}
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
                    {card.nuance && (
                      <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400">
                        {card.nuance}
                      </p>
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

      {/* Add / Edit modal */}
      {editorCard && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-2 sm:items-center">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-zinc-800 bg-zinc-950 p-4">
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
                Заполнить перевод, нюанс и примеры с ИИ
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

      {/* Bulk Import Modal (for 260 teacher words!) */}
      {showImport && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-2 sm:items-center">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-zinc-800 bg-zinc-950 p-4">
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
              Вставь список от препода, экспорт Quizlet/CSV/JSON или просто фразы построчно (форматы:{' '}
              <code className="text-zinc-200">phrase - перевод</code>, табуляция, CSV, JSON).
            </p>

            <div className="mt-3 flex items-center gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 ring-1 ring-zinc-800">
                <Upload className="h-4 w-4 text-amber-400" />
                Выбрать файл (.txt / .csv / .json)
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
              <span className="font-bold text-amber-300">{parsedPreview.length}</span>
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
