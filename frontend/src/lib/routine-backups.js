// Planned substitutes for an exercise in a routine (Discord "Substitutions for a routine"): the
// machine is taken, the bar is busy, and the plan already says what to do instead. An optional
// list of exercise ids on the routine's entry, `subs`, picked in the routine editor; a running
// workout's swap sheet shows them first ("Your backups"), and the exercise's ⋯ menu offers each in
// one tap (#649). Nothing else reads it, and a routine entry without it is exactly what it was.

import { replaceSlotExercise } from './routines.js'
import V13_IDS from './catalogue-v13-ids.json' with { type: 'json' }

export const MAX_BACKUPS = 5

/**
 * The list as it may be stored: unique string ids, never the exercise itself, only ones `known`
 * says exist, at most MAX_BACKUPS. An empty result is no list at all (the field is left out).
 */
export function cleanBackups(list, selfId, known = () => true) {
  if (!Array.isArray(list)) return []
  const out = []
  for (const id of list) {
    if (typeof id !== 'string' || !id || id === selfId || out.includes(id) || !known(id)) continue
    out.push(id)
    if (out.length >= MAX_BACKUPS) break
  }
  return out
}

/** `{ subs }` to spread into a saved entry, or nothing when there are none. */
export const withBackups = (list, selfId, known) => {
  const subs = cleanBackups(list, selfId, known)
  return subs.length ? { subs } : {}
}

/**
 * The plan for `backupId` taking over a running slot in one tap (#649): the slot's own sets, reps,
 * rest, warm-ups and progression, carried the way the routine editor's Replace carries them
 * (replaceSlotExercise, so a bench at 80 kg does not open the dumbbells at 80). The exercise it
 * replaces goes to the front of the backups, so the machine coming free is one tap back too.
 * Only today's session sees this: the routine keeps its exercise and its list.
 */
export function backupSlotConfig(slot, backupId, S, rid, known) {
  const old = slot || {}
  const out = replaceSlotExercise(old, backupId, S, rid)
  delete out.subs
  return { ...out, ...withBackups([old.id, ...(old.subs || [])], backupId, known) }
}

/**
 * Rotate exercises (a routine's `vary` switch): each finished session moves every slot that has
 * backups on to the next one, so Push Day runs bench, then dumbbell press, then the machine, and
 * back. The slot keeps its sets, reps and rule (replaceSlotExercise, which also opens the new
 * exercise at its own last weight in this routine), and the exercise it leaves joins the end of
 * the list, so the cycle comes round in order. A slot without backups stays as it is.
 */
export function rotateSlot(slot, S, rid) {
  const subs = slot?.subs || []
  if (!subs.length) return slot
  return { ...replaceSlotExercise(slot, subs[0], S, rid), subs: [...subs.slice(1), slot.id] }
}

/** After workout `w` lands in draft state `s`: rotate the routines it came from that have `vary` on. */
export function rotateRoutines(s, w, fill) {
  for (const rid of w?.routineIds || []) {
    const r = (s.routines || []).find(x => x.id === rid)
    if (!r?.vary || !Array.isArray(r.ex)) continue
    // An exercise added after the switch went on gets its rotation now (fillRotation), so no slot
    // of a rotating routine stays the same for good just because it came later.
    if (fill) fillRotation(r, fill)
    r.ex = r.ex.map(slot => rotateSlot(slot, s, rid))
  }
}

// What the names say a lift is. Order matters: the first match wins, so "split squat" before "squat".
const PATTERNS = ['bench press', 'press', 'pulldown', 'pull-up', 'chin-up', 'row', 'split squat', 'squat', 'deadlift', 'lunge', 'hip thrust', 'glute bridge', 'leg curl', 'curl', 'extension', 'raise', 'fly', 'pushdown', 'dip', 'shrug', 'crunch']
const EQ_WORD = { barbell: 'barbell', dumbbell: 'dumbbell', cable: 'cable', 'leverage machine': 'lever', 'smith machine': 'smith', 'ez barbell': 'ez', 'sled machine': 'sled' }
const EQ_WORDS = new Set(Object.values(EQ_WORD))
// The common way first: free weights, then the machines most gyms have.
const EQ_ORDER = ['dumbbell', 'barbell', 'leverage machine', 'cable', 'smith machine', 'ez barbell', 'sled machine']
const ODD = /\b(one|single|v|version|with|on|assisted|band|alternate|alternating)\b/
const words = n => (n || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z-]+/g, ' ').trim().split(' ')
const patternOf = n => { const s = ` ${words(n).join(' ')} `; return PATTERNS.find(p => s.includes(` ${p} `)) }

