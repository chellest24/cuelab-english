import type {
  ExtractedPhrase,
  GrammarQuestion,
  GrammarRuleBlock,
  IeltsSpeakingEvaluation,
  IeltsWritingEvaluation,
  PhraseRegister,
  VocabCategory,
  VoiceFeedback,
  VoiceMessage,
  VoiceMode,
  VoiceSessionDebrief,
} from '../types'

const API_BASE = 'https://api.openai.com/v1'

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 45000,
): Promise<Response> {
  const ctrl = new AbortController()
  const timer = globalThis.setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    return await fetch(url, { ...init, signal: ctrl.signal })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Сервер не ответил за 45 сек — проверь интернет/VPN и попробуй ещё раз.')
    }
    throw new Error('Нет связи с OpenAI — проверь интернет или VPN.')
  } finally {
    globalThis.clearTimeout(timer)
  }
}

async function callJsonChat<T>(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userContent: string,
  temperature = 0.5,
): Promise<T> {
  const key = apiKey.trim()
  if (!key) {
    throw new Error('Вставь OpenAI API-ключ в Настройках (иконка шестерёнки справа сверху).')
  }

  const res = await fetchWithTimeout(`${API_BASE}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      temperature,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userContent },
      ],
    }),
  })

  if (!res.ok) {
    let detail = `HTTP ${res.status}`
    try {
      const errJson = (await res.json()) as { error?: { message?: string } }
      if (errJson?.error?.message) detail = errJson.error.message
    } catch {
      // ignore
    }
    if (res.status === 401) {
      throw new Error('Неверный OpenAI API-ключ. Проверь его в Настройках.')
    }
    if (res.status === 429) {
      throw new Error('Лимит OpenAI API или пустой баланс на ключе (429).')
    }
    throw new Error(`OpenAI ошибка: ${detail}`)
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>
  }
  const raw = data.choices?.[0]?.message?.content
  if (!raw) throw new Error('Пустой ответ от OpenAI.')

  try {
    return JSON.parse(raw) as T
  } catch {
    throw new Error('Не удалось разобрать JSON-ответ модели. Попробуй ещё раз.')
  }
}

export async function testOpenAiKey(apiKey: string): Promise<void> {
  const key = apiKey.trim()
  if (!key) throw new Error('Ключ пустой.')
  const res = await fetchWithTimeout(
    `${API_BASE}/models`,
    { headers: { Authorization: `Bearer ${key}` } },
    15000,
  )
  if (!res.ok) {
    throw new Error(
      res.status === 401 ? 'Ключ недействителен (401).' : `Ошибка проверки: HTTP ${res.status}`,
    )
  }
}

export async function transcribeAudio(apiKey: string, blob: Blob, ext: string): Promise<string> {
  const key = apiKey.trim()
  if (!key) {
    throw new Error('Вставь OpenAI API-ключ в Настройках, чтобы распознавать речь.')
  }

  const form = new FormData()
  form.append('file', blob, `recording.${ext || 'mp4'}`)
  form.append('model', 'whisper-1')
  form.append('language', 'en')

  const res = await fetchWithTimeout(`${API_BASE}/audio/transcriptions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
    },
    body: form,
  })

  if (!res.ok) {
    let detail = `HTTP ${res.status}`
    try {
      const err = (await res.json()) as { error?: { message?: string } }
      if (err?.error?.message) detail = err.error.message
    } catch {
      // ignore
    }
    throw new Error(`Ошибка распознавания речи: ${detail}`)
  }

  const data = (await res.json()) as { text?: string }
  const text = (data.text ?? '').trim()
  if (!text) throw new Error('Речь не распозналась — проверь микрофон и скажи громче.')
  return text
}

export interface EnrichedCardResult {
  en: string
  ru: string
  phonetic: string
  register: PhraseRegister
  nuance: string
  trap: string
  collocations: string[]
  examples: string[]
  category: VocabCategory
}

