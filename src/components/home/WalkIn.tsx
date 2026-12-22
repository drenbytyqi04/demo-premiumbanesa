import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useData } from '../../data/DataContext'
import { asset } from '../../lib/format'

/**
 * Scroll-driven ride through the project, after the "Alpine Tower Ride" reference of the
 * walk-in skill (.claude/skills/walk-in). The scroll position inside this section becomes one
 * time value t (0..10) that drives every layer: the stills zoom, pan and cross-fade, and the
 * labels, floor counter and closing buttons read the same t, so scrolling up plays it backwards.
 *
 * The stops are the studio's still renders. The reference also flies between stops with film
 * clips; there is no walk-through film yet, so the stills carry the whole ride.
 */

const T_END = 10

// [t, opacity, scale, panX, panY]; pans are fractions of the viewport (clamped so no edge shows)
type Key = [number, number, number, number, number]
type Scene = { src: string; ar: number; alt: string; keys: Key[] }

const SCENES: Scene[] = [
  { src: 'montazh-ajror', ar: 1.3393, alt: 'Ndërtesa në lagje, pamje nga ajri', keys: [[0, 1, 1, 0, 0], [1.2, 1, 1.06, 0, 0], [1.8, 1, 1.55, 0.02, 0.06], [2.05, 0, 1.75, 0.03, 0.08]] },
  { src: 'fasada-rruga', ar: 1.4907, alt: 'Fasada nga rruga', keys: [[1.7, 0, 1.22, 0, 0.04], [2.05, 1, 1.1, 0, 0.02], [2.9, 1, 1.0, 0, 0], [3.3, 1, 1.28, 0, -0.06], [3.5, 0, 1.4, 0, -0.08]] },
  { src: 'oborri-lamelat', ar: 1.2468, alt: 'Oborri i brendshëm dhe dy lamelat', keys: [[3.2, 0, 1.22, 0, -0.04], [3.5, 1, 1.1, 0, 0], [4.4, 1, 1.0, 0, 0], [4.8, 0, 1.18, 0, 0.1]] },
  { src: 'mes-lamelave', ar: 0.8021, alt: 'Porta mes dy lamelave, nga poshtë lart', keys: [[4.5, 0, 1.06, 0, -1], [4.85, 1, 1.0, 0, -1], [6.6, 1, 1.0, 0, 1], [7.0, 0, 1.1, 0, 1]] },
  { src: 'kendi-larte', ar: 1, alt: 'Kati i fundit mbi të dy lamelat', keys: [[6.7, 0, 1.16, 0, 0.3], [7.0, 1, 1.06, 0, 0.3], [8.0, 1, 1.0, 0, 0.1], [8.5, 0, 1.1, 0, 0]] },
  { src: 'kendi-perendim', ar: 1.4907, alt: 'Ndërtesa nga këndi', keys: [[8.2, 0, 1.16, 0, 0], [8.5, 1, 1.06, 0, 0], [10, 1, 1.0, 0, 0]] },
]

// labels pinned to a point of a still (u, v in 0..1), shown inside [tin, tout]
const TAGS = [
  { k: 1, u: 0.3, v: 0.86, tin: 2.2, tout: 3.05, text: 'Lokalet në katin përdhes' },
  { k: 1, u: 0.74, v: 0.16, tin: 2.35, tout: 3.05, text: 'Kati i fundit lidh lamelat' },
  { k: 2, u: 0.42, v: 0.9, tin: 3.65, tout: 4.45, text: 'Oborr me gjelbërim' },
  { k: 2, u: 0.8, v: 0.36, tin: 3.8, tout: 4.45, text: 'Fasadë ventiluese' },
  { k: 4, u: 0.5, v: 0.34, tin: 7.25, tout: 8.05, text: 'Banesa deri 218 m²' },
]

// one caption per stop (rail label) and its chapter number for the dashes
const STOPS = [
  { until: 1.7, label: 'Bar · Mal i Zi' },
  { until: 3.4, label: 'Nga rruga' },
  { until: 4.6, label: 'Oborri' },
  { until: 6.8, label: 'Mes lamelave' },
  { until: 8.4, label: 'Kati i fundit' },
  { until: 99, label: 'Banesat' },
]

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const ease = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2)

function sample(keys: Key[], t: number): [number, number, number, number] {
  const first = keys[0], last = keys[keys.length - 1]
  if (t <= first[0]) return [first[0] === 0 ? first[1] : 0, first[2], first[3], first[4]]
  if (t >= last[0]) return [last[0] === T_END ? last[1] : 0, last[2], last[3], last[4]]
  let i = 0
  while (keys[i + 1][0] < t) i++
  const a = keys[i], b = keys[i + 1], e = ease((t - a[0]) / (b[0] - a[0]))
  return [a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e, a[3] + (b[3] - a[3]) * e, a[4] + (b[4] - a[4]) * e]
}

