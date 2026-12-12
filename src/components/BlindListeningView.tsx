import { useMemo, useState } from 'react'
import { Volume2 } from 'lucide-react'
import { BLIND_LISTENING_CLIPS } from '../data/immersionLibrary'
import { speakEnglish, unlockAudioPlayback } from '../lib/audio'
import type { AppSettings, VocabCategory } from '../types'

interface BlindListeningViewProps {
  settings: AppSettings
  onUpdateSettings: (next: AppSettings) => void
  onSavePhrase: (phrase: {
    en: string
    ru: string
    nuance: string
    examples: string[]
    category: VocabCategory
    source: string
  }) => boolean
  onCompleted: () => void
  onNotify: (kind: 'success' | 'error' | 'info', text: string) => void
}

export function BlindListeningView({
  settings,
  onUpdateSettings,
  onSavePhrase,
  onCompleted,
  onNotify,
}: BlindListeningViewProps) {
  const [listenIdx, setListenIdx] = useState(0)
  const [listenRevealed, setListenRevealed] = useState(false)
  const [topicFilter, setTopicFilter] = useState<
    'all' | 'mentalist' | 'studio' | 'cars' | 'podcast'
  >('all')
  const [savedSet, setSavedSet] = useState<Record<string, boolean>>({})

  const filteredClips = useMemo(
    () =>
      BLIND_LISTENING_CLIPS.filter((c) => (topicFilter === 'all' ? true : c.topic === topicFilter)),
    [topicFilter],
  )
  const activeClip = filteredClips[listenIdx % Math.max(1, filteredClips.length)]

  if (!activeClip) return null

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 px-3.5 py-3">
      <div className="flex shrink-0 items-center justify-between gap-2">
        <div className="no-scrollbar flex gap-1 overflow-x-auto">
          {(
            [
              { id: 'all', label: 'Все (12)' },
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
                setTopicFilter(t.id)
                setListenIdx(0)
                setListenRevealed(false)
              }}
              className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                topicFilter === t.id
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
              Попробуй разобрать всю реплику на слух, особенно «проглоченные» связки. Потом открой
              расшифровку.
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
                <div className="text-xs font-bold text-amber-300">{activeClip.keyPhrase.en}</div>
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
                    added ? 'Добавлено в Мои слова' : 'Уже есть в словах',
                  )
                }}
                className="shrink-0 rounded-xl bg-amber-500/20 px-2.5 py-1.5 text-[11px] font-bold text-amber-300 disabled:opacity-50"
              >
                {savedSet[activeClip.keyPhrase.en.toLowerCase()] ? '✓ В словах' : '+ В слова'}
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
            Открыть расшифровку
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              setListenIdx((i) => i + 1)
              setListenRevealed(false)
              onCompleted()
            }}
            className="h-12 flex-1 rounded-2xl bg-amber-500 text-sm font-bold text-zinc-950 active:scale-[0.99]"
          >
            Следующая реплика →
          </button>
        )}
      </div>
    </div>
  )
}
