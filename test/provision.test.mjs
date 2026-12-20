import {test} from 'node:test'
import assert from 'node:assert/strict'
import {apply_notes,apply_edits} from '../_build/js/release/build/bridge/bridge.js'

test('a JSON boolean is required to append missing notes to an export', () => {
  const run = option => JSON.parse(apply_notes(JSON.stringify({
    keys: ['id'], checks: ['batch'], notes: ['comments'], append_missing_notes: option
  }), 'id,batch,comments\n001,X,ready', 'batch,id\nX,001'))
  for (const bad of [undefined,false,1,'true',null,[]]) assert.ok(run(bad).error)
  assert.equal(run(true).csv, '"batch","id","comments"\r\n"X","001","ready"\r\n')
})

test('explicit three-way recovery is restricted to omitted columns', () => {
  const spec = {keys:['id'], checks:['batch'],notes:['msg'], append_missing_notes:true}
  const src = 'id,batch,msg\n1,A,cold'
  const omitted = 'id,batch\n1,A'
  const run = (option, fresh=omitted) => JSON.parse(apply_edits(
    JSON.stringify({...spec,restore_missing_notes:option}), src, src, fresh))
  for (const bad of [1,null,'true',[]]) assert.ok(run(bad).error)
  assert.match(run(false).review,/missing_note_column/)
  assert.equal(run(true).totals.applied,1)
  assert.equal(run(true,'id,batch,msg\n1,A,').totals.applied,0)
  assert.equal(run(true,'id,batch\n1,Z').totals.review,1)
})
