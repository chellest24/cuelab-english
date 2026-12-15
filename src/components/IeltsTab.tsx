import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  BookOpenCheck,
  Check,
  Clock,
  Edit3,
  History,
  Keyboard,
  Loader2,
  Mic,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react'
import { IELTS_SPEAKING_PROMPTS, IELTS_WRITING_PROMPTS } from '../data/prompts'
import {
  speakEnglish,
  startAudioRecording,
  stopSpeaking,
  unlockAudioPlayback,
  type ActiveRecorder,
} from '../lib/audio'
import { analyzeIeltsEssayOffline } from '../lib/diagnostics'
import {
  evaluateIeltsSpeakingTurn,
  evaluateIeltsWriting,
  generateFreshScenario,
  transcribeAudio,
} from '../lib/openai'
import type {
  AppRoute,
  AppSettings,
  IeltsDraftState,
  IeltsHistoryEntry,
  PhraseUpgrade,
  VocabCategory,
} from '../types'

interface IeltsTabProps {
  routeSub?: string
  onBack?: () => void
  draft: IeltsDraftState
  history: IeltsHistoryEntry[]
  settings: AppSettings
  onUpdateDraft: (next: IeltsDraftState) => void
  onRecordHistory: (entry: IeltsHistoryEntry) => void
  onNavigate: (route: AppRoute, options?: { replace?: boolean }) => void
  onSavePhrase: (phrase: {
    en: string
    ru: string
    nuance: string
    examples: string[]
    category: VocabCategory
    source: string
  }) => boolean
  onIeltsCompleted: () => void
  onOpenSettings: () => void
  onNotify: (kind: 'success' | 'error' | 'info', text: string) => void
}

function BandBadge({ label, score }: { label: string; score: number }) {
  const color =
    score >= 7
      ? 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10'
      : score >= 6
        ? 'text-amber-300 border-amber-500/30 bg-amber-500/10'
        : 'text-rose-300 border-rose-500/30 bg-rose-500/10'
  return (
    <div className={`rounded-xl border px-2 py-2 text-center ${color}`}>
      <div className="text-[10px] font-semibold uppercase opacity-80">{label}</div>
      <div className="mt-0.5 font-mono text-lg font-black tabular-nums">{score.toFixed(1)}</div>
    </div>
  )
}

