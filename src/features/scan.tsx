import { useEffect, useRef, useState } from 'preact/hooks'
import { Button } from '../ui/m3'
import { scanned } from './eat'

/** Port of Android feature/scan/ScanScreen.kt: camera preview that reports the first product barcode it reads. */
export function Scan() {
  const video = useRef<HTMLVideoElement>(null)
  const [denied, setDenied] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let stream: MediaStream | null = null, timer = 0, stopped = false
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      } catch { setDenied(true); return }
      if (stopped) { stream.getTracks().forEach((t) => t.stop()); return }
      setDenied(false)
      const v = video.current!
      v.srcObject = stream
      await v.play().catch(() => {})
      // iOS Safari has no BarcodeDetector, so the zxing-wasm ponyfill reads frames (wasm served locally, works offline).
      const [{ BarcodeDetector, prepareZXingModule }, { default: wasmUrl }] = await Promise.all([
        import('barcode-detector/ponyfill'), import('zxing-wasm/reader/zxing_reader.wasm?url'),
      ])
      prepareZXingModule({ overrides: { locateFile: (p: string, prefix: string) => (p.endsWith('.wasm') ? wasmUrl : prefix + p) } })
      const detector = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] })
      const tick = async () => {
        if (stopped) return
        if (v.readyState >= 2) {
          const code = (await detector.detect(v).catch(() => []))[0]?.rawValue
          if (code && !stopped) { scanned.value = code; history.back(); return }
        }
        timer = window.setTimeout(tick, 150)
      }
      void tick()
    })()
    return () => { stopped = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()) }
  }, [attempt])

  if (denied) return <div class="col pad16" style={{ minHeight: '60dvh', justifyContent: 'center', alignItems: 'center', gap: 12, textAlign: 'center' }}>
    <p class="body-l">ProFit needs the camera to read barcodes. Photos are not saved.</p>
    <Button onClick={() => setAttempt(attempt + 1)}>Allow camera</Button>
  </div>
  return <div class="scan">
    <video ref={video} playsInline muted />
    <div class="scan-frame" />
    <p class="scan-hint body-l">Point the camera at the barcode</p>
  </div>
}
