import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowRight,
  Award,
  BookOpen,
  CheckCircle2,
  Circle,
  Compass,
  Ear,
  Flame,
  KeyRound,
  Mic,
  Play,
  Square,
  Trash2,
  TrendingUp,
} from 'lucide-react'
import { startAudioRecording, stopSpeaking, type ActiveRecorder } from '../lib/audio'
import { buildDailyReviewQueue, isCardMastered, isCardNew } from '../lib/fsrs'
import { dateKey } from '../lib/storage'
import type {
  AppRoute,
  AppSettings,
  ContentPack,
  DailyStats,
  IeltsHistoryEntry,
  VocabCard,
  VocabCategory,
  VoiceCapsuleEntry,
} from '../types'

interface TodayTabProps {
  cards: VocabCard[]
  contentPacks: ContentPack[]
  dailyStats: DailyStats[]
  ieltsHistory: IeltsHistoryEntry[]
  voiceCapsules: VoiceCapsuleEntry[]
  settings: AppSettings
  onUpdateVoiceCapsules: (next: VoiceCapsuleEntry[]) => void
  onNavigate: (route: AppRoute) => void
  onOpenSettings: () => void
  onNotify: (kind: 'success' | 'error' | 'info', text: string) => void
}

const CAT_META: Array<{ id: VocabCategory; label: string; color: string }> = [
  { id: 'sound', label: 'Звук / Saint Louis', color: 'bg-amber-400' },
  { id: 'ielts', label: 'IELTS Band 7+', color: 'bg-sky-400' },
  { id: 'general', label: 'Убийцы калек B1→B2', color: 'bg-rose-400' },
  { id: 'mentalist', label: 'Сериалы / Тачки', color: 'bg-violet-400' },
  { id: 'teacher', label: 'От препода', color: 'bg-emerald-400' },
]

