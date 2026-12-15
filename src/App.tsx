import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, CheckSquare, Mic, Settings } from 'lucide-react'
import { LearnHub } from './components/LearnHub'
import { SettingsModal } from './components/SettingsModal'
import { ToastBanner, type ToastItem } from './components/Toast'
import { TodayTab } from './components/TodayTab'
import { VoiceHub } from './components/VoiceHub'
import { buildStarterGrammarTopics } from './data/grammarTopics'
import { buildStarterDeck } from './data/starterDeck'
import { buildStarterContentPacks } from './data/starterPacks'
import { stopSpeaking } from './lib/audio'
import { normalizePhraseKey } from './lib/diagnostics'
import { buildDailyReviewQueue, createInitialFsrsState } from './lib/fsrs'
import { useHashRoute } from './lib/router'
import {
  createDefaultVoiceSessions,
  DEFAULT_IELTS_DRAFT,
  DEFAULT_SETTINGS,
  loadAllData,
  saveCards,
  saveContentPacks,
  saveDailyStats,
  saveGrammarTopics,
  saveIeltsDraft,
  saveIeltsHistory,
  saveSettings,
  saveVoiceCapsules,
  saveVoiceSessions,
  todayKey,
} from './lib/storage'
import type {
  AppBackup,
  AppSettings,
  ContentPack,
  DailyStats,
  GrammarTopic,
  IeltsDraftState,
  IeltsHistoryEntry,
  MainTab,
  VocabCard,
  VocabCategory,
  VoiceCapsuleEntry,
  VoiceSessionsMap,
} from './types'

