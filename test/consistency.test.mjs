// A deliberately simple reference: full scans, not the library's position maps.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { apply_notes, apply_edits } from '../_build/js/release/build/bridge/bridge.js'

const config = JSON.stringify({keys:['id'],checks:['witness'],notes:['note']})
const csv = rows => [['id','witness','note'],...rows]
  .map(row => row.map(x => '"'+x.replaceAll('"','""')+'"').join(',')+'\r\n').join('')

function reference(notes, live, base) {
  const out = live.map(row => row.slice())
  const totals = {applied:0,unchanged:0,review:0}
  for (const [key, check, text] of notes) {
    const rows = table => table.filter(([id]) => id === key)
    if (!base && text === "") { totals.unchanged++; continue }
    const targets = rows(live)
    const prior = base ? rows(base) : []
    if (!key.trim() || !check.trim() || rows(notes).length !== 1 ||
        targets.length !== 1 || targets[0][1] !== check ||
        (base && (prior.length !== 1 || prior[0][1] !== check))) {
      totals.review++
      continue
    }
    const existing = targets[0][2]
    const expected = base ? prior[0][2] : ''
    if (text === expected || text === existing) totals.unchanged++
    else if (expected !== existing) totals.review++
    else {
      totals.applied++
      out[live.indexOf(targets[0])][2] = text
    }
  }
  return {csv:csv(out),totals}
}

test('deterministic differential check with random permutations, collisions and edits', () => {
  let seed = 172903
  const next = n => {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0
    return (seed >>> 8) % n
  }
  const pick = xs => xs[next(xs.length)]
  const ids = ['001','1','', '9','A','a','青','a,b','  ','a:b','"','😀','x\ny', '\u00a0','\u3000']
  const text = ['', '','', 'local','收件人','first\r\nsecond','a"b',',','🍐','\t']
  const generate = () => Array.from({length:next(18)}, () => [
    pick(ids),pick(['site','site','site','moved','']),pick(text)
  ])
  let writes = 0
  for (let run = 0; run < 700; run++) {
    const notes = generate()
    const live = generate()
    const base = run % 2 === 0 ? notes.map(([id,w]) => [id,w,'']).reverse() : null
    const apply = fresh => JSON.parse(base ?
      apply_edits(config,csv(base),csv(notes),fresh) :
      apply_notes(config,csv(notes),fresh))
    const result = apply(csv(live))
    const wanted = reference(notes,live,base)
    assert.deepEqual({csv:result.csv,totals:result.totals},wanted,'round '+run)
    assert.equal(apply(result.csv).totals.applied,0,'replay '+run)
    writes += result.totals.applied
  }
  assert.ok(writes > 40,'the fixture must exercise successful writes')
})

test('resolve every pair of independent changes for edit, clear and keep operations', () => {
  const variants = ['', 'left','right','原文']
  const asRows = value => [['x','ticket',value]]
  for (const b of variants) for (const edited of variants) for (const live of variants) {
    const result = JSON.parse(apply_edits(config,csv(asRows(b)),csv(asRows(edited)),csv(asRows(live))))
    const safe = b === live || edited === live || edited === b
    const expected = b === live ? edited : live
    assert.equal(result.csv,csv(asRows(expected)))
    assert.equal(result.totals.review,safe ? 0 : 1)
  }
})
