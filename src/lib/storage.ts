import { VOICE_STARTERS } from '../data/prompts'
import { normalizePhraseKey } from './diagnostics'
import type {
  AppSettings,
  ContentPack,
  DailyStats,
  GrammarTopic,
  IeltsDraftState,
  IeltsHistoryEntry,
  VocabCard,
  VoiceCapsuleEntry,
  VoiceSessionsMap,
} from '../types'

const DB_NAME = 'cuelab_english_db'
const DB_VERSION = 5
const STORE_KV = 'kv'

const KEYS = {
  cards: 'cards',
  grammarTopics: 'grammarTopics',
  contentPacks: 'contentPacks',
  dailyStats: 'dailyStats',
  settings: 'settings',
  voiceSessions: 'voiceSessions',
  voiceCapsules: 'voiceCapsules',
  ieltsHistory: 'ieltsHistory',
  ieltsDraft: 'ieltsDraft',
  starterSchemaVersion: 'starterSchemaVersion',
} as const

const CURRENT_STARTER_SCHEMA_VERSION = 4

export const DEFAULT_SETTINGS: AppSettings = {
  apiKey: '',
  supadataKey: '',
  model: 'gpt-4o-mini',
  ttsVoice: 'onyx',
  ttsSpeed: 1,
  autoSpeak: true,
  reviewDirection: 'ru-en',
  dailyNewLimit: 10,
  deadlineDate: '2027-02-01',
}

export const DEFAULT_IELTS_DRAFT: IeltsDraftState = {
  writingPromptIdx: 0,
  customWritingPrompt: '',
  essayText: '',
  lastWritingEval: null,
  speakingPart: 'part2',
  speakingPromptIdx: 0,
  customSpeakingPrompt: '',
  lastSpeakingTranscript: '',
  lastSpeakingEval: null,
}

export function createDefaultVoiceSessions(): VoiceSessionsMap {
  const now = Date.now()
  return {
    'saint-louis': [
      { id: 'sl-init', role: 'interviewer', text: VOICE_STARTERS['saint-louis'][0], timestamp: now },
    ],
    'sound-eng': [
      { id: 'se-init', role: 'interviewer', text: VOICE_STARTERS['sound-eng'][0], timestamp: now },
    ],
    debate: [
      { id: 'db-init', role: 'interviewer', text: VOICE_STARTERS.debate[0], timestamp: now },
    ],
    'free-talk': [
      { id: 'ft-init', role: 'interviewer', text: VOICE_STARTERS['free-talk'][0], timestamp: now },
    ],
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function idbGet<T>(key: string): Promise<T | undefined> {
  try {
    const db = await openDb()
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readonly')
      const store = tx.objectStore(STORE_KV)
      const req = store.get(key)
      req.onsuccess = () => resolve(req.result as T | undefined)
      req.onerror = () => reject(req.error)
    })
  } catch {
    const raw = localStorage.getItem(`cuelab_${key}`)
    return raw ? (JSON.parse(raw) as T) : undefined
  }
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readwrite')
      const store = tx.objectStore(STORE_KV)
      const req = store.put(value, key)
      req.onsuccess = () => resolve()
      req.onerror = () => reject(req.error)
    })
  } catch {
    try {
      localStorage.setItem(`cuelab_${key}`, JSON.stringify(value))
    } catch {
      // Private mode quota exceeded — keep running in memory
    }
  }
}

