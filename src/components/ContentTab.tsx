import { useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Ear,
  ExternalLink,
  FileText,
  Film,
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
import {
  BLIND_LISTENING_CLIPS,
  WATCHLIST_ITEMS,
  type WatchlistItem,
} from '../data/immersionLibrary'
import { speakEnglish, unlockAudioPlayback } from '../lib/audio'
import { extractPhrasesFromContent } from '../lib/openai'
import { cleanSubtitleOrText } from '../lib/parsers'
import type {
  AppRoute,
  AppSettings,
  ContentPack,
  ExtractedPhrase,
  VocabCategory,
} from '../types'

interface ContentTabProps {
  routeSub?: string
  routeParam?: string
  packs: ContentPack[]
  settings: AppSettings
  onUpdatePacks: (next: ContentPack[]) => void
  onUpdateSettings: (next: AppSettings) => void
  onNavigate: (route: AppRoute) => void
  onGoBack: (fallback: AppRoute) => void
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
}

const SOURCE_LABELS: Record<ContentPack['sourceType'], string> = {
  srt: 'Сериал .SRT',
  reddit: 'Reddit',
  youtube: 'YouTube',
  text: 'Статья',
}

const WATCH_FILTERS: Array<{ id: WatchlistItem['kind'] | 'all'; label: string }> = [
  { id: 'all', label: 'Все (18)' },
  { id: 'series', label: 'Сериалы' },
  { id: 'youtube-audio', label: 'YT: Звук' },
  { id: 'youtube-cars', label: 'YT: Тачки' },
  { id: 'podcast', label: 'Подкасты' },
]

export function ContentTab({
  routeSub,
  routeParam,
  packs,
  settings,
  onUpdatePacks,
  onUpdateSettings,
  onNavigate,
  onGoBack,
  onStartVoiceTopic,
  onSavePhrase,
  onContentDrillCompleted,
  onOpenSettings,
  onNotify,
}: ContentTabProps) {
  const [sourceType, setSourceType] = useState<ContentPack['sourceType']>('srt')
  const [title, setTitle] = useState('')
  const [rawText, setRawText] = useState('')
  const [extracting, setExtracting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [packViewMode, setPackViewMode] = useState<'drill' | 'list'>('drill')
  const [drillIdx, setDrillIdx] = useState(0)
  const [showAnswer, setShowAnswer] = useState(false)
  const [savedSet, setSavedSet] = useState<Record<string, boolean>>({})

  // Blind Listening state
  const [listenIdx, setListenIdx] = useState(0)
  const [listenRevealed, setListenRevealed] = useState(false)
  const [listenTopicFilter, setListenTopicFilter] = useState<
    'all' | 'mentalist' | 'studio' | 'cars' | 'podcast'
  >('all')

  // Watchlist filter
  const [watchFilter, setWatchFilter] = useState<WatchlistItem['kind'] | 'all'>('all')

  const subSection: 'prewatch' | 'listen' | 'watch' =
    routeSub === 'listen' ? 'listen' : routeSub === 'watch' ? 'watch' : 'prewatch'

  const activePack = useMemo(() => {
    if (routeSub !== 'pack' || !routeParam) return null
    return packs.find((p) => p.id === routeParam) ?? null
  }, [routeSub, routeParam, packs])

  useEffect(() => {
    if (routeSub === 'pack' && routeParam && !activePack && packs.length > 0) {
      onNotify('info', 'Разбор не найден — возвращаю к списку')
      onNavigate({ tab: 'content' })
    }
  }, [routeSub, routeParam, activePack, packs.length, onNavigate, onNotify])

  const openPack = (pack: ContentPack, mode: 'drill' | 'list' = 'drill') => {
    setPackViewMode(mode)
    setDrillIdx(0)
    setShowAnswer(false)
    onNavigate({ tab: 'content', sub: 'pack', param: pack.id })
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const text = await file.text()
    setRawText(text)
    if (!title.trim()) {
      setTitle(file.name.replace(/\.(srt|vtt|txt)$/i, ''))
    }
    if (/\.(srt|vtt)$/i.test(file.name)) {
      setSourceType('srt')
    }
    e.target.value = ''
    onNotify('info', `Файл загружен: ${file.name}`)
  }

  const handleExtract = async () => {
    if (!settings.apiKey.trim()) {
      setError('Сначала вставь OpenAI API-ключ в Настройках.')
      onOpenSettings()
      return
    }
    const cleaned = cleanSubtitleOrText(rawText)
    if (cleaned.length < 40) {
      setError('Слишком мало текста. Загрузи .srt субтитры серии или вставь кусок треда/транскрипта.')
      return
    }

    setError(null)
    setExtracting(true)
    try {
      const packTitle =
        title.trim() || `${SOURCE_LABELS[sourceType]} (${new Date().toLocaleDateString('ru-RU')})`
      const phrases = await extractPhrasesFromContent(
        settings.apiKey,
        settings.model,
        packTitle,
        sourceType,
        cleaned,
      )
      if (phrases.length === 0) {
        throw new Error('ИИ не нашёл полезных B1→B2 выражений в этом фрагменте.')
      }
      const newPack: ContentPack = {
        id: `pack-${Date.now()}`,
        title: packTitle,
        sourceType,
        createdAt: Date.now(),
        phrases,
      }
      onUpdatePacks([newPack, ...packs])
      setRawText('')
      setTitle('')
      onNotify('success', `Выжато ${phrases.length} живых фраз`)
      openPack(newPack, 'drill')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка разбора контента.')
    } finally {
      setExtracting(false)
    }
  }

  const saveOneToFsrs = (phrase: ExtractedPhrase, packTitle: string, silent = false) => {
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
      onNotify(added ? 'success' : 'info', added ? 'Добавлено в FSRS' : 'Уже есть в FSRS')
    }
    return added
  }

  const saveAllPackToFsrs = (pack: ContentPack) => {
    let addedCount = 0
    pack.phrases.forEach((p) => {
      if (saveOneToFsrs(p, pack.title, true)) addedCount++
    })
    onNotify('success', `Добавлено новых в FSRS: ${addedCount}`)
  }

  const deletePack = (id: string) => {
    onUpdatePacks(packs.filter((p) => p.id !== id))
    if (activePack?.id === id) {
      onNavigate({ tab: 'content' })
    }
    onNotify('info', 'Разбор удалён')
  }

  const filteredClips = useMemo(
    () =>
      BLIND_LISTENING_CLIPS.filter((c) =>
        listenTopicFilter === 'all' ? true : c.topic === listenTopicFilter,
      ),
    [listenTopicFilter],
  )
  const activeClip = filteredClips[listenIdx % Math.max(1, filteredClips.length)]

  const filteredWatchlist = useMemo(
    () =>
      WATCHLIST_ITEMS.filter((w) => (watchFilter === 'all' ? true : w.kind === watchFilter)),
    [watchFilter],
  )

  // Active Pack View (Route: #/content/pack/:id)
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
            onClick={() => onGoBack({ tab: 'content' })}
            className="flex items-center gap-1 rounded-xl bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 ring-1 ring-zinc-800 active:bg-zinc-800"
          >
            <ArrowLeft className="h-4 w-4" />
            Назад
          </button>
          <div className="min-w-0 flex-1 text-center">
            <div className="truncate text-xs font-bold text-zinc-100">{activePack.title}</div>
            <div className="font-mono text-[10px] text-amber-400">
              {packViewMode === 'drill' ? `Прогон ${safeIdx + 1} / ${total}` : `Список (${total})`}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPackViewMode((m) => (m === 'drill' ? 'list' : 'drill'))}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-zinc-200 ring-1 ring-zinc-800"
            title="Переключить режим"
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
                  className="animate-card-in flex min-h-0 flex-1 flex-col justify-between overflow-y-auto rounded-3xl border border-zinc-800 border-t-zinc-700/60 bg-gradient-to-b from-zinc-900 to-zinc-950 p-5 shadow-xl"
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
                          Контекст из серии / поста (тап — озвучить)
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
                        Показать перевод и нюанс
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
                    onClick={() => saveOneToFsrs(phrase, activePack.title)}
                    className={`flex h-12 flex-1 items-center justify-center gap-1.5 rounded-2xl text-xs font-bold ${
                      isSaved
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-zinc-800 text-amber-300 active:bg-zinc-700'
                    }`}
                  >
                    {isSaved ? (
                      <>
                        <Check className="h-4 w-4" />В FSRS
                      </>
                    ) : (
                      <>
                        <Plus className="h-4 w-4" />
                        Забрать в FSRS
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
                        onNotify('success', 'Pre-Watch пройден — включай серию с EN-сабами!')
                        onNavigate({ tab: 'content' })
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
                      'Смотреть!'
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
                onClick={() => saveAllPackToFsrs(activePack)}
                className="rounded-xl bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-300"
              >
                + Забрать все ({total}) в FSRS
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
                          onClick={() => saveOneToFsrs(p, activePack.title)}
                          className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${
                            saved
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-amber-500/20 text-amber-300'
                          }`}
                        >
                          {saved ? '✓' : '+ FSRS'}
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
      {/* 3-way sub-nav: Pre-Watch | Слепой слух | Что смотреть */}
      <div className="shrink-0 border-b border-zinc-800/80 bg-zinc-950/90 px-3 py-2.5">
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-zinc-900 p-1">
          <button
            type="button"
            onClick={() => onNavigate({ tab: 'content' })}
            className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-bold transition ${
              subSection === 'prewatch' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
            }`}
          >
            <Film className="h-3.5 w-3.5" />
            Pre-Watch
          </button>
          <button
            type="button"
            onClick={() => onNavigate({ tab: 'content', sub: 'listen' })}
            className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-bold transition ${
              subSection === 'listen' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
            }`}
          >
            <Ear className="h-3.5 w-3.5" />
            Уши (12)
          </button>
          <button
            type="button"
            onClick={() => onNavigate({ tab: 'content', sub: 'watch' })}
            className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-bold transition ${
              subSection === 'watch' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
            }`}
          >
            <Compass className="h-3.5 w-3.5" />
            Гид (18)
          </button>
        </div>
      </div>

      {/* SUB 1: PRE-WATCH */}
      {subSection === 'prewatch' && (
        <div className="flex-1 space-y-4 overflow-y-auto px-3.5 py-3.5">
          <div className="rounded-3xl border border-zinc-800 bg-zinc-900 p-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400">
                <Film className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-zinc-100">Pre-Watch / Разбор контента</h2>
                <p className="text-[11px] text-zinc-400">
                  Загрузи .srt серии «Менталиста» или вставь Reddit / транскрипт ролика про тачки.
                </p>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-4 gap-1">
              {(Object.keys(SOURCE_LABELS) as Array<ContentPack['sourceType']>).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setSourceType(st)}
                  className={`rounded-xl py-1.5 text-[11px] font-semibold ${
                    sourceType === st
                      ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40'
                      : 'bg-zinc-950 text-zinc-400'
                  }`}
                >
                  {SOURCE_LABELS[st]}
                </button>
              ))}
            </div>

            <div className="mt-3 flex gap-2">
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Название (напр. The Mentalist S01E02)"
                className="flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none"
              />
              <label className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-zinc-800 px-3 py-2 text-xs font-semibold text-zinc-200 active:bg-zinc-700">
                <Upload className="h-4 w-4 text-amber-400" />
                .SRT
                <input
                  type="file"
                  accept=".srt,.vtt,.txt"
                  onChange={(e) => void handleFileUpload(e)}
                  className="hidden"
                />
              </label>
            </div>

            <textarea
              rows={4}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Вставь английские субтитры, транскрипт YouTube или ветку с Reddit (таймкоды и UI-мусор вырежутся сами)..."
              className="mt-2.5 w-full rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none"
            />

            {error && (
              <div className="mt-2 rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {error}
              </div>
            )}

            <button
              type="button"
              disabled={extracting || !rawText.trim()}
              onClick={() => void handleExtract()}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-500 py-3 text-sm font-bold text-zinc-950 active:scale-[0.99] disabled:opacity-40"
            >
              {extracting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Выжимаю живые фразы B1→B2...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Собрать Pre-Watch пак (5 мин)
                </>
              )}
            </button>
          </div>

          <div className="space-y-2">
            <h3 className="px-1 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              Готовые разборы ({packs.length})
            </h3>
            {packs.length === 0 ? (
              <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/40 p-5 text-center text-xs text-zinc-500">
                <FileText className="mx-auto mb-2 h-6 w-6 opacity-50" />
                Загрузи .srt файл любой серии или кусок треда с Reddit.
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
                            Пройден
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[11px] text-zinc-400">
                        {SOURCE_LABELS[pack.sourceType]} • {pack.phrases.length} фраз B1→B2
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
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500 py-2 text-xs font-bold text-zinc-950 active:scale-[0.98]"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      5-мин прогон
                    </button>
                    <button
                      type="button"
                      onClick={() => openPack(pack, 'list')}
                      className="flex items-center justify-center gap-1.5 rounded-xl bg-zinc-800 px-3.5 py-2 text-xs font-semibold text-zinc-200"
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

      {/* SUB 2: BLIND LISTENING (CONNECTED SPEECH TRAINER) */}
      {subSection === 'listen' && activeClip && (
        <div className="flex min-h-0 flex-1 flex-col gap-3 px-3.5 py-3">
          {/* Filter + speed */}
          <div className="flex shrink-0 items-center justify-between gap-2">
            <div className="no-scrollbar flex gap-1 overflow-x-auto">
              {(
                [
                  { id: 'all', label: 'Все' },
                  { id: 'mentalist', label: 'Менталист' },
                  { id: 'studio', label: 'Студия' },
                  { id: 'cars', label: 'Тачки' },
                  { id: 'podcast', label: 'Подкасты' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setListenTopicFilter(t.id)
                    setListenIdx(0)
                    setListenRevealed(false)
                  }}
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                    listenTopicFilter === t.id
                      ? 'bg-zinc-100 text-zinc-950'
                      : 'bg-zinc-900 text-zinc-400 ring-1 ring-zinc-800'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                const order: Array<0.85 | 1 | 1.15> = [0.85, 1, 1.15]
                const next = order[(order.indexOf(settings.ttsSpeed) + 1) % order.length]
                onUpdateSettings({ ...settings, ttsSpeed: next })
              }}
              className="shrink-0 rounded-xl bg-zinc-900 px-2.5 py-1 font-mono text-[11px] font-bold text-amber-300 ring-1 ring-zinc-800"
            >
              {settings.ttsSpeed}x
            </button>
          </div>

          {/* Blind Listening Card */}
          <div
            key={activeClip.id}
            className="animate-card-in flex min-h-0 flex-1 flex-col overflow-y-auto rounded-3xl border border-zinc-800 bg-gradient-to-b from-zinc-900 to-zinc-950 p-5"
          >
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                СЛЕПОЙ СЛУХ · {(listenIdx % filteredClips.length) + 1}/{filteredClips.length}
              </span>
              <span className="font-mono text-[11px] text-zinc-500">{activeClip.level}</span>
            </div>

            {!listenRevealed ? (
              <div className="my-auto py-6 text-center">
                <button
                  type="button"
                  onClick={() => {
                    unlockAudioPlayback()
                    void speakEnglish(activeClip.text, settings)
                  }}
                  className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-amber-500 text-zinc-950 shadow-xl shadow-amber-500/20 active:scale-95"
                >
                  <Volume2 className="h-10 w-10" />
                </button>
                <div className="mt-4 text-sm font-bold text-zinc-100">
                  Послушай без текста ({settings.ttsSpeed}x)
                </div>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                  Попробуй разобрать всю реплику целиком на слух, особенно «проглоченные» связки.
                  Потом открой расшифровку.
                </p>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    Что реально сказали
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      unlockAudioPlayback()
                      void speakEnglish(activeClip.text, settings)
                    }}
                    className="flex items-center gap-1 rounded-lg bg-zinc-800 px-2.5 py-1 text-[11px] font-semibold text-amber-300"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Ещё раз
                  </button>
                </div>

                <p className="select-text text-base font-bold leading-relaxed text-zinc-100">
                  «{activeClip.text}»
                </p>

                <div className="rounded-xl border border-amber-500/25 bg-amber-500/8 p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    Как это звучит на скорости (Connected Speech)
                  </div>
                  <p className="mt-1 font-mono text-xs leading-relaxed text-amber-100/90">
                    {activeClip.spokenHint}
                  </p>
                </div>

                <p className="text-xs leading-relaxed text-zinc-300">{activeClip.ru}</p>

                <div className="space-y-1.5">
                  {activeClip.reductions.map((r, i) => (
                    <div
                      key={i}
                      className="rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs"
                    >
                      <span className="text-zinc-400">{r.written}</span>{' '}
                      <span className="text-zinc-600">→</span>{' '}
                      <span className="font-mono font-bold text-emerald-300">{r.spoken}</span>
                      <div className="mt-0.5 text-[11px] text-zinc-500">{r.note}</div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between gap-2 rounded-2xl border border-zinc-800 bg-zinc-950 p-3">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-amber-300">
                      {activeClip.keyPhrase.en}
                    </div>
                    <div className="text-[11px] text-zinc-400">{activeClip.keyPhrase.ru}</div>
                  </div>
                  <button
                    type="button"
                    disabled={savedSet[activeClip.keyPhrase.en.toLowerCase()]}
                    onClick={() => {
                      const added = onSavePhrase({
                        en: activeClip.keyPhrase.en,
                        ru: activeClip.keyPhrase.ru,
                        nuance: activeClip.keyPhrase.nuance,
                        examples: [activeClip.text],
                        category: activeClip.topic === 'studio' ? 'sound' : 'mentalist',
                        source: 'Слепой слух',
                      })
                      setSavedSet((prev) => ({
                        ...prev,
                        [activeClip.keyPhrase.en.toLowerCase()]: true,
                      }))
                      onNotify(
                        added ? 'success' : 'info',
                        added ? 'Добавлено в FSRS' : 'Уже есть в FSRS',
                      )
                    }}
                    className="shrink-0 rounded-xl bg-amber-500/20 px-2.5 py-1.5 text-[11px] font-bold text-amber-300 disabled:opacity-50"
                  >
                    {savedSet[activeClip.keyPhrase.en.toLowerCase()] ? '✓ FSRS' : '+ FSRS'}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex shrink-0 gap-2">
            {!listenRevealed ? (
              <button
                type="button"
                onClick={() => setListenRevealed(true)}
                className="h-12 flex-1 rounded-2xl bg-amber-500 text-sm font-bold text-zinc-950 active:scale-[0.99]"
              >
                Открыть расшифровку и редукции
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setListenIdx((i) => i + 1)
                  setListenRevealed(false)
                  onContentDrillCompleted()
                }}
                className="h-12 flex-1 rounded-2xl bg-amber-500 text-sm font-bold text-zinc-950 active:scale-[0.99]"
              >
                Следующая реплика →
              </button>
            )}
          </div>
        </div>
      )}

      {/* SUB 3: CURATED IMMERSION WATCHLIST (YOUTUBE + SERIES + PODCASTS) */}
      {subSection === 'watch' && (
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
              <div
                key={item.id}
                className="rounded-2xl border border-zinc-800 bg-zinc-900 p-3.5"
              >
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