function BandTrendChart({ history }: { history: IeltsHistoryEntry[] }) {
  const points = useMemo(() => {
    const chrono = [...history].reverse().slice(-12)
    return [5.0, ...chrono.map((h) => h.overallBand)]
  }, [history])

  const w = 320
  const h = 104
  const padX = 24
  const padY = 14
  const minBand = 4.0
  const maxBand = 8.0

  const toY = (b: number) =>
    padY + ((maxBand - Math.min(maxBand, Math.max(minBand, b))) / (maxBand - minBand)) * (h - padY * 2)
  const toX = (i: number) =>
    points.length <= 1 ? padX : padX + (i / (points.length - 1)) * (w - padX * 2)

  const pathD = points.map((b, i) => `${i === 0 ? 'M' : 'L'} ${toX(i)} ${toY(b)}`).join(' ')
  const targetY = toY(6.5)

  return (
    <div className="rounded-3xl border border-[#252B3B] bg-[#151924] p-4">
      <div className="flex items-center justify-between text-xs">
        <span className="font-bold text-[#E2E8F0]">Динамика IELTS Band</span>
        <span className="font-mono text-[11px] text-emerald-400">Цель: 6.5+</span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="mt-2 h-28 w-full overflow-visible">
        {/* Target 6.5 dashed line */}
        <line
          x1={padX}
          y1={targetY}
          x2={w - padX}
          y2={targetY}
          stroke="#10b981"
          strokeWidth="1"
          strokeDasharray="4 4"
          opacity="0.55"
        />
        <text x={w - padX + 4} y={targetY + 3} fill="#34d399" fontSize="9" fontFamily="monospace">
          6.5
        </text>
        {/* Baseline 5.0 */}
        <line
          x1={padX}
          y1={toY(5.0)}
          x2={w - padX}
          y2={toY(5.0)}
          stroke="#3f3f46"
          strokeWidth="1"
        />
        <text x={4} y={toY(5.0) + 3} fill="#71717a" fontSize="9" fontFamily="monospace">
          5.0
        </text>
        {/* Trend line */}
        {points.length > 1 && (
          <path d={pathD} fill="none" stroke="#f59e0b" strokeWidth="2.5" strokeLinecap="round" />
        )}
        {points.map((b, i) => (
          <g key={i}>
            <circle
              cx={toX(i)}
              cy={toY(b)}
              r={i === points.length - 1 ? 4.5 : 3}
              fill={i === 0 ? '#71717a' : '#f59e0b'}
            />
            {i === points.length - 1 && (
              <text
                x={toX(i)}
                y={toY(b) - 8}
                textAnchor="middle"
                fill="#fcd34d"
                fontSize="10"
                fontWeight="bold"
                fontFamily="monospace"
              >
                {b.toFixed(1)}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  )
}

const PART2_BEATS = [
  { maxSec: 30, label: '0:00–0:30 · Вступление и контекст' },
  { maxSec: 75, label: '0:30–1:15 · Детали / история (Past)' },
  { maxSec: 105, label: '1:15–1:45 · Почему важно сейчас (Present)' },
  { maxSec: 999, label: '1:45–2:00 · Итог и будущее (Future)' },
]

export function IeltsTab({
  routeSub,
  onBack,
  draft,
  history,
  settings,
  onUpdateDraft,
  onRecordHistory,
  onNavigate,
  onSavePhrase,
  onIeltsCompleted,
  onOpenSettings,
  onNotify,
}: IeltsTabProps) {
  const section: 'speaking' | 'writing' | 'history' =
    routeSub === 'writing' || routeSub === 'history' ? routeSub : 'speaking'

  const part = draft.speakingPart
  const partPrompts = IELTS_SPEAKING_PROMPTS.filter((p) => p.part === part)
  const activeSpeakingPrompt =
    partPrompts[draft.speakingPromptIdx % partPrompts.length] ?? partPrompts[0]

  const [countdown, setCountdown] = useState<number | null>(null)
  const [countdownLabel, setCountdownLabel] = useState('')
  const [showCustomSpeaking, setShowCustomSpeaking] = useState(false)

  const [recording, setRecording] = useState(false)
  const [recSec, setRecSec] = useState(0)
  const [useTextInput, setUseTextInput] = useState(false)
  const [speakingText, setSpeakingText] = useState('')
  const [speakingBusy, setSpeakingBusy] = useState<string | null>(null)
  const [speakingErr, setSpeakingErr] = useState<string | null>(null)

  const activeWritingPrompt =
    IELTS_WRITING_PROMPTS[draft.writingPromptIdx % IELTS_WRITING_PROMPTS.length]
  const [showCustomWriting, setShowCustomWriting] = useState(false)
  const [showBlueprint, setShowBlueprint] = useState(false)
  const [writingSecLeft, setWritingSecLeft] = useState(40 * 60)
  const [writingTimerRunning, setWritingTimerRunning] = useState(false)
  const [writingBusy, setWritingBusy] = useState(false)
  const [writingErr, setWritingErr] = useState<string | null>(null)
  const [genTopicBusy, setGenTopicBusy] = useState(false)

  const handleGenerateFreshIelts = async (kind: 'ielts-part2' | 'ielts-writing') => {
    if (!settings.apiKey.trim()) {
      onOpenSettings()
      return
    }
    setGenTopicBusy(true)
    try {
      const fresh = await generateFreshScenario(settings.apiKey, settings.model, kind)
      if (kind === 'ielts-part2') {
        const formatted = fresh.bullets?.length
          ? `${fresh.prompt}\n• ${fresh.bullets.join('\n• ')}`
          : fresh.prompt
        onUpdateDraft({
          ...draft,
          speakingPart: 'part2',
          customSpeakingPrompt: formatted,
          lastSpeakingEval: null,
          lastSpeakingTranscript: '',
        })
      } else {
        onUpdateDraft({
          ...draft,
          customWritingPrompt: fresh.prompt,
          lastWritingEval: null,
        })
      }
      onNotify('success', `Новая тема IELTS: ${fresh.title}`)
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Ошибка генерации темы')
    } finally {
      setGenTopicBusy(false)
    }
  }

  const [savedKeys, setSavedKeys] = useState<Record<string, boolean>>({})
  const recorderRef = useRef<ActiveRecorder | null>(null)

  const offlineDiag = useMemo(() => analyzeIeltsEssayOffline(draft.essayText), [draft.essayText])

  useEffect(() => {
    if (countdown === null) return
    if (countdown <= 0) {
      setCountdown(null)
      return
    }
    const id = window.setTimeout(() => setCountdown((c) => (c !== null ? c - 1 : null)), 1000)
    return () => window.clearTimeout(id)
  }, [countdown])

  useEffect(() => {
    if (!writingTimerRunning) return
    const id = window.setInterval(() => {
      setWritingSecLeft((s) => (s > 0 ? s - 1 : 0))
    }, 1000)
    return () => window.clearInterval(id)
  }, [writingTimerRunning])

  useEffect(() => {
    if (!recording) return
    const start = Date.now()
    const id = window.setInterval(() => setRecSec(Math.floor((Date.now() - start) / 1000)), 250)
    return () => window.clearInterval(id)
  }, [recording])

  useEffect(() => {
    return () => {
      recorderRef.current?.cancel()
      stopSpeaking()
    }
  }, [])

  const saveUpgrade = (u: PhraseUpgrade, src: string) => {
    const added = onSavePhrase({
      en: u.native,
      ru: u.ru,
      nuance: u.why,
      examples: [u.native],
      category: 'ielts',
      source: src,
    })
    setSavedKeys((prev) => ({ ...prev, [u.native.toLowerCase()]: true }))
    onNotify(added ? 'success' : 'info', added ? 'Добавлено в FSRS' : 'Уже есть в FSRS')
  }

  const effectiveSpeakingPrompt = draft.customSpeakingPrompt.trim()
    ? draft.customSpeakingPrompt.trim()
    : activeSpeakingPrompt.bullets
      ? `${activeSpeakingPrompt.prompt}\nPoints: ${activeSpeakingPrompt.bullets.join('; ')}`
      : activeSpeakingPrompt.prompt

  const effectiveWritingPrompt = draft.customWritingPrompt.trim() || activeWritingPrompt.prompt

  const runSpeakingEvaluation = async (transcript: string) => {
    const clean = transcript.trim()
    if (!clean) return
    setSpeakingErr(null)
    setSpeakingBusy('Оцениваю строго по критериям IELTS Band...')
    try {
      const result = await evaluateIeltsSpeakingTurn(
        settings.apiKey,
        settings.model,
        part,
        effectiveSpeakingPrompt,
        clean,
      )
      onUpdateDraft({
        ...draft,
        lastSpeakingTranscript: clean,
        lastSpeakingEval: result,
      })
      onRecordHistory({
        id: `ielts-s-${Date.now()}`,
        kind: 'speaking',
        subLabel: part.toUpperCase(),
        topicTitle: draft.customSpeakingPrompt.trim() ? 'Своя тема' : activeSpeakingPrompt.title,
        overallBand: result.overallBand,
        subScores: {
          Fluency: result.fluencyCoherence,
          Lexical: result.lexicalResource,
          Grammar: result.grammaticalRange,
        },
        hardTruth: result.hardTruth,
        timestamp: Date.now(),
      })
      onIeltsCompleted()
      onNotify('success', `IELTS Speaking: Band ${result.overallBand.toFixed(1)}`)
    } catch (err) {
      setSpeakingErr(err instanceof Error ? err.message : 'Ошибка оценки IELTS Speaking.')
    } finally {
      setSpeakingBusy(null)
    }
  }

  const startSpeakingRec = async (withTwoMinCountdown = false) => {
    unlockAudioPlayback()
    if (!settings.apiKey.trim()) {
      onOpenSettings()
      return
    }
    setSpeakingErr(null)
    stopSpeaking()
    try {
      const rec = await startAudioRecording()
      recorderRef.current = rec
      setRecSec(0)
      setRecording(true)
      if (withTwoMinCountdown) {
        setCountdownLabel('Осталось')
        setCountdown(120)
      }
    } catch (err) {
      setSpeakingErr(err instanceof Error ? err.message : 'Нет доступа к микрофону.')
    }
  }

  const stopSpeakingRec = async () => {
    if (!recorderRef.current) return
    setRecording(false)
    setCountdown(null)
    setSpeakingBusy('Расшифровываю голос (Whisper)...')
    try {
      const { blob, ext } = await recorderRef.current.stop()
      recorderRef.current = null
      const text = await transcribeAudio(settings.apiKey, blob, ext)
      await runSpeakingEvaluation(text)
    } catch (err) {
      recorderRef.current = null
      setSpeakingBusy(null)
      setSpeakingErr(err instanceof Error ? err.message : 'Ошибка записи.')
    }
  }

  const handleEvaluateEssay = async () => {
    if (!settings.apiKey.trim()) {
      onOpenSettings()
      return
    }
    if (offlineDiag.wordCount < 40) {
      setWritingErr('Напиши хотя бы 40 слов (на реальном IELTS Task 2 минимум 250 слов).')
      return
    }
    setWritingTimerRunning(false)
    setWritingErr(null)
    setWritingBusy(true)
    try {
      const result = await evaluateIeltsWriting(
        settings.apiKey,
        settings.model,
        'task2',
        effectiveWritingPrompt,
        draft.essayText,
      )
      onUpdateDraft({ ...draft, lastWritingEval: result })
      onRecordHistory({
        id: `ielts-w-${Date.now()}`,
        kind: 'writing',
        subLabel: 'TASK 2',
        topicTitle: draft.customWritingPrompt.trim() ? 'Своя тема' : activeWritingPrompt.title,
        overallBand: result.overallBand,
        subScores: {
          Task: result.taskResponse,
          Coherence: result.coherenceCohesion,
          Lexical: result.lexicalResource,
          Grammar: result.grammaticalRange,
        },
        hardTruth: result.hardTruth,
        timestamp: Date.now(),
      })
      onIeltsCompleted()
      onNotify('success', `IELTS Writing: Band ${result.overallBand.toFixed(1)}`)
    } catch (err) {
      setWritingErr(err instanceof Error ? err.message : 'Ошибка проверки эссе.')
    } finally {
      setWritingBusy(false)
    }
  }

  const activePart2Beat =
    PART2_BEATS.find((b) => recSec <= b.maxSec) ?? PART2_BEATS[PART2_BEATS.length - 1]

  const formatClock = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`

  return (
    <div className="flex h-full flex-col">
      {/* Top back + 3-way switch */}
      <div className="flex shrink-0 items-center gap-2 border-b border-[#1E2332] bg-[#0B0D13]/95 px-3.5 py-2.5">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="flex h-10 shrink-0 items-center gap-1 rounded-xl border border-[#252B3B] bg-[#151924] px-3 text-xs font-semibold text-[#E2E8F0] active:bg-[#1E2436]"
          >
            <ArrowLeft className="h-4 w-4" />
            Назад
          </button>
        )}
        <div className="grid flex-1 grid-cols-3 gap-1 rounded-xl border border-[#1E2332] bg-[#121620] p-1">
          <button
            type="button"
            onClick={() =>
              onNavigate({ tab: 'voice', sub: 'ielts', param: 'speaking' }, { replace: true })
            }
            className={`rounded-lg py-1.5 text-xs font-bold transition ${
              section === 'speaking' ? 'bg-[#F5A623] text-[#0B0D13]' : 'text-[#94A3B8]'
            }`}
          >
            Speaking
          </button>
          <button
            type="button"
            onClick={() =>
              onNavigate({ tab: 'voice', sub: 'ielts', param: 'writing' }, { replace: true })
            }
            className={`rounded-lg py-1.5 text-xs font-bold transition ${
              section === 'writing' ? 'bg-[#F5A623] text-[#0B0D13]' : 'text-[#94A3B8]'
            }`}
          >
            Writing
          </button>
          <button
            type="button"
            onClick={() =>
              onNavigate({ tab: 'voice', sub: 'ielts', param: 'history' }, { replace: true })
            }
            className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-bold transition ${
              section === 'history' ? 'bg-[#252B3B] text-[#F8FAFC]' : 'text-[#94A3B8]'
            }`}
          >
            <History className="h-3.5 w-3.5" />
            Band ({history.length})
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3">
        {section === 'speaking' && (
          <>
            <div className="flex items-center gap-1.5">
              <div className="grid flex-1 grid-cols-3 gap-1.5">
                {(['part1', 'part2', 'part3'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      onUpdateDraft({
                        ...draft,
                        speakingPart: p,
                        speakingPromptIdx: 0,
                        customSpeakingPrompt: '',
                      })
                      setCountdown(null)
                    }}
                    className={`rounded-xl py-2 text-xs font-semibold ${
                      part === p
                        ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40'
                        : 'bg-[#151924] text-[#94A3B8]'
                    }`}
                  >
                    {p === 'part1' ? 'Part 1' : p === 'part2' ? 'Part 2 (2м)' : 'Part 3'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={genTopicBusy}
                onClick={() => void handleGenerateFreshIelts('ielts-part2')}
                title="Свежая карточка IELTS от ИИ"
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30"
              >
                {genTopicBusy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowCustomSpeaking((v) => !v)}
                title="Свой вопрос"
                className={`flex h-9 w-9 items-center justify-center rounded-xl ring-1 ${
                  showCustomSpeaking
                    ? 'bg-amber-500/20 text-amber-300 ring-amber-500/40'
                    : 'bg-[#151924] text-[#CBD5E1] ring-[#252B3B]'
                }`}
              >
                <Edit3 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateDraft({
                    ...draft,
                    speakingPromptIdx: draft.speakingPromptIdx + 1,
                    customSpeakingPrompt: '',
                    lastSpeakingEval: null,
                    lastSpeakingTranscript: '',
                  })
                  setCountdown(null)
                }}
                title="Другая карточка"
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#151924] text-[#CBD5E1] ring-1 ring-[#252B3B]"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>

            {showCustomSpeaking && (
              <textarea
                rows={2}
                value={draft.customSpeakingPrompt}
                onChange={(e) => onUpdateDraft({ ...draft, customSpeakingPrompt: e.target.value })}
                placeholder="Вставь свой вопрос IELTS (от препода или из пробника)..."
                className="w-full rounded-2xl border border-amber-500/40 bg-[#151924] p-3 text-[#F8FAFC] placeholder:text-[#8B95A8] focus:outline-none"
              />
            )}

            <div className="rounded-3xl border border-[#252B3B] bg-[#151924] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                  {draft.customSpeakingPrompt.trim() ? 'Твоя тема' : activeSpeakingPrompt.title}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    unlockAudioPlayback()
                    void speakEnglish(
                      draft.customSpeakingPrompt.trim() || activeSpeakingPrompt.prompt,
                      settings,
                    )
                  }}
                  className="flex items-center gap-1 rounded-lg bg-[#1C2130] px-2.5 py-1 text-[11px] text-[#E2E8F0]"
                >
                  <Volume2 className="h-3.5 w-3.5 text-amber-400" />
                  Слушать
                </button>
              </div>
              <p className="mt-2 select-text text-[15px] font-medium leading-relaxed text-[#F8FAFC]">
                {draft.customSpeakingPrompt.trim() || activeSpeakingPrompt.prompt}
              </p>

              {!draft.customSpeakingPrompt.trim() && activeSpeakingPrompt.bullets && (
                <ul className="mt-3 space-y-1 border-t border-[#252B3B] pt-2.5 text-xs text-[#CBD5E1]">
                  {activeSpeakingPrompt.bullets.map((b, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="text-amber-400">•</span>
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              )}

              {part === 'part2' && (
                <div className="mt-3 space-y-2 border-t border-[#252B3B] pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCountdownLabel('Подготовка')
                        setCountdown(60)
                      }}
                      className="flex items-center gap-1 rounded-xl bg-[#1C2130] px-3 py-1.5 text-[11px] font-semibold text-[#E2E8F0]"
                    >
                      <Clock className="h-3.5 w-3.5 text-amber-400" />
                      1 мин подготовка
                    </button>
                    {!recording && (
                      <button
                        type="button"
                        disabled={!!speakingBusy}
                        onClick={() => void startSpeakingRec(true)}
                        className="flex items-center gap-1 rounded-xl bg-emerald-500/15 px-3 py-1.5 text-[11px] font-bold text-emerald-300 ring-1 ring-emerald-500/30"
                      >
                        <Mic className="h-3.5 w-3.5" />
                        Старт 2 мин + Запись
                      </button>
                    )}
                    {countdown !== null && (
                      <span className="ml-auto font-mono text-sm font-black tabular-nums text-amber-300">
                        {countdownLabel}: {formatClock(countdown)}
                      </span>
                    )}
                  </div>

                  {/* Live PPF Structure Pacer while speaking */}
                  <div className="rounded-xl bg-[#0E1119]/80 px-3 py-2 text-[11px]">
                    <div className="font-bold text-[#94A3B8]">
                      {recording
                        ? `Сейчас держи ритм → ${activePart2Beat.label}`
                        : 'Схема PPF на 2 минуты (чтобы не замолчать на 45-й секунде): Вступление → Прошлое → Сейчас → Будущее'}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {useTextInput ? (
              <div className="space-y-2 rounded-2xl border border-[#252B3B] bg-[#151924] p-3">
                <textarea
                  rows={4}
                  value={speakingText}
                  onChange={(e) => setSpeakingText(e.target.value)}
                  placeholder="Напиши свой ответ (если сейчас нельзя говорить вслух)..."
                  className="w-full rounded-xl border border-[#252B3B] bg-[#0E1119] p-2.5 text-[#F8FAFC] placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setUseTextInput(false)}
                    className="rounded-xl bg-[#1C2130] px-3 py-2 text-xs text-[#CBD5E1]"
                  >
                    Микрофон
                  </button>
                  <button
                    type="button"
                    disabled={!speakingText.trim() || !!speakingBusy}
                    onClick={() => void runSpeakingEvaluation(speakingText)}
                    className="flex-1 rounded-xl bg-amber-500 py-2 text-xs font-bold text-zinc-950 disabled:opacity-40"
                  >
                    Оценить ответ (Band Score)
                  </button>
                </div>
              </div>
            ) : recording ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    recorderRef.current?.cancel()
                    recorderRef.current = null
                    setRecording(false)
                    setCountdown(null)
                  }}
                  className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#151924] text-[#94A3B8] ring-1 ring-[#252B3B]"
                >
                  <X className="h-5 w-5" />
                </button>
                <div className="flex h-12 flex-1 items-center justify-between rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4">
                  <span className="flex items-center gap-2 text-xs font-bold text-rose-300">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" />
                    REC Speaking
                  </span>
                  <span className="font-mono text-sm font-bold tabular-nums text-rose-200">
                    {formatClock(recSec)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void stopSpeakingRec()}
                  className="flex h-12 items-center gap-1.5 rounded-2xl bg-rose-500 px-4 text-xs font-bold text-white"
                >
                  <Square className="h-4 w-4 fill-current" />
                  Оценить
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setUseTextInput(true)}
                  className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#151924] text-[#94A3B8] ring-1 ring-[#252B3B]"
                >
                  <Keyboard className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  disabled={!!speakingBusy}
                  onClick={() => void startSpeakingRec(false)}
                  className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-amber-500 text-sm font-bold text-zinc-950 active:scale-[0.99] disabled:opacity-40"
                >
                  <Mic className="h-5 w-5" />
                  Ответить на IELTS Speaking
                </button>
              </div>
            )}

            {speakingBusy && (
              <div className="flex items-center gap-2 rounded-xl border border-[#252B3B] bg-[#151924] p-3 text-xs text-[#CBD5E1]">
                <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                {speakingBusy}
              </div>
            )}

            {speakingErr && (
              <div className="rounded-xl bg-rose-500/10 p-3 text-xs text-rose-200">
                {speakingErr}
              </div>
            )}

            {draft.lastSpeakingEval && (
              <div className="space-y-3 rounded-3xl border border-[#252B3B] bg-[#151924] p-4">
                <div className="grid grid-cols-4 gap-1.5">
                  <BandBadge label="Overall" score={draft.lastSpeakingEval.overallBand} />
                  <BandBadge label="Fluency" score={draft.lastSpeakingEval.fluencyCoherence} />
                  <BandBadge label="Lexical" score={draft.lastSpeakingEval.lexicalResource} />
                  <BandBadge label="Grammar" score={draft.lastSpeakingEval.grammaticalRange} />
                </div>

                {draft.lastSpeakingTranscript && (
                  <div className="select-text rounded-2xl bg-[#0E1119] p-3 text-xs text-[#CBD5E1]">
                    <div className="mb-1 text-[10px] font-bold uppercase text-[#8B95A8]">
                      Что ты сказал
                    </div>
                    {draft.lastSpeakingTranscript}
                  </div>
                )}

                <div>
                  <div className="text-xs font-bold text-amber-300">Вердикт экзаменатора</div>
                  <p className="mt-1 text-xs leading-relaxed text-[#E2E8F0]">
                    {draft.lastSpeakingEval.hardTruth}
                  </p>
                  <p className="mt-1 text-[11px] text-[#94A3B8]">
                    {draft.lastSpeakingEval.pronunciationNote}
                  </p>
                </div>

                {draft.lastSpeakingEval.errors.length > 0 && (
                  <div className="space-y-1">
                    {draft.lastSpeakingEval.errors.map((e, i) => (
                      <div
                        key={i}
                        className="rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-200"
                      >
                        {e}
                      </div>
                    ))}
                  </div>
                )}

                {draft.lastSpeakingEval.upgrades.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold uppercase text-emerald-400">
                      Апгрейд на Band 7.0+
                    </div>
                    {draft.lastSpeakingEval.upgrades.map((u, idx) => {
                      const saved = savedKeys[u.native.toLowerCase()]
                      return (
                        <div
                          key={idx}
                          className="rounded-xl border border-[#252B3B] bg-[#0E1119] p-2.5"
                        >
                          <div className="text-[11px] text-[#8B95A8] line-through">{u.original}</div>
                          <div className="mt-0.5 text-xs font-semibold text-emerald-300">
                            {u.native}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#94A3B8]">
                            {u.ru} — {u.why}
                          </div>
                          <button
                            type="button"
                            disabled={saved}
                            onClick={() => saveUpgrade(u, 'IELTS Speaking')}
                            className={`mt-2 inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                              saved
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-amber-500/20 text-amber-300'
                            }`}
                          >
                            {saved ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                            В FSRS
                          </button>
                        </div>
                      )
                    })}
                  </div>
                )}

                {draft.lastSpeakingEval.nextQuestion && (
                  <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3">
                    <div className="text-[10px] font-bold uppercase text-amber-300">
                      Доп. вопрос экзаменатора
                    </div>
                    <div className="mt-1 text-xs text-[#F8FAFC]">
                      {draft.lastSpeakingEval.nextQuestion}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {section === 'writing' && (
          <>
            <div className="rounded-3xl border border-[#252B3B] bg-[#151924] p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                  {draft.customWritingPrompt.trim() ? 'Своя тема Task 2' : activeWritingPrompt.title}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowBlueprint((v) => !v)}
                    className="flex items-center gap-1 rounded-lg bg-[#1C2130] px-2 py-1 text-[11px] text-amber-300"
                  >
                    <BookOpenCheck className="h-3.5 w-3.5" />
                    Структура
                  </button>
                  <button
                    type="button"
                    disabled={genTopicBusy}
                    onClick={() => void handleGenerateFreshIelts('ielts-writing')}
                    title="Свежая тема эссе от ИИ"
                    className="rounded-lg bg-amber-500/15 p-1.5 text-amber-300"
                  >
                    {genTopicBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCustomWriting((v) => !v)}
                    className="rounded-lg bg-[#1C2130] px-2 py-1 text-[11px] text-[#E2E8F0]"
                  >
                    Своя
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateDraft({
                        ...draft,
                        writingPromptIdx: draft.writingPromptIdx + 1,
                        customWritingPrompt: '',
                        lastWritingEval: null,
                      })
                    }
                    className="rounded-lg bg-[#1C2130] p-1.5 text-[#E2E8F0]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {showCustomWriting ? (
                <textarea
                  rows={3}
                  value={draft.customWritingPrompt}
                  onChange={(e) => onUpdateDraft({ ...draft, customWritingPrompt: e.target.value })}
                  placeholder="Вставь формулировку эссе..."
                  className="mt-2 w-full rounded-xl border border-amber-500/40 bg-[#0E1119] p-2.5 text-[#F8FAFC] focus:outline-none"
                />
              ) : (
                <p className="mt-2 select-text text-sm leading-relaxed text-[#F8FAFC]">
                  {effectiveWritingPrompt}
                </p>
              )}

              {showBlueprint && (
                <div className="mt-3 space-y-1.5 rounded-2xl border border-[#252B3B] bg-[#0E1119] p-3 text-[11px] text-[#CBD5E1]">
                  <div className="font-bold text-amber-300">Каркас IELTS Task 2 на Band 7.0 (4 абзаца)</div>
                  <div>
                    <b className="text-[#F8FAFC]">1. Intro (40–50 сл.):</b> перефразируй тему + чёткий тезис (твоя позиция).
                  </div>
                  <div>
                    <b className="text-[#F8FAFC]">2. Body 1 (90 сл.):</b> PEEL — Point (главная мысль) → Explain → Example → Link.
                  </div>
                  <div>
                    <b className="text-[#F8FAFC]">3. Body 2 (90 сл.):</b> второй аргумент или контраргумент (On the other hand / While...).
                  </div>
                  <div>
                    <b className="text-[#F8FAFC]">4. Conclusion (35 сл.):</b> итог другими словами, БЕЗ новых идей.
                  </div>
                </div>
              )}

              {/* Official 40-min timer */}
              <div className="mt-3 flex items-center justify-between border-t border-[#252B3B] pt-2.5 text-xs">
                <div className="flex items-center gap-1.5 font-mono font-bold tabular-nums text-[#CBD5E1]">
                  <Clock className="h-3.5 w-3.5 text-amber-400" />
                  {formatClock(writingSecLeft)}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setWritingTimerRunning((v) => !v)}
                    className="flex items-center gap-1 rounded-lg bg-[#1C2130] px-2.5 py-1 text-[11px] font-semibold text-[#E2E8F0]"
                  >
                    {writingTimerRunning ? (
                      <>
                        <Pause className="h-3 w-3" />
                        Пауза
                      </>
                    ) : (
                      <>
                        <Play className="h-3 w-3" />
                        Таймер 40м
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setWritingTimerRunning(false)
                      setWritingSecLeft(40 * 60)
                    }}
                    className="rounded-lg bg-[#1C2130] p-1.5 text-[#94A3B8]"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-2 font-mono tabular-nums text-[#94A3B8]">
                  <span
                    className={`font-bold ${
                      offlineDiag.wordCount >= 250
                        ? 'text-emerald-400'
                        : offlineDiag.wordCount >= 120
                          ? 'text-amber-400'
                          : 'text-[#8B95A8]'
                    }`}
                  >
                    {offlineDiag.wordCount}/250 сл.
                  </span>
                  <span>·</span>
                  <span>{offlineDiag.paragraphCount} абз.</span>
                  {offlineDiag.wordCount > 15 && (
                    <>
                      <span>·</span>
                      <span>~{offlineDiag.avgWordsPerSentence} сл/фразу</span>
                    </>
                  )}
                </div>
                <span className="text-[10px] text-[#8B95A8]">автосохранение</span>
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-[#151924]">
                <div
                  className={`h-full transition-all ${
                    offlineDiag.wordCount >= 250 ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                  style={{ width: `${Math.min(100, Math.round((offlineDiag.wordCount / 250) * 100))}%` }}
                />
              </div>

              <textarea
                rows={9}
                value={draft.essayText}
                onChange={(e) => onUpdateDraft({ ...draft, essayText: e.target.value })}
                placeholder="Пиши эссе здесь — можешь переключиться на «Слова», текст не пропадёт..."
                className="w-full rounded-2xl border border-[#252B3B] bg-[#151924] p-3.5 text-[#F8FAFC] placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none"
              />

              {/* Instant $0 Offline Diagnostics */}
              {(offlineDiag.warnings.length > 0 || offlineDiag.weakHits.length > 0) && (
                <div className="space-y-1.5 rounded-2xl border border-[#252B3B] bg-[#151924]/70 p-3 text-[11px]">
                  <div className="flex items-center gap-1.5 font-bold text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Моментальная проверка до отправки ($0)
                  </div>
                  {offlineDiag.warnings.map((w, i) => (
                    <div key={i} className="text-rose-300">
                      • {w}
                    </div>
                  ))}
                  {offlineDiag.weakHits.length > 0 && (
                    <div className="space-y-1 pt-1">
                      <div className="text-[#94A3B8]">Слабые B1-слова (замени ради Lexical Band 7):</div>
                      {offlineDiag.weakHits.slice(0, 4).map((hit, i) => (
                        <div key={i} className="rounded-lg bg-[#0E1119] px-2.5 py-1.5 text-[#CBD5E1]">
                          <span className="font-mono font-bold text-rose-300">
                            {hit.word} (×{hit.count})
                          </span>{' '}
                          → <span className="text-emerald-300">{hit.better}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {writingErr && (
                <div className="rounded-xl bg-rose-500/10 p-3 text-xs text-rose-200">
                  {writingErr}
                </div>
              )}
              <button
                type="button"
                disabled={writingBusy || !draft.essayText.trim()}
                onClick={() => void handleEvaluateEssay()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-500 py-3 text-sm font-bold text-zinc-950 active:scale-[0.99] disabled:opacity-40"
              >
                {writingBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Проверяю по 4 критериям IELTS...
                  </>
                ) : (
                  'Отправить на строгий разбор IELTS'
                )}
              </button>
            </div>

            {draft.lastWritingEval && (
              <div className="space-y-3 rounded-3xl border border-[#252B3B] bg-[#151924] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase text-[#94A3B8]">
                    IELTS Writing Band
                  </span>
                  <span className="rounded-xl bg-amber-500/20 px-3 py-1 font-mono text-base font-black text-amber-300">
                    Band {draft.lastWritingEval.overallBand.toFixed(1)}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  <BandBadge label="Task" score={draft.lastWritingEval.taskResponse} />
                  <BandBadge label="Coher." score={draft.lastWritingEval.coherenceCohesion} />
                  <BandBadge label="Lexical" score={draft.lastWritingEval.lexicalResource} />
                  <BandBadge label="Grammar" score={draft.lastWritingEval.grammaticalRange} />
                </div>

                <p className="text-xs leading-relaxed text-[#E2E8F0]">
                  {draft.lastWritingEval.hardTruth}
                </p>

                {draft.lastWritingEval.errors.length > 0 && (
                  <div className="space-y-1">
                    {draft.lastWritingEval.errors.map((e, i) => (
                      <div
                        key={i}
                        className="rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-200"
                      >
                        {e}
                      </div>
                    ))}
                  </div>
                )}

                {draft.lastWritingEval.rewrites.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold uppercase text-sky-400">
                      Переписка на Band 7.5
                    </div>
                    {draft.lastWritingEval.rewrites.map((r, i) => (
                      <div
                        key={i}
                        className="rounded-xl border border-[#252B3B] bg-[#0E1119] p-2.5 text-xs"
                      >
                        <div className="text-rose-300/80 line-through">{r.before}</div>
                        <div className="mt-1 font-medium text-emerald-300">{r.after}</div>
                        <div className="mt-1 text-[11px] text-[#94A3B8]">{r.why}</div>
                      </div>
                    ))}
                  </div>
                )}

                {draft.lastWritingEval.upgrades.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold uppercase text-emerald-400">
                      Коллокации в FSRS
                    </div>
                    {draft.lastWritingEval.upgrades.map((u, i) => {
                      const saved = savedKeys[u.native.toLowerCase()]
                      return (
                        <div
                          key={i}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[#252B3B] bg-[#0E1119] p-2.5"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-emerald-300">{u.native}</div>
                            <div className="text-[11px] text-[#94A3B8]">{u.ru}</div>
                          </div>
                          <button
                            type="button"
                            disabled={saved}
                            onClick={() => saveUpgrade(u, 'IELTS Writing')}
                            className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                              saved
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-amber-500/20 text-amber-300'
                            }`}
                          >
                            {saved ? 'В FSRS' : '+ FSRS'}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {section === 'history' && (
          <div className="space-y-3">
            <BandTrendChart history={history} />

            {history.length === 0 ? (
              <div className="rounded-3xl border border-[#252B3B] bg-[#151924]/60 p-5 text-center">
                <p className="text-xs leading-relaxed text-[#94A3B8]">
                  Стартовая точка — DET 85 (~IELTS 5.0). Сделай первый Speaking или Writing — здесь
                  появится реальный график твоего прогресса к 6.5+.
                </p>
              </div>
            ) : (
              history.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-[#252B3B] bg-[#151924] p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="rounded bg-[#1C2130] px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                        {item.kind === 'speaking' ? `SPEAKING ${item.subLabel}` : 'WRITING TASK 2'}
                      </span>
                      <div className="mt-1 text-sm font-bold text-[#F8FAFC]">{item.topicTitle}</div>
                    </div>
                    <div className="rounded-xl bg-amber-500/15 px-3 py-1.5 font-mono text-lg font-black tabular-nums text-amber-300">
                      {item.overallBand.toFixed(1)}
                    </div>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#94A3B8]">{item.hardTruth}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[10px] text-[#8B95A8]">
                    {Object.entries(item.subScores).map(([k, v]) => (
                      <span key={k} className="rounded bg-[#0E1119] px-2 py-0.5">
                        {k}: {v.toFixed(1)}
                      </span>
                    ))}
                    <span className="ml-auto">
                      {new Date(item.timestamp).toLocaleDateString('ru-RU')}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  )
}