export default function App() {
  const { route, navigate, goBack } = useHashRoute()

  const [loaded, setLoaded] = useState(false)
  const [cards, setCards] = useState<VocabCard[]>([])
  const [grammarTopics, setGrammarTopics] = useState<GrammarTopic[]>([])
  const [contentPacks, setContentPacks] = useState<ContentPack[]>([])
  const [dailyStats, setDailyStats] = useState<DailyStats[]>([])
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [voiceSessions, setVoiceSessions] = useState<VoiceSessionsMap>(() =>
    createDefaultVoiceSessions(),
  )
  const [voiceCapsules, setVoiceCapsules] = useState<VoiceCapsuleEntry[]>([])
  const [ieltsHistory, setIeltsHistory] = useState<IeltsHistoryEntry[]>([])
  const [ieltsDraft, setIeltsDraft] = useState<IeltsDraftState>(DEFAULT_IELTS_DRAFT)
  const [showSettings, setShowSettings] = useState(false)
  const [toast, setToast] = useState<ToastItem | null>(null)
  const toastTimerRef = useRef<number | null>(null)

  const notify = useCallback((kind: ToastItem['kind'], text: string) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    setToast({ id: Date.now(), kind, text })
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600)
  }, [])

  useEffect(() => {
    void loadAllData(
      buildStarterDeck(),
      buildStarterContentPacks(),
      buildStarterGrammarTopics(),
    ).then((data) => {
      setCards(data.cards)
      setGrammarTopics(data.grammarTopics)
      setContentPacks(data.contentPacks)
      setDailyStats(data.dailyStats)
      setSettings(data.settings)
      setVoiceSessions(data.voiceSessions)
      setVoiceCapsules(data.voiceCapsules)
      setIeltsHistory(data.ieltsHistory)
      setIeltsDraft(data.ieltsDraft)
      setLoaded(true)
    })
  }, [])

  const updateCards = (next: VocabCard[]) => {
    setCards(next)
    void saveCards(next)
  }

  const updateGrammarTopics = (next: GrammarTopic[]) => {
    setGrammarTopics(next)
    void saveGrammarTopics(next)
  }

  const updatePacks = (next: ContentPack[]) => {
    setContentPacks(next)
    void saveContentPacks(next)
  }

  const updateSettings = (next: AppSettings) => {
    setSettings(next)
    void saveSettings(next)
  }

  const updateVoiceSessions = (next: VoiceSessionsMap) => {
    setVoiceSessions(next)
    void saveVoiceSessions(next)
  }

  const updateVoiceCapsules = (next: VoiceCapsuleEntry[]) => {
    setVoiceCapsules(next)
    void saveVoiceCapsules(next)
  }

  const handleStartVoiceTopic = (prompt: string) => {
    updateVoiceSessions({
      ...voiceSessions,
      'free-talk': [
        {
          id: `topic-${Date.now()}`,
          role: 'interviewer',
          text: prompt,
          timestamp: Date.now(),
        },
      ],
    })
    navigate({ tab: 'voice', sub: 'free-talk' })
  }

  const updateIeltsDraft = (next: IeltsDraftState) => {
    setIeltsDraft(next)
    void saveIeltsDraft(next)
  }

  const recordIeltsHistory = (entry: IeltsHistoryEntry) => {
    const next = [entry, ...ieltsHistory].slice(0, 50)
    setIeltsHistory(next)
    void saveIeltsHistory(next)
  }

  // Stop any ongoing TTS when switching tabs/sections so audio never bleeds across screens
  useEffect(() => {
    stopSpeaking()
  }, [route.tab, route.sub])

  const bumpTodayStat = (fields: Partial<Record<keyof Omit<DailyStats, 'date'>, number>>) => {
    const key = todayKey()
    setDailyStats((prev) => {
      const existing = prev.find((d) => d.date === key)
      const base: DailyStats = existing ?? {
        date: key,
        reviews: 0,
        newLearned: 0,
        grammarAnswered: 0,
        voiceTurns: 0,
        ieltsDrills: 0,
        contentDrills: 0,
      }
      const updatedRow: DailyStats = {
        ...base,
        reviews: base.reviews + (fields.reviews ?? 0),
        newLearned: base.newLearned + (fields.newLearned ?? 0),
        grammarAnswered: (base.grammarAnswered ?? 0) + (fields.grammarAnswered ?? 0),
        voiceTurns: base.voiceTurns + (fields.voiceTurns ?? 0),
        ieltsDrills: base.ieltsDrills + (fields.ieltsDrills ?? 0),
        contentDrills: base.contentDrills + (fields.contentDrills ?? 0),
      }
      const next = existing
        ? prev.map((d) => (d.date === key ? updatedRow : d))
        : [...prev, updatedRow]
      void saveDailyStats(next)
      return next
    })
  }

  const handleSavePhrase = (phrase: {
    en: string
    ru: string
    nuance: string
    examples: string[]
    category: VocabCategory
    source: string
  }): boolean => {
    const targetKey = normalizePhraseKey(phrase.en)
    const exists = cards.some(
      (c) => !c.deletedAt && normalizePhraseKey(c.en) === targetKey,
    )
    if (exists) return false
    const newCard: VocabCard = {
      id: `card-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      en: phrase.en.trim(),
      ru: phrase.ru.trim(),
      nuance: phrase.nuance.trim(),
      examples: phrase.examples,
      category: phrase.category,
      source: phrase.source,
      createdAt: Date.now(),
      stage: 0,
      fsrs: createInitialFsrsState(),
    }
    updateCards([newCard, ...cards])
    return true
  }

  const handleRestoreBackup = (backup: AppBackup) => {
    updateCards(backup.cards)
    if (Array.isArray(backup.grammarTopics)) updateGrammarTopics(backup.grammarTopics)
    if (Array.isArray(backup.contentPacks)) updatePacks(backup.contentPacks)
    if (Array.isArray(backup.dailyStats)) {
      setDailyStats(backup.dailyStats)
      void saveDailyStats(backup.dailyStats)
    }
    if (Array.isArray(backup.ieltsHistory)) {
      setIeltsHistory(backup.ieltsHistory)
      void saveIeltsHistory(backup.ieltsHistory)
    }
    if (backup.settings) {
      updateSettings({
        ...settings,
        ...backup.settings,
        apiKey: settings.apiKey,
        supadataKey: settings.supadataKey,
      })
    }
    notify('success', 'Бэкап восстановлен')
  }

  const todayStat = useMemo(() => {
    const key = todayKey()
    return (
      dailyStats.find((d) => d.date === key) ?? {
        date: key,
        reviews: 0,
        newLearned: 0,
        grammarAnswered: 0,
        voiceTurns: 0,
        ieltsDrills: 0,
        contentDrills: 0,
      }
    )
  }, [dailyStats])

  const dailyQueueCount = useMemo(
    () => buildDailyReviewQueue(cards, settings.dailyNewLimit, todayStat.newLearned).queue.length,
    [cards, settings.dailyNewLimit, todayStat.newLearned],
  )

  const daysLeft = useMemo(() => {
    const target = new Date(settings.deadlineDate)
    if (Number.isNaN(target.getTime())) return null
    return Math.max(0, Math.ceil((target.getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
  }, [settings.deadlineDate])

  if (!loaded) {
    return (
      <div className="flex h-full items-center justify-center bg-[#0B0D13] font-mono text-xs text-[#94A3B8]">
        CueLab...
      </div>
    )
  }

  const navItems: Array<{ id: MainTab; label: string; Icon: typeof Mic; badge: number }> = [
    { id: 'plan', label: 'План', Icon: CheckSquare, badge: 0 },
    { id: 'learn', label: 'Учить', Icon: BookOpen, badge: dailyQueueCount },
    { id: 'voice', label: 'Голос', Icon: Mic, badge: 0 },
  ]

  return (
    <div className="mx-auto flex h-dvh max-w-xl flex-col bg-[#0B0D13] text-[#F4F6FB]">
      <ToastBanner toast={toast} />

      {/* Crisp minimal header */}
      <header className="safe-top flex shrink-0 items-center justify-between border-b border-[#1E2332] bg-[#0B0D13]/92 px-4 pb-3 backdrop-blur-xl">
        <button
          type="button"
          onClick={() => navigate({ tab: 'plan' })}
          className="flex items-center gap-3 text-left"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#F5A623] to-[#FF8C1A] font-mono text-sm font-black text-[#0B0D13] shadow-md shadow-[#F5A623]/20">
            CL
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-extrabold tracking-tight text-[#F8FAFC]">
                CueLab
              </span>
              {daysLeft !== null && (
                <span className="rounded-lg border border-[#252B3B] bg-[#151924] px-2 py-0.5 font-mono text-[11px] font-bold text-[#FCD34D]">
                  {daysLeft}д до Рима
                </span>
              )}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-[#94A3B8]">
              {todayStat.reviews} слов · {todayStat.grammarAnswered ?? 0} грамм ·{' '}
              {todayStat.voiceTurns} голос
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setShowSettings(true)}
          className={`flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition active:scale-95 ${
            settings.apiKey.trim()
              ? 'border-[#252B3B] bg-[#151924] text-[#E2E8F0]'
              : 'border-[#F5A623]/50 bg-[#F5A623]/12 text-[#FCD34D]'
          }`}
          title="Настройки"
        >
          <span
            className={`h-2 w-2 rounded-full ${
              settings.apiKey.trim() ? 'bg-emerald-400' : 'animate-pulse bg-[#F5A623]'
            }`}
          />
          <span className="font-mono text-[11px]">
            {settings.apiKey.trim() ? 'API' : 'Ключ'}
          </span>
          <Settings className="h-3.5 w-3.5" />
        </button>
      </header>

      {/* Active route view */}
      <main className="min-h-0 flex-1 overflow-hidden">
        {route.tab === 'plan' && (
          <TodayTab
            cards={cards}
            grammarTopics={grammarTopics}
            dailyStats={dailyStats}
            ieltsHistory={ieltsHistory}
            voiceCapsules={voiceCapsules}
            settings={settings}
            onUpdateVoiceCapsules={updateVoiceCapsules}
            onNavigate={navigate}
            onOpenSettings={() => setShowSettings(true)}
            onNotify={notify}
          />
        )}
        {route.tab === 'learn' && (
          <LearnHub
            routeSub={route.sub}
            routeParam={route.param}
            cards={cards}
            newLearnedToday={todayStat.newLearned}
            grammarTopics={grammarTopics}
            contentPacks={contentPacks}
            settings={settings}
            onUpdateCards={updateCards}
            onUpdateGrammarTopics={updateGrammarTopics}
            onUpdatePacks={updatePacks}
            onNavigate={navigate}
            onGoBack={goBack}
            onReviewCompleted={(wasNew) =>
              bumpTodayStat({ reviews: 1, newLearned: wasNew ? 1 : 0 })
            }
            onGrammarAnswered={() => bumpTodayStat({ grammarAnswered: 1 })}
            onContentDrillCompleted={() => bumpTodayStat({ contentDrills: 1 })}
            onStartVoiceTopic={handleStartVoiceTopic}
            onSavePhrase={handleSavePhrase}
            onOpenSettings={() => setShowSettings(true)}
            onNotify={notify}
          />
        )}
        {route.tab === 'voice' && (
          <VoiceHub
            routeSub={route.sub}
            routeParam={route.param}
            sessions={voiceSessions}
            cards={cards}
            ieltsDraft={ieltsDraft}
            ieltsHistory={ieltsHistory}
            settings={settings}
            onUpdateSessions={updateVoiceSessions}
            onUpdateSettings={updateSettings}
            onUpdateIeltsDraft={updateIeltsDraft}
            onRecordIeltsHistory={recordIeltsHistory}
            onNavigate={navigate}
            onGoBack={goBack}
            onSavePhrase={handleSavePhrase}
            onVoiceTurnCompleted={() => bumpTodayStat({ voiceTurns: 1 })}
            onIeltsCompleted={() => bumpTodayStat({ ieltsDrills: 1 })}
            onContentDrillCompleted={() => bumpTodayStat({ contentDrills: 1 })}
            onOpenSettings={() => setShowSettings(true)}
            onNotify={notify}
          />
        )}
      </main>

      {/* Ultra-clean 3-tab bottom bar */}
      <nav className="safe-bottom shrink-0 border-t border-[#1E2332] bg-[#0B0D13]/95 px-3 pt-2 backdrop-blur-xl">
        <div className="grid grid-cols-3 gap-2">
          {navItems.map(({ id, label, Icon, badge }) => {
            const active = route.tab === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigate({ tab: id })}
                className={`relative flex flex-col items-center justify-center rounded-2xl py-2 transition active:scale-95 ${
                  active
                    ? 'bg-[#171C2A] text-[#F5A623] ring-1 ring-[#F5A623]/30'
                    : 'text-[#8B95A8] active:text-[#E2E8F0]'
                }`}
              >
                <div className="relative">
                  <Icon className="h-5 w-5" />
                  {badge > 0 && (
                    <span className="absolute -top-1.5 -right-3.5 min-w-[20px] rounded-full bg-[#F5A623] px-1.5 text-center font-mono text-[10px] font-black text-[#0B0D13]">
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                </div>
                <span className="mt-1 text-xs font-bold">{label}</span>
              </button>
            )
          })}
        </div>
      </nav>

      {showSettings && (
        <SettingsModal
          settings={settings}
          cards={cards}
          grammarTopics={grammarTopics}
          contentPacks={contentPacks}
          dailyStats={dailyStats}
          ieltsHistory={ieltsHistory}
          onSaveSettings={(next) => {
            updateSettings(next)
            notify('success', 'Настройки сохранены')
          }}
          onRestoreBackup={handleRestoreBackup}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  )
}
