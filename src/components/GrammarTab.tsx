import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Loader2,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react'
import { generateGrammarTopicWithAi } from '../lib/openai'
import type { AppSettings, GrammarQuestion, GrammarTopic } from '../types'

interface GrammarTabProps {
  selectedTopicId?: string
  topics: GrammarTopic[]
  settings: AppSettings
  onUpdateTopics: (next: GrammarTopic[]) => void
  onSelectTopic: (topicId?: string) => void
  onGrammarAnswered: () => void
  onOpenSettings: () => void
  onNotify: (kind: 'success' | 'error' | 'info', text: string) => void
  onBackToLearn: () => void
}

export function getTopicStatusLabel(topic: GrammarTopic): {
  pct: number
  text: string
  dueNow: boolean
} {
  const total = topic.questions.length || 1
  const pct = Math.round((topic.correctIds.length / total) * 100)
  if (!topic.lastPracticedAt) {
    return { pct: 0, text: 'Ещё не проходил', dueNow: true }
  }
  if (topic.wrongIds.length > 0) {
    return { pct, text: `Ошибок к повтору: ${topic.wrongIds.length}`, dueNow: true }
  }
  if (topic.nextReviewAt && topic.nextReviewAt > Date.now()) {
    const days = Math.max(1, Math.round((topic.nextReviewAt - Date.now()) / (1000 * 60 * 60 * 24)))
    return { pct, text: `Закреплено ✓ · повтор через ${days} дн.`, dueNow: false }
  }
  return { pct, text: 'Пора повторить сегодня', dueNow: true }
}

/**
 * Pure helper to build a stable frozen question sequence for a quiz or mistakes run.
 * Freezing IDs prevents answered mistakes from shifting or skipping the remaining questions.
 */
export function buildGrammarSessionIds(
  topic: GrammarTopic,
  targetMode: 'quiz' | 'mistakes',
): string[] {
  if (targetMode === 'mistakes') {
    return topic.questions.filter((q) => topic.wrongIds.includes(q.id)).map((q) => q.id)
  }
  return topic.questions.map((q) => q.id)
}

