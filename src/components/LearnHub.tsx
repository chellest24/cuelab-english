import { useMemo } from 'react'
import { ArrowRight, Film, Gamepad2, GraduationCap } from 'lucide-react'
import { buildDailyReviewQueue } from '../lib/fsrs'
import type {
  AppRoute,
  AppSettings,
  ContentPack,
  GrammarTopic,
  VocabCard,
  VocabCategory,
} from '../types'
import { ContentTab } from './ContentTab'
import { GrammarTab, getTopicStatusLabel } from './GrammarTab'
import { WordGame, getCardStage } from './WordGame'

interface LearnHubProps {
  routeSub?: string
  routeParam?: string
  cards: VocabCard[]
  newLearnedToday: number
  grammarTopics: GrammarTopic[]
  contentPacks: ContentPack[]
  settings: AppSettings
  onUpdateCards: (next: VocabCard[]) => void
  onUpdateGrammarTopics: (next: GrammarTopic[]) => void
  onUpdatePacks: (next: ContentPack[]) => void
  onNavigate: (route: AppRoute, options?: { replace?: boolean }) => void
  onGoBack: (fallback: AppRoute) => void
  onReviewCompleted: (wasNew: boolean) => void
  onGrammarAnswered: () => void
  onContentDrillCompleted: () => void
  onStartVoiceTopic: (prompt: string) => void
  onSavePhrase: (phrase: {
    en: string
    ru: string
    nuance: string
    examples: string[]
    category: VocabCategory
    source: string
  }) => boolean
  onOpenSettings: () => void
  onNotify: (kind: 'success' | 'error' | 'info', text: string) => void
}

