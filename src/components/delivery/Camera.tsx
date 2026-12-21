'use client'
import { UploadProgress } from '@/components/loading'
import { useEffect, useRef, useState } from 'react'
import { openCamera, stopCamera } from './camera-stream'

export default function Camera({
  proof,
  reserve,
  upload,
}: {
  proof: boolean
  reserve: (op: string) => Promise<string>
  upload: (
    revision: string,
    file: Blob,
    kind: string,
    condition: string,
    note: string,
  ) => Promise<void>
}) {
  const video = useRef<HTMLVideoElement>(null),
    canvas = useRef<HTMLCanvasElement>(null)
  const [file, setFile] = useState<Blob>(),
    [revision, setRevision] = useState(''),
    [message, setMessage] = useState(''),
    [live, setLive] = useState(false),
    [busy, setBusy] = useState(false)
  const [kind, setKind] = useState(''),
    [condition, setCondition] = useState(''),
    [note, setNote] = useState('')
  const generation = useRef(0)
  useEffect(() => {
    const el = video.current
    function stop() {
      generation.current++
      stopCamera(el)
      setLive(false)
    }
    document.addEventListener('visibilitychange', stop)
    return () => {
      document.removeEventListener('visibilitychange', stop)
      stop()
    }
  }, [])
  async function begin(op: string) {
    setBusy(true)
    setMessage('Opening camera…')
    const ticket = ++generation.current
    try {
      const id = await reserve(op)
      setFile(undefined)
      setCondition('')
      setKind('')
      setNote('')
      setRevision(id)
      const stream = await openCamera()
      if (!video.current || ticket !== generation.current || document.hidden) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      video.current.srcObject = stream
      setFile(undefined)
      setLive(true)
      setMessage('')
    } catch {
      setMessage(
        'Allow camera access over HTTPS. Retry or contact dispatch using Report issue.',
      )
    } finally {
      setBusy(false)
    }
  }
  function capture() {
    const v = video.current!,
      c = canvas.current!
    if (!v.videoWidth) return
    const scale = Math.min(1, 1600 / Math.max(v.videoWidth, v.videoHeight))
    c.width = v.videoWidth * scale
    c.height = v.videoHeight * scale
    c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
    stopCamera(v)
    setLive(false)
    c.toBlob(
      (b) => (b ? setFile(b) : setMessage('Retake required')),
      'image/jpeg',
      0.9,
    )
  }
  async function save() {
    setBusy(true)
    setMessage('Uploading…')
    try {
      await upload(revision, file!, kind, condition, note)
      setFile(undefined)
      setMessage('Photo saved')
    } catch {
      setMessage('Upload failed. Retry or retake if expired.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <fieldset disabled={busy}>
      <b>ছবি তুলে তারপর অর্ডার দিন</b>
      <p>
        শুধু মাছ বা সিল করা প্যাকেটের ছবি তুলুন। গ্রাহকের মুখ, ঠিকানা বা ফোন নম্বর যেন
        দেখা না যায়।
      </p>
      <p>Show every pack. Keep seals closed. Appearance only.</p>
      <video muted playsInline autoPlay ref={video} hidden={!live} />
      <canvas ref={canvas} hidden={!file} />
      {live ? (
        <>
          <button onClick={capture}>Capture</button>
          <button
            onClick={() => {
              stopCamera(video.current)
              setLive(false)
            }}
          >
            Close camera
          </button>
        </>
      ) : (
        <>
          {!file && (
            <button onClick={() => begin(proof ? 'add' : 'retake')}>
              {proof
                ? 'Add photo'
                : message
                  ? 'Retry camera'
                  : 'Take fish photo'}
            </button>
          )}
          {(proof || file) && (
            <button onClick={() => begin('retake')}>Retake</button>
          )}
        </>
      )}
      {file && (
        <>
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">What is visible?</option>
            <option>Fish visible</option>
            <option>Sealed package only</option>
          </select>
          <select
            value={condition}
            onChange={(e) => setCondition(e.target.value)}
          >
            <option value="">Condition</option>
            {[
              'Looks OK',
              'Leaking / damaged',
              'Wrong or missing pack',
              'Other concern',
            ].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <input
            placeholder="Condition notes"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <button disabled={!kind || !condition} onClick={save}>
            {message.includes('failed') ? 'Retry' : 'Use photo'}
          </button>
        </>
      )}
      <output>{message === 'Uploading…' ? <UploadProgress /> : message || (proof ? 'Photo saved' : '')}</output>
    </fieldset>
  )
}
