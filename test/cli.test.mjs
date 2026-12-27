import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, existsSync, readFileSync, writeFileSync, rmSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('..', import.meta.url))
const fixture = name => join(here, 'examples', 'travel', name)
function run(t, overrides={}) {
  const dir = mkdtempSync(join(tmpdir(),'rowanchor-test-'))
  t.after(() => rmSync(dir,{recursive:true,force:true}))
  const out = join(dir,'results')
  const args = {layout:fixture('layout.json'),edited:fixture('edited.csv'),fresh:fixture('fresh.csv'),out,...overrides}
  const invoke = () => spawnSync(process.execPath,
    [join(here,'rowanchor.mjs'), ...Object.entries(args).flatMap(([k,v]) =>
      v === true ? ['--'+k] : ['--'+k,v])], {encoding:'utf8',cwd:dir})
  return {args, invoke, out, dir}
}

test('check only prints counts, never writes, and rejects ambiguous intent', t => {
  const {invoke,args,dir} = run(t)
  args.check = true
  assert.equal(invoke().status,2)
  delete args.out
  const preview = invoke()
  assert.equal(preview.status,3)
  assert.deepEqual(JSON.parse(preview.stdout),{applied:2,unchanged:1,review:5})
  assert.equal(preview.stderr,'')
  args.fresh = args.edited
  const clean = invoke()
  assert.equal(clean.status,0)
  assert.deepEqual(JSON.parse(clean.stdout),{applied:0,unchanged:8,review:0})
  delete args.check
  assert.equal(invoke().status,2)
  assert.deepEqual(readdirSync(dir),[])
})

test('protect inputs, preserve target order and create a separate review file', t => {
  const {invoke,out} = run(t)
  const r = invoke()
  assert.equal(r.status,3,r.stderr)
  assert.deepEqual(JSON.parse(r.stdout),{applied:2,unchanged:1,review:5})
  const file = join(out,'refreshed.csv')
  const content = readFileSync(file,'utf8')
  assert.ok(content.includes('"T-99","西","007","G712","",""'))
  assert.ok(content.includes('"G903","宁","西门集合, 带证件"'))
  assert.equal(readFileSync(join(out,'review.csv'),'utf8').includes('宁'),false)
  assert.equal(invoke().status,2)
  assert.equal(readFileSync(file,'utf8'),content)
})

test('reject invalid UTF-8 before making any output',t => {
  const {args,invoke,out,dir} = run(t)
  args.fresh = join(dir,'bad.csv')
  writeFileSync(args.fresh,Buffer.from([255,254,255]))
  assert.equal(invoke().status,2)
  assert.equal(existsSync(out),false)
})

test('cut list adds two missing columns and keeps old feedback off revised footage', t => {
  const cuts = name => join(here,'examples','cuts',name)
  const {invoke,out} = run(t,{
    layout:cuts('layout.json'), edited:cuts('edited.csv'), fresh:cuts('fresh.csv')
  })
  const r = invoke()
  assert.equal(r.status,3,r.stderr)
  assert.deepEqual(JSON.parse(r.stdout),{applied:4,unchanged:0,review:4})
  const rows = readFileSync(join(out,'refreshed.csv'),'utf8').trim().split('\r\n')
  assert.deepEqual(rows,[
    '"镜头号","素材版本","入点","时长","修改意见","复核人"',
    '"S03","C08-v1","00:00:00","00:00:05","背景音乐调低","周"',
    '"S01","A07-v2","00:00:05","00:00:08","片头字幕提前两帧","林"',
    '"S02","B13-v2","00:00:13","00:00:07","",""',
    '"S05","E17-v1","00:00:20","00:00:04","",""'
  ])
  const queue = readFileSync(join(out,'review.csv'),'utf8')
  assert.equal(queue.match(/identity_changed/g)?.length,2)
  assert.equal(queue.match(/missing_target/g)?.length,2)
})

test('an explicit baseline enables safe deletion',t => {
  const {args,invoke,out,dir} = run(t)
  const header = 'desk,slot,trip,note,owner\n'
  args.fresh = args.base = join(dir,'base.csv')
  args.edited = join(dir,'corrected.csv')
  writeFileSync(args.base,header+'D,02,A,old,Pat')
  writeFileSync(args.edited,header+'D,02,A,,Pat')
  const r = invoke()
  assert.equal(r.status,0,r.stderr)
  assert.ok(readFileSync(join(out,'refreshed.csv'),'utf8').includes('"A","","Pat"'))
})

test('never silently select the last of two fresh exports', t => {
  const {out} = run(t)
  const r = spawnSync(process.execPath, [join(here,'rowanchor.mjs'),
    '--layout',fixture('layout.json'),'--edited',fixture('edited.csv'),
    '--fresh',fixture('edited.csv'),'--fresh='+fixture('fresh.csv'),'--out',out], {encoding:'utf8'})
  assert.equal(r.status,2)
  assert.match(r.stderr,/Repeated option --fresh/)
  assert.equal(existsSync(out),false)
})

test('require explicit consent for confusable names and allow only named additions', t => {
  const {args,invoke,out,dir}=run(t)
  const files={
    layout:JSON.stringify({keys:['k'],checks:['w'],notes:['Memo'],append_missing_notes:true}),
    edited:'k,w,Memo\n008,U,transfer',
    fresh:'k,w,Ｍｅｍｏ\u200B\n008,U,protected'
  }
  for (const [k,v] of Object.entries(files)) {
    args[k]=join(dir,k)
    writeFileSync(args[k],v)
  }
  const first=invoke()
  assert.equal(first.status,2)
  assert.match(first.stderr,/Similar headers.*200B/)
  assert.ok(!existsSync(out))
  args['allow-similar-headers']=true
  args['allowed-added']='["memo"]'
  assert.match(invoke().stderr,/Unapproved added columns/)
  assert.ok(!existsSync(out))
  args.profile=true
  args['allowed-added']='["Memo"]'
  const ok=invoke()
  assert.equal(ok.status,0,ok.stderr)
  assert.deepEqual(JSON.parse(ok.stderr).appended,['Memo'])
  assert.match(readFileSync(join(out,'refreshed.csv'),'utf8'),/"protected","transfer"/)
})

test('weak writes require explicit approval, including small batches', t => {
  for(const count of [2,3,4,5,30]){
    const {args,invoke,dir,out}=run(t)
    const rows=Array.from({length:count},(_,i)=>i+',same,')
    for(const [k,v] of Object.entries({
      layout:JSON.stringify({keys:['id'],checks:['tag'],notes:['memo']}),
      edited:'id,tag,memo\n'+rows.map(x=>x+'draft').join('\n'),
      fresh:'id,tag,memo\n'+rows.join('\n')
    })){
      args[k]=join(dir,k)
      writeFileSync(args[k],v)
    }
    args.profile=true
    const stop=invoke()
    assert.equal(stop.status,4)
    assert.equal(stop.stdout,'')
    assert.deepEqual(JSON.parse(stop.stderr).safety.affected_tables,['edited','fresh'])
    assert.ok(!existsSync(out))
    delete args.profile
    args['allow-weak-identity']=true
    const ok=invoke()
    assert.equal(ok.status,0,ok.stderr)
    assert.equal(JSON.parse(ok.stdout).applied,count)
  }
})
