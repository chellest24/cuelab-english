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
  onNavigate: (route: AppRoute) => void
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
    return (
      grammarTopics.find((t) => getTopicStatusLabel(t).dueNow) ?? grammarTopics[0] ?? null
    )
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
        onBack={() => onNavigate({ tab: 'learn' })}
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
          onNavigate(id ? { tab: 'learn', sub: 'grammar', param: id } : { tab: 'learn', sub: 'grammar' })
        }
        onGrammarAnswered={onGrammarAnswered}
        onOpenSettings={onOpenSettings}
        onNotify={onNotify}
        onBackToLearn={() => onNavigate({ tab: 'learn' })}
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
        onBack={() => onNavigate({ tab: 'learn' })}
      />
    )
  }

  // Clean 3-card launcher for #/learn
  return (
    <div className="h-full space-y-3 overflow-y-auto px-3.5 py-4">
      <div>
        <h1 className="text-lg font-extrabold text-zinc-50">Что учим сейчас?</h1>
        <p className="mt-0.5 text-xs text-zinc-400">
          Выбери один из 3 разделов — внутри всё просто и по шагам.
        </p>
      </div>

      {/* Card 1: Word Game */}
      <button
        type="button"
        onClick={() => onNavigate({ tab: 'learn', sub: 'words' })}
        className="flex w-full items-center gap-3.5 rounded-3xl border border-zinc-800 bg-zinc-900 p-4 text-left transition active:scale-[0.99] active:bg-zinc-800/80"
      >
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400">
          <Gamepad2 className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-base font-extrabold text-zinc-100">Слова (Игра)</span>
            {queueCount > 0 ? (
              <span className="rounded-full bg-amber-500 px-2 py-0.5 font-mono text-[10px] font-black text-zinc-950">
                {queueCount} на сегодня
              </span>
            ) : (
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                Готово ✓
              </span>
            )}
          </div>
          <p className="mt-1 text-xs leading-relaxed text-zinc-400">
            Квиз → пропуск в фразе → сборка по словам. Плюс добавление своих слов и списка от препода.
          </p>
          <div className="mt-1.5 font-mono text-[11px] text-zinc-500">
            Выучено 4/4: {masteredWords} из {activeCards.length}
          </div>
        </div>
        <ArrowRight className="h-5 w-5 shrink-0 text-zinc-500" />
      </button>

      {/* Card 2: Grammar / Teacher Materials */}
      <button
        type="button"
        onClick={() => onNavigate({ tab: 'learn', sub: 'grammar' })}
        className="flex w-full items-center gap-3.5 rounded-3xl border border-zinc-800 bg-zinc-900 p-4 text-left transition active:scale-[0.99] active:bg-zinc-800/80"
      >
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
          <GraduationCap className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-base font-extrabold text-zinc-100">Темы от препода</span>
            <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
              {grammarTopics.length} тем
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-zinc-400">
            Шпаргалка за 60 сек + тренажёр с разбором ошибок. Уже загружено:{' '}
            <span className="font-semibold text-zinc-200">
              {primaryGrammar?.title ?? 'Infinitive, -ing or Bare'}
            </span>
            .
          </p>
          {grammarStatus && (
            <div className="mt-1.5 font-mono text-[11px] text-amber-300">
              {grammarStatus.pct}% · {grammarStatus.text}
            </div>
          )}
        </div>
        <ArrowRight className="h-5 w-5 shrink-0 text-zinc-500" />
      </button>

      {/* Card 3: Video & Series by URL */}
      <button
        type="button"
        onClick={() => onNavigate({ tab: 'learn', sub: 'video' })}
        className="flex w-full items-center gap-3.5 rounded-3xl border border-zinc-800 bg-zinc-900 p-4 text-left transition active:scale-[0.99] active:bg-zinc-800/80"
      >
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-400">
          <Film className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-base font-extrabold text-zinc-100">Видео и Сериалы</span>
            <span className="rounded-full bg-violet-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-violet-300">
              URL + 18 каналов
            </span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-zinc-400">
            Кидай ссылку на YouTube или название серии «Менталиста» — ИИ соберёт фразы без .srt.
          </p>
          <div className="mt-1.5 font-mono text-[11px] text-zinc-500">
            Готовых разборов: {contentPacks.length}
          </div>
        </div>
        <ArrowRight className="h-5 w-5 shrink-0 text-zinc-500" />
      </button>
    </div>
  )
}
