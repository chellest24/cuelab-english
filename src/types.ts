export type VocabCategory = 'sound' | 'ielts' | 'mentalist' | 'teacher' | 'general'

export type PhraseRegister = 'studio' | 'formal' | 'casual' | 'slang'

export interface SerializedFsrsCard {
  due: string
  stability: number
  difficulty: number
  elapsed_days: number
  scheduled_days: number
  learning_steps: number
  reps: number
  lapses: number
  state: number // 0=New, 1=Learning, 2=Review, 3=Relearning
  last_review?: string
}

export interface VocabCard {
  id: string
  en: string
  ru: string
  phonetic?: string
  register?: PhraseRegister
  nuance: string
  trap?: string
  collocations?: string[]
  examples: string[]
  category: VocabCategory
  source?: string
  createdAt: number
  deletedAt?: number
  /** Visual 0..4 mastery stage synced with game wins/losses */
  stage?: number
  fsrs: SerializedFsrsCard
}

export interface GrammarRuleBlock {
  heading: string
  badge: string
  points: string[]
}

export interface GrammarQuestion {
  id: string
  prompt: string
  ruHint?: string
  options: string[]
  correctIdx: number
  explanation: string
  tag: string
}

export interface GrammarTopic {
  id: string
  title: string
  subtitle: string
  level: string
  source: 'starter' | 'teacher'
  createdAt: number
  rules: GrammarRuleBlock[]
  questions: GrammarQuestion[]
  correctIds: string[]
  wrongIds: string[]
  lastPracticedAt?: number
  nextReviewAt?: number
}

export type VoiceMode = 'saint-louis' | 'sound-eng' | 'debate' | 'free-talk'

export interface VoiceCapsuleEntry {
  id: string
  label: string
  createdAt: number
  durationSec: number
  audioBlob: Blob
}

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

export interface VoiceSessionDebrief {
  verdict: string
  readinessScore: number
  strengths: string[]
  blockers: string[]
  topPhrases: PhraseUpgrade[]
  timestamp: number
}

export type VoiceSessionsMap = Record<VoiceMode, VoiceMessage[]>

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

export interface IeltsHistoryEntry {
  id: string
  kind: 'speaking' | 'writing'
  subLabel: string
  topicTitle: string
  overallBand: number
  subScores: Record<string, number>
  hardTruth: string
  timestamp: number
}

export interface IeltsDraftState {
  writingPromptIdx: number
  customWritingPrompt: string
  essayText: string
  lastWritingEval: IeltsWritingEvaluation | null
  speakingPart: 'part1' | 'part2' | 'part3'
  speakingPromptIdx: number
  customSpeakingPrompt: string
  lastSpeakingTranscript: string
  lastSpeakingEval: IeltsSpeakingEvaluation | null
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
  completedAt?: number
}

export interface DailyStats {
  date: string
  reviews: number
  newLearned: number
  grammarAnswered: number
  voiceTurns: number
  ieltsDrills: number
  contentDrills: number
}

export interface AppSettings {
  apiKey: string
  supadataKey: string
  model: 'gpt-4o-mini' | 'gpt-4o'
  ttsVoice: 'onyx' | 'alloy' | 'nova' | 'echo'
  ttsSpeed: 0.85 | 1 | 1.15
  autoSpeak: boolean
  reviewDirection: 'ru-en' | 'cloze' | 'en-ru'
  dailyNewLimit: number
  deadlineDate: string
}

export interface AppBackup {
  version: number
  exportedAt: string
  cards: VocabCard[]
  grammarTopics?: GrammarTopic[]
  contentPacks: ContentPack[]
  dailyStats: DailyStats[]
  ieltsHistory: IeltsHistoryEntry[]
  settings: Omit<AppSettings, 'apiKey' | 'supadataKey'>
}

export type MainTab = 'plan' | 'learn' | 'voice'

export interface AppRoute {
  tab: MainTab
  sub?: string
  param?: string
}
