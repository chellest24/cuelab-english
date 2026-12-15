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
    throw new Error('Микрофон недоступен. На iPhone обязателен HTTPS (GitHub Pages или localhost).')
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

  // Real-time studio VU level meter (properly resumed for iOS Safari)
  let audioCtx: AudioContext | null = null
  let analyser: AnalyserNode | null = null
  let dataArray: Uint8Array<ArrayBuffer> | null = null

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (AudioCtx) {
      audioCtx = new AudioCtx()
      if (audioCtx.state === 'suspended') {
        await audioCtx.resume()
      }
      const src = audioCtx.createMediaStreamSource(stream)
      analyser = audioCtx.createAnalyser()
      analyser.fftSize = 256
      analyser.smoothingTimeConstant = 0.7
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

  recorder.start(200)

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
      return Math.min(1, rms * 3.6)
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
            try {
              recorder.requestData()
            } catch {
              // ignore if unsupported
            }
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

// Reusable Audio element unlocked inside direct iOS tap gestures
const SILENT_WAV =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA'
let sharedAudioEl: HTMLAudioElement | null = null
let audioUnlocked = false
let speakRequestId = 0
const ttsCache = new Map<string, string>()

function getSharedAudio(): HTMLAudioElement {
  if (!sharedAudioEl) {
    sharedAudioEl = new Audio()
    sharedAudioEl.preload = 'auto'
  }
  return sharedAudioEl
}

/**
 * Call synchronously inside tap handlers before async OpenAI requests so iOS Safari
 * allows playback when the TTS response arrives a couple seconds later.
 * Only runs once per session so it NEVER races with cached playback on subsequent taps.
 */
export function unlockAudioPlayback(): void {
  if (audioUnlocked) return
  try {
    const el = getSharedAudio()
    el.muted = true
    el.src = SILENT_WAV
    void el
      .play()
      .then(() => {
        audioUnlocked = true
        if (el.src === SILENT_WAV) {
          el.pause()
        }
        el.muted = false
      })
      .catch(() => {
        el.muted = false
      })
  } catch {
    // ignore
  }
}

export function stopSpeaking(): void {
  speakRequestId++
  if (sharedAudioEl) {
    sharedAudioEl.pause()
    try {
      sharedAudioEl.currentTime = 0
    } catch {
      // ignore if media not yet loaded
    }
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel()
  }
}

function speakWithBrowserFallback(text: string, speed: number): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
  const u = new SpeechSynthesisUtterance(text)
  u.lang = 'en-US'
  u.rate = speed
  const voices = window.speechSynthesis.getVoices()
  const preferred =
    voices.find((v) => v.lang.startsWith('en-US') && /samantha|alex|daniel|google/i.test(v.name)) ||
    voices.find((v) => v.lang.startsWith('en'))
  if (preferred) u.voice = preferred
  window.speechSynthesis.speak(u)
}

export async function speakEnglish(text: string, settings: AppSettings): Promise<void> {
  const cleaned = text.trim()
  if (!cleaned) return
  stopSpeaking()
  const myRequestId = speakRequestId

  const speed = settings.ttsSpeed || 1

  if (!settings.apiKey.trim()) {
    speakWithBrowserFallback(cleaned, speed)
    return
  }

  const cacheKey = `${settings.ttsVoice}::${cleaned}`
  let url = ttsCache.get(cacheKey)

  if (!url) {
    try {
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

      if (myRequestId !== speakRequestId) return

      if (!res.ok) {
        speakWithBrowserFallback(cleaned, speed)
        return
      }

      const blob = await res.blob()
      if (myRequestId !== speakRequestId) return

      url = URL.createObjectURL(blob)
      if (ttsCache.size >= 40) {
        const oldest = ttsCache.keys().next().value
        if (oldest) {
          const oldUrl = ttsCache.get(oldest)
          if (oldUrl) URL.revokeObjectURL(oldUrl)
          ttsCache.delete(oldest)
        }
      }
      ttsCache.set(cacheKey, url)
    } catch {
      if (myRequestId !== speakRequestId) return
      speakWithBrowserFallback(cleaned, speed)
      return
    }
  }

  if (myRequestId !== speakRequestId) return
  const audio = getSharedAudio()
  audioUnlocked = true
  audio.muted = false
  audio.src = url
  audio.playbackRate = speed
  try {
    await audio.play()
  } catch {
    // If Safari blocked autoplay after long delay, user can tap "Слушать"
  }
}
