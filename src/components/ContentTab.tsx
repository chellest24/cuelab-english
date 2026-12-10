import { useState } from 'react'
import {
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  Film,
  Loader2,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react'
import { speakEnglish } from '../lib/audio'
import { extractPhrasesFromContent } from '../lib/openai'
import { cleanSubtitleOrText } from '../lib/parsers'
import type { AppSettings, ContentPack, ExtractedPhrase, VocabCategory } from '../types'

interface ContentTabProps {
  packs: ContentPack[]
  settings: AppSettings
  onUpdatePacks: (next: ContentPack[]) => void
  onSavePhrase: (phrase: {
    en: string
    ru: string
    nuance: string
    examples: string[]
    category: VocabCategory
    source: string
  }) => void
  onContentDrillCompleted: () => void
  onOpenSettings: () => void
}

const SOURCE_LABELS: Record<ContentPack['sourceType'], string> = {
  srt: 'Сериал .SRT',
  reddit: 'Reddit',
  youtube: 'YouTube',
  text: 'Статья / Текст',
}

export function ContentTab({
  packs,
  settings,
  onUpdatePacks,
  onSavePhrase,
  onContentDrillCompleted,
  onOpenSettings,
}: ContentTabProps) {
  const [sourceType, setSourceType] = useState<ContentPack['sourceType']>('srt')
  const [title, setTitle] = useState('')
  const [rawText, setRawText] = useState('')
  const [extracting, setExtracting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Active 5-minute Pre-Watch Drill
  const [activePack, setActivePack] = useState<ContentPack | null>(null)
  const [drillIdx, setDrillIdx] = useState(0)
  const [showAnswer, setShowAnswer] = useState(false)
  const [savedSet, setSavedSet] = useState<Record<string, boolean>>({})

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
      const packTitle = title.trim() || `${SOURCE_LABELS[sourceType]} (${new Date().toLocaleDateString('ru-RU')})`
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
      setActivePack(newPack)
      setDrillIdx(0)
      setShowAnswer(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка разбора контента.')
    } finally {
      setExtracting(false)
    }
  }

  const saveOneToFsrs = (phrase: ExtractedPhrase, packTitle: string) => {
    onSavePhrase({
      en: phrase.en,
      ru: phrase.ru,
      nuance: phrase.nuance,
      examples: phrase.quote ? [phrase.quote] : [],
      category: 'mentalist',
      source: packTitle,
    })
    setSavedSet((prev) => ({ ...prev, [phrase.en.toLowerCase()]: true }))
  }

  const saveAllPackToFsrs = (pack: ContentPack) => {
    pack.phrases.forEach((p) => saveOneToFsrs(p, pack.title))
  }

  const deletePack = (id: string) => {
    onUpdatePacks(packs.filter((p) => p.id !== id))
    if (activePack?.id === id) setActivePack(null)
  }

  // 5-min Pre-Watch Rapid Drill View
  if (activePack) {
    const phrase = activePack.phrases[drillIdx]
    const total = activePack.phrases.length
    const isSaved = phrase ? savedSet[phrase.en.toLowerCase()] : false

    return (
      <div className="flex h-full flex-col px-3 py-3">
        <div className="flex items-center justify-between gap-2 pb-3">
          <button
            type="button"
            onClick={() => setActivePack(null)}
            className="flex items-center gap-1 rounded-xl bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 ring-1 ring-zinc-800"
          >
            <X className="h-4 w-4" />
            Назад
          </button>
          <div className="min-w-0 flex-1 text-center">
            <div className="truncate text-xs font-bold text-zinc-100">{activePack.title}</div>
            <div className="text-[11px] text-amber-400">
              Pre-Watch прогон: {drillIdx + 1} / {total}
            </div>
          </div>
          <button
            type="button"
            onClick={() => saveAllPackToFsrs(activePack)}
            className="rounded-xl bg-amber-500/15 px-2.5 py-2 text-[11px] font-semibold text-amber-300"
          >
            Все в FSRS
          </button>
        </div>

        {/* Progress bar */}
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-900">
          <div
            className="h-full bg-amber-500 transition-all"
            style={{ width: `${((drillIdx + 1) / total) * 100}%` }}
          />
        </div>

        {phrase && (
          <div className="mt-3 flex flex-1 flex-col justify-between gap-3">
            <div className="flex-1 rounded-3xl border border-zinc-800 bg-zinc-900 p-5">
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                  {phrase.level}
                </span>
                <button
                  type="button"
                  onClick={() => void speakEnglish(phrase.en, settings)}
                  className="flex items-center gap-1 rounded-xl bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200"
                >
                  <Volume2 className="h-4 w-4 text-amber-400" />
                  Слушать
                </button>
              </div>

              <div className="mt-5 text-2xl font-bold text-zinc-100">{phrase.en}</div>

              {phrase.quote && (
                <button
                  type="button"
                  onClick={() => void speakEnglish(phrase.quote, settings)}
                  className="mt-4 block w-full rounded-2xl border border-zinc-800 bg-zinc-950/70 p-3.5 text-left text-xs leading-relaxed text-zinc-300"
                >
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Цитата из источника (тап — озвучить)
                  </div>
                  «{phrase.quote}»
                </button>
              )}

              {showAnswer ? (
                <div className="mt-4 space-y-2 border-t border-zinc-800 pt-4">
                  <div className="text-lg font-bold text-emerald-300">{phrase.ru}</div>
                  <p className="text-xs leading-relaxed text-zinc-400">{phrase.nuance}</p>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowAnswer(true)}
                  className="mt-5 w-full rounded-2xl border border-dashed border-zinc-700 py-3 text-xs font-semibold text-zinc-300 active:bg-zinc-800"
                >
                  Показать перевод и нюанс
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={drillIdx === 0}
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
                    <Check className="h-4 w-4" />
                    Сохранено в FSRS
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
                  if (drillIdx + 1 < total) {
                    setDrillIdx((i) => i + 1)
                    setShowAnswer(false)
                  } else {
                    onContentDrillCompleted()
                    setActivePack(null)
                  }
                }}
                className="flex h-12 items-center gap-1 rounded-2xl bg-amber-500 px-4 text-xs font-bold text-zinc-950"
              >
                {drillIdx + 1 < total ? (
                  <>
                    Дальше
                    <ChevronRight className="h-4 w-4" />
                  </>
                ) : (
                  'Готово → Смотреть!'
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="h-full space-y-4 overflow-y-auto px-3 py-3">
      {/* Extractor Card */}
      <div className="rounded-3xl border border-zinc-800 bg-zinc-900 p-4">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
            <Film className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-zinc-100">Pre-Watch / Разбор контента</h2>
            <p className="text-[11px] text-zinc-400">
              Загрузи .srt серии «Менталиста» или вставь пост Reddit / транскрипт ролика про тачки.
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
            placeholder="Название (напр. The Mentalist S01E01)"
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
          rows={5}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder="Вставь сюда английские субтитры, транскрипт YouTube или ветку с Reddit (таймкоды вырежутся сами)..."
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
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-500 py-3 text-sm font-bold text-zinc-950 active:bg-amber-400 disabled:opacity-40"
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

      {/* Saved Content Packs */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
            Твои разборы ({packs.length})
          </h3>
        </div>

        {packs.length === 0 ? (
          <div className="rounded-2xl border border-zinc-800/80 bg-zinc-900/40 p-5 text-center text-xs text-zinc-500">
            <FileText className="mx-auto mb-2 h-6 w-6 opacity-50" />
            Пока пусто. Скачай английские субтитры (.srt) первой серии «Менталиста» с OpenSubtitles
            на iPhone и загрузи сюда — за 5 минут прогонишь фразы и посмотришь серию без боли.
          </div>
        ) : (
          packs.map((pack) => (
            <div
              key={pack.id}
              className="flex items-center justify-between gap-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-3.5"
            >
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-bold text-zinc-100">{pack.title}</div>
                <div className="mt-0.5 text-[11px] text-zinc-400">
                  {SOURCE_LABELS[pack.sourceType]} • {pack.phrases.length} фраз
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setActivePack(pack)
                    setDrillIdx(0)
                    setShowAnswer(false)
                  }}
                  className="flex items-center gap-1 rounded-xl bg-amber-500 px-3 py-2 text-xs font-bold text-zinc-950"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Прогон
                </button>
                <button
                  type="button"
                  onClick={() => deletePack(pack.id)}
                  className="rounded-xl p-2 text-zinc-500 active:text-rose-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
