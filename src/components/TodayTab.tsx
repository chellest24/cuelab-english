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
      if (capsuleAudioRef.current) {
        capsuleAudioRef.current.pause()
      }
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
  const grammarDone =
    today.grammarAnswered >= 5 || (primaryGrammarStatus ? !primaryGrammarStatus.dueNow : false)
  const voiceDone = today.voiceTurns >= 3 || today.ieltsDrills >= 1
  const tasksDoneCount = [wordsDone, grammarDone, voiceDone].filter(Boolean).length
  const latestBand = ieltsHistory[0]?.overallBand ?? 5.0

  return (
    <div className="h-full space-y-4 overflow-y-auto px-4 py-4">
      {/* Crisp Hero Card */}
      <div className="rounded-3xl border border-[#252B3B] bg-gradient-to-br from-[#181D2B] via-[#151924] to-[#11141E] p-5 shadow-xl shadow-black/30">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#F5A623]/15 px-3 py-1 text-xs font-bold text-[#FCD34D]">
              <Flame className="h-3.5 w-3.5" />
              Saint Louis & IELTS
            </div>
            <div className="mt-2.5 flex items-baseline gap-2">
              <span className="font-mono text-3xl font-black tracking-tight text-[#F8FAFC]">
                {daysLeft !== null ? `${daysLeft} дн.` : '—'}
              </span>
              <span className="text-sm text-[#94A3B8]">до 1 февраля</span>
            </div>
          </div>

          <div className="rounded-2xl border border-[#252B3B] bg-[#0E1119] px-3.5 py-2.5 text-right">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[#94A3B8]">
              {ieltsHistory.length > 0 ? 'IELTS Band' : 'Старт DET 85'}
            </div>
            <div className="mt-0.5 font-mono text-xl font-black text-[#F5A623]">
              {latestBand.toFixed(1)}
              <span className="text-xs font-medium text-[#64748B]"> / 6.5</span>
            </div>
          </div>
        </div>

        {/* Visual 3-step bar */}
        <div className="mt-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-[#E2E8F0]">Прогресс за сегодня</span>
            <span className="font-mono font-bold text-[#FCD34D]">{tasksDoneCount} из 3</span>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {[wordsDone, grammarDone, voiceDone].map((done, i) => (
              <div
                key={i}
                className={`h-2 rounded-full transition-colors ${
                  done ? 'bg-emerald-400' : 'bg-[#252B3B]'
                }`}
              />
            ))}
          </div>
        </div>

        {!settings.apiKey.trim() && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#F5A623] py-3 text-xs font-extrabold text-[#0B0D13] shadow-md active:scale-[0.99]"
          >
            <KeyRound className="h-4 w-4" />
            Вставить OpenAI API-ключ (голос, ИИ, видео)
          </button>
        )}
      </div>

      {/* THE 3 OBVIOUS DAILY TASKS */}
      <div className="space-y-2.5">
        <div className="px-1 text-xs font-bold uppercase tracking-wider text-[#94A3B8]">
          План на сегодня · просто иди 1 → 2 → 3
        </div>

        {/* Task 1: Words Game */}
        <button
          type="button"
          onClick={() => onNavigate({ tab: 'learn', sub: 'words' })}
          className={`flex w-full items-center gap-3.5 rounded-3xl border p-4 text-left shadow-sm transition active:scale-[0.99] ${
            wordsDone
              ? 'border-emerald-500/35 bg-emerald-500/8'
              : 'border-[#252B3B] bg-[#151924] active:bg-[#1C2130]'
          }`}
        >
          <div
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
              wordsDone
                ? 'bg-emerald-500/20 text-emerald-400'
                : 'bg-[#F5A623]/15 text-[#F5A623]'
            }`}
          >
            <Gamepad2 className="h-6 w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-extrabold text-[#F8FAFC]">1. Слова (Игра)</span>
              {wordsDone ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  Сделано
                </span>
              ) : (
                <Circle className="h-4 w-4 text-[#475569]" />
              )}
            </div>
            <div className="mt-1 text-sm text-[#94A3B8]">
              {wordsDone
                ? `Пройдено сегодня: ${today.reviews} раундов`
                : `Осталось ${queueInfo.queue.length} слов · квиз и сборка`}
            </div>
          </div>
          <ArrowRight className="h-5 w-5 shrink-0 text-[#64748B]" />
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
          className={`flex w-full items-center gap-3.5 rounded-3xl border p-4 text-left shadow-sm transition active:scale-[0.99] ${
            grammarDone
              ? 'border-emerald-500/35 bg-emerald-500/8'
              : 'border-[#252B3B] bg-[#151924] active:bg-[#1C2130]'
          }`}
        >
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
            <GraduationCap className="h-6 w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate text-[15px] font-extrabold text-[#F8FAFC]">
                2. {primaryGrammar ? primaryGrammar.title : 'Тема от препода'}
              </span>
              {grammarDone ? (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  Сделано
                </span>
              ) : (
                <Circle className="h-4 w-4 shrink-0 text-[#475569]" />
              )}
            </div>
            <div className="mt-1 text-sm text-[#94A3B8]">
              {primaryGrammarStatus
                ? `${primaryGrammarStatus.pct}% · ${primaryGrammarStatus.text}`
                : 'Шпаргалка и практика'}
            </div>
          </div>
          <ArrowRight className="h-5 w-5 shrink-0 text-[#64748B]" />
        </button>

        {/* Task 3: Voice / IELTS */}
        <button
          type="button"
          onClick={() => onNavigate({ tab: 'voice' })}
          className={`flex w-full items-center gap-3.5 rounded-3xl border p-4 text-left shadow-sm transition active:scale-[0.99] ${
            voiceDone
              ? 'border-emerald-500/35 bg-emerald-500/8'
              : 'border-[#252B3B] bg-[#151924] active:bg-[#1C2130]'
          }`}
        >
          <div
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${
              voiceDone ? 'bg-emerald-500/20 text-emerald-400' : 'bg-indigo-500/15 text-indigo-400'
            }`}
          >
            <Mic className="h-6 w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-extrabold text-[#F8FAFC]">3. Голос или IELTS</span>
              {voiceDone ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  Сделано
                </span>
              ) : (
                <span className="font-mono text-xs font-bold text-[#94A3B8]">
                  {today.voiceTurns}/3
                </span>
              )}
            </div>
            <div className="mt-1 text-sm text-[#94A3B8]">
              {voiceDone
                ? `Ответов голосом: ${today.voiceTurns} · IELTS: ${today.ieltsDrills}`
                : '3 ответа вслух (Saint Louis, спор или IELTS)'}
            </div>
          </div>
          <ArrowRight className="h-5 w-5 shrink-0 text-[#64748B]" />
        </button>
      </div>

      {/* CLEAR PROGRESS & NEXT REVIEWS PANEL */}
      <div className="rounded-3xl border border-[#252B3B] bg-[#151924] p-4 shadow-sm">
        <div className="flex items-center gap-2 text-sm font-extrabold text-[#F8FAFC]">
          <CalendarClock className="h-4 w-4 text-[#F5A623]" />
          Что уже выучил и когда повтор
        </div>

        <button
          type="button"
          onClick={() => onNavigate({ tab: 'learn', sub: 'words' })}
          className="mt-3 flex w-full items-center justify-between rounded-2xl border border-[#22283A] bg-[#0E1119] p-3.5 text-left active:bg-[#1C2130]"
        >
          <div>
            <div className="text-sm font-bold text-[#F1F5F9]">
              Слова: выучено {masteredWords} · в работе {inProgressWords}
            </div>
            <div className="mt-0.5 text-xs font-medium text-[#FCD34D]">{earliestWordReview}</div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-[#64748B]" />
        </button>

        <div className="mt-2.5 space-y-2">
          {grammarTopics.map((t) => {
            const st = getTopicStatusLabel(t)
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onNavigate({ tab: 'learn', sub: 'grammar', param: t.id })}
                className="flex w-full items-center justify-between gap-2 rounded-2xl border border-[#22283A] bg-[#0E1119] p-3.5 text-left active:bg-[#1C2130]"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold text-[#F1F5F9]">{t.title}</div>
                  <div
                    className={`mt-0.5 text-xs font-medium ${
                      t.wrongIds.length > 0
                        ? 'text-rose-300'
                        : st.dueNow
                          ? 'text-[#FCD34D]'
                          : 'text-emerald-300'
                    }`}
                  >
                    {st.pct}% · {st.text}
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 shrink-0 text-[#64748B]" />
              </button>
            )
          })}
        </div>
      </div>

      {/* Compact Voice Capsule До/После */}
      <div className="rounded-3xl border border-[#252B3B] bg-[#151924] p-4 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-bold text-[#F8FAFC]">Запись голоса (До / После)</div>
            <div className="mt-0.5 text-xs text-[#94A3B8]">
              Записывай 30 сек раз в неделю — сам услышишь прогресс.
            </div>
          </div>
          {capsuleRec ? (
            <button
              type="button"
              onClick={() => void stopCapsule()}
              className="flex shrink-0 items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-2 text-xs font-extrabold text-white"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              {capsuleSec}s
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void startCapsule()}
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-[#F5A623]/40 bg-[#F5A623]/12 px-3.5 py-2 text-xs font-bold text-[#FCD34D]"
            >
              <Mic className="h-3.5 w-3.5" />
              Записать
            </button>
          )}
        </div>

        {voiceCapsules.length > 0 && (
          <div className="mt-3 space-y-2">
            {voiceCapsules.slice(0, 3).map((cap) => (
              <div
                key={cap.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-[#22283A] bg-[#0E1119] px-3.5 py-2.5"
              >
                <button
                  type="button"
                  onClick={() => playCapsule(cap.audioBlob)}
                  className="flex flex-1 items-center gap-2 text-left text-xs text-[#F1F5F9]"
                >
                  <Play className="h-3.5 w-3.5 fill-current text-emerald-400" />
                  <span className="truncate font-semibold">{cap.label}</span>
                  <span className="font-mono text-xs text-[#64748B]">{cap.durationSec}s</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateVoiceCapsules(voiceCapsules.filter((x) => x.id !== cap.id))
                  }
                  className="p-1 text-[#64748B] active:text-rose-400"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
