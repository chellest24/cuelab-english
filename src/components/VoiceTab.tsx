import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Check,
  ChevronRight,
  ClipboardCheck,
  Headphones,
  Keyboard,
  Lightbulb,
  Loader2,
  Mic,
  Play,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react'
import { VOICE_STARTERS } from '../data/prompts'
import {
  speakEnglish,
  startAudioRecording,
  stopSpeaking,
  unlockAudioPlayback,
  type ActiveRecorder,
} from '../lib/audio'
import {
  debriefVoiceSession,
  generateFreshScenario,
  getSpeakingHints,
  runVoiceSparringTurn,
  transcribeAudio,
  type SpeakingHint,
} from '../lib/openai'
import type {
  AppRoute,
  AppSettings,
  PhraseUpgrade,
  VocabCard,
  VocabCategory,
  VoiceMessage,
  VoiceMode,
  VoiceSessionDebrief,
  VoiceSessionsMap,
} from '../types'

interface VoiceTabProps {
  routeSub?: string
  allowedModes?: VoiceMode[]
  hideModeBar?: boolean
  onBack?: () => void
  sessions: VoiceSessionsMap
  cards: VocabCard[]
  settings: AppSettings
  onUpdateSessions: (next: VoiceSessionsMap) => void
  onUpdateSettings: (next: AppSettings) => void
  onNavigate: (route: AppRoute, options?: { replace?: boolean }) => void
  onSavePhrase: (phrase: {
    en: string
    ru: string
    nuance: string
    examples: string[]
    category: VocabCategory
    source: string
  }) => boolean
  onVoiceTurnCompleted: () => void
  onOpenSettings: () => void
  onNotify: (kind: 'success' | 'error' | 'info', text: string) => void
}

type VoiceSubView = VoiceMode | 'shadow'

const MODE_META: Array<{ id: VoiceSubView; label: string; sub: string; category: VocabCategory }> = [
  { id: 'saint-louis', label: 'Saint Louis', sub: 'Интервью', category: 'sound' },
  { id: 'sound-eng', label: 'Звукореж', sub: 'Студия', category: 'sound' },
  { id: 'debate', label: '🔥 Спор', sub: 'Пожар/батл', category: 'sound' },
  { id: 'free-talk', label: 'Трёп', sub: 'Тачки/кино', category: 'mentalist' },
  { id: 'shadow', label: 'A/B Эхо', sub: 'Shadowing', category: 'sound' },
]

function parseVoiceSub(v?: string): VoiceSubView {
  if (
    v === 'saint-louis' ||
    v === 'sound-eng' ||
    v === 'debate' ||
    v === 'free-talk' ||
    v === 'shadow'
  )
    return v
  return 'saint-louis'
}

function pickPrompt(mode: VoiceMode, avoid?: string): string {
  const list = VOICE_STARTERS[mode]
  const filtered = avoid ? list.filter((p) => p !== avoid) : list
  return filtered[Math.floor(Math.random() * filtered.length)] ?? list[0]
}

