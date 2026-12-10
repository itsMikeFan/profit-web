/** iOS shows no install prompt, so a Safari tab gets the three steps. Home Screen apps keep their data; a tab's data is separate. */
export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

export function InstallCard({ onSkip }: { onSkip: () => void }) {
  return <div class="page onboarding">
    <img src="/icons/icon-192.png" alt="" width={72} height={72} class="app-icon" />
    <h1>Install ProFit</h1>
    {isIos() ? <ol class="steps">
      <li>Tap the <b>Share</b> button in Safari (the square with an arrow).</li>
      <li>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li>
      <li>Open <b>ProFit</b> from your Home Screen.</li>
    </ol> : <p>Open your browser's menu and choose <b>Install app</b> or <b>Add to Home screen</b>.</p>}
    <p class="hint">Install first, then answer the questions: what you save in this browser tab does not carry over to the Home Screen app.</p>
    <button class="text" onClick={onSkip}>Continue in the browser</button>
  </div>
}
