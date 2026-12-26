/**
 * Voice ordering (bonus) on the browser's built-in Web Speech API.
 *
 * No API key and no audio leaves the device beyond what the browser itself
 * does. Support is uneven — recognition is Chrome and Edge only — so every
 * entry point feature-detects and the UI hides the controls when unavailable
 * rather than offering a button that does nothing.
 */

type SpeechRecognitionResultLike = { 0: { transcript: string }; isFinal: boolean; length: number }
type SpeechRecognitionEventLike = {
  resultIndex: number
  results: { length: number } & Record<number, SpeechRecognitionResultLike>
}
type RecognitionLike = {
  lang: string
  continuous: boolean
  interimResults: boolean
  start(): void
  stop(): void
  abort(): void
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
}
type RecognitionConstructor = new () => RecognitionLike

const constructor = (): RecognitionConstructor | null => {
  if (typeof window === 'undefined') return null
  const w = window as unknown as {
    SpeechRecognition?: RecognitionConstructor
    webkitSpeechRecognition?: RecognitionConstructor
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export const speechSupported = () => constructor() !== null
export const speakingSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window

/**
 * Start dictation. `onText` receives the transcript so far; `onDone` fires with
 * the final transcript, or with an error message when recognition fails.
 * Returns a stop function, or null when unsupported.
 */
export function listen(
  onText: (text: string, final: boolean) => void,
  onDone: (error?: string) => void,
  lang = 'en-IN',
): (() => void) | null {
  const Recognition = constructor()
  if (!Recognition) return null
  const recognition = new Recognition()
  recognition.lang = lang
  recognition.continuous = false
  recognition.interimResults = true
  recognition.onresult = (event) => {
    let transcript = ''
    let final = false
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i]
      transcript += result[0].transcript
      if (result.isFinal) final = true
    }
    onText(transcript.trim(), final)
  }
  recognition.onerror = (event) => {
    const message =
      event.error === 'not-allowed'
        ? 'Microphone access was blocked. Allow it in your browser settings.'
        : event.error === 'no-speech'
          ? 'I did not catch that. Try again.'
          : 'Speech recognition failed.'
    onDone(message)
  }
  recognition.onend = () => onDone()
  try {
    recognition.start()
  } catch {
    return null
  }
  return () => recognition.abort()
}

/** Read a reply aloud. Strips rupee symbols and markdown so it sounds right. */
export function speak(text: string, lang = 'en-IN') {
  if (!speakingSupported() || !text) return
  const synthesis = window.speechSynthesis
  synthesis.cancel()
  const spoken = text
    .replace(/₹\s?(\d[\d,]*)/g, '$1 rupees')
    .replace(/[*_`#]/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 500)
  const utterance = new SpeechSynthesisUtterance(spoken)
  utterance.lang = lang
  utterance.rate = 1.05
  synthesis.speak(utterance)
}

export const stopSpeaking = () => {
  if (speakingSupported()) window.speechSynthesis.cancel()
}
