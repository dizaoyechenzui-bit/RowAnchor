import {test} from 'node:test'
import assert from 'node:assert/strict'
import {summarize_trials} from '../_build/js/release/build/bridge/bridge.js'
const header='round,task,method,seconds,helped,status,wrong,missed,explained\n'
const pair=(x,y)=>header+'1,A,RowAnchor,'+x+',false,pass,0,0,true\n2,B,常用方法,'+y+',false,pass,0,0,true'
const sum=(...files)=>JSON.parse(summarize_trials(JSON.stringify(files)))
test('paired trial median excludes help and abandoned tasks',()=>{
  const result=sum(pair(3,7),pair(8,6),pair(20,80).replace('false','true'),
    pair(12,32).replace('pass,0,0,true','abandoned,,,'))
  assert.equal(result.pairs,4)
  assert.equal(result.timed,2)
  assert.equal(result.median,1)
  assert.equal(result.tool.independent,2)
  assert.equal(result.tool.abandoned,1)
  assert.equal(result.tool.helped,1)
})
test('reject duplicate, unpaired and inconsistent trials without returning source data',()=>{
  const file=pair(1,3)
  assert.equal(sum(file,file.replaceAll('\n','\r\n')).error.message,'duplicate')
  for (const invalid of [file.replace('2,B','2,A'),file.replace('pass,0','pass,1'),
    file.replace('1,A,','1,A,private'),pair(-1,1),pair('NaN',3),header]){
    const result=sum(file,invalid)
    assert.equal(result.error.line,2)
    assert.ok(!JSON.stringify(result).includes('private'))
  }
})
