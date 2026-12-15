import { createEmptyCard, fsrs, generatorParameters, Rating, type Card, type Grade } from 'ts-fsrs'
import type { SerializedFsrsCard, VocabCard } from '../types'

const params = generatorParameters({
  enable_fuzz: true,
  enable_short_term: true,
  request_retention: 0.9,
})

const scheduler = fsrs(params)

export function createInitialFsrsState(now = new Date()): SerializedFsrsCard {
  const c = createEmptyCard(now)
  return serializeFsrsCard(c)
}

export function serializeFsrsCard(c: Card): SerializedFsrsCard {
  return {
    due: c.due instanceof Date ? c.due.toISOString() : String(c.due),
    stability: c.stability,
    difficulty: c.difficulty,
    elapsed_days: c.elapsed_days,
    scheduled_days: c.scheduled_days,
    learning_steps: c.learning_steps ?? 0,
    reps: c.reps,
    lapses: c.lapses,
    state: c.state,
    last_review: c.last_review
      ? c.last_review instanceof Date
        ? c.last_review.toISOString()
        : String(c.last_review)
      : undefined,
  }
}

export function deserializeFsrsCard(s: SerializedFsrsCard): Card {
  return {
    due: new Date(s.due),
    stability: s.stability,
    difficulty: s.difficulty,
    elapsed_days: s.elapsed_days,
    scheduled_days: s.scheduled_days,
    learning_steps: s.learning_steps ?? 0,
    reps: s.reps,
    lapses: s.lapses,
    state: s.state,
    last_review: s.last_review ? new Date(s.last_review) : undefined,
  }
}

export type ReviewRatingKey = 'again' | 'hard' | 'good' | 'easy'

const RATING_MAP: Record<ReviewRatingKey, Grade> = {
  again: Rating.Again,
  hard: Rating.Hard,
  good: Rating.Good,
  easy: Rating.Easy,
}

export function previewIntervals(
  state: SerializedFsrsCard,
  now = new Date(),
): Record<ReviewRatingKey, string> {
  const card = deserializeFsrsCard(state)
  const record = scheduler.repeat(card, now)

  const formatDelta = (due: Date) => {
    const mins = Math.max(1, Math.round((due.getTime() - now.getTime()) / 60000))
    if (mins < 60) return `${mins} мин`
    const hours = Math.round(mins / 60)
    if (hours < 24) return `${hours} ч`
    const days = Math.round(hours / 24)
    if (days < 30) return `${days} д`
    const months = Math.round(days / 30)
    return `${months} мес`
  }

  return {
    again: formatDelta(record[Rating.Again].card.due),
    hard: formatDelta(record[Rating.Hard].card.due),
    good: formatDelta(record[Rating.Good].card.due),
    easy: formatDelta(record[Rating.Easy].card.due),
  }
}

export function reviewCard(
  state: SerializedFsrsCard,
  ratingKey: ReviewRatingKey,
  now = new Date(),
): SerializedFsrsCard {
  const card = deserializeFsrsCard(state)
  const next = scheduler.next(card, now, RATING_MAP[ratingKey])
  return serializeFsrsCard(next.card)
}

export function isCardNew(state: SerializedFsrsCard): boolean {
  return state.state === 0 && state.reps === 0
}

export function isCardMastered(state: SerializedFsrsCard): boolean {
  return state.state === 2 && state.stability >= 7
}

export function isCardDue(state: SerializedFsrsCard, now = new Date()): boolean {
  return new Date(state.due).getTime() <= now.getTime()
}

/**
 * Separates already-started due reviews from new cards capped by dailyNewLimit,
 * preventing the classic "300 cards due today" burnout wall after bulk import.
 */
export function buildDailyReviewQueue(
  cards: VocabCard[],
  dailyNewLimit: number,
  newLearnedToday: number,
  extraNewBonus = 0,
  now = new Date(),
  categoryFilter: VocabCard['category'] | 'all' | 'mine' = 'all',
): {
  queue: VocabCard[]
  dueReviewCount: number
  dueNewCount: number
  totalNewRemaining: number
} {
  const reviewDue: VocabCard[] = []
  const newPool: VocabCard[] = []

  for (const c of cards) {
    if (c.deletedAt) continue
    if (categoryFilter === 'mine') {
      const isMine =
        c.category === 'teacher' ||
        c.source === 'Добавлено вручную' ||
        c.source === 'От препода' ||
        c.source === 'Импорт'
      if (!isMine) continue
    } else if (categoryFilter !== 'all' && c.category !== categoryFilter) {
      continue
    }
    if (isCardNew(c.fsrs)) {
      newPool.push(c)
    } else if (isCardDue(c.fsrs, now)) {
      reviewDue.push(c)
    }
  }

  reviewDue.sort((a, b) => new Date(a.fsrs.due).getTime() - new Date(b.fsrs.due).getTime())
  // User's own / teacher words ALWAYS come first, then Sound Engineering & IELTS
  const priorityOrder = { teacher: 0, sound: 1, ielts: 2, mentalist: 3, general: 4 }
  newPool.sort(
    (a, b) =>
      priorityOrder[a.category] - priorityOrder[b.category] || b.createdAt - a.createdAt,
  )

  const allowedNew = Math.max(0, dailyNewLimit + extraNewBonus - newLearnedToday)
  const selectedNew = newPool.slice(0, allowedNew)

  const queue = [...reviewDue, ...selectedNew]

  return {
    queue,
    dueReviewCount: reviewDue.length,
    dueNewCount: selectedNew.length,
    totalNewRemaining: Math.max(0, newPool.length - selectedNew.length),
  }
}