export function VoiceTab({
  routeSub,
  allowedModes,
  hideModeBar,
  onBack,
  sessions,
  cards,
  settings,
  onUpdateSessions,
  onUpdateSettings,
  onNavigate,
  onSavePhrase,
  onVoiceTurnCompleted,
  onOpenSettings,
  onNotify,
}: VoiceTabProps) {
  const subView = parseVoiceSub(routeSub)
  const chatMode: VoiceMode = subView === 'shadow' ? 'saint-louis' : subView
  const messages = sessions[chatMode]

  const [recording, setRecording] = useState(false)
  const [elapsedSec, setElapsedSec] = useState(0)
  const [vuLevel, setVuLevel] = useState(0)
  const [busyStage, setBusyStage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showKeyboard, setShowKeyboard] = useState(false)
  const [draftText, setDraftText] = useState('')
  const [savedKeys, setSavedKeys] = useState<Record<string, boolean>>({})
  const [hints, setHints] = useState<SpeakingHint[] | null>(null)
  const [loadingHints, setLoadingHints] = useState(false)
  const [debrief, setDebrief] = useState<VoiceSessionDebrief | null>(null)
  const [loadingDebrief, setLoadingDebrief] = useState(false)
  const [generatingTopic, setGeneratingTopic] = useState(false)

  // A/B Shadowing state (works $0 offline with local blob playback!)
  const shadowPool = useMemo(() => {
    return cards
      .filter((c) => !c.deletedAt && c.examples.length > 0)
      .sort((a, b) => (a.category === 'sound' ? -1 : b.category === 'sound' ? 1 : 0))
  }, [cards])
  const [shadowIdx, setShadowIdx] = useState(0)
  const [shadowTakeUrl, setShadowTakeUrl] = useState<string | null>(null)
  const [shadowRecording, setShadowRecording] = useState(false)
  const shadowAudioRef = useRef<HTMLAudioElement | null>(null)

  const recorderRef = useRef<ActiveRecorder | null>(null)
  const endRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, busyStage, hints, debrief])

  useEffect(() => {
    setHints(null)
    setError(null)
    setDebrief(null)
  }, [subView])

  useEffect(() => {
    if (!recording && !shadowRecording) return
    const start = Date.now()
    const timer = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - start) / 1000))
      if (recorderRef.current) {
        setVuLevel(recorderRef.current.getLevel())
      }
    }, 90)
    return () => window.clearInterval(timer)
  }, [recording, shadowRecording])

  useEffect(() => {
    return () => {
      recorderRef.current?.cancel()
      stopSpeaking()
      if (shadowAudioRef.current) {
        shadowAudioRef.current.pause()
      }
      if (shadowTakeUrl) URL.revokeObjectURL(shadowTakeUrl)
    }
  }, [shadowTakeUrl])

  const setModeMessages = (targetMode: VoiceMode, nextMessages: VoiceMessage[]) => {
    onUpdateSessions({
      ...sessions,
      [targetMode]: nextMessages,
    })
  }

  const switchSub = (next: VoiceSubView) => {
    stopSpeaking()
    recorderRef.current?.cancel()
    recorderRef.current = null
    setRecording(false)
    setShadowRecording(false)
    onNavigate({ tab: 'voice', sub: next }, { replace: true })
  }

  const resetCurrentQuestion = () => {
    stopSpeaking()
    recorderRef.current?.cancel()
    recorderRef.current = null
    setRecording(false)
    setError(null)
    setHints(null)
    setDebrief(null)
    const firstQ = pickPrompt(chatMode, messages[0]?.text)
    setModeMessages(chatMode, [
      {
        id: `init-${Date.now()}`,
        role: 'interviewer',
        text: firstQ,
        timestamp: Date.now(),
      },
    ])
    onNotify('info', 'Новая тема загружена')
  }

  const handleGenerateAiTopic = async () => {
    if (!settings.apiKey.trim()) {
      resetCurrentQuestion()
      return
    }
    setGeneratingTopic(true)
    setError(null)
    try {
      const fresh = await generateFreshScenario(settings.apiKey, settings.model, chatMode)
      setHints(null)
      setDebrief(null)
      setModeMessages(chatMode, [
        {
          id: `ai-init-${Date.now()}`,
          role: 'interviewer',
          text: fresh.prompt,
          timestamp: Date.now(),
        },
      ])
      onNotify('success', `Новая тема от ИИ: ${fresh.title}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось сгенерировать тему.')
    } finally {
      setGeneratingTopic(false)
    }
  }

  const cycleSpeed = () => {
    const order: Array<0.85 | 1 | 1.15> = [0.85, 1, 1.15]
    const next = order[(order.indexOf(settings.ttsSpeed) + 1) % order.length]
    onUpdateSettings({ ...settings, ttsSpeed: next })
    onNotify('info', `Скорость озвучки: ${next}x`)
  }

  const handleRequestHints = async () => {
    if (!settings.apiKey.trim()) {
      onOpenSettings()
      return
    }
    const lastInterviewer = [...messages].reverse().find((m) => m.role === 'interviewer')
    if (!lastInterviewer) return
    setLoadingHints(true)
    try {
      const res = await getSpeakingHints(
        settings.apiKey,
        settings.model,
        lastInterviewer.text,
        chatMode,
      )
      setHints(res)
    } catch {
      onNotify('error', 'Не удалось загрузить подсказки')
    } finally {
      setLoadingHints(false)
    }
  }

  const handleRunDebrief = async () => {
    if (!settings.apiKey.trim()) {
      onOpenSettings()
      return
    }
    setLoadingDebrief(true)
    setError(null)
    try {
      const res = await debriefVoiceSession(settings.apiKey, settings.model, chatMode, messages)
      setDebrief(res)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка подведения итогов.')
    } finally {
      setLoadingDebrief(false)
    }
  }

  const processUserText = async (transcript: string, fromVoice = false) => {
    const clean = transcript.trim()
    if (!clean || (!fromVoice && busyStage)) return
    const targetMode = chatMode
    const baseHistory = sessions[targetMode]
    setError(null)
    setHints(null)

    const userMsgId = `u-${Date.now()}`
    const pending: VoiceMessage[] = [
      ...baseHistory,
      { id: userMsgId, role: 'user', text: clean, timestamp: Date.now() },
    ]
    setModeMessages(targetMode, pending)
    setBusyStage('Разбираю ответ и готовлю вопрос...')

    try {
      const result = await runVoiceSparringTurn(
        settings.apiKey,
        settings.model,
        targetMode,
        baseHistory,
        clean,
      )

      const updated: VoiceMessage[] = [
        ...baseHistory,
        {
          id: userMsgId,
          role: 'user',
          text: clean,
          timestamp: Date.now(),
          feedback: result.feedback,
        },
        {
          id: `i-${Date.now() + 1}`,
          role: 'interviewer',
          text: result.reply,
          timestamp: Date.now() + 1,
        },
      ]
      setModeMessages(targetMode, updated)
      onVoiceTurnCompleted()

      if (settings.autoSpeak) {
        void speakEnglish(result.reply, settings)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка запроса к OpenAI.')
    } finally {
      setBusyStage(null)
    }
  }

  const handleStartRec = async () => {
    unlockAudioPlayback()
    if (!settings.apiKey.trim()) {
      setError('Подключи свой OpenAI API-ключ в Настройках — без него Whisper и разбор не работают.')
      onOpenSettings()
      return
    }
    setError(null)
    stopSpeaking()
    try {
      const rec = await startAudioRecording()
      recorderRef.current = rec
      setElapsedSec(0)
      setVuLevel(0)
      setRecording(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Нет доступа к микрофону.')
    }
  }

  const handleStopAndSend = async () => {
    unlockAudioPlayback()
    if (!recorderRef.current || busyStage) return
    setRecording(false)
    setVuLevel(0)
    setBusyStage('Расшифровываю голос (Whisper)...')
    try {
      const { blob, ext } = await recorderRef.current.stop()
      recorderRef.current = null
      const transcript = await transcribeAudio(settings.apiKey, blob, ext)
      await processUserText(transcript, true)
    } catch (err) {
      recorderRef.current = null
      setBusyStage(null)
      setError(err instanceof Error ? err.message : 'Не удалось обработать запись.')
    }
  }

  const handleCancelRec = () => {
    recorderRef.current?.cancel()
    recorderRef.current = null
    setRecording(false)
    setVuLevel(0)
  }

  // A/B Shadowing record & local playback ($0 API cost!)
  const startShadowTake = async () => {
    unlockAudioPlayback()
    stopSpeaking()
    setError(null)
    try {
      const rec = await startAudioRecording()
      recorderRef.current = rec
      setElapsedSec(0)
      setVuLevel(0)
      setShadowRecording(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Нет доступа к микрофону.')
    }
  }

  const stopShadowTake = async () => {
    if (!recorderRef.current) return
    setShadowRecording(false)
    setVuLevel(0)
    try {
      const { blob } = await recorderRef.current.stop()
      recorderRef.current = null
      if (shadowTakeUrl) URL.revokeObjectURL(shadowTakeUrl)
      const url = URL.createObjectURL(blob)
      setShadowTakeUrl(url)
      onVoiceTurnCompleted()
      onNotify('success', 'Тейк B записан — жми A и B для сравнения!')
    } catch (err) {
      recorderRef.current = null
      setError(err instanceof Error ? err.message : 'Слишком короткий тейк.')
    }
  }

  const playShadowTakeB = () => {
    if (!shadowTakeUrl) return
    stopSpeaking()
    if (!shadowAudioRef.current) {
      shadowAudioRef.current = new Audio()
    }
    shadowAudioRef.current.src = shadowTakeUrl
    void shadowAudioRef.current.play().catch(() => undefined)
  }

  const handleSaveUpgrade = (upgrade: PhraseUpgrade) => {
    const key = upgrade.native.toLowerCase()
    const meta = MODE_META.find((m) => m.id === subView)
    const added = onSavePhrase({
      en: upgrade.native,
      ru: upgrade.ru,
      nuance: upgrade.why,
      examples: [upgrade.native],
      category: meta?.category ?? 'general',
      source: `Голос: ${meta?.label ?? subView}`,
    })
    setSavedKeys((prev) => ({ ...prev, [key]: true }))
    onNotify(added ? 'success' : 'info', added ? 'Добавлено в FSRS' : 'Уже есть в базе FSRS')
  }

  const userTurnsCount = messages.filter((m) => m.role === 'user').length
  const formatSec = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

  const activeShadowCard = shadowPool[shadowIdx % Math.max(1, shadowPool.length)]

  const visibleModes = allowedModes
    ? MODE_META.filter((m) => (allowedModes as string[]).includes(m.id))
    : MODE_META

  return (
    <div className="flex h-full flex-col">
      {!hideModeBar && (
        <div className="shrink-0 border-b border-[#1E2332] bg-[#0B0D13]/95 px-3.5 py-2.5">
          <div className="flex items-center gap-2">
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
            <div className="no-scrollbar flex flex-1 gap-1.5 overflow-x-auto">
              {visibleModes.map((m) => {
                const active = subView === m.id
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => switchSub(m.id)}
                    className={`flex-1 shrink-0 rounded-xl px-3 py-1.5 text-left transition active:scale-[0.98] ${
                      active
                        ? 'border border-[#F5A623]/50 bg-[#F5A623]/15 text-[#FCD34D]'
                        : 'border border-[#252B3B] bg-[#151924] text-[#94A3B8] active:bg-[#1C2130]'
                    }`}
                  >
                    <div className="text-xs font-bold whitespace-nowrap">{m.label}</div>
                    <div className="text-[10px] whitespace-nowrap opacity-80">{m.sub}</div>
                  </button>
                )
              })}
            </div>
            <button
              type="button"
              onClick={cycleSpeed}
              title="Скорость речи"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#252B3B] bg-[#151924] font-mono text-[11px] font-bold text-[#E2E8F0] active:bg-[#1C2130]"
            >
              {settings.ttsSpeed}x
            </button>
            {subView !== 'shadow' && (
              <>
                <button
                  type="button"
                  disabled={generatingTopic}
                  onClick={() => void handleGenerateAiTopic()}
                  title="Свежая тема от ИИ (бесконечно)"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#F5A623]/40 bg-[#F5A623]/12 text-[#FCD34D] active:bg-[#F5A623]/25"
              >
                {generatingTopic ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
              </button>
              <button
                type="button"
                onClick={resetCurrentQuestion}
                title="Следующий готовый вопрос"
                className="flex h-10 w-9 shrink-0 items-center justify-center rounded-xl bg-[#151924] text-[#CBD5E1] ring-1 ring-[#252B3B] active:bg-[#1C2130]"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* A/B SHADOWING STUDIO MODE */}
      {subView === 'shadow' ? (
        <div className="flex flex-1 flex-col justify-between gap-3 overflow-y-auto px-3.5 py-3.5">
          {activeShadowCard ? (
            <>
              <div className="flex flex-1 flex-col justify-center rounded-3xl border border-[#252B3B] bg-gradient-to-b from-zinc-900 to-zinc-950 p-5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                    <Headphones className="h-3.5 w-3.5" />
                    A/B Shadowing ({(shadowIdx % shadowPool.length) + 1}/{shadowPool.length})
                  </span>
                  <span className="font-mono text-[10px] text-[#8B95A8]">0$ · локальный A/B</span>
                </div>

                <div className="mt-5">
                  <div className="text-xs font-bold text-amber-300">{activeShadowCard.en}</div>
                  {activeShadowCard.phonetic && (
                    <div className="mt-0.5 font-mono text-xs text-[#94A3B8]">
                      /{activeShadowCard.phonetic}/
                    </div>
                  )}
                  <p className="mt-4 text-xl font-bold leading-snug text-[#F8FAFC]">
                    «{activeShadowCard.examples[0]}»
                  </p>
                  <p className="mt-2.5 text-xs text-[#94A3B8]">{activeShadowCard.ru}</p>
                </div>

                {activeShadowCard.trap && (
                  <div className="mt-4 rounded-xl border border-rose-500/25 bg-rose-500/8 px-3 py-2 text-[11px] text-rose-200">
                    {activeShadowCard.trap}
                  </div>
                )}

                {/* A / B Reference Comparison Deck */}
                <div className="mt-6 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      unlockAudioPlayback()
                      void speakEnglish(activeShadowCard.examples[0], settings)
                    }}
                    className="flex flex-col items-center justify-center rounded-2xl border border-amber-500/40 bg-amber-500/12 py-3.5 text-amber-200 active:scale-[0.98]"
                  >
                    <div className="flex items-center gap-1.5 font-mono text-sm font-black">
                      <Volume2 className="h-4 w-4" />A · РЕФЕРЕНС
                    </div>
                    <span className="mt-0.5 text-[10px] opacity-75">
                      Носитель ({settings.ttsSpeed}x)
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={!shadowTakeUrl}
                    onClick={playShadowTakeB}
                    className={`flex flex-col items-center justify-center rounded-2xl border py-3.5 active:scale-[0.98] ${
                      shadowTakeUrl
                        ? 'border-emerald-500/40 bg-emerald-500/12 text-emerald-200'
                        : 'border-[#252B3B] bg-[#151924] text-zinc-600'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-mono text-sm font-black">
                      <Play className="h-4 w-4 fill-current" />B · ТВОЙ ТЕЙК
                    </div>
                    <span className="mt-0.5 text-[10px] opacity-75">
                      {shadowTakeUrl ? 'Сравнить интонацию' : 'Сначала запиши'}
                    </span>
                  </button>
                </div>
              </div>

              {error && (
                <div className="rounded-xl bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                  {error}
                </div>
              )}

              {/* Shadowing record + next */}
              <div className="flex items-center gap-2">
                {shadowRecording ? (
                  <>
                    <div className="flex h-12 flex-1 items-center justify-between rounded-2xl border border-rose-500/40 bg-rose-500/10 px-3.5">
                      <span className="flex items-center gap-1.5 text-xs font-bold text-rose-300">
                        <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" />
                        REC TAKE B
                      </span>
                      <span className="font-mono text-xs text-rose-200">
                        {formatSec(elapsedSec)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void stopShadowTake()}
                      className="flex h-12 items-center gap-1.5 rounded-2xl bg-rose-500 px-5 text-xs font-bold text-white"
                    >
                      <Square className="h-4 w-4 fill-current" />
                      Стоп
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => void startShadowTake()}
                      className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-amber-500 text-sm font-bold text-zinc-950 active:scale-[0.99]"
                    >
                      <Mic className="h-5 w-5" />
                      {shadowTakeUrl ? 'Перезаписать тейк B' : 'Повторить вслух (Тейк B)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        stopSpeaking()
                        if (shadowTakeUrl) URL.revokeObjectURL(shadowTakeUrl)
                        setShadowTakeUrl(null)
                        setShadowIdx((i) => i + 1)
                      }}
                      className="flex h-12 items-center gap-1 rounded-2xl bg-[#151924] px-4 text-xs font-bold text-[#E2E8F0] ring-1 ring-[#252B3B] active:bg-[#1C2130]"
                    >
                      Дальше
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </>
                )}
              </div>
            </>
          ) : (
            <div className="p-6 text-center text-xs text-[#8B95A8]">Нет карточек с примерами.</div>
          )}
        </div>
      ) : (
        /* INTERVIEW / TECH / FREE TALK MODE */
        <>
          <div className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3.5">
            {messages.map((msg) => (
              <div key={msg.id} className="space-y-2">
                {msg.role === 'interviewer' ? (
                  <div className="max-w-[94%] rounded-2xl rounded-tl-md border border-[#252B3B] bg-[#151924] p-3.5 shadow-sm">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                        {chatMode === 'saint-louis'
                          ? 'Saint Louis Admissions'
                          : chatMode === 'sound-eng'
                            ? 'Senior Audio Engineer'
                            : chatMode === 'debate'
                              ? '🔥 Спор / Студийный пожар'
                              : 'Native Buddy'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          unlockAudioPlayback()
                          void speakEnglish(msg.text, settings)
                        }}
                        className="flex items-center gap-1 rounded-lg bg-[#1C2130] px-2.5 py-1 text-[11px] font-medium text-[#E2E8F0] active:bg-zinc-700"
                      >
                        <Volume2 className="h-3.5 w-3.5 text-amber-400" />
                        Озвучить
                      </button>
                    </div>
                    <p className="select-text text-[15px] leading-relaxed text-[#F8FAFC]">
                      {msg.text}
                    </p>
                  </div>
                ) : (
                  <div className="ml-auto max-w-[94%] space-y-2">
                    <div className="rounded-2xl rounded-tr-md bg-amber-500/15 p-3.5 ring-1 ring-amber-500/30">
                      <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-amber-300/80">
                        Твой ответ
                      </div>
                      <p className="select-text text-[15px] leading-relaxed text-[#F8FAFC]">
                        {msg.text}
                      </p>
                    </div>

                    {msg.feedback && (
                      <div className="rounded-2xl border border-[#252B3B] bg-[#151924]/95 p-3.5 text-sm">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-[#94A3B8]">
                          Честный разбор
                        </div>
                        <p className="mt-1 text-[13px] leading-relaxed text-[#E2E8F0]">
                          {msg.feedback.honestNote}
                        </p>

                        {msg.feedback.errors.length > 0 && (
                          <div className="mt-2.5 space-y-1">
                            {msg.feedback.errors.map((e, i) => (
                              <div
                                key={i}
                                className="rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-200 ring-1 ring-rose-500/20"
                              >
                                {e}
                              </div>
                            ))}
                          </div>
                        )}

                        {msg.feedback.upgrades.length > 0 && (
                          <div className="mt-2.5 space-y-2">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                              Как сказал бы носитель / профи
                            </div>
                            {msg.feedback.upgrades.map((u, idx) => {
                              const saved = savedKeys[u.native.toLowerCase()]
                              return (
                                <div
                                  key={idx}
                                  className="rounded-xl border border-[#252B3B] bg-[#0E1119] p-2.5"
                                >
                                  {u.original && (
                                    <div className="text-[11px] text-[#8B95A8] line-through">
                                      {u.original}
                                    </div>
                                  )}
                                  <div className="mt-0.5 select-text text-[13px] font-semibold text-emerald-300">
                                    {u.native}
                                  </div>
                                  <div className="mt-0.5 text-xs text-[#94A3B8]">
                                    {u.ru} — <span className="text-[#8B95A8]">{u.why}</span>
                                  </div>
                                  <div className="mt-2 flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        unlockAudioPlayback()
                                        void speakEnglish(u.native, settings)
                                      }}
                                      className="flex items-center gap-1 rounded-lg bg-[#1C2130] px-2.5 py-1.5 text-[11px] text-[#E2E8F0]"
                                    >
                                      <Volume2 className="h-3.5 w-3.5" />
                                      Слушать
                                    </button>
                                    <button
                                      type="button"
                                      disabled={saved}
                                      onClick={() => handleSaveUpgrade(u)}
                                      className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                                        saved
                                          ? 'bg-emerald-500/20 text-emerald-300'
                                          : 'bg-amber-500/20 text-amber-300 active:bg-amber-500/30'
                                      }`}
                                    >
                                      {saved ? (
                                        <>
                                          <Check className="h-3.5 w-3.5" />В FSRS
                                        </>
                                      ) : (
                                        <>
                                          <Plus className="h-3.5 w-3.5" />В FSRS
                                        </>
                                      )}
                                    </button>
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}

            {/* Session Debrief Verdict Card */}
            {debrief && (
              <div className="rounded-3xl border border-amber-500/40 bg-[#151924] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                    Итог сессии
                  </span>
                  <span className="rounded-xl bg-amber-500/20 px-2.5 py-1 font-mono text-sm font-black text-amber-300">
                    Готовность: {debrief.readinessScore}%
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[#F8FAFC]">{debrief.verdict}</p>
                {debrief.strengths.length > 0 && (
                  <div className="mt-2.5 space-y-1">
                    {debrief.strengths.map((s, i) => (
                      <div key={i} className="text-xs text-emerald-300">
                        + {s}
                      </div>
                    ))}
                  </div>
                )}
                {debrief.blockers.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {debrief.blockers.map((b, i) => (
                      <div key={i} className="text-xs text-rose-300">
                        − {b}
                      </div>
                    ))}
                  </div>
                )}
                {debrief.topPhrases?.length > 0 && (
                  <div className="mt-3 space-y-1.5 border-t border-[#252B3B] pt-2.5">
                    {debrief.topPhrases.map((p, i) => {
                      const saved = savedKeys[p.native.toLowerCase()]
                      return (
                        <div
                          key={i}
                          className="flex items-center justify-between gap-2 rounded-xl bg-[#0E1119] p-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-emerald-300">{p.native}</div>
                            <div className="text-[11px] text-[#94A3B8]">{p.ru}</div>
                          </div>
                          <button
                            type="button"
                            disabled={saved}
                            onClick={() => handleSaveUpgrade(p)}
                            className="shrink-0 rounded-lg bg-amber-500/20 px-2 py-1 text-[11px] font-bold text-amber-300 disabled:opacity-50"
                          >
                            {saved ? '✓' : '+ FSRS'}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Helper row: Hints + Session Debrief */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {!hints ? (
                <button
                  type="button"
                  disabled={loadingHints}
                  onClick={() => void handleRequestHints()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#252B3B] bg-[#151924]/70 px-3 py-2 text-xs font-medium text-[#94A3B8] active:bg-[#1C2130] active:text-[#E2E8F0]"
                >
                  {loadingHints ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
                  ) : (
                    <Lightbulb className="h-3.5 w-3.5 text-amber-400" />
                  )}
                  Завис? 3 опоры
                </button>
              ) : null}

              {userTurnsCount >= 2 && (
                <button
                  type="button"
                  disabled={loadingDebrief}
                  onClick={() => void handleRunDebrief()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-300"
                >
                  {loadingDebrief ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ClipboardCheck className="h-3.5 w-3.5" />
                  )}
                  Подвести итог интервью
                </button>
              )}
            </div>

            {hints && (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/8 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    Опоры для старта ответа (тап — озвучить)
                  </span>
                  <button type="button" onClick={() => setHints(null)} className="text-[#8B95A8]">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="space-y-1.5">
                  {hints.map((h, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => {
                        unlockAudioPlayback()
                        void speakEnglish(h.en, settings)
                      }}
                      className="block w-full rounded-xl bg-[#0E1119]/80 px-3 py-2 text-left active:bg-[#151924]"
                    >
                      <div className="text-xs font-semibold text-amber-200">{h.en}</div>
                      <div className="text-[11px] text-[#94A3B8]">{h.ru}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {busyStage && (
              <div className="flex items-center gap-2 rounded-xl border border-[#252B3B] bg-[#151924] px-3 py-2.5 text-xs text-[#CBD5E1]">
                <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                {busyStage}
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-200">
                {error}
              </div>
            )}

            <div ref={endRef} />
          </div>

          {/* Bottom studio recorder bar */}
          <div className="shrink-0 border-t border-[#252B3B]/80 bg-[#0E1119] px-3 py-2.5">
            {showKeyboard ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (!draftText.trim() || busyStage) return
                  unlockAudioPlayback()
                  const text = draftText
                  setDraftText('')
                  void processUserText(text)
                }}
                className="flex items-end gap-2"
              >
                <button
                  type="button"
                  onClick={() => setShowKeyboard(false)}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#151924] text-[#CBD5E1] ring-1 ring-[#252B3B]"
                >
                  <Mic className="h-5 w-5" />
                </button>
                <textarea
                  rows={2}
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  placeholder="Напиши ответ по-английски (режим для метро)..."
                  className="flex-1 resize-none rounded-xl border border-[#252B3B] bg-[#151924] px-3 py-2 text-[#F8FAFC] placeholder:text-[#8B95A8] focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!draftText.trim() || !!busyStage}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-zinc-950 disabled:opacity-40"
                >
                  <Send className="h-5 w-5" />
                </button>
              </form>
            ) : recording ? (
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleCancelRec}
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#151924] text-[#94A3B8] ring-1 ring-[#252B3B]"
                >
                  <X className="h-5 w-5" />
                </button>

                <div className="flex flex-1 flex-col justify-center rounded-2xl border border-rose-500/40 bg-rose-500/10 px-3 py-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-bold text-rose-300">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" />
                      REC
                    </span>
                    <span className="font-mono text-rose-200">{formatSec(elapsedSec)}</span>
                  </div>
                  <div className="mt-1.5 flex h-2 items-center gap-0.5 overflow-hidden rounded-full bg-[#0E1119]/80 p-0.5">
                    {Array.from({ length: 16 }).map((_, i) => {
                      const threshold = (i + 1) / 16
                      const lit = vuLevel >= threshold * 0.85
                      const color =
                        i > 12 ? 'bg-rose-500' : i > 9 ? 'bg-amber-400' : 'bg-emerald-400'
                      return (
                        <div
                          key={i}
                          className={`h-full flex-1 rounded-sm transition-opacity duration-75 ${
                            lit ? color : 'bg-[#1C2130]'
                          }`}
                        />
                      )
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleStopAndSend()}
                  className="flex h-12 shrink-0 items-center gap-2 rounded-2xl bg-rose-500 px-4 text-sm font-bold text-white active:scale-[0.98]"
                >
                  <Square className="h-4 w-4 fill-current" />
                  Стоп
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowKeyboard(true)}
                  title="Режим текста"
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#151924] text-[#94A3B8] ring-1 ring-[#252B3B] active:bg-[#1C2130]"
                >
                  <Keyboard className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  disabled={!!busyStage}
                  onClick={() => void handleStartRec()}
                  className="flex h-12 flex-1 items-center justify-center gap-2.5 rounded-2xl bg-amber-500 text-sm font-bold text-zinc-950 shadow-lg shadow-amber-500/15 active:scale-[0.99] active:bg-amber-400 disabled:opacity-40"
                >
                  <Mic className="h-5 w-5" />
                  Нажать и ответить голосом
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
