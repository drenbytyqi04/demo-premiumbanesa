// Builds the site data for the real project from the studio renders in public/images/projekti/.
//
//   node scripts/generate-project-data.mjs
//
// - crops the hero (whole building) and one facade image per wing out of the renders
// - writes src/data/complex.json, buildings.json, apartments.json with polygons that match them
//
// Apartments (numbers, bedrooms, net area, terrace) come from the architect's floor plans,
// read into scripts/data/planimetrite.json: 146 apartments (A: 7 per floor, B: 8 per floor on
// 1-9 and 4 on floor 10). Prices and statuses are still DEMO values until the sales table
// arrives. Polygons are approximations measured on the renders – refine them in #/admin/poligonet.
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '..')
const sharp = createRequire(join(ROOT, 'package.json'))('sharp')
const IMG = join(ROOT, 'public', 'images', 'projekti')
const DATA = join(ROOT, 'src', 'data')

const FLOORS = 10
const PLAN_UNITS = JSON.parse(readFileSync(join(ROOT, 'scripts', 'data', 'planimetrite.json'), 'utf8')).units
// apartments on the street facade (pamja-ballore), west -> east; the rest face the courtyard or the sides.
// Lamela A: four per floor. Lamela B: its street end is one large apartment (x01) per floor.
const FRONT = { A: (f) => [`${f}01/B`, `${f}02/A`, `${f}02/B`, `${f}03/A`], B: (f) => [`${f}01`] }

// ------------------------------------------------------------------ crops (source: 2000px renders)
// hero: cut from the ORIGINAL aerial render (not the re-compressed copy), never upscaled,
// saved as high-quality WebP so the photo stays sharp
const HERO = { file: 'pamja-ajrore-3-origjinal.webp', left: 0, top: 0, width: 2000, height: 911 }
const HERO_W = HERO.width
const HERO_K = 1
// Both wings share one wide street-facade image (the whole front of the building);
// each wing's page shows only its own apartments on it.
const FRONT_IMG = { file: 'pamja-ballore.jpg', left: 100, top: 40, width: 1800, height: 1250 }
const FACADE = { A: FRONT_IMG, B: FRONT_IMG }
// Lamela B's lines below were measured on an earlier close-up crop; this is where that crop sat in the render
const B_ORIGIN = { left: 1030, top: 150 }

async function crop(c, out, width = c.width) {
  await sharp(join(IMG, c.file))
    .extract({ left: c.left, top: c.top, width: c.width, height: c.height })
    .resize({ width, kernel: 'lanczos3' })
    .jpeg({ quality: 85, mozjpeg: true })
    .toFile(join(IMG, out))
}

// ------------------------------------------------------------------ geometry (in source-render pixels)
// Hero (pamja-ajrore-3, 2000×911): roof + facades of each wing, down to the top of the shop floor.
// The divider between the two green roofs is the border between the wings.
const HERO_POLY = {
  A: [[490, 172], [900, 252], [790, 350], [852, 442], [852, 795], [400, 700], [380, 265]],
  B: [[900, 252], [1000, 262], [1085, 170], [1345, 200], [1435, 265], [1418, 555], [1120, 842], [852, 795], [852, 442], [790, 350]],
}

// Facade (pamja-ballore): floor boundaries at a reference x, plus the slope of the slabs.
// bounds[0] = bottom of floor 1 … bounds[10] = top of floor 10. A floor = its windows + the balcony band below them.
const WING = {
  A: { x0: 215, x1: 1000, xRef: 600, slope: -0.019, bounds: [1180, 1107, 1022, 937, 855, 772, 687, 602, 517, 432, 355] },
  // Lamela B: window rows fan out in perspective, so every line is given at two x positions
  // (in the B_ORIGIN close-up's pixels). Floor 10 is hidden behind the top-floor overhang in this render.
  B: { x0: 65, x1: 615, xL: 170, xR: 500, lines: [[995, 1000], [940, 935], [855, 830], [765, 735], [675, 635], [590, 540], [505, 440], [415, 345], [330, 245], [245, 150]] },
}

// Plan image per apartment type, cut from the studio's catalogue (public/images/planet/).
// Lamela 1 (A): positions x01/A..x04 are types A..G. Lamela 2 (B): types follow the catalogue per floor.
const L1_TYPES = { '01/A': 'A', '01/B': 'B', '02/A': 'C', '02/B': 'D', '03/A': 'E', '03/B': 'F', '04': 'G' }
function planImage(wing, floor, number) {
  const pos = number.slice(String(floor).length) // '101/A' on floor 1 -> '01/A'
  if (wing === 'A') {
    const t = L1_TYPES[pos]
    if (floor === 1) return `L1-k1-${t}`
    if (floor === 10 && t === 'A') return 'L1-k10-A'
    return `L1-k2-${t}`
  }
  if (floor === 10) return `L2-k10-${{ '01': 'A', '02': 'B', '03': 'C', '04': 'D' }[pos]}`
  const t = floor === 1
    ? { '01': 'A', '02/A': 'B', '02/B': 'C', '03': 'D', '04/A': 'E', '04/B': 'F', '05': 'G', '06': 'H' }[pos]
    : { '01': 'A', '02/A': 'B', '02/B': 'C', '03': 'D', '04/A': 'E', '04/B': 'F', '05': 'G', '05/A': 'G', '06': 'H', '05/B': 'H' }[pos]
  // types C, D and E are the same on floors 1-9, so the catalogue shows them once (floor-1 pages)
  return ['C', 'D', 'E'].includes(t) || floor === 1 ? `L2-k1-${t}` : `L2-k2-${t}`
}