/**
 * Up to `n` backups for `ex` picked from `list`: the same target muscle and the same movement on
 * other gym equipment, closest name first ("dumbbell seated shoulder press" gets the lever and
 * smith seated shoulder press), one per kind of equipment.
 * ponytail: name-based guess with no popularity data; the Coach or a hand-picked list does better.
 */
export function suggestBackups(ex, list, n = 2, allowed = () => true) {
  const p = ex && patternOf(ex.n)
  if (!p) return []
  const own = words(ex.n)
  const extra = x => words(x.n).filter(w => !own.includes(w) && !EQ_WORDS.has(w)).length
  const shared = x => words(x.n).filter(w => own.includes(w) && !EQ_WORDS.has(w)).length
  const out = []
  for (const x of list
    .filter(x => x.tg === ex.tg && x.id !== ex.id && x.eq !== ex.eq && EQ_WORD[x.eq] && !ODD.test(x.n) && patternOf(x.n) === p && allowed(x))
    .sort((a, b) => extra(a) - extra(b) || shared(b) - shared(a) || EQ_ORDER.indexOf(a.eq) - EQ_ORDER.indexOf(b.eq) || a.n.length - b.n.length)) {
    if (!out.some(y => y.eq === x.eq)) out.push(x)
    if (out.length >= n) break
  }
  return out.map(x => x.id)
}

// The exercises openGym shipped before v1.4.0: the familiar core of the catalogue, the ones a gym
// actually has. A rotation picks from these, so it never lands on an obscure variation.
const CLASSIC = new Set(V13_IDS)
const GYM_EQ = new Set(['barbell', 'dumbbell', 'cable', 'leverage machine', 'smith machine', 'ez barbell', 'sled machine', 'body weight'])
const EQ_RANK = ['barbell', 'dumbbell', 'cable', 'leverage machine', 'body weight', 'ez barbell', 'smith machine', 'sled machine']

// Movements that can stand in for each other in one slot of a routine: a press for a press, an
// isolation for an isolation, so a slot keeps its job in the session while the lift changes.
// A name belongs to the longest phrase it holds ("incline bench press" before "bench press").
const FAMILIES = [
  ['bench press', 'incline bench press', 'decline bench press', 'chest press', 'push-up', 'chest dip'],
  ['fly', 'incline fly', 'cable crossover', 'pec deck'],
  ['shoulder press', 'overhead press', 'military press', 'arnold press', 'push press'],
  ['lateral raise', 'upright row', 'front raise'],
  ['rear delt fly', 'rear delt raise', 'face pull', 'rear delt row'],
  ['lat pulldown', 'pulldown', 'pull-up', 'chin-up'],
  ['bent over row', 'seated row', 'pendlay row', 't-bar row', 'incline row', 'inverted row'],
  ['curl', 'hammer curl', 'preacher curl', 'concentration curl', 'incline curl', 'spider curl', 'drag curl'],
  ['pushdown', 'triceps extension', 'lying triceps extension', 'overhead triceps extension', 'kickback', 'close-grip bench press', 'triceps dip'],
  ['squat', 'front squat', 'goblet squat', 'hack squat', 'leg press', 'split squat', 'lunge', 'step-up'],
  ['romanian deadlift', 'deadlift', 'stiff leg deadlift', 'good morning', 'hip thrust', 'glute bridge'],
  ['leg extension', 'sissy squat'],
  ['leg curl', 'lying leg curl', 'seated leg curl', 'nordic curl'],
  ['standing calf raise', 'seated calf raise', 'calf press', 'donkey calf raise', 'calf raise'],
  ['crunch', 'sit-up', 'leg raise', 'knee raise', 'russian twist', 'ab rollout'],
  ['shrug'],
]
const PHRASES = FAMILIES.flatMap((f, i) => f.map(p => [p, i])).sort((a, b) => b[0].length - a[0].length)
/** `[phrase, family]` of the movement a name describes, or null. */
const movementOf = n => {
  const s = ` ${words(n).join(' ')} `
  return PHRASES.find(([p]) => s.includes(` ${p} `)) || null
}

