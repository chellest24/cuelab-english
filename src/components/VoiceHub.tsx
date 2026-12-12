import { useState } from 'react'
import { ArrowLeft, ArrowRight, Award, Ear, Flame, Headphones, Mic } from 'lucide-react'
import type {
  AppRoute,
  AppSettings,
  IeltsDraftState,
  IeltsHistoryEntry,
  VocabCard,
  VocabCategory,
  VoiceSessionsMap,
} from '../types'
import { BlindListeningView } from './BlindListeningView'
import { IeltsTab } from './IeltsTab'
import { VoiceTab } from './VoiceTab'

interface VoiceHubProps {
  routeSub?: string
  routeParam?: string
  sessions: VoiceSessionsMap
  cards: VocabCard[]
  ieltsDraft: IeltsDraftState
  ieltsHistory: IeltsHistoryEntry[]
  settings: AppSettings
  onUpdateSessions: (next: VoiceSessionsMap) => void
  onUpdateSettings: (next: AppSettings) => void
  onUpdateIeltsDraft: (next: IeltsDraftState) => void
  onRecordIeltsHistory: (entry: IeltsHistoryEntry) => void
  onNavigate: (route: AppRoute) => void
  onSavePhrase: (phrase: {
    en: string
    ru: string
    nuance: string
    examples: string[]
    category: VocabCategory
    source: string
  }) => boolean
  onVoiceTurnCompleted: () => void
  onIeltsCompleted: () => void
  onContentDrillCompleted: () => void
  onOpenSettings: () => void
  onNotify: (kind: 'success' | 'error' | 'info', text: string) => void
}

