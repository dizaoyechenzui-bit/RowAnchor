import {test} from 'node:test'
import assert from 'node:assert/strict'
import {editCSV,difference} from '../web/safety.mjs'
import {trialSet,trialScore} from '../web/trial.mjs'
import {replay} from '../benchmark/replay.mjs'

test('partial changes preserve mixed raw line endings outside the selected range',()=>{
  const raw='α\r1\r\n2\n3\r\nβ'
  assert.equal(editCSV(raw,'α\n1\nx\n3\nβ',[4,5]),'α\r1\r\nx\n3\r\nβ')
  assert.equal(editCSV(raw,'α\n1\n2\n3\nβz'),'α\r1\r\n2\n3\r\nβz')
  assert.equal(editCSV(raw,'α\n1\n2\n3\nβ'),'α\r1\r\n2\n3\r\nβ')
  assert.equal(editCSV('😀\r\nx\ry','😀\nz\ny',[3,4]),'😀\r\nz\ry')
  assert.equal(editCSV('x\ry\nz','x\n\nz',[2,3]).replace(/\r\n?/g,'\n'),'x\n\nz')
  assert.equal(editCSV('z\r\nz\rz','z\nz',[0,2]),'z\rz')
})

test('evidence counts code points and distinguishes ends, identical values and Unicode forms',()=>{
  assert.equal(difference('ok','ok'),'')
  assert.match(difference('🦊é','🦊e\u0301'),/第 2 .*U\+00E9.*U\+0065.*U\+0301/)
  assert.match(difference('K','K '),/已结束.*U\+0020/)
})

test('hand-authored trial keys distinguish misses, wrong edits, structure and explanation',()=>{
  for (const code of ['A','B']) {
    const t=trialSet(code)
    assert.equal(trialScore(t,t.answer,t.reason).status,'pass')
    assert.equal(trialScore(t,t.answer,'unsure').status,'incomplete')
    assert.equal(trialScore(t,t.answer.slice(1),t.reason).status,'structure')
    const rows=t.answer.map(row=>[...row])
    rows[1][2]='wrong'
    assert.equal(trialScore(t,rows,t.reason).wrong,1)
    assert.equal(trialScore(t,t.fresh,t.reason).missed,3)
    const [two,three]=replay(code)
    assert.deepEqual([two.wrong,two.missed,three.wrong,three.missed],[1,2,0,0])
  }
})