const r = (n) => Math.round(n)
const shift = (pts, c) => pts.map(([x, y]) => [r(x - c.left), r(y - c.top)])

function facadePolygon(id, floor, slot, count) {
  const w = WING[id]
  if (w.lines) {
    if (floor >= w.lines.length) return null // not visible on this render
    const y = (b, x) => { const [l, rr] = w.lines[b]; return l + ((rr - l) * (x - w.xL)) / (w.xR - w.xL) }
    const xa = w.x0 + ((w.x1 - w.x0) * slot) / count + 4
    const xb = w.x0 + ((w.x1 - w.x0) * (slot + 1)) / count - 4
    const pts = [[xa, y(floor, xa) + 4], [xb, y(floor, xb) + 4], [xb, y(floor - 1, xb) - 4], [xa, y(floor - 1, xa) - 4]]
    return shift(pts.map(([x, yy]) => [x + B_ORIGIN.left, yy + B_ORIGIN.top]), FACADE[id])
  }
  const y = (b, x) => w.bounds[b] + w.slope * (x - w.xRef)
  const xa = w.x0 + ((w.x1 - w.x0) * slot) / count + 4
  const xb = w.x0 + ((w.x1 - w.x0) * (slot + 1)) / count - 4
  const top = floor, bottom = floor - 1
  return shift([[xa, y(top, xa) + 4], [xb, y(top, xb) + 4], [xb, y(bottom, xb) - 4], [xa, y(bottom, xa) - 4]], FACADE[id])
}

// ------------------------------------------------------------------ data
function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

let heroImage = 'hero.webp'

async function main() {
  mkdirSync(DATA, { recursive: true })
  // the whole original is used, so serve it as-is (no re-encoding); otherwise cut a high-quality WebP
  const meta = await sharp(join(IMG, HERO.file)).metadata()
  const full = HERO.left === 0 && HERO.top === 0 && HERO.width === meta.width && HERO.height === meta.height
  if (!full)
    await sharp(join(IMG, HERO.file))
      .extract({ left: HERO.left, top: HERO.top, width: HERO.width, height: HERO.height })
      .webp({ quality: 92, smartSubsample: true, effort: 6 })
      .toFile(join(IMG, 'hero.webp'))
  heroImage = full ? HERO.file : 'hero.webp'
  await crop(FRONT_IMG, 'fasada.jpg')

  const complex = {
    name: 'Rezidenca Aurora',
    tagline: 'Jetesë premium pranë detit',
    location: 'Bar, Mal i Zi',
    aerial: { image: `images/projekti/${heroImage}`, width: HERO_W, height: r(HERO.height * HERO_K) },
  }
  const buildings = [
    { id: 'A', name: 'Lamela A', description: 'Krahu me fasadë në tone të çelura, me ballkone të gjera nga rruga dhe nga oborri.' },
    { id: 'B', name: 'Lamela B', description: 'Krahu me breza të kuq, me pamje nga rruga dhe nga sheshi i brendshëm.' },
  ].map((b) => ({
    ...b,
    floors: FLOORS,
    polygon: shift(HERO_POLY[b.id], HERO).map(([x, y]) => [r(x * HERO_K), r(y * HERO_K)]),
    facades: [{ id: `${b.id}-front`, label: 'Fasada nga rruga', image: 'images/projekti/fasada.jpg', width: FACADE[b.id].width, height: FACADE[b.id].height }],
  }))

  const rand = mulberry32(20261009)
  const apartments = []
  for (const u of PLAN_UNITS) {
    const { wing, floor, number, bedrooms: rooms, area, terrace } = u
    // DEMO sales data
    const x = rand()
    const status = x < 0.5 ? 'available' : x < 0.85 ? 'sold' : 'reserved'
    const perM2 = 1200 + rand() * 450 + (floor - 1) * 21
    const front = FRONT[wing](floor)
    const slot = front.indexOf(number)
    const poly = slot >= 0 ? facadePolygon(wing, floor, slot, front.length) : null
    apartments.push({
      id: `${wing}-${number.replace('/', '')}`,
      buildingId: wing,
      floor,
      number,
      area,
      ...(terrace > 0 ? { terrace } : {}),
      rooms,
      price: Math.round((area * perM2) / 500) * 500,
      status,
      facadeId: poly ? `${wing}-front` : null,
      polygon: poly,
      panoramaSceneIds: rooms === 0 ? ['living', 'kitchen', 'bathroom'] : ['living', 'bedroom', 'kitchen', 'bathroom'],
      floorPlan: `images/planet/${planImage(wing, floor, number)}.webp`,
    })
  }

  writeFileSync(join(DATA, 'complex.json'), JSON.stringify(complex, null, 2) + '\n')
  writeFileSync(join(DATA, 'buildings.json'), JSON.stringify(buildings, null, 2) + '\n')
  writeFileSync(join(DATA, 'apartments.json'), JSON.stringify(apartments, null, 2) + '\n')
  const n = (s) => apartments.filter((a) => a.status === s).length
  console.log(`✔ ${buildings.length} lamela, ${apartments.length} banesa (lira ${n('available')}, shitur ${n('sold')}, rezervuar ${n('reserved')})`)
}

await main()
