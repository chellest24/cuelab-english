import { useEffect, useRef, useState } from 'react'
import {
  Check,
  Clock,
  Keyboard,
  Loader2,
  Mic,
  Plus,
  RefreshCw,
  Square,
  Volume2,
  X,
} from 'lucide-react'
import { IELTS_SPEAKING_PROMPTS, IELTS_WRITING_PROMPTS } from '../data/prompts'
import { speakEnglish, startAudioRecording, stopSpeaking, type ActiveRecorder } from '../lib/audio'
import { evaluateIeltsSpeakingTurn, evaluateIeltsWriting, transcribeAudio } from '../lib/openai'
import type {
  AppSettings,
  IeltsSpeakingEvaluation,
  IeltsWritingEvaluation,
  PhraseUpgrade,
  VocabCategory,
} from '../types'

interface IeltsTabProps {
  settings: AppSettings
  onSavePhrase: (phrase: {
    en: string
    ru: string
    nuance: string
    examples: string[]
    category: VocabCategory
    source: string
  }) => void
  onIeltsCompleted: () => void
  onOpenSettings: () => void
}

function BandBadge({ label, score }: { label: string; score: number }) {
  const color =
    score >= 7
      ? 'text-emerald-300 border-emerald-500/30 bg-emerald-500/10'
      : score >= 6
        ? 'text-amber-300 border-amber-500/30 bg-amber-500/10'
        : 'text-rose-300 border-rose-500/30 bg-rose-500/10'
  return (
    <div className={`rounded-xl border px-2.5 py-2 text-center ${color}`}>
      <div className="text-[10px] uppercase opacity-80">{label}</div>
      <div className="mt-0.5 text-lg font-extrabold">{score.toFixed(1)}</div>
    </div>
  )
}

