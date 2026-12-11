import { useEffect, useMemo, useRef } from 'react'

export interface RippleTriggerPayload {
  x: number
  y: number
  maxRadius: number
  durationMs: number
}

function buildRadialNormalMap(): string {
  if (typeof document === 'undefined') return ''
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''

  const img = ctx.createImageData(size, size)
  const half = size / 2

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const dx = (px - half) / half
      const dy = (py - half) / half
      const dist = Math.hypot(dx, dy)
      const idx = (py * size + px) * 4

      if (dist > 0.48 && dist < 0.98) {
        const local = (dist - 0.48) / 0.5
        const envelope = Math.pow(Math.sin(local * Math.PI), 0.7)
        // Two full cycles -> bold concentric peak -> trough -> peak -> trough wave
        const wave = Math.sin(local * Math.PI * 4.0) * envelope
        const nx = dist > 0.001 ? dx / dist : 0
        const ny = dist > 0.001 ? dy / dist : 0

        img.data[idx] = Math.round(128 + nx * wave * 126)
        img.data[idx + 1] = Math.round(128 + ny * wave * 126)
        img.data[idx + 2] = 128
        img.data[idx + 3] = 255
      } else {
        // Transparent outside the band so feFlood neutral (128, 128) leaves perimeter unwarped
        img.data[idx] = 128
        img.data[idx + 1] = 128
        img.data[idx + 2] = 128
        img.data[idx + 3] = 0
      }
    }
  }

  ctx.putImageData(img, 0, 0)
  return canvas.toDataURL('image/png')
}

export function ThemeRippleOverlay({
  registerTrigger,
}: {
  registerTrigger: (fn: (payload: RippleTriggerPayload) => void) => void
}) {
  const normalMapUrl = useMemo(() => buildRadialNormalMap(), [])
  const filterRef = useRef<SVGFilterElement>(null)
  const feImageRef = useRef<SVGFEImageElement>(null)
  const dispRef = useRef<SVGFEDisplacementMapElement>(null)
  const rafRef = useRef<number>(0)

  useEffect(() => {
    if (!normalMapUrl) return
    const img = new Image()
    img.src = normalMapUrl
  }, [normalMapUrl])

  useEffect(() => {
    registerTrigger(({ x, y, maxRadius, durationMs }) => {
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current)

      const rootEl = document.getElementById('root')
      const rootRect = rootEl?.getBoundingClientRect()
      const offsetX = rootRect ? -rootRect.left : window.scrollX
      const offsetY = rootRect ? -rootRect.top : window.scrollY
      const originX = x + offsetX
      const originY = y + offsetY

      if (filterRef.current) {
        filterRef.current.setAttribute('x', `${offsetX}`)
        filterRef.current.setAttribute('y', `${offsetY}`)
        filterRef.current.setAttribute('width', `${Math.max(1, window.innerWidth)}`)
        filterRef.current.setAttribute('height', `${Math.max(1, window.innerHeight)}`)
      }

      const start = performance.now()

      const tick = (now: number) => {
        const rawT = Math.min(1, (now - start) / durationMs)
        const eased = 1 - Math.pow(1 - rawT, 3)
        const currentFront = Math.max(4, maxRadius * eased)
        const boxRadius = currentFront * 1.04
        const size = boxRadius * 2

        if (feImageRef.current) {
          feImageRef.current.setAttribute('x', `${originX - boxRadius}`)
          feImageRef.current.setAttribute('y', `${originY - boxRadius}`)
          feImageRef.current.setAttribute('width', `${size}`)
          feImageRef.current.setAttribute('height', `${size}`)
        }

        const bell = Math.sin(rawT * Math.PI)
        if (dispRef.current) {
          const amplitude = bell * 64 * (1 - rawT * 0.15)
          dispRef.current.setAttribute('scale', amplitude.toFixed(2))
        }

        if (rawT < 1) {
          rafRef.current = window.requestAnimationFrame(tick)
        } else {
          if (dispRef.current) dispRef.current.setAttribute('scale', '0')
          rafRef.current = 0
        }
      }

      rafRef.current = window.requestAnimationFrame(tick)
    })

    return () => {
      if (rafRef.current) window.cancelAnimationFrame(rafRef.current)
    }
  }, [registerTrigger])

  return (
    <svg
      width="0"
      height="0"
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 overflow-visible"
    >
      <defs>
        <filter
          ref={filterRef}
          id="moonglade-water-ripple"
          filterUnits="userSpaceOnUse"
          x="0"
          y="0"
          width="1920"
          height="1080"
          colorInterpolationFilters="sRGB"
        >
          <feFlood floodColor="rgb(128,128,128)" floodOpacity="1" result="neutral" />
          <feImage
            ref={feImageRef}
            href={normalMapUrl}
            preserveAspectRatio="none"
            x="0"
            y="0"
            width="1"
            height="1"
            result="waveMap"
          />
          <feComposite in="waveMap" in2="neutral" operator="over" result="fullMap" />
          <feDisplacementMap
            ref={dispRef}
            in="SourceGraphic"
            in2="fullMap"
            scale="0"
            xChannelSelector="R"
            yChannelSelector="G"
            result="displaced"
          />
          <feComposite in="displaced" in2="SourceGraphic" operator="over" />
        </filter>
      </defs>
    </svg>
  )
}
