import { useState } from 'react'
import { Check, Download, KeyRound, Link2, Loader2, Upload, X } from 'lucide-react'
import { testOpenAiKey } from '../lib/openai'
import type {
  AppBackup,
  AppSettings,
  ContentPack,
  DailyStats,
  GrammarTopic,
  IeltsHistoryEntry,
  VocabCard,
} from '../types'

interface SettingsModalProps {
  settings: AppSettings
  cards: VocabCard[]
  grammarTopics: GrammarTopic[]
  contentPacks: ContentPack[]
  dailyStats: DailyStats[]
  ieltsHistory: IeltsHistoryEntry[]
  onSaveSettings: (next: AppSettings) => void
  onRestoreBackup: (backup: AppBackup) => void
  onClose: () => void
}

export function SettingsModal({
  settings,
  cards,
  grammarTopics,
  contentPacks,
  dailyStats,
  ieltsHistory,
  onSaveSettings,
  onRestoreBackup,
  onClose,
}: SettingsModalProps) {
  const [draft, setDraft] = useState<AppSettings>(settings)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{ ok: boolean; msg: string } | null>(null)
  const [backupMsg, setBackupMsg] = useState<string | null>(null)

  const handleTestKey = async () => {
    setTesting(true)
    setTestResult(null)
    try {
      await testOpenAiKey(draft.apiKey)
      onSaveSettings(draft)
      setTestResult({ ok: true, msg: 'Ключ рабочий и сохранён локально на устройстве.' })
    } catch (err) {
      setTestResult({
        ok: false,
        msg: err instanceof Error ? err.message : 'Не удалось проверить ключ.',
      })
    } finally {
      setTesting(false)
    }
  }

  const handleExportBackup = () => {
    const { apiKey: _omit1, supadataKey: _omit2, ...safeSettings } = draft
    const payload: AppBackup = {
      version: 3,
      exportedAt: new Date().toISOString(),
      cards,
      grammarTopics,
      contentPacks,
      dailyStats,
      ieltsHistory,
      settings: safeSettings,
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `cuelab-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
    setBackupMsg('Бэкап скачан (API-ключи в файл не включаются).')
  }

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const parsed = JSON.parse(await file.text()) as AppBackup
      if (!Array.isArray(parsed.cards)) throw new Error('Неверный формат файла бэкапа.')
      onRestoreBackup(parsed)
      setBackupMsg(`Восстановлено карточек: ${parsed.cards.length}.`)
    } catch (err) {
      setBackupMsg(err instanceof Error ? err.message : 'Ошибка чтения файла.')
    }
    e.target.value = ''
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-2 sm:items-center"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-3xl border border-[#252B3B] bg-[#0E1119] p-4">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#1C2130] sm:hidden" />
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#F8FAFC]">Настройки CueLab</h2>
          <button type="button" onClick={onClose} className="rounded-xl p-1.5 text-[#94A3B8]">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          {/* OpenAI API Key */}
          <div className="rounded-2xl border border-[#252B3B] bg-[#151924] p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
              <KeyRound className="h-4 w-4" />
              Твой OpenAI API-ключ (BYOK)
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-[#94A3B8]">
              Хранится только на этом устройстве и отправляется напрямую в OpenAI.
            </p>
            <input
              type="password"
              value={draft.apiKey}
              onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
              placeholder="sk-..."
              className="mt-2.5 w-full rounded-xl border border-[#252B3B] bg-[#0E1119] px-3 py-2.5 font-mono text-sm text-[#F8FAFC] placeholder:text-zinc-600 focus:border-amber-500 focus:outline-none"
            />
            <button
              type="button"
              disabled={testing || !draft.apiKey.trim()}
              onClick={() => void handleTestKey()}
              className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-[#1C2130] py-2 text-xs font-semibold text-[#F8FAFC] disabled:opacity-40"
            >
              {testing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              )}
              Проверить и сохранить ключ
            </button>
            {testResult && (
              <div
                className={`mt-2 text-xs ${testResult.ok ? 'text-emerald-300' : 'text-rose-300'}`}
              >
                {testResult.msg}
              </div>
            )}
          </div>

          {/* Optional Supadata Key for YouTube URL captions */}
          <div className="rounded-2xl border border-[#252B3B] bg-[#151924] p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-violet-300">
              <Link2 className="h-4 w-4" />
              Supadata API-ключ (необязательно, для субтитров YouTube)
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-[#94A3B8]">
              YouTube блокирует прямое чтение субтитров из браузера (CORS). Бесплатный ключ{' '}
              <span className="text-[#E2E8F0]">supadata.ai</span> (100 видео/мес) позволяет тянуть
              точные субтитры по ссылке. Без него всё равно работает разбор по теме и вставка текста.
            </p>
            <input
              type="password"
              value={draft.supadataKey}
              onChange={(e) => setDraft({ ...draft, supadataKey: e.target.value })}
              placeholder="sd_... (можно оставить пустым)"
              className="mt-2.5 w-full rounded-xl border border-[#252B3B] bg-[#0E1119] px-3 py-2.5 font-mono text-sm text-[#F8FAFC] placeholder:text-zinc-600 focus:border-violet-500 focus:outline-none"
            />
          </div>

          {/* Model & Voice */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs text-[#94A3B8]">Модель ИИ</label>
              <select
                value={draft.model}
                onChange={(e) =>
                  setDraft({ ...draft, model: e.target.value as AppSettings['model'] })
                }
                className="mt-1 w-full rounded-xl border border-[#252B3B] bg-[#151924] px-3 py-2.5 text-xs text-[#F8FAFC]"
              >
                <option value="gpt-4o-mini">gpt-4o-mini (~$2/мес)</option>
                <option value="gpt-4o">gpt-4o (макс. точность)</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-[#94A3B8]">Голос (TTS)</label>
              <select
                value={draft.ttsVoice}
                onChange={(e) =>
                  setDraft({ ...draft, ttsVoice: e.target.value as AppSettings['ttsVoice'] })
                }
                className="mt-1 w-full rounded-xl border border-[#252B3B] bg-[#151924] px-3 py-2.5 text-xs text-[#F8FAFC]"
              >
                <option value="onyx">Onyx (глубокий)</option>
                <option value="echo">Echo (нейтральный)</option>
                <option value="alloy">Alloy (чёткий)</option>
                <option value="nova">Nova (живой)</option>
              </select>
            </div>
          </div>

          {/* Daily New Limit & Speed */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs text-[#94A3B8]">Новых слов в день</label>
              <select
                value={draft.dailyNewLimit}
                onChange={(e) => setDraft({ ...draft, dailyNewLimit: Number(e.target.value) })}
                className="mt-1 w-full rounded-xl border border-[#252B3B] bg-[#151924] px-3 py-2.5 text-xs text-[#F8FAFC]"
              >
                <option value={8}>8 / день (лайт)</option>
                <option value={10}>10 / день (оптимум)</option>
                <option value={15}>15 / день (интенсив)</option>
                <option value={25}>25 / день (хардкор)</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-[#94A3B8]">Скорость речи</label>
              <select
                value={draft.ttsSpeed}
                onChange={(e) =>
                  setDraft({ ...draft, ttsSpeed: Number(e.target.value) as 0.85 | 1 | 1.15 })
                }
                className="mt-1 w-full rounded-xl border border-[#252B3B] bg-[#151924] px-3 py-2.5 text-xs text-[#F8FAFC]"
              >
                <option value={0.85}>0.85x (разборчиво)</option>
                <option value={1}>1.0x (норма)</option>
                <option value={1.15}>1.15x (быстро)</option>
              </select>
            </div>
          </div>

          <label className="flex items-center justify-between rounded-2xl border border-[#252B3B] bg-[#151924] px-3.5 py-3">
            <span className="text-xs font-medium text-[#E2E8F0]">
              Авто-озвучка ответов и слов
            </span>
            <input
              type="checkbox"
              checked={draft.autoSpeak}
              onChange={(e) => setDraft({ ...draft, autoSpeak: e.target.checked })}
              className="h-5 w-5 accent-amber-500"
            />
          </label>

          <div>
            <label className="text-xs text-[#94A3B8]">Дедлайн Saint Louis / IELTS</label>
            <input
              type="date"
              value={draft.deadlineDate}
              onChange={(e) => setDraft({ ...draft, deadlineDate: e.target.value })}
              className="mt-1 w-full rounded-xl border border-[#252B3B] bg-[#151924] px-3 py-2.5 text-[#F8FAFC]"
            />
          </div>

          {/* Backup */}
          <div className="rounded-2xl border border-[#252B3B] bg-[#151924] p-3.5">
            <div className="text-xs font-bold text-[#E2E8F0]">Резервная копия (JSON)</div>
            <p className="mt-0.5 text-[11px] text-[#94A3B8]">
              Слова, темы от препода, разборы и прогресс хранятся локально на iPhone.
            </p>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleExportBackup}
                className="flex items-center justify-center gap-1.5 rounded-xl bg-[#1C2130] py-2.5 text-xs font-semibold text-[#F8FAFC]"
              >
                <Download className="h-4 w-4 text-amber-400" />
                Экспорт
              </button>
              <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#1C2130] py-2.5 text-xs font-semibold text-[#F8FAFC]">
                <Upload className="h-4 w-4 text-emerald-400" />
                Восстановить
                <input
                  type="file"
                  accept=".json"
                  onChange={(e) => void handleImportBackup(e)}
                  className="hidden"
                />
              </label>
            </div>
            {backupMsg && <div className="mt-2 text-xs text-emerald-300">{backupMsg}</div>}
          </div>

          <button
            type="button"
            onClick={() => {
              onSaveSettings(draft)
              onClose()
            }}
            className="w-full rounded-2xl bg-amber-500 py-3 text-sm font-bold text-zinc-950"
          >
            Сохранить и закрыть
          </button>
        </div>
      </div>
    </div>
  )
}