export function GrammarTab({
  selectedTopicId,
  topics,
  settings,
  onUpdateTopics,
  onSelectTopic,
  onGrammarAnswered,
  onOpenSettings,
  onNotify,
  onBackToLearn,
}: GrammarTabProps) {
  const activeTopic = useMemo(
    () => (selectedTopicId ? topics.find((t) => t.id === selectedTopicId) ?? null : null),
    [selectedTopicId, topics],
  )

  const [mode, setMode] = useState<'rules' | 'quiz' | 'mistakes'>('rules')
  const [sessionQIds, setSessionQIds] = useState<string[]>([])
  const [qIdx, setQIdx] = useState(0)
  const [chosenOpt, setChosenOpt] = useState<number | null>(null)
  const [quizDone, setQuizDone] = useState(false)
  const [runScore, setRunScore] = useState({ right: 0, total: 0 })
  const pendingLaunchRef = useRef<{ topicId: string; mode: 'rules' | 'quiz' | 'mistakes' } | null>(
    null,
  )

  // Add new teacher topic modal
  const [showAdd, setShowAdd] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newNotes, setNewNotes] = useState('')
  const [creating, setCreating] = useState(false)

  const startQuizForTopic = (topic: GrammarTopic, targetMode: 'quiz' | 'mistakes') => {
    const ids = buildGrammarSessionIds(topic, targetMode)
    setMode(targetMode)
    setSessionQIds(ids)
    setQIdx(0)
    setChosenOpt(null)
    setQuizDone(ids.length === 0)
    setRunScore({ right: 0, total: 0 })
  }

  // Cleanly sync quiz state whenever selectedTopicId changes via URL/route
  useEffect(() => {
    if (!activeTopic) {
      setMode('rules')
      setSessionQIds([])
      setQIdx(0)
      setChosenOpt(null)
      setQuizDone(false)
      setRunScore({ right: 0, total: 0 })
      return
    }
    const pending = pendingLaunchRef.current
    if (pending && pending.topicId === activeTopic.id) {
      pendingLaunchRef.current = null
      if (pending.mode === 'rules') {
        setMode('rules')
      } else {
        startQuizForTopic(activeTopic, pending.mode)
      }
      return
    }
    // Default when opening a topic directly (e.g., from Plan): if user already practiced & has errors -> rules or clean reset
    setMode('rules')
    setSessionQIds([])
    setQIdx(0)
    setChosenOpt(null)
    setQuizDone(false)
    setRunScore({ right: 0, total: 0 })
  }, [activeTopic?.id])

  const openTopic = (topic: GrammarTopic, initialMode: 'rules' | 'quiz' | 'mistakes') => {
    pendingLaunchRef.current = { topicId: topic.id, mode: initialMode }
    if (selectedTopicId === topic.id) {
      pendingLaunchRef.current = null
      if (initialMode === 'rules') {
        setMode('rules')
      } else {
        startQuizForTopic(topic, initialMode)
      }
    } else {
      onSelectTopic(topic.id)
    }
  }

  const handleResetTopicProgress = (topic: GrammarTopic) => {
    onUpdateTopics(
      topics.map((t) =>
        t.id === topic.id
          ? {
              ...t,
              correctIds: [],
              wrongIds: [],
              lastPracticedAt: undefined,
              nextReviewAt: undefined,
            }
          : t,
      ),
    )
    setMode('rules')
    setSessionQIds([])
    setQIdx(0)
    setChosenOpt(null)
    setQuizDone(false)
    setRunScore({ right: 0, total: 0 })
    onNotify('info', 'Прогресс темы сброшен — можно пройти заново')
  }

  const handleCreateTopic = async () => {
    if (!newTitle.trim()) return
    if (!settings.apiKey.trim()) {
      onOpenSettings()
      return
    }
    setCreating(true)
    try {
      const gen = await generateGrammarTopicWithAi(
        settings.apiKey,
        settings.model,
        newTitle.trim(),
        newNotes.trim(),
      )
      const safeQuestions: GrammarQuestion[] = (gen.questions ?? [])
        .filter((q) => q && typeof q.prompt === 'string' && Array.isArray(q.options) && q.options.length >= 2)
        .map((q, idx) => ({
          id: q.id || `q-${Date.now()}-${idx}`,
          prompt: q.prompt.trim(),
          ruHint: q.ruHint?.trim() || undefined,
          options: q.options.map((o) => String(o).trim()),
          correctIdx: Math.max(0, Math.min(q.options.length - 1, Number(q.correctIdx) || 0)),
          explanation: q.explanation?.trim() || 'Сверься со шпаргалкой по этой теме.',
          tag: q.tag?.trim() || 'Практика',
        }))
      if (safeQuestions.length === 0) {
        throw new Error('ИИ вернул пустой список заданий — попробуй сформулировать тему конкретнее.')
      }
      const created: GrammarTopic = {
        id: `gram-${Date.now()}`,
        title: gen.title || newTitle.trim(),
        subtitle: gen.subtitle || 'Тема от преподавателя',
        level: gen.level || 'B1→B2',
        source: 'teacher',
        createdAt: Date.now(),
        rules: gen.rules ?? [],
        questions: safeQuestions,
        correctIds: [],
        wrongIds: [],
      }
      onUpdateTopics([created, ...topics])
      setNewTitle('')
      setNewNotes('')
      setShowAdd(false)
      openTopic(created, 'rules')
      onNotify('success', `Тема готова: ${created.questions.length} заданий`)
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Не удалось создать тему')
    } finally {
      setCreating(false)
    }
  }

  // INSIDE SPECIFIC GRAMMAR TOPIC
  if (activeTopic) {
    const questionMap = new Map<string, GrammarQuestion>(
      activeTopic.questions.map((q) => [q.id, q]),
    )
    const questionPool = sessionQIds
      .map((id) => questionMap.get(id))
      .filter((q): q is GrammarQuestion => Boolean(q))
    const currentQ = questionPool[qIdx]

    const handleChooseOption = (optIdx: number) => {
      if (!currentQ || chosenOpt !== null) return
      setChosenOpt(optIdx)
      const isRight = optIdx === currentQ.correctIdx
      setRunScore((s) => ({ right: s.right + (isRight ? 1 : 0), total: s.total + 1 }))
      onGrammarAnswered()

      const nextCorrect = isRight
        ? Array.from(new Set([...activeTopic.correctIds, currentQ.id]))
        : activeTopic.correctIds
      const nextWrong = isRight
        ? activeTopic.wrongIds.filter((id) => id !== currentQ.id)
        : Array.from(new Set([...activeTopic.wrongIds, currentQ.id]))

      const allDoneAndClean =
        nextWrong.length === 0 && nextCorrect.length >= activeTopic.questions.length
      const nextReviewAt = allDoneAndClean
        ? Date.now() + 4 * 24 * 60 * 60 * 1000
        : Date.now() + 24 * 60 * 60 * 1000

      onUpdateTopics(
        topics.map((t) =>
          t.id === activeTopic.id
            ? {
                ...t,
                correctIds: nextCorrect,
                wrongIds: nextWrong,
                lastPracticedAt: Date.now(),
                nextReviewAt,
              }
            : t,
        ),
      )
    }

    return (
      <div className="flex h-full flex-col">
        {/* Crisp Header */}
        <div className="shrink-0 space-y-2.5 border-b border-[#1E2332] bg-[#0B0D13]/95 px-3.5 py-2.5">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onSelectTopic(undefined)}
              className="flex h-10 shrink-0 items-center gap-1 rounded-xl border border-[#252B3B] bg-[#151924] px-3 text-xs font-semibold text-[#E2E8F0] active:bg-[#1E2436]"
            >
              <ArrowLeft className="h-4 w-4" />
              Темы
            </button>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-extrabold text-[#F8FAFC]">
                {activeTopic.title}
              </div>
              <div className="text-xs text-[#94A3B8]">
                Освоено: {activeTopic.correctIds.length}/{activeTopic.questions.length} · Ошибок:{' '}
                <span className={activeTopic.wrongIds.length > 0 ? 'font-bold text-rose-400' : ''}>
                  {activeTopic.wrongIds.length}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleResetTopicProgress(activeTopic)}
              title="Сбросить прогресс темы"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#252B3B] bg-[#151924] text-[#94A3B8] active:text-[#F8FAFC]"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#1E2332] bg-[#121620] p-1">
            <button
              type="button"
              onClick={() => setMode('rules')}
              className={`rounded-lg py-1.5 text-xs font-bold transition ${
                mode === 'rules' ? 'bg-[#F5A623] text-[#0B0D13]' : 'text-[#94A3B8]'
              }`}
            >
              Шпаргалка
            </button>
            <button
              type="button"
              onClick={() => startQuizForTopic(activeTopic, 'quiz')}
              className={`rounded-lg py-1.5 text-xs font-bold transition ${
                mode === 'quiz' ? 'bg-[#F5A623] text-[#0B0D13]' : 'text-[#94A3B8]'
              }`}
            >
              Тренажёр ({activeTopic.questions.length})
            </button>
            <button
              type="button"
              disabled={activeTopic.wrongIds.length === 0}
              onClick={() => startQuizForTopic(activeTopic, 'mistakes')}
              className={`rounded-lg py-1.5 text-xs font-bold transition disabled:opacity-35 ${
                mode === 'mistakes' ? 'bg-rose-500 text-white' : 'text-rose-300'
              }`}
            >
              Ошибки ({activeTopic.wrongIds.length})
            </button>
          </div>
        </div>

        {/* RULES VIEW */}
        {mode === 'rules' && (
          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3.5">
            {activeTopic.rules.map((block, i) => (
              <div
                key={i}
                className="rounded-2xl border border-[#252B3B] bg-[#151924] p-4 shadow-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[15px] font-extrabold text-[#F8FAFC]">{block.heading}</div>
                  <span className="shrink-0 rounded-lg bg-indigo-500/15 px-2.5 py-0.5 font-mono text-xs font-bold text-indigo-300">
                    {block.badge}
                  </span>
                </div>
                <ul className="mt-3 space-y-2.5 text-sm leading-relaxed text-[#CBD5E1]">
                  {block.points.map((pt, j) => (
                    <li key={j} className="flex gap-2.5">
                      <span className="font-bold text-[#F5A623]">•</span>
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}

            <button
              type="button"
              onClick={() => startQuizForTopic(activeTopic, 'quiz')}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#F5A623] py-3.5 text-[15px] font-extrabold text-[#0B0D13] shadow-lg shadow-[#F5A623]/15"
            >
              <Play className="h-4 w-4 fill-current" />
              Начать тренажёр ({activeTopic.questions.length} заданий)
            </button>
          </div>
        )}

        {/* QUIZ / MISTAKES VIEW (Frozen questionPool!) */}
        {(mode === 'quiz' || mode === 'mistakes') && (
          <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 py-3.5">
            {!quizDone && currentQ ? (
              <>
                <div className="flex shrink-0 items-center justify-between text-xs">
                  <span className="font-mono font-bold text-[#FCD34D]">
                    {mode === 'mistakes' ? 'Ошибки · ' : ''}Задание {qIdx + 1} /{' '}
                    {questionPool.length}
                  </span>
                  <span className="rounded-full border border-[#252B3B] bg-[#151924] px-2.5 py-0.5 text-xs font-medium text-[#CBD5E1]">
                    {currentQ.tag}
                  </span>
                </div>

                <div className="h-2 w-full shrink-0 overflow-hidden rounded-full bg-[#1C2130]">
                  <div
                    className="h-full rounded-full bg-[#F5A623] transition-all"
                    style={{ width: `${((qIdx + 1) / questionPool.length) * 100}%` }}
                  />
                </div>

                <div
                  key={currentQ.id}
                  className="animate-card-in flex min-h-0 flex-1 flex-col overflow-y-auto rounded-3xl border border-[#252B3B] bg-[#151924] p-5 shadow-xl shadow-black/30"
                >
                  <p className="text-lg font-extrabold leading-relaxed text-[#F8FAFC]">
                    {currentQ.prompt}
                  </p>
                  {currentQ.ruHint && (
                    <p className="mt-2.5 rounded-2xl border border-[#22283A] bg-[#0E1119] px-3.5 py-2.5 text-sm text-[#94A3B8]">
                      {currentQ.ruHint}
                    </p>
                  )}

                  <div className="mt-5 space-y-2.5">
                    {currentQ.options.map((opt, idx) => {
                      const picked = chosenOpt === idx
                      const isRight = idx === currentQ.correctIdx
                      let style =
                        'border-[#262D40] bg-[#0E1119] text-[#F1F5F9] active:scale-[0.99] active:border-[#F5A623]'
                      if (chosenOpt !== null) {
                        if (isRight) {
                          style = 'border-emerald-500/80 bg-emerald-500/15 text-emerald-200'
                        } else if (picked && !isRight) {
                          style = 'border-rose-500/80 bg-rose-500/15 text-rose-200'
                        } else {
                          style = 'border-[#1E2332] bg-[#0E1119]/40 text-[#64748B]'
                        }
                      }
                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={chosenOpt !== null}
                          onClick={() => handleChooseOption(idx)}
                          className={`flex w-full items-center justify-between gap-2 rounded-2xl border px-4 py-3.5 text-left text-[15px] font-bold transition ${style}`}
                        >
                          <span>{opt}</span>
                          {chosenOpt !== null && isRight && (
                            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
                          )}
                          {chosenOpt !== null && picked && !isRight && (
                            <XCircle className="h-5 w-5 shrink-0 text-rose-400" />
                          )}
                        </button>
                      )
                    })}
                  </div>

                  {chosenOpt !== null && (
                    <div className="mt-4 rounded-2xl border border-[#252B3B] bg-[#0E1119] p-4 text-sm leading-relaxed text-[#E2E8F0]">
                      <span className="font-extrabold text-[#FCD34D]">Почему так: </span>
                      {currentQ.explanation}
                    </div>
                  )}
                </div>

                {chosenOpt !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      if (qIdx + 1 < questionPool.length) {
                        setQIdx((i) => i + 1)
                        setChosenOpt(null)
                      } else {
                        setQuizDone(true)
                      }
                    }}
                    className="h-13 w-full shrink-0 rounded-2xl bg-[#F5A623] text-[15px] font-extrabold text-[#0B0D13] shadow-lg shadow-[#F5A623]/15"
                  >
                    {qIdx + 1 < questionPool.length ? 'Дальше →' : 'Посмотреть результат'}
                  </button>
                )}
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center rounded-3xl border border-[#252B3B] bg-[#151924] p-6 text-center shadow-xl">
                <div className="font-mono text-4xl font-black text-[#F5A623]">
                  {runScore.right}/{runScore.total}
                </div>
                <div className="mt-3 text-base font-extrabold text-[#F8FAFC]">
                  {activeTopic.wrongIds.length === 0
                    ? 'Тема закрыта чисто! Вернём на повтор через 4 дня.'
                    : `Осталось добить ошибок: ${activeTopic.wrongIds.length}`}
                </div>
                <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                  {activeTopic.wrongIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => startQuizForTopic(activeTopic, 'mistakes')}
                      className="flex items-center gap-1.5 rounded-xl bg-rose-500 px-4 py-2.5 text-xs font-extrabold text-white"
                    >
                      <RotateCcw className="h-4 w-4" />
                      Добить ошибки ({activeTopic.wrongIds.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onSelectTopic(undefined)}
                    className="rounded-xl border border-[#252B3B] bg-[#1C2130] px-4 py-2.5 text-xs font-semibold text-[#F1F5F9]"
                  >
                    К списку тем
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    )
  }

  // TOPIC LIST VIEW
  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#1E2332] bg-[#0B0D13]/95 px-3.5 py-2.5">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToLearn}
            className="flex h-10 shrink-0 items-center gap-1 rounded-xl border border-[#252B3B] bg-[#151924] px-3 text-xs font-semibold text-[#E2E8F0] active:bg-[#1E2436]"
          >
            <ArrowLeft className="h-4 w-4" />
            Назад
          </button>
          <div>
            <div className="text-sm font-extrabold text-[#F8FAFC]">Темы от препода</div>
            <div className="text-xs text-[#94A3B8]">Шпаргалки и практика</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="flex items-center gap-1 rounded-xl bg-[#F5A623] px-3 py-2 text-xs font-extrabold text-[#0B0D13]"
        >
          <Plus className="h-4 w-4 stroke-[2.5]" />
          Тема
        </button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3.5">
        {topics.map((topic) => {
          const st = getTopicStatusLabel(topic)
          return (
            <div
              key={topic.id}
              className="rounded-3xl border border-[#252B3B] bg-[#151924] p-4 shadow-md shadow-black/20"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-lg bg-indigo-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-300">
                      {topic.level}
                    </span>
                    {topic.source === 'teacher' && (
                      <span className="rounded-lg bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
                        От препода
                      </span>
                    )}
                  </div>
                  <div className="mt-2 text-base font-extrabold text-[#F8FAFC]">{topic.title}</div>
                  <div className="mt-0.5 text-xs leading-relaxed text-[#94A3B8]">
                    {topic.subtitle}
                  </div>
                </div>
                {topic.id !== 'gram-infinitive-ing-bare' && (
                  <button
                    type="button"
                    onClick={() => onUpdateTopics(topics.filter((t) => t.id !== topic.id))}
                    className="p-1.5 text-[#64748B] active:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="mt-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className={st.dueNow ? 'font-semibold text-[#FCD34D]' : 'text-emerald-400'}>
                    {st.text}
                  </span>
                  <span className="font-mono font-bold text-[#94A3B8]">{st.pct}%</span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#0E1119]">
                  <div
                    className={`h-full rounded-full transition-all ${
                      st.pct >= 100 && topic.wrongIds.length === 0 ? 'bg-emerald-400' : 'bg-[#F5A623]'
                    }`}
                    style={{ width: `${Math.max(4, st.pct)}%` }}
                  />
                </div>
              </div>

              <div className="mt-3.5 flex gap-2">
                <button
                  type="button"
                  onClick={() => openTopic(topic, 'rules')}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#252B3B] bg-[#1C2130] py-2.5 text-xs font-bold text-[#F1F5F9]"
                >
                  <BookOpen className="h-3.5 w-3.5 text-[#F5A623]" />
                  Шпаргалка
                </button>
                <button
                  type="button"
                  onClick={() => openTopic(topic, 'quiz')}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#F5A623] py-2.5 text-xs font-extrabold text-[#0B0D13]"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Тренировать
                </button>
                {topic.wrongIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => openTopic(topic, 'mistakes')}
                    className="flex items-center justify-center gap-1 rounded-xl bg-rose-500/20 px-3 py-2.5 text-xs font-bold text-rose-300 ring-1 ring-rose-500/35"
                  >
                    Ошибки ({topic.wrongIds.length})
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* Add Teacher Grammar Topic Modal */}
      {showAdd && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-2 sm:items-center"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAdd(false)
          }}
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-[#252B3B] bg-[#121620] p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#F8FAFC]">
                Новая тема от преподавателя
              </h3>
              <button type="button" onClick={() => setShowAdd(false)} className="p-1 text-[#94A3B8]">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#94A3B8]">
              Напиши название темы (например: Conditionals, Passive Voice, Articles) и при желании
              вставь заметки с урока — ИИ соберёт шпаргалку и 10 упражнений.
            </p>
            <div className="mt-3.5 space-y-3">
              <input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Тема (напр. Conditionals 0, 1, 2, 3)"
                className="w-full rounded-xl border border-[#252B3B] bg-[#0B0D13] px-3.5 py-2.5 text-[#F8FAFC] focus:border-[#F5A623] focus:outline-none"
              />
              <textarea
                rows={4}
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                placeholder="Конспект или примеры от препода (необязательно)..."
                className="w-full rounded-xl border border-[#252B3B] bg-[#0B0D13] p-3 text-sm text-[#F8FAFC] focus:border-[#F5A623] focus:outline-none"
              />
              <button
                type="button"
                disabled={creating || !newTitle.trim()}
                onClick={() => void handleCreateTopic()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#F5A623] py-3 text-sm font-extrabold text-[#0B0D13] disabled:opacity-40"
              >
                {creating ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Делаю шпаргалку и 10 заданий...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Создать тренажёр темы
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
