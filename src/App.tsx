import { useEffect, useMemo, useState } from 'react'
import { Award, BookOpen, Film, Mic, Settings } from 'lucide-react'
import { ContentTab } from './components/ContentTab'
import { IeltsTab } from './components/IeltsTab'
import { SettingsModal } from './components/SettingsModal'
import { VocabTab } from './components/VocabTab'
import { VoiceTab } from './components/VoiceTab'
import { buildStarterDeck } from './data/starterDeck'
import { createInitialFsrsState, isCardDue } from './lib/fsrs'
import {
  DEFAULT_SETTINGS,
  loadAllData,
  saveCards,
  saveContentPacks,
  saveDailyStats,
  saveSettings,
  todayKey,
} from './lib/storage'
import type {
  AppBackup,
  AppSettings,
  ContentPack,
  DailyStats,
  VocabCard,
  VocabCategory,
} from './types'

type MainTab = 'voice' | 'vocab' | 'content' | 'ielts'

export default function App() {
  const [loaded, setLoaded] = useState(false)
  const [tab, setTab] = useState<MainTab>('voice')
  const [cards, setCards] = useState<VocabCard[]>([])
  const [contentPacks, setContentPacks] = useState<ContentPack[]>([])
  const [dailyStats, setDailyStats] = useState<DailyStats[]>([])
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [showSettings, setShowSettings] = useState(false)

  useEffect(() => {
    void loadAllData(buildStarterDeck()).then((data) => {
      setCards(data.cards)
      setContentPacks(data.contentPacks)
      setDailyStats(data.dailyStats)
      setSettings(data.settings)
      setLoaded(true)
    })
  }, [])

  const updateCards = (next: VocabCard[]) => {
    setCards(next)
    void saveCards(next)
  }

  const updatePacks = (next: ContentPack[]) => {
    setContentPacks(next)
    void saveContentPacks(next)
  }

  const updateSettings = (next: AppSettings) => {
    setSettings(next)
    void saveSettings(next)
  }

  const bumpTodayStat = (field: keyof Omit<DailyStats, 'date'>) => {
    const key = todayKey()
    const existing = dailyStats.find((d) => d.date === key)
    const next = existing
      ? dailyStats.map((d) => (d.date === key ? { ...d, [field]: d[field] + 1 } : d))
      : [
          ...dailyStats,
          {
            date: key,
            reviews: 0,
            voiceTurns: 0,
            ieltsDrills: 0,
            contentDrills: 0,
            [field]: 1,
          },
        ]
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
  }) => {
    const exists = cards.some(
      (c) => !c.deletedAt && c.en.trim().toLowerCase() === phrase.en.trim().toLowerCase(),
    )
    if (exists) return
    const newCard: VocabCard = {
      id: `card-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      en: phrase.en.trim(),
      ru: phrase.ru.trim(),
      nuance: phrase.nuance.trim(),
      examples: phrase.examples,
      category: phrase.category,
      source: phrase.source,
      createdAt: Date.now(),
      fsrs: createInitialFsrsState(),
    }
    updateCards([newCard, ...cards])
  }

  const handleRestoreBackup = (backup: AppBackup) => {
    updateCards(backup.cards)
    if (Array.isArray(backup.contentPacks)) updatePacks(backup.contentPacks)
    if (Array.isArray(backup.dailyStats)) {
      setDailyStats(backup.dailyStats)
      void saveDailyStats(backup.dailyStats)
    }
    if (backup.settings) {
      updateSettings({ ...settings, ...backup.settings, apiKey: settings.apiKey })
    }
  }

  const dueCount = useMemo(() => {
    const now = new Date()
    return cards.filter((c) => !c.deletedAt && isCardDue(c.fsrs, now)).length
  }, [cards])

  const todayStat = useMemo(() => {
    const key = todayKey()
    return (
      dailyStats.find((d) => d.date === key) ?? {
        date: key,
        reviews: 0,
        voiceTurns: 0,
        ieltsDrills: 0,
        contentDrills: 0,
      }
    )
  }, [dailyStats])

  const daysLeft = useMemo(() => {
    const target = new Date(settings.deadlineDate)
    if (Number.isNaN(target.getTime())) return null
    const diff = Math.ceil((target.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    return diff
  }, [settings.deadlineDate])

  if (!loaded) {
    return (
      <div className="flex h-full items-center justify-center bg-zinc-950 text-xs text-zinc-500">
        Загрузка CueLab...
      </div>
    )
  }

  return (
    <div className="mx-auto flex h-dvh max-w-xl flex-col bg-zinc-950 text-zinc-100">
      {/* Compact studio header */}
      <header className="safe-top flex shrink-0 items-center justify-between border-b border-zinc-800/80 bg-zinc-950 px-3.5 pb-2.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500 font-mono text-sm font-black text-zinc-950">
            CL
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold tracking-tight">CueLab</span>
              {daysLeft !== null && daysLeft > 0 && (
                <span className="rounded-md bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-400 ring-1 ring-zinc-800">
                  {daysLeft}д до Рима
                </span>
              )}
            </div>
            <div className="text-[10px] text-zinc-500">
              Сегодня: {todayStat.voiceTurns} голос • {todayStat.reviews} FSRS •{' '}
              {todayStat.ieltsDrills} IELTS
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowSettings(true)}
          className={`relative flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 ring-1 ${
            settings.apiKey.trim()
              ? 'text-zinc-300 ring-zinc-800'
              : 'text-amber-400 ring-amber-500/50'
          }`}
          title="Настройки"
        >
          <Settings className="h-4 w-4" />
          {!settings.apiKey.trim() && (
            <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-amber-500" />
          )}
        </button>
      </header>

      {/* Active tab body */}
      <main className="min-h-0 flex-1 overflow-hidden">
        {tab === 'voice' && (
          <VoiceTab
            settings={settings}
            onSavePhrase={handleSavePhrase}
            onVoiceTurnCompleted={() => bumpTodayStat('voiceTurns')}
            onOpenSettings={() => setShowSettings(true)}
          />
        )}
        {tab === 'vocab' && (
          <VocabTab
            cards={cards}
            settings={settings}
            onUpdateCards={updateCards}
            onUpdateSettings={updateSettings}
            onReviewCompleted={() => bumpTodayStat('reviews')}
            onOpenSettings={() => setShowSettings(true)}
          />
        )}
        {tab === 'content' && (
          <ContentTab
            packs={contentPacks}
            settings={settings}
            onUpdatePacks={updatePacks}
            onSavePhrase={handleSavePhrase}
            onContentDrillCompleted={() => bumpTodayStat('contentDrills')}
            onOpenSettings={() => setShowSettings(true)}
          />
        )}
        {tab === 'ielts' && (
          <IeltsTab
            settings={settings}
            onSavePhrase={handleSavePhrase}
            onIeltsCompleted={() => bumpTodayStat('ieltsDrills')}
            onOpenSettings={() => setShowSettings(true)}
          />
        )}
      </main>

      {/* Bottom iPhone tab bar */}
      <nav className="safe-bottom shrink-0 border-t border-zinc-800/90 bg-zinc-950/95 px-2 pt-1.5 backdrop-blur">
        <div className="grid grid-cols-4 gap-1">
          {(
            [
              { id: 'voice', label: 'Голос', Icon: Mic, badge: 0 },
              { id: 'vocab', label: 'Слова', Icon: BookOpen, badge: dueCount },
              { id: 'content', label: 'Контент', Icon: Film, badge: 0 },
              { id: 'ielts', label: 'IELTS', Icon: Award, badge: 0 },
            ] as const
          ).map(({ id, label, Icon, badge }) => {
            const active = tab === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`relative flex flex-col items-center justify-center rounded-2xl py-1.5 transition ${
                  active ? 'bg-amber-500/12 text-amber-400' : 'text-zinc-500 active:text-zinc-300'
                }`}
              >
                <div className="relative">
                  <Icon className="h-5 w-5" />
                  {badge > 0 && (
                    <span className="absolute -top-1.5 -right-3 min-w-[18px] rounded-full bg-amber-500 px-1 text-center text-[10px] font-extrabold text-zinc-950">
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                </div>
                <span className="mt-0.5 text-[10px] font-semibold">{label}</span>
              </button>
            )
          })}
        </div>
      </nav>

      {showSettings && (
        <SettingsModal
          settings={settings}
          cards={cards}
          contentPacks={contentPacks}
          dailyStats={dailyStats}
          onSaveSettings={updateSettings}
          onRestoreBackup={handleRestoreBackup}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  )
}
