import { useEffect, useRef, useState } from 'react'
import {
  Check,
  Keyboard,
  Lightbulb,
  Loader2,
  Mic,
  Plus,
  RefreshCw,
  Send,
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
  getSpeakingHints,
  runVoiceSparringTurn,
  transcribeAudio,
  type SpeakingHint,
} from '../lib/openai'
import type {
  AppRoute,
  AppSettings,
  PhraseUpgrade,
  VocabCategory,
  VoiceMessage,
  VoiceMode,
  VoiceSessionsMap,
} from '../types'

interface VoiceTabProps {
  routeSub?: string
  sessions: VoiceSessionsMap
  settings: AppSettings
  onUpdateSessions: (next: VoiceSessionsMap) => void
  onUpdateSettings: (next: AppSettings) => void
  onNavigate: (route: AppRoute) => void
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

const MODE_META: Array<{ id: VoiceMode; label: string; sub: string; category: VocabCategory }> = [
  { id: 'saint-louis', label: 'Saint Louis', sub: 'Интервью Рим', category: 'sound' },
  { id: 'sound-eng', label: 'Звукореж', sub: 'Студия / тех', category: 'sound' },
  { id: 'free-talk', label: 'Свободный', sub: 'Тачки / сериал', category: 'mentalist' },
]

function isValidMode(v?: string): v is VoiceMode {
  return v === 'saint-louis' || v === 'sound-eng' || v === 'free-talk'
}

function pickPrompt(mode: VoiceMode, avoid?: string): string {
  const list = VOICE_STARTERS[mode]
  const filtered = avoid ? list.filter((p) => p !== avoid) : list
  return filtered[Math.floor(Math.random() * filtered.length)] ?? list[0]
}

export function VoiceTab({
  routeSub,
  sessions,
  settings,
  onUpdateSessions,
  onUpdateSettings,
  onNavigate,
  onSavePhrase,
  onVoiceTurnCompleted,
  onOpenSettings,
  onNotify,
}: VoiceTabProps) {
  const mode: VoiceMode = isValidMode(routeSub) ? routeSub : 'saint-louis'
  const messages = sessions[mode]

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

  const recorderRef = useRef<ActiveRecorder | null>(null)
  const endRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, busyStage, hints])

  useEffect(() => {
    setHints(null)
    setError(null)
  }, [mode])

  useEffect(() => {
    if (!recording) return
    const start = Date.now()
    const timer = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - start) / 1000))
      if (recorderRef.current) {
        setVuLevel(recorderRef.current.getLevel())
      }
    }, 90)
    return () => window.clearInterval(timer)
  }, [recording])

  useEffect(() => {
    return () => {
      recorderRef.current?.cancel()
      stopSpeaking()
    }
  }, [])

  const setModeMessages = (targetMode: VoiceMode, nextMessages: VoiceMessage[]) => {
    onUpdateSessions({
      ...sessions,
      [targetMode]: nextMessages,
    })
  }

  const switchMode = (nextMode: VoiceMode) => {
    stopSpeaking()
    recorderRef.current?.cancel()
    recorderRef.current = null
    setRecording(false)
    onNavigate({ tab: 'voice', sub: nextMode })
  }

  const resetCurrentQuestion = () => {
    stopSpeaking()
    recorderRef.current?.cancel()
    recorderRef.current = null
    setRecording(false)
    setError(null)
    setHints(null)
    const firstQ = pickPrompt(mode, messages[0]?.text)
    setModeMessages(mode, [
      {
        id: `init-${Date.now()}`,
        role: 'interviewer',
        text: firstQ,
        timestamp: Date.now(),
      },
    ])
    onNotify('info', 'Новый вопрос загружен')
  }

  const cycleSpeed = () => {
    const order: Array<0.85 | 1 | 1.15> = [0.85, 1, 1.15]
    const next = order[(order.indexOf(settings.ttsSpeed) + 1) % order.length]
    onUpdateSettings({ ...settings, ttsSpeed: next })
    onNotify('info', `Скорость озвучки: ${next}x`)
  }

  const handleRequestHints = async () => {
    const lastInterviewer = [...messages].reverse().find((m) => m.role === 'interviewer')
    if (!lastInterviewer) return
    setLoadingHints(true)
    try {
      const res = await getSpeakingHints(settings.apiKey, settings.model, lastInterviewer.text, mode)
      setHints(res)
    } catch {
      onNotify('error', 'Не удалось загрузить подсказки')
    } finally {
      setLoadingHints(false)
    }
  }

  const processUserText = async (transcript: string) => {
    const clean = transcript.trim()
    if (!clean) return
    setError(null)
    setHints(null)

    const userMsgId = `u-${Date.now()}`
    const pending: VoiceMessage[] = [
      ...messages,
      { id: userMsgId, role: 'user', text: clean, timestamp: Date.now() },
    ]
    setModeMessages(mode, pending)
    setBusyStage('Разбираю ответ и готовлю вопрос...')

    try {
      const result = await runVoiceSparringTurn(
        settings.apiKey,
        settings.model,
        mode,
        messages,
        clean,
      )

      const updated: VoiceMessage[] = [
        ...messages,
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
      setModeMessages(mode, updated)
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
    if (!recorderRef.current) return
    setRecording(false)
    setVuLevel(0)
    setBusyStage('Расшифровываю голос (Whisper)...')
    try {
      const { blob, ext } = await recorderRef.current.stop()
      recorderRef.current = null
      const transcript = await transcribeAudio(settings.apiKey, blob, ext)
      await processUserText(transcript)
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

  const handleSaveUpgrade = (upgrade: PhraseUpgrade) => {
    const key = upgrade.native.toLowerCase()
    const meta = MODE_META.find((m) => m.id === mode)
    const added = onSavePhrase({
      en: upgrade.native,
      ru: upgrade.ru,
      nuance: upgrade.why,
      examples: [upgrade.native],
      category: meta?.category ?? 'general',
      source: `Голос: ${meta?.label ?? mode}`,
    })
    setSavedKeys((prev) => ({ ...prev, [key]: true }))
    onNotify(added ? 'success' : 'info', added ? 'Добавлено в FSRS' : 'Уже есть в твоей базе FSRS')
  }

  const formatSec = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

  return (
    <div className="flex h-full flex-col">
      {/* Mode selector + speed + reset */}
      <div className="shrink-0 border-b border-zinc-800/80 bg-zinc-950/90 px-3 py-2.5">
        <div className="flex items-center gap-1.5">
          <div className="grid flex-1 grid-cols-3 gap-1.5">
            {MODE_META.map((m) => {
              const active = mode === m.id
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => switchMode(m.id)}
                  className={`rounded-xl px-2 py-2 text-left transition active:scale-[0.98] ${
                    active
                      ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/50'
                      : 'bg-zinc-900 text-zinc-400 active:bg-zinc-800'
                  }`}
                >
                  <div className="truncate text-xs font-bold">{m.label}</div>
                  <div className="truncate text-[10px] opacity-75">{m.sub}</div>
                </button>
              )
            })}
          </div>
          <button
            type="button"
            onClick={cycleSpeed}
            title="Скорость речи"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-zinc-900 font-mono text-[11px] font-bold text-zinc-300 ring-1 ring-zinc-800 active:bg-zinc-800"
          >
            {settings.ttsSpeed}x
          </button>
          <button
            type="button"
            onClick={resetCurrentQuestion}
            title="Новый вопрос"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-zinc-300 ring-1 ring-zinc-800 active:bg-zinc-800"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Conversation feed */}
      <div className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3.5">
        {messages.map((msg) => (
          <div key={msg.id} className="space-y-2">
            {msg.role === 'interviewer' ? (
              <div className="max-w-[94%] rounded-2xl rounded-tl-md border border-zinc-800 bg-zinc-900 p-3.5 shadow-sm">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                    {mode === 'saint-louis'
                      ? 'Saint Louis Admissions'
                      : mode === 'sound-eng'
                        ? 'Senior Audio Engineer'
                        : 'Native Buddy'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      unlockAudioPlayback()
                      void speakEnglish(msg.text, settings)
                    }}
                    className="flex items-center gap-1 rounded-lg bg-zinc-800 px-2.5 py-1 text-[11px] font-medium text-zinc-200 active:bg-zinc-700"
                  >
                    <Volume2 className="h-3.5 w-3.5 text-amber-400" />
                    Озвучить
                  </button>
                </div>
                <p className="text-[15px] leading-relaxed text-zinc-100">{msg.text}</p>
              </div>
            ) : (
              <div className="ml-auto max-w-[94%] space-y-2">
                <div className="rounded-2xl rounded-tr-md bg-amber-500/15 p-3.5 ring-1 ring-amber-500/30">
                  <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-amber-300/80">
                    Твой ответ
                  </div>
                  <p className="text-[15px] leading-relaxed text-zinc-100">{msg.text}</p>
                </div>

                {msg.feedback && (
                  <div className="rounded-2xl border border-zinc-800 bg-zinc-900/95 p-3.5 text-sm">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      Честный разбор
                    </div>
                    <p className="mt-1 text-[13px] leading-relaxed text-zinc-200">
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
                              className="rounded-xl border border-zinc-800 bg-zinc-950 p-2.5"
                            >
                              {u.original && (
                                <div className="text-[11px] text-zinc-500 line-through">
                                  {u.original}
                                </div>
                              )}
                              <div className="mt-0.5 text-[13px] font-semibold text-emerald-300">
                                {u.native}
                              </div>
                              <div className="mt-0.5 text-xs text-zinc-400">
                                {u.ru} — <span className="text-zinc-500">{u.why}</span>
                              </div>
                              <div className="mt-2 flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    unlockAudioPlayback()
                                    void speakEnglish(u.native, settings)
                                  }}
                                  className="flex items-center gap-1 rounded-lg bg-zinc-800 px-2.5 py-1.5 text-[11px] text-zinc-200"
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

        {/* Anti-freeze 3 speaking cues */}
        <div className="pt-1">
          {!hints ? (
            <button
              type="button"
              disabled={loadingHints}
              onClick={() => void handleRequestHints()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/70 px-3 py-2 text-xs font-medium text-zinc-400 active:bg-zinc-800 active:text-zinc-200"
            >
              {loadingHints ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-400" />
              ) : (
                <Lightbulb className="h-3.5 w-3.5 text-amber-400" />
              )}
              Завис? Показать 3 опорные фразы
            </button>
          ) : (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/8 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                  Опоры для старта ответа (тап — озвучить)
                </span>
                <button
                  type="button"
                  onClick={() => setHints(null)}
                  className="text-zinc-500"
                >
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
                    className="block w-full rounded-xl bg-zinc-950/80 px-3 py-2 text-left active:bg-zinc-900"
                  >
                    <div className="text-xs font-semibold text-amber-200">{h.en}</div>
                    <div className="text-[11px] text-zinc-400">{h.ru}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {busyStage && (
          <div className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-xs text-zinc-300">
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
      <div className="shrink-0 border-t border-zinc-800/80 bg-zinc-950 px-3 py-2.5">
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
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-zinc-300 ring-1 ring-zinc-800"
            >
              <Mic className="h-5 w-5" />
            </button>
            <textarea
              rows={2}
              value={draftText}
              onChange={(e) => setDraftText(e.target.value)}
              placeholder="Напиши ответ по-английски (режим для метро)..."
              className="flex-1 resize-none rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-zinc-100 placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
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
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-zinc-900 text-zinc-400 ring-1 ring-zinc-800"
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
              <div className="mt-1.5 flex h-2 items-center gap-0.5 overflow-hidden rounded-full bg-zinc-950/80 p-0.5">
                {Array.from({ length: 16 }).map((_, i) => {
                  const threshold = (i + 1) / 16
                  const lit = vuLevel >= threshold * 0.85
                  const color =
                    i > 12 ? 'bg-rose-500' : i > 9 ? 'bg-amber-400' : 'bg-emerald-400'
                  return (
                    <div
                      key={i}
                      className={`h-full flex-1 rounded-sm transition-opacity duration-75 ${
                        lit ? color : 'bg-zinc-800'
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
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-zinc-900 text-zinc-400 ring-1 ring-zinc-800 active:bg-zinc-800"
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
    </div>
  )
}
