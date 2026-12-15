import { useEffect, useMemo, useState } from 'react'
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
  onNavigate: (route: AppRoute, options?: { replace?: boolean }) => void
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
  // Always derived cleanly from routeParam — zero desync with browser/app back!
  const subTab: 'analyze' | 'watch' = routeParam === 'watch' ? 'watch' : 'analyze'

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

  useEffect(() => {
    setDrillIdx(0)
    setShowAnswer(false)
  }, [activePack?.id])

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

    if (!looksLikeUrl(query)) {
      await buildPackByTitle(query)
      return
    }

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
      onNotify(added ? 'success' : 'info', added ? 'Добавлено в Словарь' : 'Уже есть в словах')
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
      onNavigate({ tab: 'learn', sub: 'video' }, { replace: true })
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
      <div className="flex h-full flex-col px-4 py-3.5">
        <div className="flex shrink-0 items-center justify-between gap-2 pb-3">
          <button
            type="button"
            onClick={() => onNavigate({ tab: 'learn', sub: 'video' }, { replace: true })}
            className="flex h-10 items-center gap-1 rounded-xl border border-[#252B3B] bg-[#151924] px-3 text-xs font-semibold text-[#E2E8F0] active:bg-[#1E2436]"
          >
            <ArrowLeft className="h-4 w-4" />
            К видео
          </button>
          <div className="min-w-0 flex-1 text-center">
            <div className="truncate text-sm font-extrabold text-[#F8FAFC]">{activePack.title}</div>
            <div className="font-mono text-xs text-[#FCD34D]">
              {packViewMode === 'drill' ? `Фраза ${safeIdx + 1} / ${total}` : `Список (${total})`}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPackViewMode((m) => (m === 'drill' ? 'list' : 'drill'))}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#252B3B] bg-[#151924] text-[#E2E8F0]"
            title="Переключить вид"
          >
            {packViewMode === 'drill' ? <List className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
        </div>

        {packViewMode === 'drill' ? (
          <>
            <div className="h-2 w-full shrink-0 overflow-hidden rounded-full bg-[#1C2130]">
              <div
                className="h-full rounded-full bg-[#F5A623] transition-all"
                style={{ width: `${((safeIdx + 1) / total) * 100}%` }}
              />
            </div>

            {phrase && (
              <div className="mt-3.5 flex min-h-0 flex-1 flex-col gap-3">
                <div
                  key={`${activePack.id}-${safeIdx}`}
                  className="animate-card-in flex min-h-0 flex-1 flex-col justify-between overflow-y-auto rounded-3xl border border-[#252B3B] bg-[#151924] p-5 shadow-xl shadow-black/30"
                >
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-indigo-500/15 px-3 py-1 font-mono text-xs font-bold text-indigo-300">
                      {phrase.level}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        unlockAudioPlayback()
                        void speakEnglish(phrase.en, settings)
                      }}
                      className="flex items-center gap-1.5 rounded-xl border border-[#252B3B] bg-[#1C2130] px-3 py-1.5 text-xs font-semibold text-[#F1F5F9]"
                    >
                      <Volume2 className="h-4 w-4 text-[#F5A623]" />
                      Слушать
                    </button>
                  </div>

                  <div className="my-auto py-4">
                    <div className="select-text text-2xl font-extrabold text-[#F8FAFC]">
                      {phrase.en}
                    </div>

                    {phrase.quote && (
                      <button
                        type="button"
                        onClick={() => {
                          unlockAudioPlayback()
                          void speakEnglish(phrase.quote, settings)
                        }}
                        className="mt-4 block w-full rounded-2xl border border-[#22283A] bg-[#0E1119] p-4 text-left text-sm leading-relaxed text-[#CBD5E1] active:bg-[#1C2130]"
                      >
                        <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                          Контекст (тап — озвучить)
                        </div>
                        «{phrase.quote}»
                      </button>
                    )}

                    {showAnswer ? (
                      <div className="mt-4 space-y-2 border-t border-[#252B3B] pt-4">
                        <div className="text-lg font-extrabold text-emerald-300">{phrase.ru}</div>
                        <p className="text-sm leading-relaxed text-[#CBD5E1]">{phrase.nuance}</p>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowAnswer(true)}
                        className="mt-5 w-full rounded-2xl border border-dashed border-[#343C54] py-3.5 text-sm font-bold text-[#E2E8F0] active:bg-[#1C2130]"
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
                    className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#252B3B] bg-[#151924] text-[#CBD5E1] disabled:opacity-30"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>

                  <button
                    type="button"
                    disabled={isSaved}
                    onClick={() => saveOneToWords(phrase, activePack.title)}
                    className={`flex h-12 flex-1 items-center justify-center gap-1.5 rounded-2xl text-xs font-extrabold ${
                      isSaved
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'border border-[#252B3B] bg-[#1C2130] text-[#FCD34D] active:bg-[#252B3B]'
                    }`}
                  >
                    {isSaved ? (
                      <>
                        <Check className="h-4 w-4" />В словах
                      </>
                    ) : (
                      <>
                        <Plus className="h-4 w-4" />В Словарь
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
                        onNavigate({ tab: 'learn', sub: 'video' }, { replace: true })
                      }
                    }}
                    className="flex h-12 items-center gap-1 rounded-2xl bg-[#F5A623] px-4 text-xs font-extrabold text-[#0B0D13] active:scale-[0.98]"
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
          <div className="flex min-h-0 flex-1 flex-col gap-2.5">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => saveAllPack(activePack)}
                className="rounded-xl border border-[#F5A623]/40 bg-[#F5A623]/12 px-3.5 py-2 text-xs font-bold text-[#FCD34D]"
              >
                + Забрать все ({total}) в Словарь
              </button>
            </div>
            <div className="flex-1 space-y-2.5 overflow-y-auto pb-2">
              {activePack.phrases.map((p, i) => {
                const saved = savedSet[p.en.toLowerCase()]
                return (
                  <div
                    key={i}
                    className="rounded-2xl border border-[#252B3B] bg-[#151924] p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-[15px] font-bold text-[#F8FAFC]">{p.en}</span>
                          <span className="rounded-md bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[11px] font-bold text-indigo-300">
                            {p.level}
                          </span>
                        </div>
                        <div className="mt-0.5 text-sm font-medium text-emerald-300">{p.ru}</div>
                      </div>
                      <div className="flex shrink-0 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            unlockAudioPlayback()
                            void speakEnglish(p.en, settings)
                          }}
                          className="rounded-xl bg-[#1C2130] p-2 text-[#CBD5E1]"
                        >
                          <Volume2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={saved}
                          onClick={() => saveOneToWords(p, activePack.title)}
                          className={`rounded-xl px-2.5 py-1.5 text-xs font-bold ${
                            saved
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-[#F5A623]/15 text-[#FCD34D]'
                          }`}
                        >
                          {saved ? '✓' : '+ Слова'}
                        </button>
                      </div>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-[#94A3B8]">{p.nuance}</p>
                    {p.quote && (
                      <div className="mt-2 rounded-xl border border-[#22283A] bg-[#0E1119] px-3 py-2 text-xs italic text-[#CBD5E1]">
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
      {/* Clean top bar: Back + 2 clear toggles synced with route */}
      <div className="flex shrink-0 items-center gap-2 border-b border-[#1E2332] bg-[#0B0D13]/95 px-3.5 py-2.5">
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
            onClick={() => onNavigate({ tab: 'learn', sub: 'video' }, { replace: true })}
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition ${
              subTab === 'analyze' ? 'bg-[#F5A623] text-[#0B0D13]' : 'text-[#94A3B8]'
            }`}
          >
            <Film className="h-3.5 w-3.5" />
            Разбор видео
          </button>
          <button
            type="button"
            onClick={() =>
              onNavigate({ tab: 'learn', sub: 'video', param: 'watch' }, { replace: true })
            }
            className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition ${
              subTab === 'watch' ? 'bg-[#F5A623] text-[#0B0D13]' : 'text-[#94A3B8]'
            }`}
          >
            <Compass className="h-3.5 w-3.5" />
            Что смотреть (18)
          </button>
        </div>
      </div>

      {/* TAB 1: URL / EPISODE ANALYZER */}
      {subTab === 'analyze' && (
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
          <div className="rounded-3xl border border-[#252B3B] bg-[#151924] p-4 shadow-md shadow-black/20">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-400">
                <Link2 className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-[15px] font-extrabold text-[#F8FAFC]">
                  Вставь ссылку или название
                </h2>
                <p className="text-xs text-[#94A3B8]">
                  YouTube URL или серия «Менталиста» — без .srt.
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
              className="mt-3.5 w-full rounded-xl border border-[#252B3B] bg-[#0E1119] px-3.5 py-3 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#F5A623] focus:outline-none"
            />

            <button
              type="button"
              disabled={!!busy || !urlOrTitle.trim()}
              onClick={() => void handleAnalyzeUrlOrTitle()}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#F5A623] py-3.5 text-sm font-extrabold text-[#0B0D13] shadow-md active:scale-[0.99] disabled:opacity-40"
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

            {resolvedTitle && urlNotice && (
              <div className="mt-3.5 space-y-2.5 rounded-2xl border border-[#F5A623]/35 bg-[#F5A623]/10 p-3.5">
                <div className="text-sm font-bold text-[#F8FAFC]">Видео: {resolvedTitle}</div>
                <p className="text-xs leading-relaxed text-[#FDE68A]">{urlNotice}</p>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() => void buildPackByTitle(resolvedTitle)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#F5A623] py-2.5 text-xs font-extrabold text-[#0B0D13]"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Собрать фразы по теме этого видео (1 тап)
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPasteBox(true)}
                    className="rounded-xl border border-[#252B3B] bg-[#151924] py-2.5 text-xs font-semibold text-[#E2E8F0]"
                  >
                    Или вставить расшифровку из YouTube (точно по словам)
                  </button>
                </div>
              </div>
            )}

            <div className="mt-3.5 border-t border-[#22283A] pt-3">
              <button
                type="button"
                onClick={() => setShowPasteBox((v) => !v)}
                className="flex w-full items-center justify-between text-xs font-semibold text-[#94A3B8]"
              >
                <span>Вставить расшифровку с YouTube / пост с Reddit</span>
                {showPasteBox ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>

              {showPasteBox && (
                <div className="mt-2.5 space-y-2.5">
                  <div className="rounded-xl border border-[#22283A] bg-[#0E1119] p-3 text-xs leading-relaxed text-[#94A3B8]">
                    В YouTube открой описание видео →{' '}
                    <strong className="text-[#E2E8F0]">«Показать расшифровку»</strong> → скопируй
                    текст сюда (таймкоды вырежутся сами).
                  </div>
                  <textarea
                    rows={4}
                    value={rawText}
                    onChange={(e) => setRawText(e.target.value)}
                    placeholder="Вставь сюда текст расшифровки или ветку Reddit..."
                    className="w-full rounded-xl border border-[#252B3B] bg-[#0E1119] p-3 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#F5A623] focus:outline-none"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={!!busy || !rawText.trim()}
                      onClick={() => void handleExtractFromText()}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#F8FAFC] py-2.5 text-xs font-extrabold text-[#0B0D13] disabled:opacity-40"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Выжать фразы из текста
                    </button>
                    <label className="flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-[#252B3B] bg-[#1C2130] px-3 py-2 text-xs font-semibold text-[#E2E8F0]">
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
              <div className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                {error}
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <h3 className="px-1 text-xs font-bold uppercase tracking-wider text-[#94A3B8]">
              Готовые разборы ({packs.length})
            </h3>
            {packs.length === 0 ? (
              <div className="rounded-2xl border border-[#252B3B] bg-[#151924]/60 p-6 text-center text-xs text-[#94A3B8]">
                <FileText className="mx-auto mb-2 h-6 w-6 opacity-50" />
                Вставь ссылку на YouTube или название серии выше.
              </div>
            ) : (
              packs.map((pack) => (
                <div
                  key={pack.id}
                  className="rounded-3xl border border-[#252B3B] bg-[#151924] p-4 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[15px] font-extrabold text-[#F8FAFC]">
                          {pack.title}
                        </span>
                        {pack.completedAt && (
                          <span className="shrink-0 rounded-lg bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
                            Пройден ✓
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-xs text-[#94A3B8]">
                        {SOURCE_LABELS[pack.sourceType]} · {pack.phrases.length} фраз
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => deletePack(pack.id)}
                      className="rounded-xl p-1.5 text-[#64748B] active:text-rose-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => openPack(pack, 'drill')}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#F5A623] py-2.5 text-xs font-extrabold text-[#0B0D13] active:scale-[0.98]"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      Учить фразы (5 мин)
                    </button>
                    <button
                      type="button"
                      onClick={() => openPack(pack, 'list')}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-[#252B3B] bg-[#1C2130] px-4 py-2.5 text-xs font-semibold text-[#F1F5F9]"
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
          <div className="no-scrollbar flex shrink-0 gap-2 overflow-x-auto border-b border-[#1E2332] px-4 py-2.5">
            {WATCH_FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setWatchFilter(f.id)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  watchFilter === f.id
                    ? 'bg-[#F8FAFC] text-[#0B0D13]'
                    : 'border border-[#252B3B] bg-[#151924] text-[#94A3B8]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3.5">
            {filteredWatchlist.map((item) => (
              <div
                key={item.id}
                className="rounded-3xl border border-[#252B3B] bg-[#151924] p-4 shadow-sm"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[15px] font-extrabold text-[#F8FAFC]">{item.title}</div>
                    {item.creator && (
                      <div className="mt-0.5 text-xs text-[#94A3B8]">{item.creator}</div>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1 font-mono text-[11px] font-bold">
                    <span className="rounded-lg bg-[#F5A623]/15 px-2 py-0.5 text-[#FCD34D]">
                      {item.level}
                    </span>
                    <span className="rounded-lg bg-[#1C2130] px-2 py-0.5 text-[#CBD5E1]">
                      {item.accent}
                    </span>
                  </div>
                </div>

                <p className="mt-2.5 text-sm leading-relaxed text-[#CBD5E1]">{item.why}</p>
                <div className="mt-2.5 rounded-2xl border border-[#22283A] bg-[#0E1119] px-3 py-2.5 text-xs leading-relaxed text-emerald-300">
                  💡 {item.strategy}
                </div>

                <div className="mt-3.5 flex gap-2">
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#252B3B] bg-[#1C2130] py-2.5 text-xs font-bold text-[#F1F5F9]"
                  >
                    <ExternalLink className="h-3.5 w-3.5 text-[#F5A623]" />
                    Открыть
                  </a>
                  <button
                    type="button"
                    onClick={() => onStartVoiceTopic(item.discussPrompt)}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#F5A623]/40 bg-[#F5A623]/12 py-2.5 text-xs font-bold text-[#FCD34D]"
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
