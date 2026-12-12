import { useMemo, useState } from 'react'
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  ExternalLink,
  FileText,
  Film,
  Link2,
  List,
  Loader2,
  MessageSquare,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react'
import { WATCHLIST_ITEMS, type WatchlistItem } from '../data/immersionLibrary'
import { speakEnglish, unlockAudioPlayback } from '../lib/audio'
import {
  extractPhrasesFromContent,
  generatePrepPackByTitle,
  resolveVideoUrl,
} from '../lib/openai'
import { cleanSubtitleOrText } from '../lib/parsers'
import type {
  AppRoute,
  AppSettings,
  ContentPack,
  ExtractedPhrase,
  VocabCategory,
} from '../types'

interface ContentTabProps {
  routeParam?: string
  packs: ContentPack[]
  settings: AppSettings
  onUpdatePacks: (next: ContentPack[]) => void
  onNavigate: (route: AppRoute) => void
  onStartVoiceTopic: (prompt: string) => void
  onSavePhrase: (phrase: {
    en: string
    ru: string
    nuance: string
    examples: string[]
    category: VocabCategory
    source: string
  }) => boolean
  onContentDrillCompleted: () => void
  onOpenSettings: () => void
  onNotify: (kind: 'success' | 'error' | 'info', text: string) => void
  onBack: () => void
}

const SOURCE_LABELS: Record<ContentPack['sourceType'], string> = {
  youtube: 'YouTube / Видео',
  srt: 'Сериал',
  reddit: 'Reddit',
  text: 'Текст',
}

const WATCH_FILTERS: Array<{ id: WatchlistItem['kind'] | 'all'; label: string }> = [
  { id: 'all', label: 'Все (18)' },
  { id: 'series', label: 'Сериалы' },
  { id: 'youtube-audio', label: 'YT: Звук' },
  { id: 'youtube-cars', label: 'YT: Тачки' },
  { id: 'podcast', label: 'Подкасты' },
]

function looksLikeUrl(input: string): boolean {
  return /^https?:\/\/|youtu\.be\/|youtube\.com\//i.test(input.trim())
}