/**
 * Up to `n` exercises a slot rotates through (the `vary` switch, rotation by muscle): other
 * movements of the same kind for the same body part, one exercise per movement, so Chest day runs
 * bench press, then incline press, then dips, and back. Only lifts from the catalogue's familiar
 * core, on gym equipment, never one already in the routine (`exclude`), and a timed hold only for
 * a hold. When there are too few other movements, the same movement on other equipment fills the
 * rest (suggestBackups), so the slot still varies.
 */
export function suggestRotation(ex, list, n = 3, allowed = () => true, exclude = []) {
  if (!ex) return []
  const own = movementOf(ex.n)
  const out = []
  if (own) {
    const best = new Map()
    const ok = x => x.bp === ex.bp && x.id !== ex.id && !exclude.includes(x.id) && CLASSIC.has(x.id)
      && (x.cat === 'strength' || x.cat === 'calisthenics') && GYM_EQ.has(x.eq) && !!x.hd === !!ex.hd
      && !ODD.test(x.n) && allowed(x)
    // The plain version first: few words beyond the movement and the equipment, common kit, and
    // a loaded lift for a loaded slot (bodyweight only where the slot is bodyweight already).
    const extra = x => { const m = movementOf(x.n); return words(x.n).filter(w => !EQ_WORDS.has(w) && !(m && m[0].split(' ').includes(w))).length }
    const rank = x => EQ_RANK.indexOf(x.eq) + extra(x) * 3 + (x.eq === 'body weight' && ex.eq !== 'body weight' ? 4 : 0)
    for (const x of list.filter(ok).sort((a, b) => rank(a) - rank(b) || a.n.localeCompare(b.n))) {
      const m = movementOf(x.n)
      if (m && m[1] === own[1] && m[0] !== own[0] && !best.has(m[0])) best.set(m[0], x.id)
    }
    for (const p of FAMILIES[own[1]]) {
      if (best.has(p)) out.push(best.get(p))
      if (out.length >= n) break
    }
  }
  if (out.length < n) {
    for (const id of suggestBackups(ex, list, n, x => allowed(x) && !exclude.includes(x.id))) {
      if (!out.includes(id)) out.push(id)
      if (out.length >= n) break
    }
  }
  return out
}

/**
 * Fill in a rotation for each slot of `routine` that has none, or still holds the
 * equipment-only list the first version of the switch filled in (bench, dumbbell bench, cable
 * bench). A list picked by hand is kept. `fill` is `{ index, list, allowed }`; returns how many
 * slots it filled.
 */
export function fillRotation(routine, { index, list, allowed = () => true }) {
  let added = 0
  const inRoutine = () => (routine.ex || []).flatMap(slot => [slot.id, ...(slot.subs || [])])
  for (const slot of routine.ex || []) {
    const subs = slot.subs || []
    const ring = [slot.id, ...subs]
    const oldAuto = subs.length > 0 && ring.some(id => index[id] && sameSet(ring, [id, ...suggestBackups(index[id], list, 2)]))
    if (subs.length && !oldAuto) continue
    const ex = index[slot.id]
    if (!ex) continue
    const mine = new Set(ring)
    const next = suggestRotation(ex, list, 3, allowed, inRoutine().filter(id => !mine.has(id)))
    if (!next.length || sameSet(next, subs)) continue
    slot.subs = next
    added++
  }
  return added
}

const sameSet = (a, b) => a.length === b.length && a.every(id => b.includes(id))
