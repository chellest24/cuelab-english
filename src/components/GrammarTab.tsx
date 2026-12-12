import { useMemo, useState } from 'react'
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
import type { AppSettings, GrammarTopic } from '../types'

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
  const [qIdx, setQIdx] = useState(0)
  const [chosenOpt, setChosenOpt] = useState<number | null>(null)
  const [quizDone, setQuizDone] = useState(false)
  const [runScore, setRunScore] = useState({ right: 0, total: 0 })

  // Add new teacher topic modal
  const [showAdd, setShowAdd] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newNotes, setNewNotes] = useState('')
  const [creating, setCreating] = useState(false)

  const startQuiz = (targetMode: 'quiz' | 'mistakes') => {
    setMode(targetMode)
    setQIdx(0)
    setChosenOpt(null)
    setQuizDone(false)
    setRunScore({ right: 0, total: 0 })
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
      const created: GrammarTopic = {
        id: `gram-${Date.now()}`,
        title: gen.title || newTitle.trim(),
        subtitle: gen.subtitle || 'Тема от преподавателя',
        level: gen.level || 'B1→B2',
        source: 'teacher',
        createdAt: Date.now(),
        rules: gen.rules ?? [],
        questions: (gen.questions ?? []).map((q, idx) => ({
          ...q,
          id: q.id || `q-${Date.now()}-${idx}`,
        })),
        correctIds: [],
        wrongIds: [],
      }
      onUpdateTopics([created, ...topics])
      setNewTitle('')
      setNewNotes('')
      setShowAdd(false)
      onSelectTopic(created.id)
      setMode('rules')
      onNotify('success', `Тема готова: ${created.questions.length} заданий`)
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Не удалось создать тему')
    } finally {
      setCreating(false)
    }
  }

  // INSIDE SPECIFIC GRAMMAR TOPIC
  if (activeTopic) {
    const questionPool =
      mode === 'mistakes'
        ? activeTopic.questions.filter((q) => activeTopic.wrongIds.includes(q.id))
        : activeTopic.questions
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
        ? Date.now() + 4 * 24 * 60 * 60 * 1000 // repeat in 4 days
        : Date.now() + 24 * 60 * 60 * 1000 // repeat tomorrow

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
        {/* Header */}
        <div className="shrink-0 space-y-2 border-b border-zinc-800/80 bg-zinc-950 px-3 py-2.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectTopic(undefined)}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-zinc-300 ring-1 ring-zinc-800"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-extrabold text-zinc-100">
                {activeTopic.title}
              </div>
              <div className="text-[11px] text-zinc-400">
                Освоено: {activeTopic.correctIds.length}/{activeTopic.questions.length} · Ошибок:{' '}
                {activeTopic.wrongIds.length}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1 rounded-xl bg-zinc-900 p-1">
            <button
              type="button"
              onClick={() => setMode('rules')}
              className={`rounded-lg py-1.5 text-xs font-bold ${
                mode === 'rules' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
              }`}
            >
              Шпаргалка
            </button>
            <button
              type="button"
              onClick={() => startQuiz('quiz')}
              className={`rounded-lg py-1.5 text-xs font-bold ${
                mode === 'quiz' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
              }`}
            >
              Тренажёр ({activeTopic.questions.length})
            </button>
            <button
              type="button"
              disabled={activeTopic.wrongIds.length === 0}
              onClick={() => startQuiz('mistakes')}
              className={`rounded-lg py-1.5 text-xs font-bold disabled:opacity-40 ${
                mode === 'mistakes' ? 'bg-rose-500 text-white' : 'text-rose-300'
              }`}
            >
              Ошибки ({activeTopic.wrongIds.length})
            </button>
          </div>
        </div>

        {/* RULES VIEW */}
        {mode === 'rules' && (
          <div className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3">
            {activeTopic.rules.map((block, i) => (
              <div
                key={i}
                className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-sm font-bold text-zinc-100">{block.heading}</div>
                  <span className="shrink-0 rounded-lg bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-amber-300">
                    {block.badge}
                  </span>
                </div>
                <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-zinc-300">
                  {block.points.map((pt, j) => (
                    <li key={j} className="flex gap-2">
                      <span className="text-amber-400">•</span>
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}

            <button
              type="button"
              onClick={() => startQuiz('quiz')}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-500 py-3.5 text-sm font-bold text-zinc-950"
            >
              <Play className="h-4 w-4 fill-current" />
              Закрепить на тренажёре ({activeTopic.questions.length} заданий)
            </button>
          </div>
        )}

        {/* QUIZ / MISTAKES VIEW */}
        {(mode === 'quiz' || mode === 'mistakes') && (
          <div className="flex min-h-0 flex-1 flex-col gap-3 px-3.5 py-3">
            {!quizDone && currentQ ? (
              <>
                <div className="flex shrink-0 items-center justify-between text-xs text-zinc-400">
                  <span className="font-mono font-bold text-amber-300">
                    Задание {qIdx + 1} / {questionPool.length}
                  </span>
                  <span className="rounded-full bg-zinc-900 px-2.5 py-0.5 text-[11px] text-zinc-300 ring-1 ring-zinc-800">
                    {currentQ.tag}
                  </span>
                </div>

                <div className="h-1.5 w-full shrink-0 overflow-hidden rounded-full bg-zinc-900">
                  <div
                    className="h-full bg-amber-500 transition-all"
                    style={{ width: `${((qIdx + 1) / questionPool.length) * 100}%` }}
                  />
                </div>

                <div className="animate-card-in flex min-h-0 flex-1 flex-col overflow-y-auto rounded-3xl border border-zinc-800 bg-zinc-900 p-4">
                  <p className="text-lg font-extrabold leading-relaxed text-zinc-50">
                    {currentQ.prompt}
                  </p>
                  {currentQ.ruHint && (
                    <p className="mt-2 rounded-xl bg-zinc-950/80 px-3 py-2 text-xs text-zinc-400">
                      {currentQ.ruHint}
                    </p>
                  )}

                  <div className="mt-5 space-y-2">
                    {currentQ.options.map((opt, idx) => {
                      const picked = chosenOpt === idx
                      const isRight = idx === currentQ.correctIdx
                      let style =
                        'border-zinc-800 bg-zinc-950 text-zinc-100 active:border-amber-500'
                      if (chosenOpt !== null) {
                        if (isRight) {
                          style = 'border-emerald-500 bg-emerald-500/15 text-emerald-200'
                        } else if (picked && !isRight) {
                          style = 'border-rose-500 bg-rose-500/15 text-rose-200'
                        } else {
                          style = 'border-zinc-900 bg-zinc-950/40 text-zinc-600'
                        }
                      }
                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={chosenOpt !== null}
                          onClick={() => handleChooseOption(idx)}
                          className={`flex w-full items-center justify-between rounded-2xl border px-4 py-3.5 text-left text-sm font-bold transition ${style}`}
                        >
                          <span>{opt}</span>
                          {chosenOpt !== null && isRight && (
                            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                          )}
                          {chosenOpt !== null && picked && !isRight && (
                            <XCircle className="h-4 w-4 text-rose-400" />
                          )}
                        </button>
                      )
                    })}
                  </div>

                  {chosenOpt !== null && (
                    <div className="mt-4 rounded-2xl border border-zinc-800 bg-zinc-950 p-3.5 text-xs leading-relaxed text-zinc-200">
                      <span className="font-bold text-amber-300">Почему так: </span>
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
                    className="h-13 w-full shrink-0 rounded-2xl bg-amber-500 text-sm font-bold text-zinc-950"
                  >
                    {qIdx + 1 < questionPool.length ? 'Дальше →' : 'Посмотреть результат'}
                  </button>
                )}
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center rounded-3xl border border-zinc-800 bg-zinc-900 p-6 text-center">
                <div className="font-mono text-3xl font-black text-amber-400">
                  {runScore.right}/{runScore.total}
                </div>
                <div className="mt-2 text-base font-bold text-zinc-100">
                  {activeTopic.wrongIds.length === 0
                    ? 'Тема закрыта без ошибок! Повторим через 4 дня.'
                    : `Осталось добить ошибок: ${activeTopic.wrongIds.length}`}
                </div>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {activeTopic.wrongIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => startQuiz('mistakes')}
                      className="flex items-center gap-1.5 rounded-xl bg-rose-500 px-4 py-2.5 text-xs font-bold text-white"
                    >
                      <RotateCcw className="h-4 w-4" />
                      Добить ошибки ({activeTopic.wrongIds.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onSelectTopic(undefined)}
                    className="rounded-xl bg-zinc-800 px-4 py-2.5 text-xs font-semibold text-zinc-200"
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
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-800/80 bg-zinc-950 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBackToLearn}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-zinc-300 ring-1 ring-zinc-800"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <div className="text-sm font-extrabold text-zinc-100">Грамматика / От препода</div>
            <div className="text-[11px] text-zinc-400">Шпаргалки + интерактивная практика</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd(true)}
          className="flex items-center gap-1 rounded-xl bg-amber-500 px-3 py-2 text-xs font-bold text-zinc-950"
        >
          <Plus className="h-4 w-4" />
          Новая тема
        </button>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto px-3.5 py-3">
        {topics.map((topic) => {
          const st = getTopicStatusLabel(topic)
          return (
            <div
              key={topic.id}
              className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                      {topic.level}
                    </span>
                    {topic.source === 'teacher' && (
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                        От препода
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 text-sm font-extrabold text-zinc-100">{topic.title}</div>
                  <div className="mt-0.5 text-xs text-zinc-400">{topic.subtitle}</div>
                </div>
                {topic.id !== 'gram-infinitive-ing-bare' && (
                  <button
                    type="button"
                    onClick={() => onUpdateTopics(topics.filter((t) => t.id !== topic.id))}
                    className="p-1.5 text-zinc-600 active:text-rose-400"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              {/* Clear visual progress + next review */}
              <div className="mt-3">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={st.dueNow ? 'font-semibold text-amber-300' : 'text-emerald-400'}>
                    {st.text}
                  </span>
                  <span className="font-mono font-bold text-zinc-400">{st.pct}%</span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className={`h-full rounded-full transition-all ${
                      st.pct >= 100 && topic.wrongIds.length === 0 ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                    style={{ width: `${Math.max(4, st.pct)}%` }}
                  />
                </div>
              </div>

              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onSelectTopic(topic.id)
                    setMode('rules')
                  }}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-zinc-800 py-2 text-xs font-semibold text-zinc-100"
                >
                  <BookOpen className="h-3.5 w-3.5 text-amber-400" />
                  Шпаргалка
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onSelectTopic(topic.id)
                    startQuiz('quiz')
                  }}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-500 py-2 text-xs font-bold text-zinc-950"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Тренировать
                </button>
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
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-zinc-800 bg-zinc-950 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">Новая тема от преподавателя</h3>
              <button type="button" onClick={() => setShowAdd(false)} className="p-1 text-zinc-400">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              Напиши название темы (например: Conditionals, Passive Voice, Articles) и при желании
              вставь заметки с урока — ИИ соберёт шпаргалку и 10 упражнений.
            </p>
            <div className="mt-3 space-y-3">
              <input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Тема (напр. Conditionals 0, 1, 2, 3)"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-zinc-100 focus:border-amber-500 focus:outline-none"
              />
              <textarea
                rows={4}
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                placeholder="Конспект или примеры от препода (необязательно)..."
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 p-3 text-zinc-100 focus:border-amber-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={creating || !newTitle.trim()}
                onClick={() => void handleCreateTopic()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-500 py-3 text-sm font-bold text-zinc-950 disabled:opacity-40"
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
