export function openCamera() {
  return navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1600 } },
    audio: false,
  })
}
export function stopCamera(el: HTMLVideoElement | null) {
  if (!el) return
  const stream = el.srcObject as MediaStream | null
  stream?.getTracks().forEach((t) => t.stop())
  el.srcObject = null
}
