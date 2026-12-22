import { describe, expect, it } from 'vitest'
import type { Apartment, Building } from '../types'
import apartmentsJson from './apartments.json'
import buildingsJson from './buildings.json'
import raw from './site.json'
import { parseSite, siteSchema } from './site'

const apartments = apartmentsJson as Apartment[]
const buildings = buildingsJson as Building[]

describe('inventory from the architect\'s unit list', () => {
  it('has exactly 146 apartments with unique ids', () => {
    expect(apartments).toHaveLength(146)
    expect(new Set(apartments.map((a) => a.id)).size).toBe(146)
  })

  it('Lamela A: 7 per floor on 1-10; Lamela B: 8 per floor on 1-9 and 4 on floor 10', () => {
    const a = apartments.filter((x) => x.buildingId === 'A')
    const b = apartments.filter((x) => x.buildingId === 'B')
    expect(a).toHaveLength(70)
    expect(b).toHaveLength(76)
    for (let floor = 1; floor <= 10; floor++) {
      expect(a.filter((x) => x.floor === floor)).toHaveLength(7)
      expect(b.filter((x) => x.floor === floor)).toHaveLength(floor === 10 ? 4 : 8)
    }
  })

  it('keeps the official numbers and net areas', () => {
    expect(apartments.find((x) => x.buildingId === 'A' && x.number === '101/A')).toMatchObject({ id: 'A-101A', floor: 1, area: 59.16, rooms: 1 })
    expect(apartments.find((x) => x.buildingId === 'B' && x.number === '1001')).toMatchObject({ floor: 10, area: 218.43 })
  })

  it('apartment numbers are unique per wing and floor', () => {
    const keys = apartments.map((a) => `${a.buildingId}/${a.floor}/${a.number}`)
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('uses valid statuses, room types 0 (studio) to 4 and positive areas/prices', () => {
    for (const a of apartments) {
      expect(['available', 'reserved', 'sold']).toContain(a.status)
      expect(a.rooms).toBeGreaterThanOrEqual(0)
      expect(a.rooms).toBeLessThanOrEqual(4)
      expect(a.area).toBeGreaterThan(0)
      expect(a.price).toBeGreaterThanOrEqual(0)
    }
  })

  it('references existing wings and facades', () => {
    const facades = new Set(buildings.flatMap((b) => b.facades.map((f) => f.id)))
    for (const a of apartments) {
      expect(buildings.some((b) => b.id === a.buildingId)).toBe(true)
      if (a.facadeId) expect(facades.has(a.facadeId)).toBe(true)
    }
  })
})

describe('site.json', () => {
  it('is valid', () => {
    expect(() => parseSite(raw)).not.toThrow()
  })

  it('payment plan totals 100%', () => {
    const site = parseSite(raw)
    expect(site.payment.steps.reduce((t, s) => t + s.percent, 0)).toBe(100)
    const broken = structuredClone(raw) as { payment: { steps: { percent: number }[] } }
    broken.payment.steps[0].percent = 15
    expect(siteSchema.safeParse(broken).success).toBe(false)
  })

  it('does not present unconfirmed facts', () => {
    const site = parseSite(raw)
    // parking is confirmed by the project's technical description (104 places);
    // the rest stay null until the investor confirms them (UI shows "Të dhënat së shpejti")
    expect(site.facts).toEqual({ delivery: null, parking: 104, courtyardArea: null })
    expect(site.contact.phone).toBeNull()
    expect(site.location.address).toBeNull()
  })
})
