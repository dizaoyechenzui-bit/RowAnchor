import {test} from 'node:test'
import assert from 'node:assert/strict'
import {apply_notes} from '../_build/js/release/build/bridge/bridge.js'

test('a JSON boolean is required to append missing notes to an export', () => {
  const run = option => JSON.parse(apply_notes(JSON.stringify({
    keys: ['id'], checks: ['batch'], notes: ['comments'], append_missing_notes: option
  }), 'id,batch,comments\n001,X,ready', 'batch,id\nX,001'))
  for (const bad of [undefined,false,1,'true',null,[]]) assert.ok(run(bad).error)
  assert.equal(run(true).csv, '"batch","id","comments"\r\n"X","001","ready"\r\n')
})