/** Floor shown by the counter: ground until the climb starts, then 1..10 while the camera rises between the wings. */
function floorAt(t: number): number | null {
  if (t < 2.05 || t >= 8.4) return null
  if (t < 4.9) return 0
  return Math.min(10, 1 + Math.floor(clamp((t - 4.9) / 1.6) * 9.999))
}

export default function WalkIn() {
  const section = useRef<HTMLElement>(null)
  const layers = useRef<(HTMLDivElement | null)[]>([])
  const tags = useRef<(HTMLDivElement | null)[]>([])
  const hero = useRef<HTMLDivElement>(null)
  const { buildings, apartments } = useData()
  const floors = Math.max(...buildings.map((b) => b.floors))
  const [ui, setUi] = useState({ stop: 0, floor: null as number | null, finale: false })

  useEffect(() => {
    const el = section.current
    if (!el) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let cur = 0, raf = 0, running = false
    let last = { stop: -1, floor: -2 as number | null, finale: false }

    const target = () => {
      const r = el.getBoundingClientRect()
      const total = el.offsetHeight - window.innerHeight
      return clamp(-r.top / (total * 0.96)) * T_END
    }

    const render = (t: number) => {
      const W = window.innerWidth, H = window.innerHeight
      const placed: { iw: number; ih: number; sc: number; px: number; py: number; op: number }[] = []
      SCENES.forEach((s, k) => {
        const node = layers.current[k]
        if (!node) return
        const [op, sc, px0, py0] = sample(s.keys, t)
        const iw = W / H > s.ar ? W : H * s.ar
        const ih = W / H > s.ar ? W / s.ar : H
        const mx = Math.max(0, (iw * sc - W) / 2 / W), my = Math.max(0, (ih * sc - H) / 2 / H)
        const px = clamp(px0, -mx, mx), py = clamp(py0, -my, my)
        placed[k] = { iw, ih, sc, px, py, op }
        node.style.opacity = String(op)
        node.style.visibility = op <= 0.001 ? 'hidden' : 'visible'
        node.style.transform = `translate(${px * W}px, ${py * H}px) scale(${sc})`
        const img = node.firstElementChild as HTMLElement | null
        if (img) { img.style.width = `${Math.ceil(iw)}px`; img.style.height = `${Math.ceil(ih)}px` }
      })

      TAGS.forEach((g, i) => {
        const node = tags.current[i], p = placed[g.k]
        if (!node || !p) return
        const x0 = (W - p.iw) / 2 + g.u * p.iw, y0 = (H - p.ih) / 2 + g.v * p.ih
        const half = node.offsetWidth / 2
        const x = clamp(W / 2 + (x0 - W / 2) * p.sc + p.px * W, half + 8, W - half - 8)
        const y = H / 2 + (y0 - H / 2) * p.sc + p.py * H
        node.style.left = `${x}px`
        node.style.top = `${y}px`
        node.classList.toggle('is-on', t >= g.tin && t < g.tout && p.op > 0.4)
      })

      const hk = clamp((t - 1.0) / 0.45)
      if (hero.current) {
        hero.current.style.opacity = String(1 - hk)
        hero.current.style.transform = `translateY(${-30 * hk}px)`
        hero.current.style.filter = hk > 0 ? `blur(${8 * hk}px)` : ''
      }

      const stop = STOPS.findIndex((s) => t < s.until)
      const floor = floorAt(t)
      const finale = t >= 9.1
      if (stop !== last.stop || floor !== last.floor || finale !== last.finale) {
        last = { stop, floor, finale }
        setUi(last)
      }
    }

    const tick = () => {
      const tg = target()
      cur = reduce || Math.abs(tg - cur) < 0.0005 ? tg : cur + (tg - cur) * 0.085
      render(cur)
      raf = running ? requestAnimationFrame(tick) : 0
    }
    const io = new IntersectionObserver(([e]) => {
      running = e.isIntersecting
      if (running && !raf) raf = requestAnimationFrame(tick)
    })
    io.observe(el)
    const onResize = () => render(cur)
    window.addEventListener('resize', onResize)
    cur = target()
    render(cur)
    return () => { io.disconnect(); cancelAnimationFrame(raf); window.removeEventListener('resize', onResize) }
  }, [])

  return (
    <section ref={section} className="walkin relative h-[640svh] bg-navy-950" aria-label="Shëtitje nëpër projekt">
      <div className="sticky top-0 h-svh overflow-hidden text-white">
        {SCENES.map((s, k) => (
          <div key={s.src} ref={(n) => { layers.current[k] = n }} className="absolute inset-0 origin-center will-change-[transform,opacity]" style={{ opacity: k === 0 ? 1 : 0 }}>
            <img
              src={asset(`images/renderat/${s.src}.webp`)}
              alt={k === 0 ? s.alt : ''}
              decoding="async"
              loading={k < 2 ? 'eager' : 'lazy'}
              className="absolute left-1/2 top-1/2 h-full w-full max-w-none -translate-x-1/2 -translate-y-1/2 object-cover"
            />
          </div>
        ))}
        <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(14,17,22,.55)_0%,rgba(14,17,22,0)_30%,rgba(14,17,22,0)_62%,rgba(14,17,22,.7)_100%)]" />

        {TAGS.map((g, i) => (
          <div key={g.text} ref={(n) => { tags.current[i] = n }} className="walkin-tag pointer-events-none absolute flex -translate-x-1/2 -translate-y-full flex-col items-center">
            <span className="whitespace-nowrap border border-white/35 bg-navy-950/55 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] backdrop-blur-md">{g.text}</span>
            <i className="block w-px bg-white/80" />
            <b className="block size-[7px] rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,.9)]" />
          </div>
        ))}

        <div ref={hero} className="absolute inset-x-5 top-24 sm:left-14 sm:top-32 sm:max-w-3xl">
          <p className="font-display text-2xl text-gold-300 sm:text-3xl">Bar · rreth 900 m nga deti</p>
          <h2 className="mt-2 font-display text-[3rem] leading-[0.98] sm:text-[5.5rem]">Ecni nëpër projekt para se të ndërtohet.</h2>
          <p className="mt-5 max-w-md text-base text-white/90 [text-shadow:0_1px_14px_rgba(0,0,0,.55)] sm:text-lg">Rrëshqitni poshtë: nga ajri, te rruga, në oborr, lart mes lamelave e deri te kati i fundit.</p>
        </div>

        {/* rail: current stop */}
        <div className="absolute bottom-9 right-5 text-right sm:bottom-auto sm:right-14 sm:top-32" aria-live="polite">
          <div className="text-[11px] font-semibold uppercase tracking-[0.24em] text-white/70">{String(ui.stop + 1).padStart(2, '0')} / {String(STOPS.length).padStart(2, '0')}</div>
          <div key={ui.stop} className="walkin-roll mt-1 text-sm font-semibold uppercase tracking-[0.2em]">{STOPS[ui.stop]?.label}</div>
        </div>

        {/* floor counter */}
        <div className={`absolute bottom-6 left-5 transition-opacity duration-500 sm:bottom-10 sm:left-14 ${ui.floor === null ? 'opacity-0' : 'opacity-100'}`} aria-hidden="true">
          <div className="text-[11px] font-medium uppercase tracking-[0.24em] text-white/70">{ui.floor && ui.floor >= 1 ? 'Kati i banimit' : 'Niveli i rrugës'}</div>
          <div className="mt-1 flex items-end gap-3 leading-none">
            <span className="text-2xl font-light tracking-[0.06em] sm:text-3xl">{ui.floor ? 'KATI' : 'PËRDHESË'}</span>
            {!!ui.floor && <span key={ui.floor} className="walkin-roll font-display text-4xl tabular-nums sm:text-5xl">{String(ui.floor).padStart(2, '0')}</span>}
          </div>
        </div>

        {/* progress dashes */}
        <div className={`absolute bottom-8 left-1/2 flex -translate-x-1/2 gap-2 transition-opacity duration-500 max-sm:hidden ${ui.finale ? 'opacity-0' : 'opacity-100'}`} aria-hidden="true">
          {STOPS.map((s, i) => <span key={s.label} className={`h-0.5 transition-all duration-400 ${i === ui.stop ? 'w-10 bg-white' : 'w-6 bg-white/35'}`} />)}
        </div>

        <p className="absolute bottom-2 right-5 text-[10px] uppercase tracking-[0.18em] text-white/60 sm:right-14">Renderat e projektit</p>

        {/* finale */}
        <div className={`walkin-fin absolute inset-x-5 top-24 sm:left-14 sm:top-32 sm:max-w-2xl ${ui.finale ? 'is-on' : ''}`}>
          <p className="font-display text-2xl text-gold-300 sm:text-3xl">{apartments.length} banesa · {buildings.length} lamela · {floors} kate</p>
          <h2 className="mt-2 font-display text-[3rem] leading-[0.98] sm:text-[5.5rem]">Zgjidhni banesën tuaj.</h2>
          <p className="mt-5 max-w-md text-base text-white/90 [text-shadow:0_1px_14px_rgba(0,0,0,.55)] sm:text-lg">Nga garsonjerat te banesat e katit të fundit: shikoni planin, sipërfaqen dhe statusin e secilës.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/?s=banesat" tabIndex={ui.finale ? 0 : -1} className="inline-flex h-12 items-center bg-gold-400 px-7 text-xs font-semibold uppercase tracking-[0.22em] text-navy-950 hover:bg-gold-300">Shikoni banesat</Link>
            <Link to="/?s=kontakt" tabIndex={ui.finale ? 0 : -1} className="inline-flex h-12 items-center border border-white/85 px-7 text-xs font-semibold uppercase tracking-[0.22em] hover:bg-white hover:text-navy-950">Kërkoni ofertë</Link>
          </div>
        </div>
      </div>
    </section>
  )
}
