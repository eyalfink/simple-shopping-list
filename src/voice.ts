// Browser speech recognition. Not part of the DOM typings, and missing in Firefox.
const Recognition = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition

export const voiceSupported = Boolean(Recognition)

/** Listens for one Hebrew phrase and resolves with its text. */
export function listen(): Promise<string> {
  return new Promise((resolve, reject) => {
    const recognition = new Recognition()
    recognition.lang = 'he-IL'
    recognition.onresult = (event: any) => resolve(event.results[0][0].transcript)
    recognition.onerror = (event: any) => reject(new Error(event.error))
    // Fires last; does nothing if one of the handlers above already settled the promise.
    recognition.onend = () => reject(new Error('no-speech'))
    recognition.start()
  })
}