export async function enrichVocabWithAi(
  apiKey: string,
  model: string,
  input: string,
): Promise<EnrichedCardResult> {
  const system = `You are a blunt, world-class SLA English coach for a Russian-speaking sound engineer (currently B1 / DET 85, targeting B2+, IELTS 6.5+, and admission to Saint Louis College of Music in Rome).
Given an English or Russian word/phrase, return STRICT JSON:
{
  "en": "natural English phrase or idiom (fix typos if any)",
  "ru": "concise natural Russian translation (not robotic dictionary gloss)",
  "phonetic": "simple stress pronunciation guide in Latin caps for stressed syllable, e.g. 'prok-SIM-ih-tee ih-FEKT'",
  "register": "studio" | "formal" | "casual" | "slang",
  "nuance": "1-2 short sentences in Russian: when natives actually use it and exact shade of meaning",
  "trap": "1 crisp Russian warning about the #1 mistake Russian speakers make with this word (wrong preposition, false friend, pronunciation trap, or register mismatch)",
  "collocations": ["2-3 real natural collocations"],
  "examples": ["natural sentence 1 containing the exact phrase", "natural sentence 2 containing the exact phrase"],
  "category": "sound" | "ielts" | "mentalist" | "general"
}`

  return callJsonChat<EnrichedCardResult>(apiKey, model, system, `Phrase: ${input}`, 0.35)
}

export interface SpeakingHint {
  en: string
  ru: string
}

export async function getSpeakingHints(
  apiKey: string,
  model: string,
  question: string,
  mode: VoiceMode,
): Promise<SpeakingHint[]> {
  if (!apiKey.trim()) {
    if (mode === 'saint-louis') {
      return [
        { en: 'What originally drew me to sound engineering was...', ru: 'Что меня изначально зацепило в звукорежиссуре...' },
        { en: 'I already have hands-on experience with...', ru: 'У меня уже есть практический опыт с...' },
        { en: 'In the long run, I want to bridge the gap between...', ru: 'В перспективе хочу соединить...' },
      ]
    }
    if (mode === 'sound-eng') {
      return [
        { en: 'First, I check my gain staging and signal flow...', ru: 'Сначала проверяю гейн-стейджинг и сигнал-флоу...' },
        { en: 'To carve out space in the low-mids, I usually...', ru: 'Чтобы расчистить нижнюю середину, обычно...' },
        { en: 'Then I A/B against a reference track so it translates well...', ru: 'Потом сверяю A/B с референсом, чтобы хорошо переносилось...' },
      ]
    }
    if (mode === 'debate') {
      return [
        { en: 'I completely disagree — from a practical standpoint...', ru: 'Вообще не согласен — с практической точки зрения...' },
        { en: 'That take sounds good on paper, yet in the real world...', ru: 'На бумаге это звучит красиво, но в реальности...' },
        { en: 'Let us not jump to conclusions — it really boils down to...', ru: 'Не торопись с выводами — всё сводится к...' },
      ]
    }
    return [
      { en: 'Off the top of my head, I would say...', ru: 'Навскидку я бы сказал...' },
      { en: 'On the flip side, what drives me crazy is...', ru: 'С другой стороны, меня бесит...' },
      { en: 'At the end of the day, it boils down to...', ru: 'В итоге всё сводится к...' },
    ]
  }

  const system = `Give 3 short, natural B2/C1 spoken starter phrases (NOT full answers!) to help a Russian sound engineer start answering the interviewer's question without freezing.
Return STRICT JSON:
{ "hints": [ { "en": "short starter phrase...", "ru": "краткий перевод" } ] }`

  const data = await callJsonChat<{ hints: SpeakingHint[] }>(
    apiKey,
    model,
    system,
    `Mode: ${mode}\nQuestion: ${question}`,
    0.45,
  )
  return Array.isArray(data.hints) ? data.hints.slice(0, 3) : []
}

export interface VoiceTurnResult {
  feedback: VoiceFeedback
  reply: string
}

