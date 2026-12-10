import type { AppSettings } from '../types'

export interface ActiveRecorder {
  stop: () => Promise<{ blob: Blob; ext: string; mimeType: string }>
  cancel: () => void
  getLevel: () => number
}

function pickSupportedMime(): { mimeType: string; ext: string } {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Браузер не поддерживает запись аудио. Открой сайт по HTTPS в Safari.')
  }
  const candidates: Array<{ mimeType: string; ext: string }> = [
    { mimeType: 'audio/mp4', ext: 'mp4' },
    { mimeType: 'audio/mp4;codecs=mp4a.40.2', ext: 'm4a' },
    { mimeType: 'audio/webm;codecs=opus', ext: 'webm' },
    { mimeType: 'audio/webm', ext: 'webm' },
    { mimeType: 'audio/ogg;codecs=opus', ext: 'ogg' },
  ]
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) {
      return c
    }
  }
  return { mimeType: '', ext: 'mp4' }
}

export async function startAudioRecording(): Promise<ActiveRecorder> {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('Микрофон недоступен. На iPhone обязателен HTTPS (GitHub Pages).')
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
  })

  const { mimeType, ext } = pickSupportedMime()
  const recorder = mimeType
    ? new MediaRecorder(stream, { mimeType })
    : new MediaRecorder(stream)

  const chunks: BlobPart[] = []
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data)
  }

  // Real-time studio level meter (AudioContext + AnalyserNode)
  let audioCtx: AudioContext | null = null
  let analyser: AnalyserNode | null = null
  let dataArray: Uint8Array<ArrayBuffer> | null = null

  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (AudioCtx) {
      audioCtx = new AudioCtx()
      const src = audioCtx.createMediaStreamSource(stream)
      analyser = audioCtx.createAnalyser()
      analyser.fftSize = 256
      src.connect(analyser)
      dataArray = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount))
    }
  } catch {
    // VU meter is optional; recording still works without it
  }

  const cleanup = () => {
    stream.getTracks().forEach((t) => t.stop())
    if (audioCtx && audioCtx.state !== 'closed') {
      void audioCtx.close().catch(() => undefined)
    }
  }

  recorder.start(250)

  return {
    getLevel: () => {
      if (!analyser || !dataArray) return 0
      analyser.getByteTimeDomainData(dataArray)
      let sum = 0
      for (let i = 0; i < dataArray.length; i++) {
        const v = (dataArray[i] - 128) / 128
        sum += v * v
      }
      const rms = Math.sqrt(sum / dataArray.length)
      return Math.min(1, rms * 3.2)
    },
    cancel: () => {
      try {
        if (recorder.state !== 'inactive') recorder.stop()
      } catch {
        // ignore
      }
      cleanup()
    },
    stop: () =>
      new Promise((resolve, reject) => {
        recorder.onstop = () => {
          const finalMime = recorder.mimeType || mimeType || 'audio/mp4'
          const blob = new Blob(chunks, { type: finalMime })
          cleanup()
          if (blob.size < 200) {
            reject(new Error('Запись слишком короткая — скажи хотя бы пару слов.'))
            return
          }
          resolve({ blob, ext, mimeType: finalMime })
        }
        recorder.onerror = () => {
          cleanup()
          reject(new Error('Ошибка записи аудио.'))
        }
        try {
          if (recorder.state !== 'inactive') {
            recorder.stop()
          } else {
            cleanup()
            reject(new Error('Запись уже остановлена.'))
          }
        } catch (err) {
          cleanup()
          reject(err instanceof Error ? err : new Error('Не удалось остановить запись.'))
        }
      }),
  }
}

const ttsCache = new Map<string, string>()
let activeAudioEl: HTMLAudioElement | null = null

export function stopSpeaking(): void {
  if (activeAudioEl) {
    activeAudioEl.pause()
    activeAudioEl.currentTime = 0
    activeAudioEl = null
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel()
  }
}

export async function speakEnglish(text: string, settings: AppSettings): Promise<void> {
  const cleaned = text.trim()
  if (!cleaned) return
  stopSpeaking()

  // Fallback to native browser TTS if no API key configured
  if (!settings.apiKey.trim()) {
    if ('speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(cleaned)
      u.lang = 'en-US'
      u.rate = 0.96
      window.speechSynthesis.speak(u)
    }
    return
  }

  const cacheKey = `${settings.ttsVoice}::${cleaned}`
  let url = ttsCache.get(cacheKey)

  if (!url) {
    const res = await fetch('https://api.openai.com/v1/audio/speech', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${settings.apiKey.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'tts-1',
        voice: settings.ttsVoice,
        input: cleaned.slice(0, 1000),
        response_format: 'mp3',
      }),
    })

    if (!res.ok) {
      // Fallback to browser TTS on quota/network error
      if ('speechSynthesis' in window) {
        const u = new SpeechSynthesisUtterance(cleaned)
        u.lang = 'en-US'
        window.speechSynthesis.speak(u)
      }
      return
    }

    const blob = await res.blob()
    url = URL.createObjectURL(blob)
    if (ttsCache.size >= 30) {
      const oldest = ttsCache.keys().next().value
      if (oldest) {
        const oldUrl = ttsCache.get(oldest)
        if (oldUrl) URL.revokeObjectURL(oldUrl)
        ttsCache.delete(oldest)
      }
    }
    ttsCache.set(cacheKey, url)
  }

  const audio = new Audio(url)
  activeAudioEl = audio
  try {
    await audio.play()
  } catch {
    // iOS Safari may block autoplay outside direct tap; user can tap Replay icon
  }
}
