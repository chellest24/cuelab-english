import type { VocabCard } from '../types'

export interface ClozePrompt {
  maskedSentence: string
  answer: string
  firstLetterHint: string
}

/**
 * Generates an active-recall Cloze deletion sentence from a card's real context example.
 * Falls back cleanly if the exact phrase is inflected or absent from the example.
 */
export function buildClozeFromCard(card: VocabCard): ClozePrompt | null {
  const validExamples = card.examples.filter((e) => e.trim().length > 10)
  if (validExamples.length === 0) return null

  const cleanTarget = card.en.replace(/\s*\([^)]*\)\s*/g, '').trim()
  if (!cleanTarget) return null

  const escaped = cleanTarget.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const exactRe = new RegExp(escaped, 'i')

  // First pass: find an example containing the exact phrase
  for (const example of validExamples) {
    if (exactRe.test(example)) {
      const match = example.match(exactRe)?.[0] ?? cleanTarget
      return {
        maskedSentence: example.replace(exactRe, '________'),
        answer: match,
        firstLetterHint: makeFirstLetterHint(match),
      }
    }
  }

  // Second pass: handle inflected verbs / irregular forms by matching key content word
  const tokens = cleanTarget
    .split(/\s+/)
    .filter(
      (w) =>
        w.length > 2 &&
        !/^(the|and|for|get|got|take|took|something|someone|your|my|one’s|someone’s)$/i.test(w),
    )
  if (tokens.length >= 1) {
    const rawTok = tokens[0]
    const stem = rawTok.length > 4 ? rawTok.replace(/(e|s|ed|ing)$/i, '') : rawTok
    if (stem.length >= 3) {
      const flexRe = new RegExp(`\\b${stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\w*`, 'i')
      for (const example of validExamples) {
        if (flexRe.test(example)) {
          return {
            maskedSentence: example.replace(flexRe, '________'),
            answer: cleanTarget,
            firstLetterHint: makeFirstLetterHint(cleanTarget),
          }
        }
      }
    }
  }

  return null
}

export function makeFirstLetterHint(phrase: string): string {
  return phrase
    .split(/\s+/)
    .map((w) => (w.length <= 2 ? w : `${w[0]}${'·'.repeat(Math.min(5, w.length - 1))}`))
    .join(' ')
}

export interface WeakWordHit {
  word: string
  count: number
  better: string
}

export interface WritingDiagnostics {
  wordCount: number
  sentenceCount: number
  avgWordsPerSentence: number
  paragraphCount: number
  weakHits: WeakWordHit[]
  warnings: string[]
}

const WEAK_WORDS: Array<{ pattern: RegExp; label: string; better: string }> = [
  { pattern: /\bvery\b/gi, label: 'very', better: 'significantly / remarkably / far more' },
  { pattern: /\bgood\b/gi, label: 'good', better: 'beneficial / compelling / effective' },
  { pattern: /\bbad\b/gi, label: 'bad', better: 'detrimental / counterproductive / flawed' },
  { pattern: /\bbig\b/gi, label: 'big', better: 'substantial / major / widespread' },
  { pattern: /\ba lot of\b/gi, label: 'a lot of', better: 'a vast number of / considerable' },
  { pattern: /\bthings?\b/gi, label: 'thing(s)', better: 'factors / aspects / issues' },
  { pattern: /\bi think\b/gi, label: 'I think', better: 'From a practical standpoint / I would argue' },
  { pattern: /\bpeople\b/gi, label: 'people', better: 'individuals / residents / professionals' },
]

/**
 * Instant, $0 offline IELTS Writing Task 2 diagnostic engine.
 * Spots B1 band-killers (too short, choppy sentences, single wall of text, weak vocab repetition)
 * BEFORE the user even spends API tokens.
 */
export function analyzeIeltsEssayOffline(text: string): WritingDiagnostics {
  const trimmed = text.trim()
  if (!trimmed) {
    return {
      wordCount: 0,
      sentenceCount: 0,
      avgWordsPerSentence: 0,
      paragraphCount: 0,
      weakHits: [],
      warnings: [],
    }
  }

  const words = trimmed.split(/\s+/).filter(Boolean)
  const wordCount = words.length
  const sentences = trimmed
    .split(/[.!?]+/)
    .map((s) => s.trim())
    .filter((s) => s.split(/\s+/).length >= 2)
  const sentenceCount = Math.max(1, sentences.length)
  const avgWordsPerSentence = Math.round((wordCount / sentenceCount) * 10) / 10
  const paragraphCount = trimmed
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean).length

  const weakHits: WeakWordHit[] = []
  for (const w of WEAK_WORDS) {
    const matches = trimmed.match(w.pattern)
    if (matches && matches.length > 0) {
      // Flag "people" only if overused >= 3 times; others immediately
      if (w.label === 'people' && matches.length < 3) continue
      weakHits.push({ word: w.label, count: matches.length, better: w.better })
    }
  }

  const warnings: string[] = []
  if (wordCount > 50 && wordCount < 250) {
    warnings.push(`Недобор слов (${wordCount}/250) — на реальном IELTS это автоматический штраф по Task Response.`)
  }
  if (wordCount >= 120 && paragraphCount < 3) {
    warnings.push('Стена текста: разбей минимум на 4 абзаца (Intro, Body 1, Body 2, Conclusion) ради Coherence.')
  }
  if (sentenceCount >= 4 && avgWordsPerSentence < 11) {
    warnings.push(`Слишком рубленые фразы (~${avgWordsPerSentence} сл./предл.) — объединяй мысли через although / whereas / which ради Band 6.5+ Grammar.`)
  }

  return {
    wordCount,
    sentenceCount,
    avgWordsPerSentence,
    paragraphCount,
    weakHits,
    warnings,
  }
}

export function normalizePhraseKey(en: string): string {
  return en
    .toLowerCase()
    .replace(/[’'`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}
