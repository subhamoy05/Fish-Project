import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { PondRippleShader, pondDefaults, pondVertex, rippleCount } from './pond-shader'
import type { PondConfig } from './pond-shader'

const pondTexture = '/fish/koi-pond.webp'

function AmbientWaterDrops(interval: number) {
  let next = interval
  return (time: number, drop: (x: number, y: number, strength: number) => void) => {
    if (time < next) return
    drop(0.12 + Math.random() * 0.76, 0.15 + Math.random() * 0.7, 0.58)
    next = time + interval * (0.75 + Math.random() * 0.5)
  }
}

function ScrollLiquidFill(hero: HTMLElement, intensity: number) {
  const bounds = hero.getBoundingClientRect()
  const travel = Math.max(1, bounds.height * 0.85)
  const progress = Math.max(0, Math.min(1, -bounds.top / travel))
  return progress * progress * (3 - 2 * progress) * intensity
}

function createSurface(gl: WebGLRenderingContext, image: HTMLImageElement, config: PondConfig) {
  const vertex = gl.createShader(gl.VERTEX_SHADER)
  const fragment = gl.createShader(gl.FRAGMENT_SHADER)
  const program = gl.createProgram()
  const buffer = gl.createBuffer()
  const texture = gl.createTexture()
  const dispose = () => {
    gl.deleteShader(vertex)
    gl.deleteShader(fragment)
    gl.deleteProgram(program)
    gl.deleteBuffer(buffer)
    gl.deleteTexture(texture)
  }
  if (!vertex || !fragment || !program || !buffer || !texture) {
    dispose()
    return
  }
  gl.shaderSource(vertex, pondVertex)
  gl.compileShader(vertex)
  gl.shaderSource(fragment, PondRippleShader)
  gl.compileShader(fragment)
  gl.attachShader(program, vertex)
  gl.attachShader(program, fragment)
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    dispose()
    return
  }
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const position = gl.getAttribLocation(program, 'position')
  gl.enableVertexAttribArray(position)
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)
  gl.activeTexture(gl.TEXTURE0)
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
  const uniform = (name: string) => gl.getUniformLocation(program, name)
  const aspect = uniform('aspect')
  const cover = uniform('cover')
  const time = uniform('time')
  const fill = uniform('fill')
  const drops = uniform('drops[0]')
  gl.uniform1i(uniform('photo'), 0)
  for (const name of ['radius', 'speed', 'viscosity', 'damping', 'refraction', 'reflection'] as const) {
    gl.uniform1f(uniform(name), config[name])
  }
  return {
    dispose,
    resize(width: number, height: number) {
      const ratio = width / height
      const imageRatio = image.naturalWidth / image.naturalHeight
      gl.viewport(0, 0, width, height)
      gl.uniform1f(aspect, ratio)
      gl.uniform2f(cover, Math.min(1, ratio / imageRatio), Math.min(1, imageRatio / ratio))
    },
    draw(elapsed: number, liquid: number, ripples: Float32Array) {
      gl.uniform1f(time, elapsed)
      gl.uniform1f(fill, liquid)
      gl.uniform4fv(drops, ripples)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
  }
}