const MODE_PERSONAS: Record<VoiceMode, string> = {
  'saint-louis':
    'You are an admissions interviewer at Saint Louis College of Music in Rome interviewing a Russian sound engineer applicant. Ask realistic, probing follow-up questions about their background, projects, why Rome/Saint Louis, musical taste, and career goals. Keep your reply concise (2-3 natural spoken sentences) so it flows like a real interview.',
  'sound-eng':
    'You are a senior mixing/recording engineer in an international studio talking shop with a fellow sound engineer. Push them to explain their technical choices clearly in English: signal flow, gain staging, EQ, compression (attack/release/ratio), phase, acoustics, mic placement, Pro Tools/DAW workflow. Reply in 2-3 crisp spoken sentences with one sharp follow-up question.',
  debate:
    'You are a sharp, opinionated sparring partner running provocative debates and studio crisis simulations (analog vs digital, cars, AI in music, difficult studio clients, The Mentalist, Reddit hot takes). Push back directly, challenge weak arguments with wit and realism, and keep replies to 2-3 punchy spoken sentences ending with a pointed counter-question.',
  'free-talk':
    'You are a witty, sharp English-speaking friend chatting casually about cars, YouTube car builds, The Mentalist TV show, podcasts, or Reddit debates. Speak naturally with B2/C1 colloquial phrasing, contractions, and real energy. Keep replies to 2-3 punchy spoken sentences ending with an engaging question.',
}

export async function generateFreshScenario(
  apiKey: string,
  model: string,
  kind: VoiceMode | 'ielts-part2' | 'ielts-writing',
): Promise<{ title: string; prompt: string; bullets?: string[] }> {
  const instructions: Record<typeof kind, string> = {
    'saint-louis':
      'Create 1 fresh, realistic Saint Louis College of Music (Rome) Sound Engineering admissions interview question.',
    'sound-eng':
      'Create 1 fresh, practical studio troubleshooting or audio physics question for a mixing/recording engineer.',
    debate:
      'Create 1 spicy, provocative debate or studio client crisis prompt (about audio gear, mixing, cars, AI, or The Mentalist) that makes a sound engineer immediately want to argue back in English.',
    'free-talk':
      'Create 1 fun, engaging casual conversation opener about cars, YouTube, podcasts, Reddit, or TV series like The Mentalist.',
    'ielts-part2':
      'Create 1 fresh official-style IELTS Speaking Part 2 Cue Card with 4 bullet points relevant to a creative/tech/music young professional.',
    'ielts-writing':
      'Create 1 fresh official-style IELTS Writing Task 2 essay question (250+ words) on technology, cities/transport, education, media, or creative careers.',
  }
  const system = `${instructions[kind]}
Return STRICT JSON:
{ "title": "short 2-5 word title", "prompt": "the English prompt", "bullets": ["optional 4 bullets for ielts-part2 only"] }`

  return callJsonChat<{ title: string; prompt: string; bullets?: string[] }>(
    apiKey,
    model,
    system,
    `Generate a completely fresh, non-generic prompt. Random seed: ${Date.now()}`,
    0.9,
  )
}

export async function runVoiceSparringTurn(
  apiKey: string,
  model: string,
  mode: VoiceMode,
  history: VoiceMessage[],
  userUtterance: string,
): Promise<VoiceTurnResult> {
  const system = `${MODE_PERSONAS[mode]}

Also act as a brutally honest, objective Russian-speaking English coach evaluating the user's latest utterance. Do NOT flatter them. If they used a Russian calque ("explain me", "depend from"), broken grammar, or vague vocabulary instead of proper terminology, call it out directly.

Return STRICT JSON:
{
  "feedback": {
    "honestNote": "1-2 short blunt sentences in Russian assessing clarity and naturalness of this answer",
    "errors": ["max 3 concrete mistakes in Russian with exact fix, or empty array if genuinely clean"],
    "upgrades": [
      {
        "original": "weak or awkward snippet from user",
        "native": "how a native speaker / audio pro would actually say it",
        "ru": "concise Russian meaning of the upgraded phrase",
        "why": "short Russian note why this sounds better"
      }
    ]
  },
  "reply": "your next spoken response in English (2-3 natural sentences)"
}`

  const compactHistory = history
    .slice(-8)
    .map((m) => `${m.role === 'interviewer' ? 'Interviewer' : 'User'}: ${m.text}`)
    .join('\n')

  const prompt = `Conversation so far:\n${compactHistory}\n\nUser's latest spoken answer:\n${userUtterance}`
  return callJsonChat<VoiceTurnResult>(apiKey, model, system, prompt, 0.55)
}

