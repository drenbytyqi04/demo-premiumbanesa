import { createElement, useEffect, useRef, useState } from 'react'
import { useReducedMotion } from 'motion/react'
import { asset } from '../../lib/format'
import { IllustrativeTag } from '../ui'
import { Reveal, RevealHeading } from '../motion'

/**
 * Interactive 3D massing model of the two wings (built with Sculta, see models/ndertesa.sculta).
 * The viewer library is only downloaded once the section scrolls near the viewport.
 */
export default function Model3D() {
  const ref = useRef<HTMLDivElement>(null)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const reduce = useReducedMotion()

  useEffect(() => {
    const el = ref.current
    if (!el) return
    let cancelled = false
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return
        io.disconnect()
        import('@google/model-viewer')
          .then(() => !cancelled && setReady(true))
          .catch(() => !cancelled && setFailed(true))
      },
      { rootMargin: '400px' },
    )
    io.observe(el)
    return () => {
      cancelled = true
      io.disconnect()
    }
  }, [])

  return (
    <section className="bg-stone-100 py-24 sm:py-36" aria-labelledby="model-title">
      <div className="mx-auto grid max-w-[1400px] gap-10 px-5 sm:px-8 lg:grid-cols-12 lg:gap-12">
        <Reveal className="lg:col-span-4 lg:self-center">
          <IllustrativeTag>Model ilustrues</IllustrativeTag>
          <RevealHeading id="model-title" className="mt-5 font-display text-[2.6rem] leading-[1.02] text-navy-950 sm:text-6xl">
            {'Rrotullojeni ndërtesën'}
          </RevealHeading>
          <p className="mt-6 max-w-md text-[17px] leading-relaxed text-navy-600">
            Dy lamelat, kati përdhes me lokale dhe kati i fundit që i lidh si urë. Tërhiqeni për ta rrotulluar, afrojeni me dy gishta ose me rrotën e miut.
          </p>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-navy-500">
            Vëllim i thjeshtuar për orientim, jo vizatim teknik. Përmasat dhe detajet përfundimtare janë në projektin e arkitektit.
          </p>
        </Reveal>

        <div ref={ref} className="relative aspect-[4/3] w-full overflow-hidden bg-gradient-to-b from-white to-stone-200 ring-1 ring-navy-200 lg:col-span-8 lg:aspect-[16/11]">
          {ready &&
            createElement('model-viewer', {
              src: asset('models/ndertesa.glb'),
              alt: 'Model 3D ilustrues i Rezidencës Aurora: dy lamela me dhjetë kate',
              'camera-controls': true,
              'auto-rotate': reduce ? undefined : true,
              'auto-rotate-delay': 1500,
              'rotation-per-second': '12deg',
              'camera-orbit': '-35deg 66deg 62%',
              'camera-target': '2m 14m -2m',
              'min-camera-orbit': 'auto 20deg 35%',
              'max-camera-orbit': 'auto 88deg auto',
              'shadow-intensity': 1,
              'shadow-softness': 0.8,
              exposure: 1.05,
              'interaction-prompt': 'none',
              'touch-action': 'pan-y',
              style: { width: '100%', height: '100%', background: 'transparent' },
            })}
          {!ready && (
            <div className="absolute inset-0 grid place-items-center text-sm text-navy-500" aria-live="polite">
              {failed ? 'Modeli 3D nuk u ngarkua. Rifreskoni faqen.' : 'Duke ngarkuar modelin 3D…'}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