export function ContentTab({
  routeParam,
  packs,
  settings,
  onUpdatePacks,
  onNavigate,
  onStartVoiceTopic,
  onSavePhrase,
  onContentDrillCompleted,
  onOpenSettings,
  onNotify,
  onBack,
}: ContentTabProps) {
  const [subTab, setSubTab] = useState<'analyze' | 'watch'>(
    routeParam === 'watch' ? 'watch' : 'analyze',
  )
  const [urlOrTitle, setUrlOrTitle] = useState('')
  const [resolvedTitle, setResolvedTitle] = useState<string | null>(null)
  const [urlNotice, setUrlNotice] = useState<string | null>(null)
  const [showPasteBox, setShowPasteBox] = useState(false)
  const [rawText, setRawText] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [packViewMode, setPackViewMode] = useState<'drill' | 'list'>('drill')
  const [drillIdx, setDrillIdx] = useState(0)
  const [showAnswer, setShowAnswer] = useState(false)
  const [savedSet, setSavedSet] = useState<Record<string, boolean>>({})
  const [watchFilter, setWatchFilter] = useState<WatchlistItem['kind'] | 'all'>('all')

  const activePack = useMemo(() => {
    if (!routeParam || routeParam === 'watch') return null
    return packs.find((p) => p.id === routeParam) ?? null
  }, [routeParam, packs])

  const openPack = (pack: ContentPack, mode: 'drill' | 'list' = 'drill') => {
    setPackViewMode(mode)
    setDrillIdx(0)
    setShowAnswer(false)
    onNavigate({ tab: 'learn', sub: 'video', param: pack.id })
  }

  const buildPackByTitle = async (packTitle: string) => {
    if (!settings.apiKey.trim()) {
      setError('Сначала вставь OpenAI API-ключ в Настройках.')
      onOpenSettings()
      return
    }
    setError(null)
    setBusy('Собираю живые фразы по теме видео / серии...')
    try {
      const phrases = await generatePrepPackByTitle(settings.apiKey, settings.model, packTitle)
      if (phrases.length === 0) throw new Error('ИИ не вернул фразы — попробуй уточнить название.')
      const newPack: ContentPack = {
        id: `pack-${Date.now()}`,
        title: packTitle,
        sourceType: looksLikeUrl(urlOrTitle) ? 'youtube' : 'srt',
        createdAt: Date.now(),
        phrases,
      }
      onUpdatePacks([newPack, ...packs])
      setUrlOrTitle('')
      setResolvedTitle(null)
      setUrlNotice(null)
      onNotify('success', `Готово: ${phrases.length} фраз перед просмотром`)
      openPack(newPack, 'drill')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка разбора.')
    } finally {
      setBusy(null)
    }
  }

  const handleAnalyzeUrlOrTitle = async () => {
    const query = urlOrTitle.trim()
    if (!query) return
    if (!settings.apiKey.trim()) {
      setError('Сначала вставь OpenAI API-ключ в Настройках.')
      onOpenSettings()
      return
    }

    setError(null)
    setUrlNotice(null)
    setResolvedTitle(null)

    // Plain title / episode (e.g. "The Mentalist S01E02" or "Throttle House Porsche GT3")
    if (!looksLikeUrl(query)) {
      await buildPackByTitle(query)
      return
    }

    // URL flow: resolve real title via noembed + optional exact transcript via Supadata
    setBusy('Читаю ссылку и ищу субтитры...')
    try {
      const normalizedUrl = query.startsWith('http') ? query : `https://${query}`
      const resolved = await resolveVideoUrl(normalizedUrl, settings.supadataKey)
      setResolvedTitle(resolved.title)

      if (resolved.transcript) {
        setBusy('Выжимаю живые фразы из субтитров видео...')
        const cleaned = cleanSubtitleOrText(resolved.transcript)
        const phrases = await extractPhrasesFromContent(
          settings.apiKey,
          settings.model,
          resolved.title,
          'youtube',
          cleaned,
        )
        if (phrases.length === 0) {
          throw new Error('В субтитрах не нашлось B1→B2 выражений.')
        }
        const newPack: ContentPack = {
          id: `pack-${Date.now()}`,
          title: resolved.title,
          sourceType: 'youtube',
          createdAt: Date.now(),
          phrases,
        }
        onUpdatePacks([newPack, ...packs])
        setUrlOrTitle('')
        setResolvedTitle(null)
        onNotify('success', `Выжато ${phrases.length} реальных фраз из видео!`)
        openPack(newPack, 'drill')
        return
      }

      // Honest fallback when YouTube blocks browser CORS and no Supadata transcript came back
      setUrlNotice(
        resolved.notice ??
          'YouTube не отдаёт субтитры напрямую в браузер. Выбери разбор по теме видео или вставь текст расшифровки.',
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось разобрать ссылку.')
    } finally {
      setBusy(null)
    }
  }

  const handleExtractFromText = async () => {
    if (!settings.apiKey.trim()) {
      setError('Сначала вставь OpenAI API-ключ в Настройках.')
      onOpenSettings()
      return
    }
    const cleaned = cleanSubtitleOrText(rawText)
    if (cleaned.length < 40) {
      setError('Слишком мало текста — вставь хотя бы пару абзацев из расшифровки или Reddit.')
      return
    }
    setError(null)
    setBusy('Выжимаю точные фразы из текста...')
    try {
      const packTitle =
        resolvedTitle ||
        (urlOrTitle.trim() && !looksLikeUrl(urlOrTitle) ? urlOrTitle.trim() : '') ||
        `Разбор текста (${new Date().toLocaleDateString('ru-RU')})`
      const phrases = await extractPhrasesFromContent(
        settings.apiKey,
        settings.model,
        packTitle,
        'text',
        cleaned,
      )
      if (phrases.length === 0) throw new Error('ИИ не нашёл полезных B1→B2 фраз.')
      const newPack: ContentPack = {
        id: `pack-${Date.now()}`,
        title: packTitle,
        sourceType: 'youtube',
        createdAt: Date.now(),
        phrases,
      }
      onUpdatePacks([newPack, ...packs])
      setRawText('')
      setUrlOrTitle('')
      setResolvedTitle(null)
      setUrlNotice(null)
      setShowPasteBox(false)
      onNotify('success', `Выжато ${phrases.length} точных фраз!`)
      openPack(newPack, 'drill')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка разбора текста.')
    } finally {
      setBusy(null)
    }
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const text = await file.text()
    setRawText(text)
    if (!resolvedTitle && !urlOrTitle.trim()) {
      setResolvedTitle(file.name.replace(/\.(srt|vtt|txt)$/i, ''))
    }
    setShowPasteBox(true)
    e.target.value = ''
    onNotify('info', `Файл загружен: ${file.name}`)
  }

  const saveOneToWords = (phrase: ExtractedPhrase, packTitle: string, silent = false) => {
    const added = onSavePhrase({
      en: phrase.en,
      ru: phrase.ru,
      nuance: phrase.nuance,
      examples: phrase.quote ? [phrase.quote] : [],
      category: 'mentalist',
      source: packTitle,
    })
    setSavedSet((prev) => ({ ...prev, [phrase.en.toLowerCase()]: true }))
    if (!silent) {
      onNotify(added ? 'success' : 'info', added ? 'Добавлено в Мои слова' : 'Уже есть в словах')
    }
    return added
  }

  const saveAllPack = (pack: ContentPack) => {
    let addedCount = 0
    pack.phrases.forEach((p) => {
      if (saveOneToWords(p, pack.title, true)) addedCount++
    })
    onNotify('success', `Добавлено новых в игру слов: ${addedCount}`)
  }

  const deletePack = (id: string) => {
    onUpdatePacks(packs.filter((p) => p.id !== id))
    if (activePack?.id === id) {
      onNavigate({ tab: 'learn', sub: 'video' })
    }
    onNotify('info', 'Разбор удалён')
  }

  const filteredWatchlist = useMemo(
    () =>
      WATCHLIST_ITEMS.filter((w) => (watchFilter === 'all' ? true : w.kind === watchFilter)),
    [watchFilter],
  )

  // Active pack view (#/learn/video/:packId)
  if (activePack) {
    const safeIdx = Math.min(drillIdx, Math.max(0, activePack.phrases.length - 1))
    const phrase = activePack.phrases[safeIdx]
    const total = activePack.phrases.length
    const isSaved = phrase ? savedSet[phrase.en.toLowerCase()] : false

    return (
      <div className="flex h-full flex-col px-3.5 py-3">
        <div className="flex shrink-0 items-center justify-between gap-2 pb-2.5">
          <button
            type="button"
            onClick={() => onNavigate({ tab: 'learn', sub: 'video' })}
            className="flex items-center gap-1 rounded-xl bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 ring-1 ring-zinc-800 active:bg-zinc-800"
          >
            <ArrowLeft className="h-4 w-4" />
            К видео
          </button>
          <div className="min-w-0 flex-1 text-center">
            <div className="truncate text-xs font-bold text-zinc-100">{activePack.title}</div>
            <div className="font-mono text-[10px] text-amber-400">
              {packViewMode === 'drill' ? `Фраза ${safeIdx + 1} / ${total}` : `Список (${total})`}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPackViewMode((m) => (m === 'drill' ? 'list' : 'drill'))}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-zinc-200 ring-1 ring-zinc-800"
            title="Переключить вид"
          >
            {packViewMode === 'drill' ? <List className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
        </div>

        {packViewMode === 'drill' ? (
          <>
            <div className="h-1.5 w-full shrink-0 overflow-hidden rounded-full bg-zinc-900">
              <div
                className="h-full bg-amber-500 transition-all"
                style={{ width: `${((safeIdx + 1) / total) * 100}%` }}
              />
            </div>

            {phrase && (
              <div className="mt-3 flex min-h-0 flex-1 flex-col gap-3">
                <div
                  key={`${activePack.id}-${safeIdx}`}
                  className="animate-card-in flex min-h-0 flex-1 flex-col justify-between overflow-y-auto rounded-3xl border border-zinc-800 bg-gradient-to-b from-zinc-900 to-zinc-950 p-5"
                >
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                      {phrase.level}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        unlockAudioPlayback()
                        void speakEnglish(phrase.en, settings)
                      }}
                      className="flex items-center gap-1 rounded-xl bg-zinc-800 px-3 py-1.5 text-xs font-semibold text-zinc-200"
                    >
                      <Volume2 className="h-4 w-4 text-amber-400" />
                      Слушать
                    </button>
                  </div>

                  <div className="my-auto py-4">
                    <div className="select-text text-2xl font-extrabold text-zinc-50">
                      {phrase.en}
                    </div>

                    {phrase.quote && (
                      <button
                        type="button"
                        onClick={() => {
                          unlockAudioPlayback()
                          void speakEnglish(phrase.quote, settings)
                        }}
                        className="mt-4 block w-full rounded-2xl border border-zinc-800 bg-zinc-950/80 p-3.5 text-left text-xs leading-relaxed text-zinc-300 active:bg-zinc-900"
                      >
                        <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                          Контекст (тап — озвучить)
                        </div>
                        «{phrase.quote}»
                      </button>
                    )}

                    {showAnswer ? (
                      <div className="mt-4 space-y-2 border-t border-zinc-800 pt-4">
                        <div className="text-lg font-extrabold text-emerald-300">{phrase.ru}</div>
                        <p className="text-xs leading-relaxed text-zinc-400">{phrase.nuance}</p>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowAnswer(true)}
                        className="mt-5 w-full rounded-2xl border border-dashed border-zinc-700 py-3.5 text-xs font-bold text-zinc-300 active:bg-zinc-800"
                      >
                        Показать перевод
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={safeIdx === 0}
                    onClick={() => {
                      setDrillIdx((i) => Math.max(0, i - 1))
                      setShowAnswer(false)
                    }}
                    className="flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-900 text-zinc-300 ring-1 ring-zinc-800 disabled:opacity-30"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>

                  <button
                    type="button"
                    disabled={isSaved}
                    onClick={() => saveOneToWords(phrase, activePack.title)}
                    className={`flex h-12 flex-1 items-center justify-center gap-1.5 rounded-2xl text-xs font-bold ${
                      isSaved
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-zinc-800 text-amber-300 active:bg-zinc-700'
                    }`}
                  >
                    {isSaved ? (
                      <>
                        <Check className="h-4 w-4" />В словах
                      </>
                    ) : (
                      <>
                        <Plus className="h-4 w-4" />В Мои слова
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (safeIdx + 1 < total) {
                        setDrillIdx((i) => i + 1)
                        setShowAnswer(false)
                      } else {
                        onUpdatePacks(
                          packs.map((p) =>
                            p.id === activePack.id ? { ...p, completedAt: Date.now() } : p,
                          ),
                        )
                        onContentDrillCompleted()
                        onNotify('success', 'Разбор пройден — включай видео с EN-сабами!')
                        onNavigate({ tab: 'learn', sub: 'video' })
                      }
                    }}
                    className="flex h-12 items-center gap-1 rounded-2xl bg-amber-500 px-4 text-xs font-bold text-zinc-950 active:scale-[0.98]"
                  >
                    {safeIdx + 1 < total ? (
                      <>
                        Дальше
                        <ChevronRight className="h-4 w-4" />
                      </>
                    ) : (
                      'Готово!'
                    )}
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-2">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => saveAllPack(activePack)}
                className="rounded-xl bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-300"
              >
                + Забрать все ({total}) в Мои слова
              </button>
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto pb-2">
              {activePack.phrases.map((p, i) => {
                const saved = savedSet[p.en.toLowerCase()]
                return (
                  <div key={i} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-bold text-zinc-100">{p.en}</span>
                          <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                            {p.level}
                          </span>
                        </div>
                        <div className="mt-0.5 text-xs font-medium text-emerald-300">{p.ru}</div>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            unlockAudioPlayback()
                            void speakEnglish(p.en, settings)
                          }}
                          className="rounded-lg bg-zinc-800 p-2 text-zinc-300"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={saved}
                          onClick={() => saveOneToWords(p, activePack.title)}
                          className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${
                            saved
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {saved ? '✓' : '+ Слова'}
                        </button>
                      </div>
                    </div>
                    <p className="mt-1.5 text-[11px] text-zinc-400">{p.nuance}</p>
                    {p.quote && (
                      <div className="mt-1.5 rounded-lg bg-zinc-950/70 px-2.5 py-1.5 text-[11px] italic text-zinc-400">
                        «{p.quote}»
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col">
      {/* Clean top bar: Back + 2 clear toggles */}
      <div className="flex shrink-0 items-center gap-2 border-b border-zinc-800/80 bg-zinc-950/90 px-3 py-2.5">
        <button
          type="button"
          onClick={onBack}
          className="flex shrink-0 items-center gap-1 rounded-xl bg-zinc-900 px-2.5 py-2 text-xs font-semibold text-zinc-200 ring-1 ring-zinc-800 active:bg-zinc-800"
        >
          <ArrowLeft className="h-4 w-4" />
          Назад
        </button>
        <div className="grid flex-1 grid-cols-2 gap-1 rounded-xl bg-zinc-900 p-1">
          <button
            type="button"
            onClick={() => setSubTab('analyze')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition ${
              subTab === 'analyze' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
            }`}
          >
            <Film className="h-3.5 w-3.5" />
            Разбор видео
          </button>
          <button
            type="button"
            onClick={() => setSubTab('watch')}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition ${
              subTab === 'watch' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
            }`}
          >
            <Compass className="h-3.5 w-3.5" />
            Что смотреть (18)
          </button>
        </div>
      </div>

      {/* TAB 1: URL / EPISODE ANALYZER */}
      {subTab === 'analyze' && (
        <div className="flex-1 space-y-4 overflow-y-auto px-3.5 py-3.5">
          <div className="rounded-3xl border border-zinc-800 bg-zinc-900 p-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400">
                <Link2 className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-zinc-100">Вставь ссылку или название</h2>
                <p className="text-[11px] text-zinc-400">
                  Без .srt файлов. Вставь ссылку на YouTube или название серии «Менталиста».
                </p>
              </div>
            </div>

            <input
              value={urlOrTitle}
              onChange={(e) => {
                setUrlOrTitle(e.target.value)
                setResolvedTitle(null)
                setUrlNotice(null)
              }}
              placeholder="https://youtube.com/watch?v=... или The Mentalist S01E02"
              className="mt-3 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none"
            />

            <button
              type="button"
              disabled={!!busy || !urlOrTitle.trim()}
              onClick={() => void handleAnalyzeUrlOrTitle()}
              className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-500 py-3 text-sm font-bold text-zinc-950 active:scale-[0.99] disabled:opacity-40"
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {busy}
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Разобрать видео / серию
                </>
              )}
            </button>

            {/* Honest URL fallback box when YouTube blocks browser CORS */}
            {resolvedTitle && urlNotice && (
              <div className="mt-3 space-y-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/8 p-3.5">
                <div className="text-xs font-bold text-zinc-100">Видео: {resolvedTitle}</div>
                <p className="text-[11px] leading-relaxed text-amber-100/90">{urlNotice}</p>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() => void buildPackByTitle(resolvedTitle)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-zinc-950 active:scale-[0.99]"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Собрать фразы по теме этого видео (1 тап)
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPasteBox(true)}
                    className="rounded-xl bg-zinc-900 py-2 text-xs font-semibold text-zinc-200 ring-1 ring-zinc-800"
                  >
                    Или вставить расшифровку из YouTube (точно по словам)
                  </button>
                </div>
              </div>
            )}

            {/* Expandable optional transcript / Reddit paste */}
            <div className="mt-3 border-t border-zinc-800/80 pt-2.5">
              <button
                type="button"
                onClick={() => setShowPasteBox((v) => !v)}
                className="flex w-full items-center justify-between text-xs font-semibold text-zinc-400"
              >
                <span>Вставить расшифровку с YouTube / пост с Reddit</span>
                {showPasteBox ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>

              {showPasteBox && (
                <div className="mt-2.5 space-y-2">
                  <div className="rounded-xl bg-zinc-950 p-2.5 text-[11px] leading-relaxed text-zinc-400">
                    В YouTube открой описание видео → <strong className="text-zinc-200">«Показать расшифровку»</strong> → скопируй текст и вставь ниже (таймкоды вырежутся сами).
                  </div>
                  <textarea
                    rows={4}
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    placeholder="Вставь сюда текст расшифровки или ветку Reddit..."
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={!!busy || !rawText.trim()}
                      onClick={() => void handleExtractFromText()}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-zinc-100 py-2.5 text-xs font-bold text-zinc-950 disabled:opacity-40"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Выжать фразы из текста
                    </button>
                    <label className="flex shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-zinc-800 px-3 py-2 text-xs font-semibold text-zinc-300">
                      <Upload className="h-3.5 w-3.5" />
                      Файл
                      <input
                        type="file"
                        accept=".srt,.vtt,.txt"
                        onChange={(e) => void handleFileUpload(e)}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>

            {error && (
              <div className="mt-2.5 rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {error}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="px-1 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              Готовые разборы ({packs.length})
            </h3>
            {packs.length === 0 ? (
              <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/40 p-5 text-center text-xs text-zinc-500">
                <FileText className="mx-auto mb-2 h-6 w-6 opacity-50" />
                Вставь ссылку на YouTube или название серии выше.
              </div>
            ) : (
              packs.map((pack) => (
                <div key={pack.id} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-zinc-100">
                          {pack.title}
                        </span>
                        {pack.completedAt && (
                          <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                            Пройден ✓
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-zinc-400">
                        {SOURCE_LABELS[pack.sourceType]} · {pack.phrases.length} фраз
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => deletePack(pack.id)}
                      className="rounded-xl p-1.5 text-zinc-500 active:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => openPack(pack, 'drill')}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-zinc-950 active:scale-[0.98]"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      Учить фразы (5 мин)
                    </button>
                    <button
                      type="button"
                      onClick={() => openPack(pack, 'list')}
                      className="flex items-center justify-center gap-1.5 rounded-xl bg-zinc-800 px-3.5 py-2.5 text-xs font-semibold text-zinc-200"
                    >
                      <List className="h-3.5 w-3.5" />
                      Список
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 2: WATCHLIST (18 CHANNELS & SERIES) */}
      {subTab === 'watch' && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="no-scrollbar flex shrink-0 gap-1.5 overflow-x-auto border-b border-zinc-800/60 px-3.5 py-2.5">
            {WATCH_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setWatchFilter(f.id)}
                className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold ${
                  watchFilter === f.id
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'bg-zinc-900 text-zinc-400 ring-1 ring-zinc-800'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto px-3.5 py-3">
            {filteredWatchlist.map((item) => (
              <div key={item.id} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-zinc-100">{item.title}</div>
                    {item.creator && (
                      <div className="text-[11px] text-zinc-500">{item.creator}</div>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1 font-mono text-[10px] font-bold">
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-300">
                      {item.level}
                    </span>
                    <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-zinc-300">
                      {item.accent}
                    </span>
                  </div>
                </div>

                <p className="mt-2 text-xs leading-relaxed text-zinc-300">{item.why}</p>
                <div className="mt-2 rounded-xl bg-zinc-950/80 px-2.5 py-2 text-[11px] text-emerald-300/90">
                  💡 {item.strategy}
                </div>

                <div className="mt-3 flex gap-2">
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-zinc-800 py-2 text-xs font-semibold text-zinc-100 active:bg-zinc-700"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-amber-400" />
                    Открыть
                  </a>
                  <button
                    type="button"
                    onClick={() => onStartVoiceTopic(item.discussPrompt)}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500/15 py-2 text-xs font-bold text-amber-300 ring-1 ring-amber-500/30 active:bg-amber-500/25"
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Обсудить голосом
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