export async function debriefVoiceSession(
  apiKey: string,
  model: string,
  mode: VoiceMode,
  history: VoiceMessage[],
): Promise<VoiceSessionDebrief> {
  const system = `You just finished a spoken practice session with a Russian sound engineer preparing for Saint Louis College of Music (Rome) & IELTS before February.
Give a brutally honest, objective post-session debrief in Russian. No sugarcoating.
Return STRICT JSON:
{
  "verdict": "2 blunt sentences in Russian: would they pass a real ${mode} conversation/interview today? Why or why not?",
  "readinessScore": 62,
  "strengths": ["1-2 real concrete strengths observed in their transcripts"],
  "blockers": ["top 2-3 recurring weaknesses holding them back right now"],
  "topPhrases": [
    {
      "original": "what they struggled to express",
      "native": "exact natural phrase to memorize",
      "ru": "Russian translation",
      "why": "why this phrase pays off immediately"
    }
  ]
}`

  const transcript = history
    .map((m) => `${m.role === 'interviewer' ? 'Q' : 'User'}: ${m.text}`)
    .join('\n')

  const res = await callJsonChat<Omit<VoiceSessionDebrief, 'timestamp'>>(
    apiKey,
    model,
    system,
    `Session mode: ${mode}\n\nFull transcript:\n${transcript}`,
    0.35,
  )
  return { ...res, timestamp: Date.now() }
}

export async function evaluateIeltsSpeakingTurn(
  apiKey: string,
  model: string,
  part: 'part1' | 'part2' | 'part3',
  topicPrompt: string,
  userUtterance: string,
): Promise<IeltsSpeakingEvaluation> {
  const system = `You are a strict, certified IELTS Speaking examiner (no score inflation!).
The candidate currently sits around B1 (IELTS ~5.0) and wants to reach Band 6.5+ before February.
Evaluate their spoken transcript for IELTS Speaking ${part.toUpperCase()} strictly against official IELTS band descriptors.
Be objective and blunt in Russian for coaching notes, while keeping nextQuestion in natural examiner English.

Return STRICT JSON:
{
  "overallBand": 5.5,
  "fluencyCoherence": 5.5,
  "lexicalResource": 5.0,
  "grammaticalRange": 5.5,
  "pronunciationNote": "short Russian note on pacing/fillers/clarity based on transcript patterns (note honestly that Whisper transcript can't hear exact phonemes)",
  "hardTruth": "2 blunt sentences in Russian explaining what exact bottleneck keeps them at this band and the fastest way to add +0.5/+1.0",
  "errors": ["up to 3 concrete grammar/lexical errors in Russian"],
  "upgrades": [
    {
      "original": "user's basic B1 phrase",
      "native": "Band 7.0+ natural upgrade",
      "ru": "concise Russian translation",
      "why": "why this boosts Lexical Resource or Coherence"
    }
  ],
  "nextQuestion": "1 realistic examiner follow-up question in English"
}`

  const user = `IELTS ${part.toUpperCase()} prompt:\n${topicPrompt}\n\nCandidate transcript:\n${userUtterance}`
  return callJsonChat<IeltsSpeakingEvaluation>(apiKey, model, system, user, 0.35)
}