export function LearnHub({
  routeSub,
  routeParam,
  cards,
  newLearnedToday,
  grammarTopics,
  contentPacks,
  settings,
  onUpdateCards,
  onUpdateGrammarTopics,
  onUpdatePacks,
  onNavigate,
  onGoBack,
  onReviewCompleted,
  onGrammarAnswered,
  onContentDrillCompleted,
  onStartVoiceTopic,
  onSavePhrase,
  onOpenSettings,
  onNotify,
}: LearnHubProps) {
  const activeCards = useMemo(() => cards.filter((c) => !c.deletedAt), [cards])
  const queueCount = useMemo(
    () => buildDailyReviewQueue(cards, settings.dailyNewLimit, newLearnedToday).queue.length,
    [cards, settings.dailyNewLimit, newLearnedToday],
  )
  const masteredWords = useMemo(
    () => activeCards.filter((c) => getCardStage(c) >= 4).length,
    [activeCards],
  )
  const primaryGrammar = useMemo(() => {
    return grammarTopics.find((t) => getTopicStatusLabel(t).dueNow) ?? grammarTopics[0] ?? null
  }, [grammarTopics])
  const grammarStatus = primaryGrammar ? getTopicStatusLabel(primaryGrammar) : null

  if (routeSub === 'words') {
    return (
      <WordGame
        cards={cards}
        newLearnedToday={newLearnedToday}
        settings={settings}
        onUpdateCards={onUpdateCards}
        onReviewCompleted={onReviewCompleted}
        onOpenSettings={onOpenSettings}
        onNotify={onNotify}
        onBack={() => onGoBack({ tab: 'learn' })}
        onGoToPlan={() => onNavigate({ tab: 'plan' })}
      />
    )
  }

  if (routeSub === 'grammar') {
    return (
      <GrammarTab
        selectedTopicId={routeParam}
        topics={grammarTopics}
        settings={settings}
        onUpdateTopics={onUpdateGrammarTopics}
        onSelectTopic={(id) =>
          id
            ? onNavigate({ tab: 'learn', sub: 'grammar', param: id })
            : onNavigate({ tab: 'learn', sub: 'grammar' }, { replace: true })
        }
        onGrammarAnswered={onGrammarAnswered}
        onOpenSettings={onOpenSettings}
        onNotify={onNotify}
        onBackToLearn={() => onGoBack({ tab: 'learn' })}
      />
    )
  }

  if (routeSub === 'video') {
    return (
      <ContentTab
        routeParam={routeParam}
        packs={contentPacks}
        settings={settings}
        onUpdatePacks={onUpdatePacks}
        onNavigate={onNavigate}
        onStartVoiceTopic={onStartVoiceTopic}
        onSavePhrase={onSavePhrase}
        onContentDrillCompleted={onContentDrillCompleted}
        onOpenSettings={onOpenSettings}
        onNotify={onNotify}
        onBack={() => onGoBack({ tab: 'learn' })}
      />
    )
  }

  // Clean 3-card launcher for #/learn
  return (
    <div className="h-full space-y-3.5 overflow-y-auto px-4 py-4">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-[#F8FAFC]">Что учим сейчас?</h1>
        <p className="mt-1 text-sm text-[#94A3B8]">
          3 понятных раздела — без лишних меню и вкладок.
        </p>
      </div>

      {/* Card 1: Word Game */}
      <button
        type="button"
        onClick={() => onNavigate({ tab: 'learn', sub: 'words' })}
        className="flex w-full items-center gap-4 rounded-3xl border border-[#252B3B] bg-[#151924] p-4 text-left shadow-md shadow-black/20 transition active:scale-[0.99] active:bg-[#1C2130]"
      >
        <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-[#F5A623]/15 text-[#F5A623]">
          <Gamepad2 className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-extrabold text-[#F8FAFC]">Слова (Игра)</span>
            {queueCount > 0 ? (
              <span className="rounded-full bg-[#F5A623] px-2.5 py-0.5 font-mono text-[11px] font-black text-[#0B0D13]">
                {queueCount} сегодня
              </span>
            ) : (
              <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                Готово ✓
              </span>
            )}
          </div>
          <p className="mt-1 text-sm leading-relaxed text-[#94A3B8]">
            Квиз, контекст, сборка фразы + фильтр по темам и добавление своих слов.
          </p>
          <div className="mt-1.5 font-mono text-xs text-[#64748B]">
            Выучено 4/4: {masteredWords} из {activeCards.length}
          </div>
        </div>
        <ArrowRight className="h-5 w-5 shrink-0 text-[#64748B]" />
      </button>

      {/* Card 2: Grammar / Teacher Materials */}
      <button
        type="button"
        onClick={() => onNavigate({ tab: 'learn', sub: 'grammar' })}
        className="flex w-full items-center gap-4 rounded-3xl border border-[#252B3B] bg-[#151924] p-4 text-left shadow-md shadow-black/20 transition active:scale-[0.99] active:bg-[#1C2130]"
      >
        <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
          <GraduationCap className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-extrabold text-[#F8FAFC]">Темы от препода</span>
            <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-300">
              {grammarTopics.length} тем
            </span>
          </div>
          <p className="mt-1 text-sm leading-relaxed text-[#94A3B8]">
            Шпаргалка за 60 сек + тренажёр:{' '}
            <span className="font-semibold text-[#E2E8F0]">
              {primaryGrammar?.title ?? 'Infinitive, -ing or Bare'}
            </span>
            .
          </p>
          {grammarStatus && (
            <div className="mt-1.5 font-mono text-xs text-[#FCD34D]">
              {grammarStatus.pct}% · {grammarStatus.text}
            </div>
          )}
        </div>
        <ArrowRight className="h-5 w-5 shrink-0 text-[#64748B]" />
      </button>

      {/* Card 3: Video & Series by URL */}
      <button
        type="button"
        onClick={() => onNavigate({ tab: 'learn', sub: 'video' })}
        className="flex w-full items-center gap-4 rounded-3xl border border-[#252B3B] bg-[#151924] p-4 text-left shadow-md shadow-black/20 transition active:scale-[0.99] active:bg-[#1C2130]"
      >
        <div className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-400">
          <Film className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-base font-extrabold text-[#F8FAFC]">Видео и Сериалы</span>
            <span className="rounded-full bg-indigo-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-indigo-300">
              URL + 18 каналов
            </span>
          </div>
          <p className="mt-1 text-sm leading-relaxed text-[#94A3B8]">
            Ссылка на YouTube или серия «Менталиста» — ИИ соберёт фразы без .srt.
          </p>
          <div className="mt-1.5 font-mono text-xs text-[#64748B]">
            Готовых разборов: {contentPacks.length}
          </div>
        </div>
        <ArrowRight className="h-5 w-5 shrink-0 text-[#64748B]" />
      </button>
    </div>
  )
}
