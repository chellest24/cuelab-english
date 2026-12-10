import { createInitialFsrsState } from './fsrs'
import type { VocabCard, VocabCategory } from '../types'

/**
 * Strips SRT / VTT timestamps, index numbers, HTML tags, and [SFX] markers,
 * then samples evenly across the whole episode if the file is huge so token cost stays tiny.
 */
export function cleanSubtitleOrText(raw: string, maxChars = 13500): string {
  const lines = raw
    .replace(/\r\n/g, '\n')
    .replace(/^WEBVTT.*$/gm, '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => {
      if (!line) return false
      if (/^\d+$/.test(line)) return false
      if (/^\d{2}:\d{2}:\d{2}[.,]\d{3}\s*-->/.test(line)) return false
      if (/^\d{2}:\d{2}[.,]\d{3}\s*-->/.test(line)) return false
      return true
    })
    .map((line) =>
      line
        .replace(/<[^>]+>/g, '')
        .replace(/\[[^\]]+\]/g, '')
        .replace(/\([^)]*music[^)]*\)/gi, '')
        .replace(/♪[^♪]*♪/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean)

  // Deduplicate adjacent repeated lines (common in YouTube auto-captions)
  const deduped: string[] = []
  for (const line of lines) {
    if (deduped[deduped.length - 1] !== line) {
      deduped.push(line)
    }
  }

  const joined = deduped.join('\n')
  if (joined.length <= maxChars) return joined

  // Sample 3 slices (opening, middle, climax) so we cover the full episode evenly
  const sliceSize = Math.floor(maxChars / 3)
  const midStart = Math.floor(joined.length / 2 - sliceSize / 2)
  return [
    joined.slice(0, sliceSize),
    '---',
    joined.slice(midStart, midStart + sliceSize),
    '---',
    joined.slice(joined.length - sliceSize),
  ].join('\n')
}

export interface ParsedImportRow {
  en: string
  ru: string
  nuance: string
  examples: string[]
  category: VocabCategory
}

/**
 * Flexible bulk importer for teacher lists / Quizlet / CSV / TSV / JSON / plain lines.
 */
export function parseBulkVocabInput(raw: string, defaultCategory: VocabCategory = 'teacher'): ParsedImportRow[] {
  const trimmed = raw.trim()
  if (!trimmed) return []

  // 1. Try JSON array or backup object
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown
      const arr = Array.isArray(parsed)
        ? parsed
        : typeof parsed === 'object' && parsed !== null && Array.isArray((parsed as { cards?: unknown[] }).cards)
          ? (parsed as { cards: unknown[] }).cards
          : null

      if (arr) {
        const rows: ParsedImportRow[] = []
        for (const item of arr) {
          if (typeof item === 'string' && item.trim()) {
            rows.push({ en: item.trim(), ru: '', nuance: '', examples: [], category: defaultCategory })
          } else if (typeof item === 'object' && item !== null) {
            const obj = item as Record<string, unknown>
            const en = String(obj.en ?? obj.word ?? obj.term ?? obj.front ?? '').trim()
            const ru = String(obj.ru ?? obj.translation ?? obj.definition ?? obj.back ?? '').trim()
            if (!en) continue
            const nuance = String(obj.nuance ?? obj.explanation ?? obj.note ?? '').trim()
            const examples = Array.isArray(obj.examples)
              ? obj.examples.map((x) => String(x).trim()).filter(Boolean)
              : typeof obj.example === 'string' && obj.example.trim()
                ? [obj.example.trim()]
                : []
            rows.push({
              en,
              ru,
              nuance,
              examples,
              category: defaultCategory,
            })
          }
        }
        if (rows.length > 0) return rows
      }
    } catch {
      // Fall through to line-by-line parser
    }
  }

  // 2. Line-by-line (Quizlet TSV, CSV, "word - перевод", "word — перевод", "word | перевод", or plain English list)
  const lines = trimmed
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'))

  const results: ParsedImportRow[] = []
  const seen = new Set<string>()

  for (const line of lines) {
    // Strip leading numbering like "12. " or "- "
    const cleanLine = line.replace(/^\d+[.)]\s*/, '').replace(/^[-•*]\s+/, '').trim()
    if (!cleanLine) continue

    let en = ''
    let ru = ''

    if (cleanLine.includes('\t')) {
      const parts = cleanLine.split('\t')
      en = parts[0].trim()
      ru = parts.slice(1).join(' ').trim()
    } else if (/\s+[—–-]\s+/.test(cleanLine)) {
      const parts = cleanLine.split(/\s+[—–-]\s+/)
      en = parts[0].trim()
      ru = parts.slice(1).join(' — ').trim()
    } else if (cleanLine.includes(' | ')) {
      const parts = cleanLine.split(' | ')
      en = parts[0].trim()
      ru = parts.slice(1).join(' | ').trim()
    } else if (cleanLine.includes(';')) {
      const parts = cleanLine.split(';')
      en = parts[0].trim()
      ru = parts.slice(1).join('; ').trim()
    } else if (/^[^,]+,\s*[а-яА-ЯёЁ]/.test(cleanLine)) {
      const idx = cleanLine.indexOf(',')
      en = cleanLine.slice(0, idx).replace(/^"|"$/g, '').trim()
      ru = cleanLine.slice(idx + 1).replace(/^"|"$/g, '').trim()
    } else {
      en = cleanLine
      ru = ''
    }

    if (!en) continue
    const key = en.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)

    results.push({
      en,
      ru,
      nuance: '',
      examples: [],
      category: defaultCategory,
    })
  }

  return results
}

export function createCardsFromRows(rows: ParsedImportRow[], source = 'Импорт'): VocabCard[] {
  const now = new Date()
  return rows.map((row, idx) => ({
    id: `card-${now.getTime()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
    en: row.en,
    ru: row.ru,
    nuance: row.nuance,
    examples: row.examples,
    category: row.category,
    source,
    createdAt: now.getTime() + idx,
    fsrs: createInitialFsrsState(now),
  }))
}
