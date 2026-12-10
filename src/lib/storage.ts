import type { AppSettings, ContentPack, DailyStats, VocabCard } from '../types'

const DB_NAME = 'cuelab_english_db'
const DB_VERSION = 1
const STORE_KV = 'kv'

const KEYS = {
  cards: 'cards',
  contentPacks: 'contentPacks',
  dailyStats: 'dailyStats',
  settings: 'settings',
  initialized: 'initialized',
} as const

export const DEFAULT_SETTINGS: AppSettings = {
  apiKey: '',
  model: 'gpt-4o-mini',
  ttsVoice: 'onyx',
  autoSpeak: true,
  reviewDirection: 'ru-en',
  deadlineDate: '2027-02-01',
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
    localStorage.setItem(`cuelab_${key}`, JSON.stringify(value))
  }
}

export async function loadAllData(starterCards: VocabCard[]): Promise<{
  cards: VocabCard[]
  contentPacks: ContentPack[]
  dailyStats: DailyStats[]
  settings: AppSettings
}> {
  const initialized = await idbGet<boolean>(KEYS.initialized)
  const savedCards = await idbGet<VocabCard[]>(KEYS.cards)
  const contentPacks = (await idbGet<ContentPack[]>(KEYS.contentPacks)) ?? []
  const dailyStats = (await idbGet<DailyStats[]>(KEYS.dailyStats)) ?? []
  const savedSettings = await idbGet<Partial<AppSettings>>(KEYS.settings)

  const settings: AppSettings = { ...DEFAULT_SETTINGS, ...(savedSettings ?? {}) }
  let cards = savedCards ?? []

  if (!initialized) {
    cards = starterCards
    await idbSet(KEYS.cards, cards)
    await idbSet(KEYS.initialized, true)
  }

  return { cards, contentPacks, dailyStats, settings }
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

export function todayKey(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}