export function TodayTab({
  cards,
  contentPacks,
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
    const id = window.setInterval(() => setCapsuleSec(Math.floor((Date.now() - start) / 1000)), 250)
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
        label: `Чекпоинт #${voiceCapsules.length + 1} (${new Date().toLocaleDateString('ru-RU')})`,
        createdAt: Date.now(),
        durationSec: dur,
        audioBlob: blob,
      }
      onUpdateVoiceCapsules([entry, ...voiceCapsules].slice(0, 12))
      onNotify('success', 'Голосовой чекпоинт сохранён! Сравнишь через 2 недели.')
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

  // Alternate primary voice focus by day of week (even = Saint Louis, odd = Sound Engineering)
  const voiceFocusMode = new Date().getDate() % 2 === 0 ? 'saint-louis' : 'sound-eng'
  const voiceFocusLabel =
    voiceFocusMode === 'saint-louis'
      ? 'Saint Louis Interview (мотивация и бэкграунд)'
      : 'Sound Engineering (техчасть и микс)'

  const fsrsDone = queueInfo.queue.length === 0 || today.reviews >= 10
  const voiceDone = today.voiceTurns >= 3
  const ieltsOrContentDone = today.ieltsDrills >= 1 || today.contentDrills >= 1
  const blocksCompleted = [fsrsDone, voiceDone, ieltsOrContentDone].filter(Boolean).length

  // Honest reality coaching line based on real user behavior
  const coachVerdict = useMemo(() => {
    if (!settings.apiKey.trim()) {
      return 'Подключи OpenAI API-ключ в Настройках — без него работают только FSRS-слова и демо-пак, а главная цель (голос и IELTS) стоит на паузе.'
    }
    if (blocksCompleted === 3) {
      return 'Дневная норма закрыта. Не сиди в приложении лишний час — иди посмотри серию «Менталиста» или ролик про тачки с английскими сабами.'
    }
    if (today.reviews > 0 && today.voiceTurns === 0) {
      return 'Карточки повторил — ок, но на собеседовании в Риме тебя не будут спрашивать переводы слов. Переходи в «Голос» и сделай 3 ответа вслух.'
    }
    if (today.voiceTurns > 0 && today.ieltsDrills === 0) {
      return 'Голос уже разогрет — самое время добить 1 IELTS Speaking Part 2 (2 минуты) или абзац Writing.'
    }
    return 'У тебя меньше 2 месяцев до февраля. Закрой 3 коротких блока ниже (~20 мин суммарно) — это эффективнее 2 часов в Duolingo.'
  }, [settings.apiKey, blocksCompleted, today])

  // Last 7 days activity bars
  const last7Days = useMemo(() => {
    const out: Array<{ label: string; score: number; isToday: boolean }> = []
    const weekdays = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб']
    for (let i = 6; i >= 0; i--) {
      const d = new Date()
      d.setDate(d.getDate() - i)
      const k = dateKey(d)
      const st = dailyStats.find((x) => x.date === k)
      const score = st
        ? st.reviews + st.voiceTurns * 4 + st.ieltsDrills * 6 + st.contentDrills * 4
        : 0
      out.push({
        label: weekdays[d.getDay()],
        score,
        isToday: i === 0,
      })
    }
    return out
  }, [dailyStats])

  const maxBar = Math.max(12, ...last7Days.map((d) => d.score))

  // Deck mastery breakdown
  const deckStats = useMemo(() => {
    const active = cards.filter((c) => !c.deletedAt)
    return CAT_META.map((cat) => {
      const subset = active.filter((c) => c.category === cat.id)
      const started = subset.filter((c) => !isCardNew(c.fsrs)).length
      const mastered = subset.filter((c) => isCardMastered(c.fsrs)).length
      return { ...cat, total: subset.length, started, mastered }
    })
  }, [cards])

  const latestBand = ieltsHistory[0]?.overallBand ?? 5.0
  const bandHistoryCount = ieltsHistory.length

  return (
    <div className="h-full space-y-3.5 overflow-y-auto px-3.5 py-3.5">
      {/* Studio Sprint Hero */}
      <div className="relative overflow-hidden rounded-3xl border border-zinc-800 bg-gradient-to-br from-zinc-900 via-zinc-900 to-zinc-950 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-300 ring-1 ring-amber-500/30">
              <Flame className="h-3 w-3" />
              Спринт до Saint Louis & IELTS
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-mono text-3xl font-black tracking-tight text-zinc-50">
                {daysLeft !== null ? `${daysLeft} дн.` : '—'}
              </span>
              <span className="text-xs text-zinc-400">до 1 февраля</span>
            </div>
          </div>

          <div className="rounded-2xl border border-zinc-800 bg-zinc-950/80 px-3 py-2 text-right">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              {bandHistoryCount > 0 ? 'Текущий IELTS' : 'Старт (DET 85)'}
            </div>
            <div className="font-mono text-xl font-black text-amber-400">
              {latestBand.toFixed(1)}
              <span className="text-xs font-normal text-zinc-500"> / 6.5+</span>
            </div>
          </div>
        </div>

        {/* Today progress bar */}
        <div className="mt-3.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-zinc-300">Сессия на сегодня</span>
            <span className="font-mono font-bold text-amber-300">{blocksCompleted} / 3 блока</span>
          </div>
          <div className="mt-1.5 grid grid-cols-3 gap-1.5">
            {[fsrsDone, voiceDone, ieltsOrContentDone].map((done, i) => (
              <div
                key={i}
                className={`h-1.5 rounded-full transition-colors ${
                  done ? 'bg-emerald-400' : 'bg-zinc-800'
                }`}
              />
            ))}
          </div>
        </div>

        <p className="mt-3 rounded-2xl border border-zinc-800/80 bg-zinc-950/70 px-3 py-2.5 text-xs leading-relaxed text-zinc-300">
          {coachVerdict}
        </p>

        {!settings.apiKey.trim() && (
          <button
            type="button"
            onClick={onOpenSettings}
            className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-500 py-2.5 text-xs font-bold text-zinc-950 active:scale-[0.99]"
          >
            <KeyRound className="h-4 w-4" />
            Подключить свой OpenAI API-ключ
          </button>
        )}
      </div>

      {/* 3-step Daily Action Plan */}
      <div className="space-y-2">
        <div className="px-1 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
          Что делать прямо сейчас (~20 мин)
        </div>

        {/* Step 1: FSRS */}
        <button
          type="button"
          onClick={() => onNavigate({ tab: 'vocab', sub: 'review' })}
          className="flex w-full items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-900 p-3.5 text-left transition active:scale-[0.99] active:bg-zinc-800/80"
        >
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              fsrsDone ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-400'
            }`}
          >
            <BookOpen className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-zinc-100">1. Слова FSRS (5 мин)</span>
              {fsrsDone ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              ) : (
                <Circle className="h-3.5 w-3.5 text-zinc-600" />
              )}
            </div>
            <div className="mt-0.5 text-xs text-zinc-400">
              {queueInfo.queue.length > 0
                ? `${queueInfo.dueReviewCount} повторов + ${queueInfo.dueNewCount} новых (лимит ${settings.dailyNewLimit}/день)`
                : `Дневная очередь закрыта (${today.reviews} повторов сегодня)`}
            </div>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-zinc-500" />
        </button>

        {/* Step 2: Voice + A/B Shadowing */}
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-3.5">
          <button
            type="button"
            onClick={() => onNavigate({ tab: 'voice', sub: voiceFocusMode })}
            className="flex w-full items-center gap-3 text-left transition active:opacity-80"
          >
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                voiceDone ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'
              }`}
            >
              <Mic className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-zinc-100">2. Голос вслух (10 мин)</span>
                {voiceDone ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : (
                  <span className="font-mono text-[11px] text-zinc-400">{today.voiceTurns}/3</span>
                )}
              </div>
              <div className="mt-0.5 truncate text-xs text-zinc-400">{voiceFocusLabel}</div>
            </div>
            <ArrowRight className="h-4 w-4 shrink-0 text-zinc-500" />
          </button>
          <div className="mt-2.5 grid grid-cols-2 gap-1.5 border-t border-zinc-800/80 pt-2.5">
            <button
              type="button"
              onClick={() => onNavigate({ tab: 'voice', sub: 'debate' })}
              className="rounded-xl bg-zinc-950 px-2.5 py-1.5 text-[11px] font-bold text-rose-300 ring-1 ring-zinc-800 active:bg-zinc-800"
            >
              🔥 Спор / Пожар
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ tab: 'voice', sub: 'shadow' })}
              className="rounded-xl bg-zinc-950 px-2.5 py-1.5 text-[11px] font-semibold text-amber-300 ring-1 ring-zinc-800 active:bg-zinc-800"
            >
              A/B Эхо (0$)
            </button>
          </div>
        </div>

        {/* Step 3: IELTS, Blind Listening, Watchlist */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => onNavigate({ tab: 'ielts', sub: 'speaking' })}
            className="flex flex-col justify-between rounded-2xl border border-zinc-800 bg-zinc-900 p-3 text-left transition active:scale-[0.98]"
          >
            <div className="flex items-center justify-between">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
                <Award className="h-4 w-4" />
              </div>
              {today.ieltsDrills > 0 && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
            </div>
            <div className="mt-2">
              <div className="text-xs font-bold text-zinc-100">IELTS</div>
              <div className="text-[10px] text-zinc-400">Part 2 / Task 2</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate({ tab: 'content', sub: 'listen' })}
            className="flex flex-col justify-between rounded-2xl border border-zinc-800 bg-zinc-900 p-3 text-left transition active:scale-[0.98]"
          >
            <div className="flex items-center justify-between">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
                <Ear className="h-4 w-4" />
              </div>
            </div>
            <div className="mt-2">
              <div className="text-xs font-bold text-zinc-100">Уши</div>
              <div className="text-[10px] text-zinc-400">Слепой слух</div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate({ tab: 'content', sub: 'watch' })}
            className="flex flex-col justify-between rounded-2xl border border-zinc-800 bg-zinc-900 p-3 text-left transition active:scale-[0.98]"
          >
            <div className="flex items-center justify-between">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400">
                <Compass className="h-4 w-4" />
              </div>
              {today.contentDrills > 0 && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
            </div>
            <div className="mt-2">
              <div className="text-xs font-bold text-zinc-100">Гид ({contentPacks.length}+18)</div>
              <div className="text-[10px] text-zinc-400">YT / Сериалы</div>
            </div>
          </button>
        </div>
      </div>

      {/* Voice Capsule До/После */}
      <div className="rounded-3xl border border-zinc-800 bg-zinc-900/80 p-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold text-zinc-100">Капсула голоса (До / После)</div>
            <div className="text-[11px] text-zinc-400">
              Записывай 30 сек про себя раз в неделю — через месяц офигеешь от разницы.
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
            {voiceCapsules.slice(0, 4).map((cap) => (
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

      {/* 7-day activity chart */}
      <div className="rounded-3xl border border-zinc-800 bg-zinc-900/80 p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-200">
            <TrendingUp className="h-4 w-4 text-amber-400" />
            Активность за 7 дней
          </div>
          <span className="font-mono text-[11px] text-zinc-500">Output + FSRS</span>
        </div>
        <div className="mt-3 grid h-20 grid-cols-7 items-end gap-2">
          {last7Days.map((d, i) => {
            const pct = d.score > 0 ? Math.max(14, Math.round((d.score / maxBar) * 100)) : 6
            return (
              <div key={i} className="flex h-full flex-col items-center justify-end gap-1.5">
                <div className="flex w-full flex-1 items-end">
                  <div
                    className={`w-full rounded-t-lg transition-all ${
                      d.score > 0
                        ? d.isToday
                          ? 'bg-amber-400'
                          : 'bg-emerald-500/70'
                        : 'bg-zinc-800'
                    }`}
                    style={{ height: `${pct}%` }}
                  />
                </div>
                <span
                  className={`text-[10px] font-semibold ${
                    d.isToday ? 'text-amber-300' : 'text-zinc-500'
                  }`}
                >
                  {d.label}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      {/* Deck Mastery Breakdown */}
      <div className="rounded-3xl border border-zinc-800 bg-zinc-900/80 p-4">
        <div className="flex items-center justify-between">
          <div className="text-xs font-bold text-zinc-200">База фраз по направлениям</div>
          <button
            type="button"
            onClick={() => onNavigate({ tab: 'vocab', sub: 'list' })}
            className="text-[11px] font-semibold text-amber-400"
          >
            Открыть базу →
          </button>
        </div>
        <div className="mt-3 space-y-2.5">
          {deckStats.map((d) => {
            const pct = d.total > 0 ? Math.round((d.started / d.total) * 100) : 0
            return (
              <div key={d.id}>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300">{d.label}</span>
                  <span className="font-mono text-[11px] text-zinc-400">
                    {d.started}/{d.total}{' '}
                    {d.mastered > 0 && <span className="text-emerald-400">({d.mastered} крепко)</span>}
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className={`h-full rounded-full ${d.color} transition-all`}
                    style={{ width: `${Math.max(d.total > 0 ? 3 : 0, pct)}%` }}
                  />
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
