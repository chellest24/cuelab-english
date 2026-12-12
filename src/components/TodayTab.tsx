import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Circle,
  Flame,
  Gamepad2,
  GraduationCap,
  KeyRound,
  Mic,
  Play,
  Square,
  Trash2,
} from 'lucide-react'
import { startAudioRecording, stopSpeaking, type ActiveRecorder } from '../lib/audio'
import { buildDailyReviewQueue, isCardNew } from '../lib/fsrs'
import { dateKey } from '../lib/storage'
import type {
  AppRoute,
  AppSettings,
  DailyStats,
  GrammarTopic,
  IeltsHistoryEntry,
  VocabCard,
  VoiceCapsuleEntry,
} from '../types'
import { getTopicStatusLabel } from './GrammarTab'
import { getCardStage } from './WordGame'

interface TodayTabProps {
  cards: VocabCard[]
  grammarTopics: GrammarTopic[]
  dailyStats: DailyStats[]
  ieltsHistory: IeltsHistoryEntry[]
  voiceCapsules: VoiceCapsuleEntry[]
  settings: AppSettings
  onUpdateVoiceCapsules: (next: VoiceCapsuleEntry[]) => void
  onNavigate: (route: AppRoute) => void
  onOpenSettings: () => void
  onNotify: (kind: 'success' | 'error' | 'info', text: string) => void
}

function formatEarliestNextWordReview(cards: VocabCard[]): string {
  const started = cards.filter((c) => !c.deletedAt && (!isCardNew(c.fsrs) || getCardStage(c) > 0))
  if (started.length === 0) return 'Появится после первой игры слов'
  const now = Date.now()
  let minDue = Infinity
  let dueNowCount = 0
  for (const c of started) {
    const t = new Date(c.fsrs.due).getTime()
    if (t <= now) dueNowCount++
    if (t < minDue) minDue = t
  }
  if (dueNowCount > 0) return `Готово к повтору сейчас: ${dueNowCount} слов`
  const diffMs = minDue - now
  const mins = Math.round(diffMs / 60000)
  if (mins < 60) return `Ближайший повтор через ${mins} мин`
  const hours = Math.round(mins / 60)
  if (hours < 24) return `Ближайший повтор через ${hours} ч`
  const days = Math.max(1, Math.round(hours / 24))
  return `Ближайший повтор через ${days} дн.`
}