export function RealisticWaterSurface({ config = pondDefaults }: { config?: PondConfig }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = canvasRef.current
    const hero = canvas?.parentElement
    if (!canvas || !hero) return

    const reduced = matchMedia('(prefers-reduced-motion: reduce)')
    const mobile = matchMedia('(pointer: coarse)')
    const image = new Image()
    const ripples = new Float32Array(rippleCount * 4)
    const ambient = AmbientWaterDrops(config.ambientInterval)
    let gl: WebGLRenderingContext | null = null
    let surface: ReturnType<typeof createSurface>
    let visible = false
    let frame = 0
    let lastFrame = 0
    let time = 0
    let resize = true
    let scrollChanged = true
    let fill = 0
    let lastTrail = -Infinity
    let trailX = -Infinity
    let trailY = -Infinity

    function drop(x: number, y: number, strength: number) {
      // Keep strong impacts alive when a mouse trail fills the available slots.
      let slot = 0
      let weakest = Infinity
      for (let i = 0; i < ripples.length; i += 4) {
        const remaining = ripples[i + 3] * Math.exp((ripples[i + 2] - time) * config.damping)
        if (remaining < weakest) {
          weakest = remaining
          slot = i
        }
      }
      if (weakest < strength * config.strength) ripples.set([x, y, time, strength * config.strength], slot)
    }

    function pointer(event: PointerEvent) {
      if (!frame || !hero || !event.isPrimary) return
      const target = event.target
      if (!(target instanceof Element) || (!hero.contains(target) && !target.closest('.immersive-head:not([data-past-hero])'))) return
      const move = event.type === 'pointermove'
      if (move && (event.pointerType !== 'mouse' || time - lastTrail < 0.14 ||
          Math.hypot(event.clientX - trailX, event.clientY - trailY) < 21)) return
      if (!move && event.button !== 0) return
      const bounds = hero.getBoundingClientRect()
      if (event.clientY < bounds.top || event.clientY > bounds.bottom) return
      drop((event.clientX - bounds.left) / bounds.width, 1 - (event.clientY - bounds.top) / bounds.height, move ? 0.34 : 1.75)
      if (move) {
        lastTrail = time
        trailX = event.clientX
        trailY = event.clientY
      }
    }

    function draw(now: number) {
      if (!canvas || !hero || !surface) return
      time += lastFrame ? Math.min((now - lastFrame) / 1000, 0.05) : 0
      lastFrame = now
      if (resize) {
        const { clientWidth, clientHeight } = hero
        const quality = mobile.matches ? config.mobileQuality : 1
        const scale = quality * Math.min(devicePixelRatio, 1.25, 1680 / Math.max(1, clientWidth), 1080 / Math.max(1, clientHeight))
        canvas.width = Math.max(1, Math.round(clientWidth * scale))
        canvas.height = Math.max(1, Math.round(clientHeight * scale))
        surface.resize(canvas.width, canvas.height)
        resize = false
      }
      if (scrollChanged) {
        fill = ScrollLiquidFill(hero, config.fillIntensity)
        scrollChanged = false
      }
      ambient(time, drop)
      for (let i = 0; i < ripples.length; i += 4) {
        if (time - ripples[i + 2] > 5) ripples[i + 3] = 0
      }
      surface.draw(time, fill, ripples)
      if (!canvas.dataset.active) canvas.dataset.active = 'true'
      frame = requestAnimationFrame(draw)
    }

    function sync() {
      if (visible && !document.hidden && !reduced.matches && surface) {
        if (!frame) frame = requestAnimationFrame(draw)
      } else {
        cancelAnimationFrame(frame)
        frame = 0
        lastFrame = 0
      }
      if (reduced.matches) canvas?.removeAttribute('data-active')
    }

    function initialize() {
      if (!canvas || !visible || document.hidden || reduced.matches || !image.naturalWidth || surface) return
      gl ??= canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' })
      if (gl && !gl.isContextLost()) {
        surface = createSurface(gl, image, config)
        resize = true
      }
    }

    const wake = () => { initialize(); sync() }
    const onResize = () => { resize = true; scrollChanged = true }
    const onScroll = () => { scrollChanged = true }
    const lost = (event: Event) => {
      event.preventDefault()
      surface = undefined
      canvas.removeAttribute('data-active')
      sync()
    }
    const intersection = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; wake() })
    const observer = new ResizeObserver(onResize)
    intersection.observe(hero)
    observer.observe(hero)
    image.onload = wake
    image.src = pondTexture
    window.addEventListener('pointermove', pointer, { capture: true, passive: true })
    window.addEventListener('pointerdown', pointer, { capture: true, passive: true })
    window.addEventListener('scroll', onScroll, { passive: true })
    document.addEventListener('visibilitychange', wake)
    reduced.addEventListener('change', wake)
    mobile.addEventListener('change', onResize)
    canvas.addEventListener('webglcontextlost', lost)
    canvas.addEventListener('webglcontextrestored', wake)
    return () => {
      cancelAnimationFrame(frame)
      surface?.dispose()
      image.onload = null
      intersection.disconnect()
      observer.disconnect()
      window.removeEventListener('pointermove', pointer, true)
      window.removeEventListener('pointerdown', pointer, true)
      window.removeEventListener('scroll', onScroll)
      document.removeEventListener('visibilitychange', wake)
      reduced.removeEventListener('change', wake)
      mobile.removeEventListener('change', onResize)
      canvas.removeEventListener('webglcontextlost', lost)
      canvas.removeEventListener('webglcontextrestored', wake)
      canvas.removeAttribute('data-active')
    }
  }, [config])

  return <canvas ref={canvasRef} className="pond-canvas" aria-hidden="true"/>
}

export function WaterWaveTransition() {
  return <div className="pond-transition" aria-hidden="true"/>
}

export function InteractiveWaterBackground({ children, config }: { children: ReactNode; config?: PondConfig }) {
  return <div className="hero-shell pond-hero" style={{ backgroundImage: `url("${pondTexture}")` }}>
    <RealisticWaterSurface config={config}/>
    <WaterWaveTransition/>
    {children}
  </div>
}