export async function evaluateIeltsWriting(
  apiKey: string,
  model: string,
  taskType: 'task2' | 'task1',
  topicPrompt: string,
  essay: string,
): Promise<IeltsWritingEvaluation> {
  const system = `You are a strict, certified IELTS Writing examiner. Do NOT inflate band scores.
Score using official IELTS 0.5 increments across all 4 criteria: Task Response/Achievement, Coherence & Cohesion, Lexical Resource, Grammatical Range & Accuracy.
All feedback/explanations must be blunt, concrete, and in Russian.

Return STRICT JSON:
{
  "overallBand": 5.5,
  "taskResponse": 5.5,
  "coherenceCohesion": 5.5,
  "lexicalResource": 5.0,
  "grammaticalRange": 5.5,
  "hardTruth": "2-3 blunt sentences in Russian explaining the biggest band killers (word count, weak thesis, repetitive vocab, broken clauses)",
  "errors": ["up to 5 specific errors in Russian"],
  "rewrites": [
    {
      "before": "exact weak sentence from the essay",
      "after": "Band 7.5 clean rewrite",
      "why": "short Russian explanation of what improved"
    }
  ],
  "upgrades": [
    {
      "original": "weak phrase from essay",
      "native": "stronger academic/natural collocation",
      "ru": "Russian translation",
      "why": "short Russian note"
    }
  ]
}`

  const wordCount = essay.trim().split(/\s+/).filter(Boolean).length
  const user = `Task (${taskType.toUpperCase()}):\n${topicPrompt}\n\nWord count: ${wordCount}\n\nEssay:\n${essay}`
  return callJsonChat<IeltsWritingEvaluation>(apiKey, model, system, user, 0.3)
}

export async function extractPhrasesFromContent(
  apiKey: string,
  model: string,
  title: string,
  sourceType: 'srt' | 'reddit' | 'youtube' | 'text',
  cleanedText: string,
): Promise<ExtractedPhrase[]> {
  const system = `You are an expert SLA (Second Language Acquisition) curator designing a 5-minute pre-watch/pre-read vocabulary pack for a Russian learner at B1 (DET 85) aiming for B2.
Extract 14 to 18 HIGH-VALUE multi-word expressions, phrasal verbs, idioms, slang, or sharp B2 words from the provided ${sourceType} text.
RULES:
- SKIP trivial A1/A2 words (like "important", "always", "police", "drive").
- SKIP proper nouns and character names.
- Prefer real conversational phrases, phrasal verbs, and idioms that make fast native speech hard to follow.
- Every item MUST include a short verbatim quote from the text showing how it was actually used.

Return STRICT JSON:
{
  "phrases": [
    {
      "en": "the expression or phrasal verb in base form",
      "ru": "natural Russian translation (match the tone, including colloquial)",
      "nuance": "1 short Russian sentence explaining usage or tone",
      "quote": "short exact quote from the source text",
      "level": "B1" | "B2" | "C1"
    }
  ]
}`

  const data = await callJsonChat<{ phrases: ExtractedPhrase[] }>(
    apiKey,
    model,
    system,
    `Source title: ${title}\n\nText:\n${cleanedText}`,
    0.35,
  )
  return Array.isArray(data.phrases) ? data.phrases : []
}

/**
 * Generates an interactive grammar cheat-sheet + 10 discrimination exercises for ANY topic from a teacher.
 */
export async function generateGrammarTopicWithAi(
  apiKey: string,
  model: string,
  topicTitle: string,
  teacherNotes: string,
): Promise<{
  title: string
  subtitle: string
  level: string
  rules: GrammarRuleBlock[]
  questions: GrammarQuestion[]
}> {
  const system = `You are a sharp, no-BS English grammar teacher building an interactive phone trainer for a Russian-speaking sound engineer (B1 → B2, preparing for IELTS & Saint Louis Rome).
Create a clear 60-second Russian cheat-sheet (2-4 compact rule blocks) AND 10 practical multiple-choice discrimination questions (3 options each) focusing on real traps Russian speakers make.
Use relatable sentences (music studio, cars, travel, Rome, TV series, work).
Return STRICT JSON:
{
  "title": "Clean topic title",
  "subtitle": "1 crisp Russian sentence describing what this trains",
  "level": "B1→B2",
  "rules": [
    { "heading": "Rule section title in Russian", "badge": "short tag", "points": ["concise rule bullet with English example"] }
  ],
  "questions": [
    {
      "id": "q1",
      "prompt": "English sentence with ________ blank",
      "ruHint": "concise Russian translation",
      "options": ["opt1", "opt2", "opt3"],
      "correctIdx": 0,
      "explanation": "1 crisp Russian sentence explaining WHY this option is right",
      "tag": "short rule tag"
    }
  ]
}`

  const user = `Topic from teacher: ${topicTitle}\n${teacherNotes.trim() ? `\nTeacher notes / examples:\n${teacherNotes.trim()}` : ''}`
  return callJsonChat(apiKey, model, system, user, 0.35)
}

