export type VocabCategory = 'sound' | 'ielts' | 'mentalist' | 'teacher' | 'general'

export interface SerializedFsrsCard {
  due: string
  stability: number
  difficulty: number
  elapsed_days: number
  scheduled_days: number
  learning_steps: number
  reps: number
  lapses: number
  state: number
  last_review?: string
}

export interface VocabCard {
  id: string
  en: string
  ru: string
  nuance: string
  examples: string[]
  category: VocabCategory
  source?: string
  createdAt: number
  deletedAt?: number
  fsrs: SerializedFsrsCard
}

export type VoiceMode = 'saint-louis' | 'sound-eng' | 'free-talk'

export interface PhraseUpgrade {
  original: string
  native: string
  ru: string
  why: string
}

export interface VoiceFeedback {
  errors: string[]
  upgrades: PhraseUpgrade[]
  honestNote: string
}

export interface VoiceMessage {
  id: string
  role: 'interviewer' | 'user'
  text: string
  timestamp: number
  feedback?: VoiceFeedback
}

export interface IeltsSpeakingEvaluation {
  overallBand: number
  fluencyCoherence: number
  lexicalResource: number
  grammaticalRange: number
  pronunciationNote: string
  hardTruth: string
  errors: string[]
  upgrades: PhraseUpgrade[]
  nextQuestion: string
}

export interface IeltsWritingEvaluation {
  overallBand: number
  taskResponse: number
  coherenceCohesion: number
  lexicalResource: number
  grammaticalRange: number
  hardTruth: string
  errors: string[]
  rewrites: Array<{ before: string; after: string; why: string }>
  upgrades: PhraseUpgrade[]
}

export interface ExtractedPhrase {
  en: string
  ru: string
  nuance: string
  quote: string
  level: 'B1' | 'B2' | 'C1'
}

export interface ContentPack {
  id: string
  title: string
  sourceType: 'srt' | 'reddit' | 'youtube' | 'text'
  createdAt: number
  phrases: ExtractedPhrase[]
}

export interface DailyStats {
  date: string
  reviews: number
  voiceTurns: number
  ieltsDrills: number
  contentDrills: number
}

export interface AppSettings {
  apiKey: string
  model: 'gpt-4o-mini' | 'gpt-4o'
  ttsVoice: 'onyx' | 'alloy' | 'nova' | 'echo'
  autoSpeak: boolean
  reviewDirection: 'ru-en' | 'en-ru' | 'mixed'
  deadlineDate: string
}

export interface AppBackup {
  version: number
  exportedAt: string
  cards: VocabCard[]
  contentPacks: ContentPack[]
  dailyStats: DailyStats[]
  settings: Omit<AppSettings, 'apiKey'>
}
