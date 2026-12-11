import { describe, expect, it } from 'vitest'
import { rotateSlot, rotateRoutines, suggestBackups, suggestRotation, fillRotation } from './routine-backups.js'
import { EXDB, EXIDX } from './exercises.js'

const S0 = { routines: [], workouts: [] }

describe('rotate exercises', () => {
  it('moves a slot to its next backup and puts the old exercise at the end', () => {
    const slot = { id: '0025', sets: 4, reps: 8, weight: 60, subs: ['0289', '0047'] }
    const a = rotateSlot(slot, S0, 'r')
    expect(a.id).toBe('0289')
    expect(a.subs).toEqual(['0047', '0025'])
    expect([a.sets, a.reps]).toEqual([4, 8])
    const b = rotateSlot(a, S0, 'r'), c = rotateSlot(b, S0, 'r')
    expect([b.id, c.id]).toEqual(['0047', '0025'])
    expect(c.subs).toEqual(['0289', '0047'])
  })
  it('leaves a slot without backups alone', () => {
    const slot = { id: '0025', sets: 3 }
    expect(rotateSlot(slot, S0, 'r')).toBe(slot)
  })
  it('rotates only the finished routines that have vary on', () => {
    const s = { workouts: [], routines: [
      { id: 'a', vary: true, ex: [{ id: '0025', subs: ['0289'] }] },
      { id: 'b', ex: [{ id: '0025', subs: ['0289'] }] },
      { id: 'c', vary: true, ex: [{ id: '0025', subs: ['0289'] }] }] }
    rotateRoutines(s, { routineIds: ['a', 'b'] })
    expect(s.routines.map(r => r.ex[0].id)).toEqual(['0289', '0025', '0025'])
  })
})

describe('suggestBackups', () => {
  const ex = id => EXDB.find(e => e.id === id)
  it('same muscle and movement on other equipment, one per kind', () => {
    const ids = suggestBackups(ex('0405'), EXDB)
    const names = ids.map(id => ex(id).n)
    expect(names.length).toBe(2)
    names.forEach(n => expect(n).toMatch(/seated shoulder press/))
    expect(new Set(ids.map(id => ex(id).eq)).size).toBe(2)
    expect(ids).not.toContain('0405')
  })
  it('respects what is allowed, and gives nothing for an unknown movement', () => {
    expect(suggestBackups(ex('0025'), EXDB, 2, e => e.eq === 'smith machine').every(id => ex(id).eq === 'smith machine')).toBe(true)
    expect(suggestBackups({ id: 'x', n: 'mystery move', tg: 'lats', eq: 'cable' }, EXDB)).toEqual([])
  })
})

describe('suggestRotation (rotation by muscle)', () => {
  const ex = id => EXDB.find(e => e.id === id)
  const byName = n => EXDB.find(e => e.n === n)
  it('picks other movements of the same kind, not the same lift on other kit', () => {
    const names = suggestRotation(byName('barbell bench press'), EXDB).map(id => ex(id).n)
    expect(names.length).toBe(3)
    expect(names).toContain('barbell incline bench press')
    names.forEach(n => expect(n).not.toMatch(/^(dumbbell|cable) bench press$/))
  })
  it('keeps an isolation slot an isolation', () => {
    const names = suggestRotation(byName('dumbbell lateral raise'), EXDB).map(id => ex(id).n)
    names.forEach(n => expect(n).not.toMatch(/press/))
  })
  it('never picks what the routine already has, and respects what is allowed', () => {
    const bench = byName('barbell bench press'), incline = byName('barbell incline bench press')
    expect(suggestRotation(bench, EXDB, 3, () => true, [incline.id])).not.toContain(incline.id)
    expect(suggestRotation(bench, EXDB, 3, e => e.eq !== 'barbell').every(id => ex(id).eq !== 'barbell')).toBe(true)
  })
  it('falls back to the same movement on other equipment when the muscle has few others', () => {
    expect(suggestRotation(byName('lever leg extension'), EXDB).length).toBeGreaterThan(0)
  })
})

describe('fillRotation', () => {
  const fill = { index: EXIDX, list: EXDB }
  const bench = EXDB.find(e => e.n === 'barbell bench press').id
  it('fills a slot with none, and replaces the old equipment-only list', () => {
    const r = { ex: [{ id: bench }, { id: '0405', subs: suggestBackups(EXIDX['0405'], EXDB, 2) }] }
    expect(fillRotation(r, fill)).toBe(2)
    expect(r.ex[0].subs.length).toBe(3)
    expect(r.ex[1].subs.length).toBeGreaterThan(0)
  })
  it('keeps a list picked by hand', () => {
    const r = { ex: [{ id: bench, subs: ['0251'] }] }
    expect(fillRotation(r, fill)).toBe(0)
    expect(r.ex[0].subs).toEqual(['0251'])
  })
  it('a finished workout fills an exercise added later, then rotates it', () => {
    const s = { workouts: [], routines: [{ id: 'a', vary: true, ex: [{ id: bench, sets: 3, reps: 8 }] }] }
    rotateRoutines(s, { routineIds: ['a'] }, fill)
    expect(s.routines[0].ex[0].id).not.toBe(bench)
    expect(s.routines[0].ex[0].subs).toContain(bench)
  })
})
