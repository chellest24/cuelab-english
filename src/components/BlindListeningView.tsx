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
    <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 py-3.5">
      <div className="flex shrink-0 items-center justify-between gap-2">
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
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
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold ${
                topicFilter === t.id
                  ? 'bg-[#F8FAFC] text-[#0B0D13]'
                  : 'border border-[#252B3B] bg-[#151924] text-[#94A3B8]'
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
          className="shrink-0 rounded-xl border border-[#252B3B] bg-[#151924] px-3 py-1.5 font-mono text-xs font-bold text-[#FCD34D]"
        >
          {settings.ttsSpeed}x
        </button>
      </div>

      <div
        key={activeClip.id}
        className="animate-card-in flex min-h-0 flex-1 flex-col overflow-y-auto rounded-3xl border border-[#252B3B] bg-[#151924] p-5 shadow-xl shadow-black/30"
      >
        <div className="flex items-center justify-between">
          <span className="rounded-full bg-[#F5A623]/15 px-3 py-1 font-mono text-xs font-bold text-[#FCD34D]">
            СЛЕПОЙ СЛУХ · {(listenIdx % filteredClips.length) + 1}/{filteredClips.length}
          </span>
          <span className="font-mono text-xs text-[#94A3B8]">{activeClip.level}</span>
        </div>

        {!listenRevealed ? (
          <div className="my-auto py-6 text-center">
            <button
              type="button"
              onClick={() => {
                unlockAudioPlayback()
                void speakEnglish(activeClip.text, settings)
              }}
              className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-[#F5A623] text-[#0B0D13] shadow-xl shadow-[#F5A623]/25 active:scale-95"
            >
              <Volume2 className="h-10 w-10" />
            </button>
            <div className="mt-5 text-base font-extrabold text-[#F8FAFC]">
              Послушай без текста ({settings.ttsSpeed}x)
            </div>
            <p className="mt-1.5 text-sm leading-relaxed text-[#94A3B8]">
              Разбери реплику на слух, особенно «проглоченные» связки. Потом открой расшифровку.
            </p>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#94A3B8]">
                Что реально сказали
              </span>
              <button
                type="button"
                onClick={() => {
                  unlockAudioPlayback()
                  void speakEnglish(activeClip.text, settings)
                }}
                className="flex items-center gap-1.5 rounded-xl border border-[#252B3B] bg-[#1C2130] px-3 py-1.5 text-xs font-semibold text-[#FCD34D]"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Ещё раз
              </button>
            </div>

            <p className="select-text text-base font-extrabold leading-relaxed text-[#F8FAFC]">
              «{activeClip.text}»
            </p>

            <div className="rounded-2xl border border-[#F5A623]/30 bg-[#F5A623]/10 p-3.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#FCD34D]">
                Как это звучит на скорости
              </div>
              <p className="mt-1 font-mono text-sm leading-relaxed text-[#FEF3C7]">
                {activeClip.spokenHint}
              </p>
            </div>

            <p className="text-sm leading-relaxed text-[#CBD5E1]">{activeClip.ru}</p>

            <div className="space-y-2">
              {activeClip.reductions.map((r, i) => (
                <div
                  key={i}
                  className="rounded-2xl border border-[#22283A] bg-[#0E1119] px-3.5 py-2.5 text-xs"
                >
                  <span className="text-[#94A3B8]">{r.written}</span>{' '}
                  <span className="text-[#475569]">→</span>{' '}
                  <span className="font-mono font-bold text-emerald-300">{r.spoken}</span>
                  <div className="mt-1 text-xs text-[#94A3B8]">{r.note}</div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#22283A] bg-[#0E1119] p-3.5">
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#FCD34D]">{activeClip.keyPhrase.en}</div>
                <div className="text-xs text-[#94A3B8]">{activeClip.keyPhrase.ru}</div>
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
                    added ? 'Добавлено в Словарь' : 'Уже есть в словах',
                  )
                }}
                className="shrink-0 rounded-xl bg-[#F5A623]/15 px-3 py-2 text-xs font-bold text-[#FCD34D] disabled:opacity-50"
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
            className="h-13 flex-1 rounded-2xl bg-[#F5A623] text-[15px] font-extrabold text-[#0B0D13] shadow-lg shadow-[#F5A623]/15 active:scale-[0.99]"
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
            className="h-13 flex-1 rounded-2xl bg-[#F5A623] text-[15px] font-extrabold text-[#0B0D13] shadow-lg shadow-[#F5A623]/15 active:scale-[0.99]"
          >
            Следующая реплика →
          </button>
        )}
      </div>
    </div>
  )
}