/**
 * Resolves a YouTube URL title via CORS-friendly noembed, and optionally pulls exact captions via Supadata BYOK.
 * If no Supadata key or YouTube blocks direct fetch, honestly reports why and offers AI topic-based prep or transcript paste.
 */
export async function resolveVideoUrl(
  rawUrl: string,
  supadataKey?: string,
): Promise<{
  title: string
  transcript: string | null
  notice?: string
}> {
  const url = rawUrl.trim()
  let title = url

  // 1. Fetch clean video title via noembed (supports CORS *)
  try {
    const metaRes = await fetch(`https://noembed.com/embed?url=${encodeURIComponent(url)}`)
    if (metaRes.ok) {
      const meta = (await metaRes.json()) as { title?: string; author_name?: string }
      if (meta.title) {
        title = meta.author_name ? `${meta.title} (${meta.author_name})` : meta.title
      }
    }
  } catch {
    // ignore metadata failure
  }

  // 2. If user provided optional free Supadata key, pull exact real transcript
  if (supadataKey && supadataKey.trim()) {
    try {
      const res = await fetch(
        `https://api.supadata.ai/v1/transcript?url=${encodeURIComponent(url)}&text=true`,
        {
          headers: { 'x-api-key': supadataKey.trim() },
        },
      )
      if (res.ok) {
        const data = (await res.json()) as { content?: string | Array<{ text?: string }> }
        const text =
          typeof data.content === 'string'
            ? data.content
            : Array.isArray(data.content)
              ? data.content.map((c) => c.text ?? '').join('\n')
              : ''
        if (text.trim().length > 40) {
          return { title, transcript: text.trim() }
        }
      }
      return {
        title,
        transcript: null,
        notice: `Supadata вернул HTTP ${res.status} — вставь текст расшифровки из YouTube или разбери видео по названию/теме.`,
      }
    } catch {
      return {
        title,
        transcript: null,
        notice:
          'Браузер заблокировал прямой CORS-запрос к Supadata. Можно скопировать текст через «Показать расшифровку» в YouTube или разобрать видео по названию.',
      }
    }
  }

  return {
    title,
    transcript: null,
    notice:
      'YouTube не отдаёт субтитры напрямую в браузер (CORS). Выбери: 1) Разобрать по названию/теме этого видео, 2) Вставить текст из кнопки «Показать расшифровку» в YouTube, или 3) Добавить бесплатный ключ Supadata в Настройках.',
  }
}

export async function generatePrepPackByTitle(
  apiKey: string,
  model: string,
  titleOrEpisode: string,
): Promise<ExtractedPhrase[]> {
  const system = `You are an SLA coach creating a practical B1→B2 pre-watch vocabulary pack based on a TV show episode or YouTube video title/topic.
Be honest: generate 14 high-frequency, realistic conversational idioms, phrasal verbs, and domain terms that actually appear in this show/channel/topic (e.g. The Mentalist investigative banter, car review terminology, or audio mixing talk).
Return STRICT JSON:
{
  "phrases": [
    {
      "en": "expression or phrasal verb",
      "ru": "natural Russian translation",
      "nuance": "1 short Russian sentence",
      "quote": "realistic example line in the exact style of this show/video",
      "level": "B1" | "B2" | "C1"
    }
  ]
}`
  const data = await callJsonChat<{ phrases: ExtractedPhrase[] }>(
    apiKey,
    model,
    system,
    `Video / Episode title: ${titleOrEpisode}`,
    0.45,
  )
  return Array.isArray(data.phrases) ? data.phrases : []
}
