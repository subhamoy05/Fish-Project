import sharp from 'sharp'

// Trace the two ink colors from the supplied logo, preserving its silhouette.
export async function traceBrandMark() {
  const { data, info } = await sharp('docs/branding/logo-source.png').removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const { width, height, channels } = info
  const labels = new Uint8Array(width * height)
  let left = width, top = height, right = 0, bottom = 0
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * channels
    const [r, g, b] = data.subarray(i, i + 3)
    if (b - r < 65 || b < 90) continue
    labels[y * width + x] = g > 95 ? 2 : 1
    left = Math.min(left, x); top = Math.min(top, y)
    right = Math.max(right, x); bottom = Math.max(bottom, y)
  }
  if (left > right) throw new Error('No logo colors found')
  const stride = width + 1
  function simplify(points, tolerance) {
    if (points.length < 3) return points
    const a = points[0], b = points.at(-1)
    let max = 0, index = 0
    for (let i = 1; i < points.length - 1; i++) {
      const p = points[i], dx = b[0] - a[0], dy = b[1] - a[1]
      const t = Math.max(0, Math.min(1, ((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy || 1)))
      const d = Math.hypot(p[0]-a[0]-t*dx, p[1]-a[1]-t*dy)
      if (d > max) { max = d; index = i }
    }
    if (max <= tolerance) return [a,b]
    return [...simplify(points.slice(0,index+1),tolerance).slice(0,-1), ...simplify(points.slice(index),tolerance)]
  }
  const paths = []
  for (const color of [1, 2]) {
    const edges = new Map()
    const at = (x,y) => x >= 0 && y >= 0 && x < width && y < height && labels[y*width+x] === color
    const edge = (x,y,xx,yy) => {
      const key = y*stride+x
      if (!edges.has(key)) edges.set(key, [])
      edges.get(key).push(yy*stride+xx)
    }
    for (let y=top;y<=bottom;y++) for (let x=left;x<=right;x++) if (at(x,y)) {
      if (!at(x,y-1)) edge(x,y,x+1,y)
      if (!at(x+1,y)) edge(x+1,y,x+1,y+1)
      if (!at(x,y+1)) edge(x+1,y+1,x,y+1)
      if (!at(x-1,y)) edge(x,y+1,x,y)
    }
    const contours = []
    while (edges.size) {
      const start = edges.keys().next().value
      let key = start
      const points = []
      do {
        points.push([key % stride - left, Math.floor(key / stride) - top])
        const next = edges.get(key)
        if (!next) break
        const target = next.pop()
        if (!next.length) edges.delete(key)
        key = target
      } while (key !== start)
      if (points.length < 30) continue
      points.push(points[0])
      const simple = simplify(points, 1.15)
      contours.push('M' + simple.map(p => p.join(' ')).join('L') + 'Z')
    }
    paths.push(contours.join(''))
  }
  const scale = 64 / (right-left+1)
  return { height: (bottom-top+1)*scale, paths, scale }
}