export function IeltsTab({
  settings,
  onSavePhrase,
  onIeltsCompleted,
  onOpenSettings,
}: IeltsTabProps) {
  const [section, setSection] = useState<'speaking' | 'writing'>('speaking')

  // Speaking state
  const [part, setPart] = useState<'part1' | 'part2' | 'part3'>('part2')
  const partPrompts = IELTS_SPEAKING_PROMPTS.filter((p) => p.part === part)
  const [promptIdx, setPromptIdx] = useState(0)
  const activeSpeakingPrompt = partPrompts[promptIdx % partPrompts.length] ?? partPrompts[0]

  // Part 2 official countdown (60s prep / 120s talk)
  const [countdown, setCountdown] = useState<number | null>(null)
  const [countdownLabel, setCountdownLabel] = useState('')

  const [recording, setRecording] = useState(false)
  const [recSec, setRecSec] = useState(0)
  const [useTextInput, setUseTextInput] = useState(false)
  const [speakingText, setSpeakingText] = useState('')
  const [speakingTranscript, setSpeakingTranscript] = useState('')
  const [speakingEval, setSpeakingEval] = useState<IeltsSpeakingEvaluation | null>(null)
  const [speakingBusy, setSpeakingBusy] = useState<string | null>(null)
  const [speakingErr, setSpeakingErr] = useState<string | null>(null)

  // Writing state
  const [writingIdx, setWritingIdx] = useState(0)
  const activeWritingPrompt = IELTS_WRITING_PROMPTS[writingIdx % IELTS_WRITING_PROMPTS.length]
  const [essay, setEssay] = useState('')
  const [writingEval, setWritingEval] = useState<IeltsWritingEvaluation | null>(null)
  const [writingBusy, setWritingBusy] = useState(false)
  const [writingErr, setWritingErr] = useState<string | null>(null)

  const [savedKeys, setSavedKeys] = useState<Record<string, boolean>>({})
  const recorderRef = useRef<ActiveRecorder | null>(null)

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
    onSavePhrase({
      en: u.native,
      ru: u.ru,
      nuance: u.why,
      examples: [u.native],
      category: 'ielts',
      source: src,
    })
    setSavedKeys((prev) => ({ ...prev, [u.native.toLowerCase()]: true }))
  }

  const runSpeakingEvaluation = async (transcript: string) => {
    const clean = transcript.trim()
    if (!clean) return
    setSpeakingTranscript(clean)
    setSpeakingErr(null)
    setSpeakingBusy('Оцениваю строго по критериям IELTS Band...')
    try {
      const fullPrompt = activeSpeakingPrompt.bullets
        ? `${activeSpeakingPrompt.prompt}\nPoints: ${activeSpeakingPrompt.bullets.join('; ')}`
        : activeSpeakingPrompt.prompt
      const result = await evaluateIeltsSpeakingTurn(
        settings.apiKey,
        settings.model,
        part,
        fullPrompt,
        clean,
      )
      setSpeakingEval(result)
      onIeltsCompleted()
    } catch (err) {
      setSpeakingErr(err instanceof Error ? err.message : 'Ошибка оценки IELTS Speaking.')
    } finally {
      setSpeakingBusy(null)
    }
  }

  const startSpeakingRec = async () => {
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
    } catch (err) {
      setSpeakingErr(err instanceof Error ? err.message : 'Нет доступа к микрофону.')
    }
  }

  const stopSpeakingRec = async () => {
    if (!recorderRef.current) return
    setRecording(false)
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
    if (essay.trim().split(/\s+/).filter(Boolean).length < 40) {
      setWritingErr('Напиши хотя бы 40 слов (на реальном IELTS Task 2 минимум 250 слов).')
      return
    }
    setWritingErr(null)
    setWritingBusy(true)
    try {
      const result = await evaluateIeltsWriting(
        settings.apiKey,
        settings.model,
        'task2',
        activeWritingPrompt.prompt,
        essay,
      )
      setWritingEval(result)
      onIeltsCompleted()
    } catch (err) {
      setWritingErr(err instanceof Error ? err.message : 'Ошибка проверки эссе.')
    } finally {
      setWritingBusy(false)
    }
  }

  const wordCount = essay.trim().split(/\s+/).filter(Boolean).length

  return (
    <div className="flex h-full flex-col">
      {/* Top toggle Speaking / Writing */}
      <div className="shrink-0 border-b border-zinc-800/80 bg-zinc-950/90 px-3 py-2.5">
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-zinc-900 p-1">
          <button
            type="button"
            onClick={() => setSection('speaking')}
            className={`rounded-lg py-2 text-xs font-bold transition ${
              section === 'speaking' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
            }`}
          >
            IELTS Speaking
          </button>
          <button
            type="button"
            onClick={() => setSection('writing')}
            className={`rounded-lg py-2 text-xs font-bold transition ${
              section === 'writing' ? 'bg-amber-500 text-zinc-950' : 'text-zinc-400'
            }`}
          >
            IELTS Writing Task 2
          </button>
        </div>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto px-3 py-3">
        {section === 'speaking' ? (
          <>
            {/* Part 1 / 2 / 3 pills */}
            <div className="flex items-center gap-1.5">
              <div className="grid flex-1 grid-cols-3 gap-1.5">
                {(['part1', 'part2', 'part3'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      setPart(p)
                      setPromptIdx(0)
                      setSpeakingEval(null)
                      setSpeakingTranscript('')
                      setCountdown(null)
                    }}
                    className={`rounded-xl py-2 text-xs font-semibold ${
                      part === p
                        ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/40'
                        : 'bg-zinc-900 text-zinc-400'
                    }`}
                  >
                    {p === 'part1' ? 'Part 1 (Блиц)' : p === 'part2' ? 'Part 2 (2 мин)' : 'Part 3 (Дискуссия)'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setPromptIdx((i) => i + 1)
                  setSpeakingEval(null)
                  setSpeakingTranscript('')
                  setCountdown(null)
                }}
                title="Следующая карточка"
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-900 text-zinc-300 ring-1 ring-zinc-800"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>

            {/* Cue card */}
            <div className="rounded-3xl border border-zinc-800 bg-zinc-900 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                  {activeSpeakingPrompt.title}
                </span>
                <button
                  type="button"
                  onClick={() => void speakEnglish(activeSpeakingPrompt.prompt, settings)}
                  className="flex items-center gap-1 rounded-lg bg-zinc-800 px-2.5 py-1 text-[11px] text-zinc-200"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                  Слушать
                </button>
              </div>
              <p className="mt-2 text-[15px] font-medium leading-relaxed text-zinc-100">
                {activeSpeakingPrompt.prompt}
              </p>

              {activeSpeakingPrompt.bullets && (
                <ul className="mt-3 space-y-1 border-t border-zinc-800 pt-2.5 text-xs text-zinc-300">
                  {activeSpeakingPrompt.bullets.map((b, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="text-amber-400">•</span>
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              )}

              {part === 'part2' && (
                <div className="mt-3 flex items-center gap-2 border-t border-zinc-800 pt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setCountdownLabel('Подготовка')
                      setCountdown(60)
                    }}
                    className="flex items-center gap-1 rounded-xl bg-zinc-800 px-3 py-1.5 text-[11px] font-semibold text-zinc-200"
                  >
                    <Clock className="h-3.5 w-3.5 text-amber-400" />
                    Таймер 1 мин (подготовка)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCountdownLabel('Речь')
                      setCountdown(120)
                    }}
                    className="flex items-center gap-1 rounded-xl bg-zinc-800 px-3 py-1.5 text-[11px] font-semibold text-zinc-200"
                  >
                    <Clock className="h-3.5 w-3.5 text-emerald-400" />
                    2 мин (ответ)
                  </button>
                  {countdown !== null && (
                    <span className="ml-auto font-mono text-sm font-bold text-amber-300">
                      {countdownLabel}: {countdown}s
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Record / Text Controls */}
            {useTextInput ? (
              <div className="space-y-2 rounded-2xl border border-zinc-800 bg-zinc-900 p-3">
                <textarea
                  rows={4}
                  value={speakingText}
                  onChange={(e) => setSpeakingText(e.target.value)}
                  placeholder="Напиши свой ответ (если сейчас нельзя говорить вслух)..."
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 p-2.5 text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setUseTextInput(false)}
                    className="rounded-xl bg-zinc-800 px-3 py-2 text-xs text-zinc-300"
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
                  }}
                  className="flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-900 text-zinc-400 ring-1 ring-zinc-800"
                >
                  <X className="h-5 w-5" />
                </button>
                <div className="flex h-12 flex-1 items-center justify-between rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4">
                  <span className="flex items-center gap-2 text-xs font-bold text-rose-300">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" />
                    Идёт запись ответа
                  </span>
                  <span className="font-mono text-sm text-rose-200">{recSec}s</span>
                </div>
                <button
                  type="button"
                  onClick={() => void stopSpeakingRec()}
                  className="flex h-12 items-center gap-1.5 rounded-2xl bg-rose-500 px-4 text-xs font-bold text-white"
                >
                  <Square className="h-4 w-4 fill-current" />
                  Стоп
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setUseTextInput(true)}
                  className="flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-900 text-zinc-400 ring-1 ring-zinc-800"
                >
                  <Keyboard className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  disabled={!!speakingBusy}
                  onClick={() => void startSpeakingRec()}
                  className="flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-amber-500 text-sm font-bold text-zinc-950 disabled:opacity-40"
                >
                  <Mic className="h-5 w-5" />
                  Ответить на IELTS Speaking
                </button>
              </div>
            )}

            {speakingBusy && (
              <div className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 p-3 text-xs text-zinc-300">
                <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                {speakingBusy}
              </div>
            )}

            {speakingErr && (
              <div className="rounded-xl bg-rose-500/10 p-3 text-xs text-rose-200">{speakingErr}</div>
            )}

            {speakingEval && (
              <div className="space-y-3 rounded-3xl border border-zinc-800 bg-zinc-900 p-4">
                <div className="grid grid-cols-4 gap-1.5">
                  <BandBadge label="Overall" score={speakingEval.overallBand} />
                  <BandBadge label="Fluency" score={speakingEval.fluencyCoherence} />
                  <BandBadge label="Lexical" score={speakingEval.lexicalResource} />
                  <BandBadge label="Grammar" score={speakingEval.grammaticalRange} />
                </div>

                <div className="rounded-2xl bg-zinc-950 p-3 text-xs text-zinc-300">
                  <div className="mb-1 text-[10px] font-bold uppercase text-zinc-500">
                    Что ты сказал
                  </div>
                  {speakingTranscript}
                </div>

                <div>
                  <div className="text-xs font-bold text-amber-300">Жёсткий вердикт экзаменатора</div>
                  <p className="mt-1 text-xs leading-relaxed text-zinc-200">
                    {speakingEval.hardTruth}
                  </p>
                  <p className="mt-1 text-[11px] text-zinc-400">{speakingEval.pronunciationNote}</p>
                </div>

                {speakingEval.errors.length > 0 && (
                  <div className="space-y-1">
                    {speakingEval.errors.map((e, i) => (
                      <div key={i} className="rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-200">
                        {e}
                      </div>
                    ))}
                  </div>
                )}

                {speakingEval.upgrades.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold uppercase text-emerald-400">
                      Апгрейд на Band 7.0+
                    </div>
                    {speakingEval.upgrades.map((u, idx) => {
                      const saved = savedKeys[u.native.toLowerCase()]
                      return (
                        <div key={idx} className="rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
                          <div className="text-[11px] text-zinc-500 line-through">{u.original}</div>
                          <div className="mt-0.5 text-xs font-semibold text-emerald-300">{u.native}</div>
                          <div className="mt-0.5 text-[11px] text-zinc-400">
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
                            {saved ? 'В FSRS' : 'В FSRS'}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                )}

                {speakingEval.nextQuestion && (
                  <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3">
                    <div className="text-[10px] font-bold uppercase text-amber-300">
                      Доп. вопрос экзаменатора
                    </div>
                    <div className="mt-1 text-xs text-zinc-100">{speakingEval.nextQuestion}</div>
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          /* IELTS Writing Task 2 */
          <>
            <div className="rounded-3xl border border-zinc-800 bg-zinc-900 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                  {activeWritingPrompt.title}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setWritingIdx((i) => i + 1)
                    setWritingEval(null)
                  }}
                  className="flex items-center gap-1 rounded-lg bg-zinc-800 px-2.5 py-1 text-[11px] text-zinc-200"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Другая тема
                </button>
              </div>
              <p className="mt-2 text-sm leading-relaxed text-zinc-100">
                {activeWritingPrompt.prompt}
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">Твой текст (цель: 250+ слов)</span>
                <span
                  className={`font-mono font-bold ${
                    wordCount >= 250 ? 'text-emerald-400' : wordCount >= 120 ? 'text-amber-400' : 'text-zinc-500'
                  }`}
                >
                  {wordCount} слов
                </span>
              </div>
              <textarea
                rows={9}
                value={essay}
                onChange={(e) => setEssay(e.target.value)}
                placeholder="Напиши эссе (или хотя бы один абзац с тезисом и аргументом — экзаменатор разберёт и его)..."
                className="w-full rounded-2xl border border-zinc-800 bg-zinc-900 p-3.5 text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none"
              />
              {writingErr && (
                <div className="rounded-xl bg-rose-500/10 p-3 text-xs text-rose-200">{writingErr}</div>
              )}
              <button
                type="button"
                disabled={writingBusy || !essay.trim()}
                onClick={() => void handleEvaluateEssay()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-amber-500 py-3 text-sm font-bold text-zinc-950 disabled:opacity-40"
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

            {writingEval && (
              <div className="space-y-3 rounded-3xl border border-zinc-800 bg-zinc-900 p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase text-zinc-400">IELTS Writing Band</span>
                  <span className="rounded-xl bg-amber-500/20 px-3 py-1 text-base font-extrabold text-amber-300">
                    Band {writingEval.overallBand.toFixed(1)}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  <BandBadge label="Task" score={writingEval.taskResponse} />
                  <BandBadge label="Coher." score={writingEval.coherenceCohesion} />
                  <BandBadge label="Lexical" score={writingEval.lexicalResource} />
                  <BandBadge label="Grammar" score={writingEval.grammaticalRange} />
                </div>

                <p className="text-xs leading-relaxed text-zinc-200">{writingEval.hardTruth}</p>

                {writingEval.errors.length > 0 && (
                  <div className="space-y-1">
                    {writingEval.errors.map((e, i) => (
                      <div key={i} className="rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-xs text-rose-200">
                        {e}
                      </div>
                    ))}
                  </div>
                )}

                {writingEval.rewrites.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold uppercase text-sky-400">
                      Переписка предложений на Band 7.5
                    </div>
                    {writingEval.rewrites.map((r, i) => (
                      <div key={i} className="rounded-xl border border-zinc-800 bg-zinc-950 p-2.5 text-xs">
                        <div className="text-rose-300/80 line-through">{r.before}</div>
                        <div className="mt-1 font-medium text-emerald-300">{r.after}</div>
                        <div className="mt-1 text-[11px] text-zinc-400">{r.why}</div>
                      </div>
                    ))}
                  </div>
                )}

                {writingEval.upgrades.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-bold uppercase text-emerald-400">
                      Полезные коллокации в FSRS
                    </div>
                    {writingEval.upgrades.map((u, i) => {
                      const saved = savedKeys[u.native.toLowerCase()]
                      return (
                        <div key={i} className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-emerald-300">{u.native}</div>
                            <div className="text-[11px] text-zinc-400">{u.ru}</div>
                          </div>
                          <button
                            type="button"
                            disabled={saved}
                            onClick={() => saveUpgrade(u, 'IELTS Writing')}
                            className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                              saved ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
                            }`}
                          >
                            {saved ? 'Сохранено' : '+ FSRS'}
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
      </div>
    </div>
  )
}
