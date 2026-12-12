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
  const { route, navigate } = useHashRoute()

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

  const bumpTodayStat = (fields: Partial<Record<keyof Omit<DailyStats, 'date'>, number>>) => {
    const key = todayKey()
    const existing = dailyStats.find((d) => d.date === key)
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
      ? dailyStats.map((d) => (d.date === key ? updatedRow : d))
      : [...dailyStats, updatedRow]
    setDailyStats(next)
    void saveDailyStats(next)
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
      <div className="flex h-full items-center justify-center bg-zinc-950 font-mono text-xs text-zinc-500">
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
    <div className="mx-auto flex h-dvh max-w-xl flex-col bg-zinc-950 text-zinc-100">
      <ToastBanner toast={toast} />

      {/* Clean minimal header */}
      <header className="safe-top flex shrink-0 items-center justify-between border-b border-zinc-800/80 bg-zinc-950/95 px-3.5 pb-2.5 backdrop-blur">
        <button
          type="button"
          onClick={() => navigate({ tab: 'plan' })}
          className="flex items-center gap-2.5 text-left"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500 font-mono text-sm font-black text-zinc-950">
            CL
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold tracking-tight">CueLab</span>
              {daysLeft !== null && (
                <span className="rounded-md bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-400 ring-1 ring-zinc-800">
                  {daysLeft}д до Рима
                </span>
              )}
            </div>
            <div className="font-mono text-[10px] text-zinc-500">
              {todayStat.reviews} слов · {todayStat.grammarAnswered ?? 0} грамм · {todayStat.voiceTurns} голос
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setShowSettings(true)}
          className={`flex h-9 items-center gap-1.5 rounded-xl bg-zinc-900 px-2.5 text-[11px] font-bold ring-1 active:scale-95 ${
            settings.apiKey.trim()
              ? 'text-zinc-300 ring-zinc-800'
              : 'text-amber-300 ring-amber-500/50'
          }`}
          title="Настройки"
        >
          <span
            className={`h-2 w-2 rounded-full ${
              settings.apiKey.trim() ? 'bg-emerald-400' : 'animate-pulse bg-amber-400'
            }`}
          />
          <span className="font-mono text-[10px]">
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
            onSavePhrase={handleSavePhrase}
            onVoiceTurnCompleted={() => bumpTodayStat({ voiceTurns: 1 })}
            onIeltsCompleted={() => bumpTodayStat({ ieltsDrills: 1 })}
            onContentDrillCompleted={() => bumpTodayStat({ contentDrills: 1 })}
            onOpenSettings={() => setShowSettings(true)}
            onNotify={notify}
          />
        )}
      </main>

      {/* Ultra-simple 3-tab bottom bar */}
      <nav className="safe-bottom shrink-0 border-t border-zinc-800/90 bg-zinc-950/95 px-3 pt-1.5 backdrop-blur">
        <div className="grid grid-cols-3 gap-2">
          {navItems.map(({ id, label, Icon, badge }) => {
            const active = route.tab === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigate({ tab: id })}
                className={`relative flex flex-col items-center justify-center rounded-2xl py-2 transition active:scale-95 ${
                  active ? 'bg-amber-500/15 text-amber-400' : 'text-zinc-500 active:text-zinc-300'
                }`}
              >
                <div className="relative">
                  <Icon className="h-5 w-5" />
                  {badge > 0 && (
                    <span className="absolute -top-1.5 -right-3 min-w-[18px] rounded-full bg-amber-500 px-1 text-center font-mono text-[10px] font-black text-zinc-950">
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                </div>
                <span className="mt-0.5 text-[11px] font-bold">{label}</span>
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