export function VoiceHub({
  routeSub,
  routeParam,
  sessions,
  cards,
  ieltsDraft,
  ieltsHistory,
  settings,
  onUpdateSessions,
  onUpdateSettings,
  onUpdateIeltsDraft,
  onRecordIeltsHistory,
  onNavigate,
  onSavePhrase,
  onVoiceTurnCompleted,
  onIeltsCompleted,
  onContentDrillCompleted,
  onOpenSettings,
  onNotify,
}: VoiceHubProps) {
  const [listenMode, setListenMode] = useState<'blind' | 'shadow'>(
    routeSub === 'shadow' ? 'shadow' : 'blind',
  )

  // 1. IELTS Speaking & Writing
  if (routeSub === 'ielts') {
    return (
      <IeltsTab
        routeSub={routeParam}
        draft={ieltsDraft}
        history={ieltsHistory}
        settings={settings}
        onUpdateDraft={onUpdateIeltsDraft}
        onRecordHistory={onRecordIeltsHistory}
        onNavigate={onNavigate}
        onSavePhrase={onSavePhrase}
        onIeltsCompleted={onIeltsCompleted}
        onOpenSettings={onOpenSettings}
        onNotify={onNotify}
        onBack={() => onNavigate({ tab: 'voice' })}
      />
    )
  }

  // 2. Listening + A/B Echo ($0 offline!)
  if (routeSub === 'listen' || routeSub === 'shadow') {
    const active = routeSub === 'shadow' ? 'shadow' : listenMode
    return (
      <div className="flex h-full flex-col">
        <div className="flex shrink-0 items-center gap-2 border-b border-zinc-800/80 bg-zinc-950/90 px-3 py-2.5">
          <button
            type="button"
            onClick={() => onNavigate({ tab: 'voice' })}
            className="flex shrink-0 items-center gap-1 rounded-xl bg-zinc-900 px-2.5 py-2 text-xs font-semibold text-zinc-200 ring-1 ring-zinc-800 active:bg-zinc-800"
          >
            <ArrowLeft className="h-4 w-4" />
            Режимы
          </button>
          <div className="grid flex-1 grid-cols-2 gap-1 rounded-xl bg-zinc-900 p-1">
            <button
              type="button"
              onClick={() => {
                setListenMode('blind')
                onNavigate({ tab: 'voice', sub: 'listen' })
              }}
              className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-bold ${
                active === 'blind' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
              }`}
            >
              <Ear className="h-3.5 w-3.5" />
              Слепой слух
            </button>
            <button
              type="button"
              onClick={() => {
                setListenMode('shadow')
                onNavigate({ tab: 'voice', sub: 'shadow' })
              }}
              className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-bold ${
                active === 'shadow' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
              }`}
            >
              <Headphones className="h-3.5 w-3.5" />
              A/B Эхо
            </button>
          </div>
        </div>

        {active === 'blind' ? (
          <BlindListeningView
            settings={settings}
            onUpdateSettings={onUpdateSettings}
            onSavePhrase={onSavePhrase}
            onCompleted={onContentDrillCompleted}
            onNotify={onNotify}
          />
        ) : (
          <div className="min-h-0 flex-1">
            <VoiceTab
              routeSub="shadow"
              hideModeBar
              sessions={sessions}
              cards={cards}
              settings={settings}
              onUpdateSessions={onUpdateSessions}
              onUpdateSettings={onUpdateSettings}
              onNavigate={onNavigate}
              onSavePhrase={onSavePhrase}
              onVoiceTurnCompleted={onVoiceTurnCompleted}
              onOpenSettings={onOpenSettings}
              onNotify={onNotify}
            />
          </div>
        )}
      </div>
    )
  }

  // 3. Direct voice sparring modes (Saint Louis / Sound Eng / Debate / Free Talk)
  if (
    routeSub === 'saint-louis' ||
    routeSub === 'sound-eng' ||
    routeSub === 'debate' ||
    routeSub === 'free-talk'
  ) {
    const allowedModes: Array<'saint-louis' | 'sound-eng' | 'debate' | 'free-talk'> =
      routeSub === 'saint-louis' || routeSub === 'sound-eng'
        ? ['saint-louis', 'sound-eng']
        : ['debate', 'free-talk']

    return (
      <VoiceTab
        routeSub={routeSub}
        allowedModes={allowedModes}
        onBack={() => onNavigate({ tab: 'voice' })}
        sessions={sessions}
        cards={cards}
        settings={settings}
        onUpdateSessions={onUpdateSessions}
        onUpdateSettings={onUpdateSettings}
        onNavigate={onNavigate}
        onSavePhrase={onSavePhrase}
        onVoiceTurnCompleted={onVoiceTurnCompleted}
        onOpenSettings={onOpenSettings}
        onNotify={onNotify}
      />
    )
  }

  const latestBand = ieltsHistory[0]?.overallBand

  // Clean 4-card launcher for #/voice
  return (
    <div className="h-full space-y-3 overflow-y-auto px-3.5 py-4">
      <div>
        <h1 className="text-lg font-extrabold text-zinc-50">Практика речи и слуха</h1>
        <p className="mt-0.5 text-xs text-zinc-400">
          Выбери режим под задачу — внутри сразу микрофон и разбор ошибок.
        </p>
      </div>

      {/* 1. Saint Louis & Sound Engineering */}
      <button
        type="button"
        onClick={() => onNavigate({ tab: 'voice', sub: 'saint-louis' })}
        className="flex w-full items-center gap-3.5 rounded-3xl border border-zinc-800 bg-zinc-900 p-4 text-left transition active:scale-[0.99] active:bg-zinc-800/80"
      >
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400">
          <Mic className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-base font-extrabold text-zinc-100">Saint Louis и Звукореж</div>
          <p className="mt-1 text-xs leading-relaxed text-zinc-400">
            Собеседование в Рим + объяснение микса, эквализации и студийного сетапа вслух.
          </p>
        </div>
        <ArrowRight className="h-5 w-5 shrink-0 text-zinc-500" />
      </button>

      {/* 2. IELTS Speaking & Writing */}
      <button
        type="button"
        onClick={() => onNavigate({ tab: 'voice', sub: 'ielts', param: 'speaking' })}
        className="flex w-full items-center gap-3.5 rounded-3xl border border-zinc-800 bg-zinc-900 p-4 text-left transition active:scale-[0.99] active:bg-zinc-800/80"
      >
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-400">
          <Award className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-base font-extrabold text-zinc-100">IELTS Speaking & Writing</span>
            {latestBand !== undefined && (
              <span className="rounded-full bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-sky-300">
                Band {latestBand.toFixed(1)}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-zinc-400">
            Таймер Part 2 (2 мин), Writing Task 2 с офлайн-чеком и строгая оценка по баллам.
          </p>
        </div>
        <ArrowRight className="h-5 w-5 shrink-0 text-zinc-500" />
      </button>

      {/* 3. Debate & Free Talk */}
      <button
        type="button"
        onClick={() => onNavigate({ tab: 'voice', sub: 'debate' })}
        className="flex w-full items-center gap-3.5 rounded-3xl border border-zinc-800 bg-zinc-900 p-4 text-left transition active:scale-[0.99] active:bg-zinc-800/80"
      >
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-400">
          <Flame className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-base font-extrabold text-zinc-100">🔥 Спор, Тачки и Менталист</div>
          <p className="mt-1 text-xs leading-relaxed text-zinc-400">
            Жёсткие споры (аналог vs цифра, Reddit-срачи, пожар на площадке) и трёп про кино/тачки.
          </p>
        </div>
        <ArrowRight className="h-5 w-5 shrink-0 text-zinc-500" />
      </button>

      {/* 4. Blind Listening & A/B Echo ($0) */}
      <button
        type="button"
        onClick={() => onNavigate({ tab: 'voice', sub: 'listen' })}
        className="flex w-full items-center gap-3.5 rounded-3xl border border-zinc-800 bg-zinc-900 p-4 text-left transition active:scale-[0.99] active:bg-zinc-800/80"
      >
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
          <Ear className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-base font-extrabold text-zinc-100">Слух и A/B Эхо</span>
            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
              0$
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-zinc-400">
            12 быстрых реплик без текста (Connected Speech) + запись себя против диктора.
          </p>
        </div>
        <ArrowRight className="h-5 w-5 shrink-0 text-zinc-500" />
      </button>
    </div>
  )
}
