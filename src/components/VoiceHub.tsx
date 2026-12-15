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
  onNavigate: (route: AppRoute, options?: { replace?: boolean }) => void
  onGoBack: (fallback: AppRoute) => void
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
  onGoBack,
  onSavePhrase,
  onVoiceTurnCompleted,
  onIeltsCompleted,
  onContentDrillCompleted,
  onOpenSettings,
  onNotify,
}: VoiceHubProps) {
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
        onBack={() => onGoBack({ tab: 'voice' })}
      />
    )
  }

  // 2. Listening + A/B Echo ($0 offline!) — synced directly with routeSub, zero stale state
  if (routeSub === 'listen' || routeSub === 'shadow') {
    const active = routeSub === 'shadow' ? 'shadow' : 'blind'
    return (
      <div className="flex h-full flex-col">
        <div className="flex shrink-0 items-center gap-2 border-b border-[#1E2332] bg-[#0B0D13]/95 px-3.5 py-2.5">
          <button
            type="button"
            onClick={() => onGoBack({ tab: 'voice' })}
            className="flex h-10 shrink-0 items-center gap-1 rounded-xl border border-[#252B3B] bg-[#151924] px-3 text-xs font-semibold text-[#E2E8F0] active:bg-[#1E2436]"
          >
            <ArrowLeft className="h-4 w-4" />
            Назад
          </button>
          <div className="grid flex-1 grid-cols-2 gap-1 rounded-xl border border-[#1E2332] bg-[#121620] p-1">
            <button
              type="button"
              onClick={() => onNavigate({ tab: 'voice', sub: 'listen' }, { replace: true })}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition ${
                active === 'blind' ? 'bg-[#F5A623] text-[#0B0D13]' : 'text-[#94A3B8]'
              }`}
            >
              <Ear className="h-3.5 w-3.5" />
              Слепой слух
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ tab: 'voice', sub: 'shadow' }, { replace: true })}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-bold transition ${
                active === 'shadow' ? 'bg-[#F5A623] text-[#0B0D13]' : 'text-[#94A3B8]'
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

  // 3. Direct voice sparring modes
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
        onBack={() => onGoBack({ tab: 'voice' })}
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
    <div className="h-full space-y-3.5 overflow-y-auto px-4 py-4">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-[#F8FAFC]">
          Практика речи и слуха
        </h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          Выбери режим — внутри сразу микрофон и разбор ошибок.
        </p>
      </div>

      {/* 1. Saint Louis & Sound Engineering */}
      <button
        type="button"
        onClick={() => onNavigate({ tab: 'voice', sub: 'saint-louis' })}
        className="flex w-full items-center gap-4 rounded-3xl border border-[#252B3B] bg-[#151924] p-4 text-left shadow-md shadow-black/20 transition active:scale-[0.99] active:bg-[#1C2130]"
      >
        <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-[#F5A623]/15 text-[#F5A623]">
          <Mic className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-base font-extrabold text-[#F8FAFC]">Saint Louis и Звукореж</div>
          <p className="mt-1 text-sm leading-relaxed text-[#94A3B8]">
            Собеседование в Рим + объяснение микса, эквализации и сетапа вслух.
          </p>
        </div>
        <ArrowRight className="h-5 w-5 shrink-0 text-[#64748B]" />
      </button>

      {/* 2. IELTS Speaking & Writing */}
      <button
        type="button"
        onClick={() => onNavigate({ tab: 'voice', sub: 'ielts', param: 'speaking' })}
        className="flex w-full items-center gap-4 rounded-3xl border border-[#252B3B] bg-[#151924] p-4 text-left shadow-md shadow-black/20 transition active:scale-[0.99] active:bg-[#1C2130]"
      >
        <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-400">
          <Award className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-extrabold text-[#F8FAFC]">IELTS Speaking & Writing</span>
            {latestBand !== undefined && (
              <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-sky-300">
                Band {latestBand.toFixed(1)}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm leading-relaxed text-[#94A3B8]">
            Таймер Part 2 (2 мин), Writing Task 2 и строгая оценка по баллам.
          </p>
        </div>
        <ArrowRight className="h-5 w-5 shrink-0 text-[#64748B]" />
      </button>

      {/* 3. Debate & Free Talk */}
      <button
        type="button"
        onClick={() => onNavigate({ tab: 'voice', sub: 'debate' })}
        className="flex w-full items-center gap-4 rounded-3xl border border-[#252B3B] bg-[#151924] p-4 text-left shadow-md shadow-black/20 transition active:scale-[0.99] active:bg-[#1C2130]"
      >
        <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-400">
          <Flame className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-base font-extrabold text-[#F8FAFC]">
            🔥 Спор, Тачки и Менталист
          </div>
          <p className="mt-1 text-sm leading-relaxed text-[#94A3B8]">
            Споры (аналог vs цифра, Reddit, пожар на площадке) и свободный трёп.
          </p>
        </div>
        <ArrowRight className="h-5 w-5 shrink-0 text-[#64748B]" />
      </button>

      {/* 4. Blind Listening & A/B Echo ($0) */}
      <button
        type="button"
        onClick={() => onNavigate({ tab: 'voice', sub: 'listen' })}
        className="flex w-full items-center gap-4 rounded-3xl border border-[#252B3B] bg-[#151924] p-4 text-left shadow-md shadow-black/20 transition active:scale-[0.99] active:bg-[#1C2130]"
      >
        <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
          <Ear className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-extrabold text-[#F8FAFC]">Слух и A/B Эхо</span>
            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-300">
              0$
            </span>
          </div>
          <p className="mt-1 text-sm leading-relaxed text-[#94A3B8]">
            12 быстрых реплик без текста (Connected Speech) + запись себя против диктора.
          </p>
        </div>
        <ArrowRight className="h-5 w-5 shrink-0 text-[#64748B]" />
      </button>
    </div>
  )
}