export async function loadAllData(
  starterCards: VocabCard[],
  starterPacks: ContentPack[],
  starterGrammar: GrammarTopic[],
): Promise<{
  cards: VocabCard[]
  grammarTopics: GrammarTopic[]
  contentPacks: ContentPack[]
  dailyStats: DailyStats[]
  settings: AppSettings
  voiceSessions: VoiceSessionsMap
  voiceCapsules: VoiceCapsuleEntry[]
  ieltsHistory: IeltsHistoryEntry[]
  ieltsDraft: IeltsDraftState
}> {
  const schemaVersion = (await idbGet<number>(KEYS.starterSchemaVersion)) ?? 0
  const savedCards = await idbGet<VocabCard[]>(KEYS.cards)
  let grammarTopics = (await idbGet<GrammarTopic[]>(KEYS.grammarTopics)) ?? []
  let contentPacks = (await idbGet<ContentPack[]>(KEYS.contentPacks)) ?? []
  const dailyStats = (await idbGet<DailyStats[]>(KEYS.dailyStats)) ?? []
  const savedSettings = await idbGet<Partial<AppSettings>>(KEYS.settings)
  const savedVoice = await idbGet<Partial<VoiceSessionsMap>>(KEYS.voiceSessions)
  const voiceCapsules = (await idbGet<VoiceCapsuleEntry[]>(KEYS.voiceCapsules)) ?? []
  const ieltsHistory = (await idbGet<IeltsHistoryEntry[]>(KEYS.ieltsHistory)) ?? []
  const savedDraft = await idbGet<Partial<IeltsDraftState>>(KEYS.ieltsDraft)

  const settings: AppSettings = { ...DEFAULT_SETTINGS, ...(savedSettings ?? {}) }
  if ((settings.reviewDirection as string) === 'mixed') {
    settings.reviewDirection = 'cloze'
  }

  const defaultVoice = createDefaultVoiceSessions()
  const voiceSessions: VoiceSessionsMap = {
    'saint-louis': savedVoice?.['saint-louis']?.length
      ? savedVoice['saint-louis']
      : defaultVoice['saint-louis'],
    'sound-eng': savedVoice?.['sound-eng']?.length
      ? savedVoice['sound-eng']
      : defaultVoice['sound-eng'],
    debate: savedVoice?.debate?.length ? savedVoice.debate : defaultVoice.debate,
    'free-talk': savedVoice?.['free-talk']?.length
      ? savedVoice['free-talk']
      : defaultVoice['free-talk'],
  }
  const ieltsDraft: IeltsDraftState = { ...DEFAULT_IELTS_DRAFT, ...(savedDraft ?? {}) }

  let cards = savedCards ?? []

  if (cards.length === 0) {
    cards = starterCards
    await idbSet(KEYS.cards, cards)
  } else if (schemaVersion < CURRENT_STARTER_SCHEMA_VERSION) {
    // Non-destructive upgrade: enrich existing starter cards with phonetic/trap/collocations
    // and add newly curated Acoustics + Calque Killer cards without touching user FSRS progress!
    const starterById = new Map(starterCards.map((s) => [s.id, s]))
    const existingIds = new Set(cards.map((c) => c.id))
    const existingKeys = new Set(cards.map((c) => normalizePhraseKey(c.en)))

    cards = cards.map((c) => {
      const upgraded = starterById.get(c.id)
      if (!upgraded) return c
      return {
        ...c,
        en: upgraded.en,
        phonetic: c.phonetic ?? upgraded.phonetic,
        register: c.register ?? upgraded.register,
        trap: c.trap ?? upgraded.trap,
        collocations: c.collocations?.length ? c.collocations : upgraded.collocations,
      }
    })

    const missingStarters = starterCards.filter(
      (s) => !existingIds.has(s.id) && !existingKeys.has(normalizePhraseKey(s.en)),
    )
    if (missingStarters.length > 0) {
      cards = [...cards, ...missingStarters]
    }
    await idbSet(KEYS.cards, cards)
  }

  // Non-destructively ensure starter content packs & grammar topics are seeded
  if (schemaVersion < CURRENT_STARTER_SCHEMA_VERSION || grammarTopics.length === 0) {
    const existingPackIds = new Set(contentPacks.map((p) => p.id))
    const newPacks = starterPacks.filter((p) => !existingPackIds.has(p.id))
    if (newPacks.length > 0) {
      contentPacks = [...contentPacks, ...newPacks]
      await idbSet(KEYS.contentPacks, contentPacks)
    }
    const existingGramIds = new Set(grammarTopics.map((g) => g.id))
    const newGram = starterGrammar.filter((g) => !existingGramIds.has(g.id))
    if (newGram.length > 0) {
      grammarTopics = [...newGram, ...grammarTopics]
      await idbSet(KEYS.grammarTopics, grammarTopics)
    }
    await idbSet(KEYS.starterSchemaVersion, CURRENT_STARTER_SCHEMA_VERSION)
  }

  return {
    cards,
    grammarTopics,
    contentPacks,
    dailyStats,
    settings,
    voiceSessions,
    voiceCapsules,
    ieltsHistory,
    ieltsDraft,
  }
}

export async function saveGrammarTopics(topics: GrammarTopic[]): Promise<void> {
  await idbSet(KEYS.grammarTopics, topics)
}

export async function saveVoiceCapsules(capsules: VoiceCapsuleEntry[]): Promise<void> {
  await idbSet(KEYS.voiceCapsules, capsules)
}

export async function saveCards(cards: VocabCard[]): Promise<void> {
  await idbSet(KEYS.cards, cards)
}

export async function saveContentPacks(packs: ContentPack[]): Promise<void> {
  await idbSet(KEYS.contentPacks, packs)
}

export async function saveDailyStats(stats: DailyStats[]): Promise<void> {
  await idbSet(KEYS.dailyStats, stats)
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  await idbSet(KEYS.settings, settings)
}

export async function saveVoiceSessions(sessions: VoiceSessionsMap): Promise<void> {
  await idbSet(KEYS.voiceSessions, sessions)
}

export async function saveIeltsHistory(history: IeltsHistoryEntry[]): Promise<void> {
  await idbSet(KEYS.ieltsHistory, history)
}

export async function saveIeltsDraft(draft: IeltsDraftState): Promise<void> {
  await idbSet(KEYS.ieltsDraft, draft)
}

export function dateKey(d = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function todayKey(): string {
  return dateKey(new Date())
}