export function TodayTab({
  cards,
  grammarTopics,
  dailyStats,
  ieltsHistory,
  voiceCapsules,
  settings,
  onUpdateVoiceCapsules,
  onNavigate,
  onOpenSettings,
  onNotify,
}: TodayTabProps) {
  const [capsuleRec, setCapsuleRec] = useState(false)
  const [capsuleSec, setCapsuleSec] = useState(0)
  const capsuleRecorderRef = useRef<ActiveRecorder | null>(null)
  const capsuleAudioRef = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    if (!capsuleRec) return
    const start = Date.now()
    const id = window.setInterval(
      () => setCapsuleSec(Math.floor((Date.now() - start) / 1000)),
      250,
    )
    return () => window.clearInterval(id)
  }, [capsuleRec])

  useEffect(() => {
    return () => {
      capsuleRecorderRef.current?.cancel()
    }
  }, [])

  const startCapsule = async () => {
    stopSpeaking()
    try {
      const rec = await startAudioRecording()
      capsuleRecorderRef.current = rec
      setCapsuleSec(0)
      setCapsuleRec(true)
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Нет доступа к микрофону')
    }
  }

  const stopCapsule = async () => {
    if (!capsuleRecorderRef.current) return
    setCapsuleRec(false)
    const dur = Math.max(1, capsuleSec)
    try {
      const { blob } = await capsuleRecorderRef.current.stop()
      capsuleRecorderRef.current = null
      const entry: VoiceCapsuleEntry = {
        id: `cap-${Date.now()}`,
        label: `Запись #${voiceCapsules.length + 1} (${new Date().toLocaleDateString('ru-RU')})`,
        createdAt: Date.now(),
        durationSec: dur,
        audioBlob: blob,
      }
      onUpdateVoiceCapsules([entry, ...voiceCapsules].slice(0, 12))
      onNotify('success', 'Запись сохранена — сравнишь через 2 недели.')
    } catch (err) {
      capsuleRecorderRef.current = null
      onNotify('error', err instanceof Error ? err.message : 'Слишком короткая запись')
    }
  }

  const playCapsule = (blob: Blob) => {
    stopSpeaking()
    const url = URL.createObjectURL(blob)
    if (!capsuleAudioRef.current) capsuleAudioRef.current = new Audio()
    capsuleAudioRef.current.src = url
    capsuleAudioRef.current.onended = () => URL.revokeObjectURL(url)
    void capsuleAudioRef.current.play().catch(() => undefined)
  }

  const todayStr = dateKey(new Date())
  const today = useMemo(
    () =>
      dailyStats.find((d) => d.date === todayStr) ?? {
        date: todayStr,
        reviews: 0,
        newLearned: 0,
        grammarAnswered: 0,
        voiceTurns: 0,
        ieltsDrills: 0,
        contentDrills: 0,
      },
    [dailyStats, todayStr],
  )

  const queueInfo = useMemo(
    () => buildDailyReviewQueue(cards, settings.dailyNewLimit, today.newLearned),
    [cards, settings.dailyNewLimit, today.newLearned],
  )

  const daysLeft = useMemo(() => {
    const target = new Date(settings.deadlineDate)
    if (Number.isNaN(target.getTime())) return null
    return Math.max(0, Math.ceil((target.getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
  }, [settings.deadlineDate])

  const activeCards = useMemo(() => cards.filter((c) => !c.deletedAt), [cards])
  const masteredWords = useMemo(
    () => activeCards.filter((c) => getCardStage(c) >= 4).length,
    [activeCards],
  )
  const inProgressWords = useMemo(
    () => activeCards.filter((c) => getCardStage(c) >= 1 && getCardStage(c) < 4).length,
    [activeCards],
  )
  const earliestWordReview = useMemo(() => formatEarliestNextWordReview(cards), [cards])

  const primaryGrammar = useMemo(() => {
    return (
      grammarTopics.find((t) => getTopicStatusLabel(t).dueNow) ?? grammarTopics[0] ?? null
    )
  }, [grammarTopics])
  const primaryGrammarStatus = primaryGrammar ? getTopicStatusLabel(primaryGrammar) : null

  const wordsDone = queueInfo.queue.length === 0 || today.reviews >= 10
  const grammarDone = today.grammarAnswered >= 5 || (primaryGrammarStatus ? !primaryGrammarStatus.dueNow : false)
  const voiceDone = today.voiceTurns >= 3 || today.ieltsDrills >= 1
  const tasksDoneCount = [wordsDone, grammarDone, voiceDone].filter(Boolean).length
  const latestBand = ieltsHistory[0]?.overallBand ?? 5.0

  return (
    <div className="h-full space-y-4 overflow-y-auto px-3.5 py-3.5">
      {/* Compact, unmistakably clear Hero */}
      <div className="rounded-3xl border border-zinc-800 bg-gradient-to-br from-zinc-900 via-zinc-900 to-zinc-950 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
              <Flame className="h-3 w-3" />
              Saint Louis & IELTS
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="font-mono text-3xl font-black text-zinc-50">
                {daysLeft !== null ? `${daysLeft} дн.` : '—'}
              </span>
              <span className="text-xs text-zinc-400">до 1 февраля</span>
            </div>
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-950/80 px-3 py-2 text-right">
            <div className="text-[10px] font-semibold uppercase text-zinc-500">
              {ieltsHistory.length > 0 ? 'IELTS Band' : 'Старт (DET 85)'}
            </div>
            <div className="font-mono text-xl font-black text-amber-400">
              {latestBand.toFixed(1)}
              <span className="text-xs font-normal text-zinc-500"> / 6.5</span>
            </div>
          </div>
        </div>

        {/* Visual 3-step bar */}
        <div className="mt-3.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-zinc-200">Сделано сегодня</span>
            <span className="font-mono font-bold text-amber-300">{tasksDoneCount} из 3 задач</span>
          </div>
          <div className="mt-1.5 grid grid-cols-3 gap-1.5">
            {[wordsDone, grammarDone, voiceDone].map((done, i) => (
              <div
                key={i}
                className={`h-2 rounded-full transition-colors ${
                  done ? 'bg-emerald-400' : 'bg-zinc-800'
                }`}
              />
            ))}
          </div>
        </div>

        {!settings.apiKey.trim() && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-500 py-2.5 text-xs font-bold text-zinc-950 active:scale-[0.99]"
          >
            <KeyRound className="h-4 w-4" />
            Вставить OpenAI API-ключ (для голоса, ИИ и видео)
          </button>
        )}
      </div>

      {/* THE 3 OBVIOUS DAILY TASKS */}
      <div className="space-y-2.5">
        <div className="px-1 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
          Твой план на сегодня (просто иди 1 → 2 → 3)
        </div>

        {/* Task 1: Words Game */}
        <button
          type="button"
          onClick={() => onNavigate({ tab: 'learn', sub: 'words' })}
          className={`flex w-full items-center gap-3.5 rounded-3xl border p-4 text-left transition active:scale-[0.99] ${
            wordsDone
              ? 'border-emerald-500/30 bg-emerald-500/5'
              : 'border-zinc-800 bg-zinc-900 active:bg-zinc-800/80'
          }`}
        >
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
              wordsDone ? 'bg-emerald-500/20 text-emerald-400' : 'bg-amber-500/15 text-amber-400'
            }`}
          >
            <Gamepad2 className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold text-zinc-100">1. Слова (Игра)</span>
              {wordsDone ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  Сделано
                </span>
              ) : (
                <Circle className="h-3.5 w-3.5 text-zinc-600" />
              )}
            </div>
            <div className="mt-1 text-xs text-zinc-400">
              {wordsDone
                ? `Пройдено сегодня: ${today.reviews} раундов`
                : `Осталось ${queueInfo.queue.length} слов · квиз и сборка фраз`}
            </div>
          </div>
          <ArrowRight className="h-5 w-5 shrink-0 text-zinc-500" />
        </button>

        {/* Task 2: Grammar / Teacher Topic */}
        <button
          type="button"
          onClick={() =>
            onNavigate(
              primaryGrammar
                ? { tab: 'learn', sub: 'grammar', param: primaryGrammar.id }
                : { tab: 'learn', sub: 'grammar' },
            )
          }
          className={`flex w-full items-center gap-3.5 rounded-3xl border p-4 text-left transition active:scale-[0.99] ${
            grammarDone
              ? 'border-emerald-500/30 bg-emerald-500/5'
              : 'border-zinc-800 bg-zinc-900 active:bg-zinc-800/80'
          }`}
        >
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
              grammarDone ? 'bg-emerald-500/20 text-emerald-400' : 'bg-emerald-500/15 text-emerald-400'
            }`}
          >
            <GraduationCap className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-extrabold text-zinc-100">
                2. {primaryGrammar ? primaryGrammar.title : 'Тема от препода'}
              </span>
              {grammarDone ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  Сделано
                </span>
              ) : (
                <Circle className="h-3.5 w-3.5 shrink-0 text-zinc-600" />
              )}
            </div>
            <div className="mt-1 text-xs text-zinc-400">
              {primaryGrammarStatus
                ? `Пройдено ${primaryGrammarStatus.pct}% · ${primaryGrammarStatus.text}`
                : 'Открой шпаргалку и сделай 5 вопросов'}
            </div>
          </div>
          <ArrowRight className="h-5 w-5 shrink-0 text-zinc-500" />
        </button>

        {/* Task 3: Voice / IELTS */}
        <button
          type="button"
          onClick={() => onNavigate({ tab: 'voice' })}
          className={`flex w-full items-center gap-3.5 rounded-3xl border p-4 text-left transition active:scale-[0.99] ${
            voiceDone
              ? 'border-emerald-500/30 bg-emerald-500/5'
              : 'border-zinc-800 bg-zinc-900 active:bg-zinc-800/80'
          }`}
        >
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${
              voiceDone ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/15 text-rose-400'
            }`}
          >
            <Mic className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold text-zinc-100">3. Голос или IELTS</span>
              {voiceDone ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  Сделано
                </span>
              ) : (
                <span className="font-mono text-[11px] font-bold text-zinc-400">
                  {today.voiceTurns}/3
                </span>
              )}
            </div>
            <div className="mt-1 text-xs text-zinc-400">
              {voiceDone
                ? `Ответов голосом: ${today.voiceTurns} · IELTS: ${today.ieltsDrills}`
                : 'Сделай 3 ответа вслух (Saint Louis, спор или IELTS)'}
            </div>
          </div>
          <ArrowRight className="h-5 w-5 shrink-0 text-zinc-500" />
        </button>
      </div>

      {/* CLEAR PROGRESS & NEXT REVIEWS PANEL ("Что сделал и когда повтор") */}
      <div className="rounded-3xl border border-zinc-800 bg-zinc-900/80 p-4">
        <div className="flex items-center gap-2 text-xs font-extrabold text-zinc-100">
          <CalendarClock className="h-4 w-4 text-amber-400" />
          Что уже выучил и когда повтор
        </div>

        {/* Words summary row */}
        <button
          type="button"
          onClick={() => onNavigate({ tab: 'learn', sub: 'words' })}
          className="mt-3 flex w-full items-center justify-between rounded-2xl bg-zinc-950 p-3 text-left ring-1 ring-zinc-800/80 active:bg-zinc-900"
        >
          <div>
            <div className="text-xs font-bold text-zinc-200">
              Слова: выучено {masteredWords} · в работе {inProgressWords}
            </div>
            <div className="mt-0.5 text-[11px] text-amber-300">{earliestWordReview}</div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-zinc-500" />
        </button>

        {/* Grammar topics status rows */}
        <div className="mt-2 space-y-2">
          {grammarTopics.map((t) => {
            const st = getTopicStatusLabel(t)
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onNavigate({ tab: 'learn', sub: 'grammar', param: t.id })}
                className="flex w-full items-center justify-between gap-2 rounded-2xl bg-zinc-950 p-3 text-left ring-1 ring-zinc-800/80 active:bg-zinc-900"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-bold text-zinc-200">{t.title}</div>
                  <div
                    className={`mt-0.5 text-[11px] ${
                      t.wrongIds.length > 0
                        ? 'text-rose-300'
                        : st.dueNow
                          ? 'text-amber-300'
                          : 'text-emerald-300'
                    }`}
                  >
                    {st.pct}% · {st.text}
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-zinc-500" />
              </button>
            )
          })}
        </div>
      </div>

      {/* Compact Voice Capsule До/После */}
      <div className="rounded-3xl border border-zinc-800 bg-zinc-900/70 p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold text-zinc-200">Запись голоса (До / После)</div>
            <div className="text-[11px] text-zinc-400">
              Записывай 30 сек раз в неделю — сам услышишь прогресс.
            </div>
          </div>
          {capsuleRec ? (
            <button
              type="button"
              onClick={() => void stopCapsule()}
              className="flex shrink-0 items-center gap-1.5 rounded-xl bg-rose-500 px-3 py-2 text-xs font-bold text-white"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              {capsuleSec}s
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void startCapsule()}
              className="flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-300 ring-1 ring-amber-500/30"
            >
              <Mic className="h-3.5 w-3.5" />
              Записать
            </button>
          )}
        </div>

        {voiceCapsules.length > 0 && (
          <div className="mt-3 space-y-1.5">
            {voiceCapsules.slice(0, 3).map((cap) => (
              <div
                key={cap.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-zinc-950 px-3 py-2"
              >
                <button
                  type="button"
                  onClick={() => playCapsule(cap.audioBlob)}
                  className="flex flex-1 items-center gap-2 text-left text-xs text-zinc-200"
                >
                  <Play className="h-3.5 w-3.5 fill-current text-emerald-400" />
                  <span className="truncate font-semibold">{cap.label}</span>
                  <span className="font-mono text-[10px] text-zinc-500">{cap.durationSec}s</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateVoiceCapsules(voiceCapsules.filter((x) => x.id !== cap.id))
                  }
                  className="p-1 text-zinc-600 active:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
