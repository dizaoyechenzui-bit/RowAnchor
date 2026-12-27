import {trialSet, trialScore, trialCSV} from './trial.mjs'
import {headerRisks, visibleName, editCSV, difference} from './safety.mjs'
import {inspect_tables, preview_csv, default_markers, summarize_trials} from 'rowanchor:bridge'

const examples = /* EXAMPLES */ null
const exampleNotes = {
  travel: '东区 007 的行程没变，集合地点跟到新位置。西区 007 换了行程，旧备注不会带过去。',
  handover: '柜号 08 主动清空，11 改期，17 保留新表的删除。14 双方都改过，22 换了寄存单，后两笔需要复核。',
  stock: 'A1 的备注被主动清空。C5 的两次修改不同，保留新表的“已出库”。',
  cuts: '新表缺少审片列，已补上“修改意见”和“复核人”。S02 更换了素材版本，S04 被删，旧意见都留待核对。'
}
const $ = id => document.getElementById(id)
const messages = new Map(Object.entries({
  missing_note_column:'新表整列缺失，待确认恢复',
  applied: '已写入', unedited: '人工未改', no_note: '原备注为空',
  already_present: '新版已有相同内容', conflict: '备注冲突，保留新版',
  placeholder_guard:'核对字段是占位值', missing_id: '编号不全', missing_guard: '核对字段不全',
  missing_target: '新版已无此行', missing_baseline: '原始版无此行',
  duplicate_source: '手填表编号重复', duplicate_target: '新表编号重复',
  duplicate_baseline: '原始版编号重复', identity_changed: '核对字段不符'
}))
const normal = new Set(['already_present','unedited','no_note'])
const skipped = code => code.startsWith('no_note_')
for (const [code,label] of [...messages]) {
  if (code.startsWith('duplicate_') || ['missing_id','missing_guard','placeholder_guard','missing_target','identity_changed'].includes(code)) {
    messages.set('no_note_'+code,'空备注 · '+label)
    normal.add('no_note_'+code)
  }
}
const names = {csv:'refreshed.csv',review:'review.csv',audit:'audit.csv'}
const inputs = new Map()
let result = null
let view = 'csv'
let dirty = false
let sampleLoaded = false
let reading = 0

function element(tag, parent, text) {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  parent.append(node)
  return node
}
function invalidate(message = '输入已更新。点击「核对备注」查看新结果。', error = false) {
  if (result && !$('advanced').checked) $('selectionHint').textContent='输入已更新，请重新核对。'
  result = null
  $('risk').hidden=true
  $('proceed').onclick=null
  $('checks').onchange=null
  $('checks').replaceChildren()
  $('metrics').replaceChildren()
  $('impact').hidden=true
  $('impactItems').replaceChildren()
  $('moreImpact').onclick=null
  $('decisionSummary').textContent=''
  $('results').hidden = true
  $('preview').replaceChildren()
  $('evidence').replaceChildren()
  $('find').value=''
  $('reason').replaceChildren()
  $('message').textContent = message
  $('message').classList.toggle('error', error)
}
function edited() {
  dirty = true
  $('sampleNote').hidden = true
  invalidate()
  for (const name of Object.keys(examples)) $(name).setAttribute('aria-pressed','false')
}
function field(key, title) {
  const block = element('div', $('fields'))
  const head = element('div', block)
  head.className = 'fieldhead'
  const label = element('label', head, title)
  label.htmlFor = key
  const pick = element('button', head, '读取 CSV')
  pick.className = 'pick'
  pick.setAttribute('aria-label', title + '，读取本地 CSV')
  const file = element('input', block)
  file.type = 'file'
  file.hidden = true
  file.accept = '.csv,text/csv'
  pick.onclick = () => file.click()
  const area = element('textarea', block)
  area.id = key
  area.rows = 5
  area.wrap = 'off'
  area.spellcheck = false
  area.autocomplete = 'off'
  // Textareas normalize CRLF. Retain the original line endings across partial edits.
  area.placeholder = '拖入 CSV 文件，或在这里粘贴含表头的 CSV 文本'
  const filename=element('small',block,'')
  filename.className='filename'
  const input = {area, block, title, filename, original:null, revision:0}
  inputs.set(key,input)
  area.onpaste = event => {
    // Replacing a whole example with pasted CSV starts a fresh import, just like a file.
    if (!sampleLoaded || area.selectionStart !== 0 || area.selectionEnd !== area.value.length) return
    const pasted = event.clipboardData?.getData('text/plain')
    if (!pasted || !/[,\t]/.test(pasted)) return
    event.preventDefault()
    startImport(key)
    area.value = pasted
    area.dispatchEvent(new Event('input', {bubbles:true}))
  }
  area.onbeforeinput = () => {
    input.range=[area.selectionStart,area.selectionEnd]
  }
  area.oninput = () => {
    input.failure=null
    const source=value(key)
    const imported=input.original!=null || input.patch!=null
    input.patch=imported ? editCSV(source,area.value,input.range) : null
    input.range=null
    input.original=null
    input.revision++
    filename.textContent=imported?'已在本页编辑，原文件不变。':''
    filename.title=''
    edited()
    schedulePicker()
  }
  file.onchange = () => {
    const selected=file.files[0]
    file.value=''
    if (selected) acceptFile(selected)
  }
  area.ondragover = e => {
    if (e.dataTransfer.types.includes('Files')) {
      e.preventDefault()
      area.classList.add('dragging')
    }
  }
  area.ondragleave = () => area.classList.remove('dragging')
  area.ondrop = e => {
    area.classList.remove('dragging')
    if (!e.dataTransfer.types.includes('Files')) return
    e.preventDefault()
    if (e.dataTransfer.files.length!==1) {
      fileError('请一次拖入一个 CSV 文件。')
      return
    }
    acceptFile(e.dataTransfer.files[0])
  }
  function fileError(message) {
    input.revision++
    input.failure=title+' · '+message+' 请重新选择文件或编辑输入框。'
    invalidate(input.failure,true)
  }
  async function acceptFile(selected) {
    if (/\.(xlsx?|xlsm|ods)$/i.test(selected.name)) {
      fileError('请先将工作表另存为 CSV UTF-8。')
      return
    }
    startImport(key)
    const version=++input.revision
    edited()
    reading++
    $('run').disabled=true
    try {
      const bytes=await selected.arrayBuffer()
      if (version!==input.revision) return
      const raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)
      if (!raw.trim() || raw.includes('\u0000')) throw Error('encoding')
      input.failure=null
      input.original=raw
      area.value=raw
      input.patch=input.range=null
      filename.textContent=selected.name
      filename.title=selected.name
      input.cached=null
      schedulePicker(true)
      const next = $('advanced').checked ? '请检查手动配置。' : selectionIssue || '请确认所选列的用途。'
      const missingSelection=!$('advanced').checked && !$('lost').hidden
      invalidate('已读取' + title + '。' + next,missingSelection)
    } catch {
      if (version===input.revision) {
        fileError('读取失败，需要非空的 UTF-8 CSV。'+(area.value?'旧输入仍在，已暂停核对。':''))
      }
    } finally {
      reading--
      $('run').disabled=reading!==0
    }
  }
}
function startImport(key) {
  if (!sampleLoaded) return
  approved=new Set()
  // Discard only sample data. Keep fields the user has already typed into.
  const base = inputs.get('base')
  const useBase = key === 'base' || ($('three').checked && !base.original)
  for (const input of inputs.values()) {
    if (input.original !== null) resetInput(input)
  }
  sampleLoaded = false
  $('three').checked = useBase
  $('settings').open = true
  $('guide').hidden = false
  policy()
  if (!$('advanced').checked) setLayout({keys:[], checks:[], notes:[]})
}
function policy() {
  const three = $('three').checked
  inputs.get('base').block.hidden = !three
  $('policy').textContent = three
    ? '同步与原始版相比的修改，包括主动清空。新表整列缺失时，补列后再确认是否恢复。'
    : '只补齐新表的空白备注。可粘贴 CSV，或读取本机 UTF-8 文件。'
}
function value(key) {
  const input = inputs.get(key)
  return input.original ?? input.patch ?? input.area.value
}
// The configured column names remain exact strings. Delegate CSV parsing to
// the same MoonBit bridge used for reconciliation, including quoted headers.
const uses = new Map([
  ['ignore','忽略'],['keys','定位记录'],['checks','核对身份'],['notes','带回内容']
])
let roles = new Map()
let pickerTimer
let selectionIssue = ''
let currentHeaders = []
// Consent is a list of exact column names, never a wildcard across exports.
let approved = new Set()
const defaults=JSON.parse(default_markers())
const markers=()=>$('markers').value.split(/\r?\n/).map(v=>v.trim()).filter(Boolean)
function markerChange() {
  $('markerCount').textContent=' · '+markers().length+' 项'
  if (currentHeaders.length) describeChoice(...currentHeaders)
}
$('markers').oninput=()=>{edited();markerChange()}
$('defaults').onclick=()=>{edited();$('markers').value=defaults.join('\n');markerChange()}

function switchMode() {
  $('rawConfig').hidden = !$('advanced').checked
  $('selection').hidden = $('advanced').checked
  if ($('advanced').checked) $('settingsHint').textContent = '手动配置'
  else updatePicker()
}

function setLayout(spec) {
  $('advanced').checked = false
  $('append').checked = spec.append_missing_notes === true
  approved=new Set()
  $('markers').value=(spec.guard_placeholders || defaults).join('\n')
  $('markerCount').textContent=' · '+markers().length+' 项'
  roles = new Map()
  for (const group of ['keys','checks','notes']) {
    for (const name of spec[group]) roles.set(name,group)
  }
  switchMode()
}
function readHeader(key) {
  const input = inputs.get(key)
  if (input.cached?.revision === input.revision) return input.cached
  const csv = value(key)
  if (!csv.trim()) throw new Error('请先读取或粘贴' + input.title + '，第一行要有列名。')
  const {rows,error} = JSON.parse(preview_csv(csv))
  if (error) throw new Error(reportError({...error,message:(key==='base'?'baseline':key)+': '+error.message}))
  const [header, example = []] = rows
  if (!header?.length || header.some(name=>!name.trim())) throw new Error(input.title+'有空列名，请补齐表头。')
  const names = new Set(header)
  if (header.length !== names.size) throw new Error(input.title+'有重名的列，请先改成不同的列名。')
  if (names.size===1 && /[;；\t]/.test(header[0])) {
    throw new Error(input.title+'只读到一列，可能使用了分号或制表符。请另存为逗号分隔的 CSV UTF-8 后重新读取。')
  }
  input.cached = {header,example,names,revision:input.revision}
  return input.cached
}
function describeChoice(editedNames, liveNames, beforeNames) {
  // A replacement file must never silently weaken the current contract.
  const lost=[...roles].filter(([name,use])=>use!=='ignore' && !editedNames.includes(name))
  $('lost').hidden=!lost.length
  $('lostList').replaceChildren()
  for (const [name,use] of lost) element('li',$('lostList'),uses.get(use)+' · '+shown(name))
  const spec = {keys:[],checks:[],notes:[]}
  for (const name of editedNames) {
    const use=roles.get(name)
    if (use && use!=='ignore') spec[use].push(name)
  }
  // Include lost roles in the JSON view too. The bridge rejects missing columns.
  for (const [name,use] of lost) spec[use].push(name)
  if ($('append').checked) spec.append_missing_notes=true
  const names=spec.notes.filter(name=>!liveNames.has(name))
  const groups=headerRisks({edited:editedNames,fresh:[...liveNames],base:[...(beforeNames || [])]},
    [...spec.keys,...spec.checks,...spec.notes])
  $('lookalikes').hidden=!groups.length
  $('lookalikes').textContent='列名相似，仍按原名区分 · '+groups.map(group=>
    [...new Set(group.map(c=>visibleName(c.name)))].join(' / ')).join('、')
  $('appendNames').hidden=!names.length
  $('appendNames').textContent='需补列 · '+names.map(visibleName).join('、')
  if (JSON.stringify(markers())!==JSON.stringify(defaults)) spec.guard_placeholders=markers()
  $('config').value=JSON.stringify(spec)
  const required = ['keys','checks','notes'].filter(group=>!spec[group].length)
  const missing = [...spec.keys,...spec.checks,...($('append').checked ? [] : spec.notes)]
    .filter(name=>!liveNames.has(name))
  const noBase = beforeNames && [...spec.keys,...spec.checks,...spec.notes].find(name=>!beforeNames.has(name))
  let message=''
  if (lost.length) message='手填表缺少已选列 '+lost.map(([name])=>'“'+shown(name)+'”').join('、')+'，已暂停核对。'
  else if (noBase) message='原始版中缺少“'+noBase+'”，请检查表头或调整用途。'
  else if (missing.length) {
    message='新表缺少“'+missing[0]+'”。'
    message+=spec.notes.includes(missing[0]) ? '请勾选“允许在新表末尾补上缺少的手填列”，或把这列设为忽略。' : '请确认定位列和核对列在两张表中同名。'
  } else if (required.length) message='还需选择'+required.map(k=>'“'+uses.get(k)+'”').join('、')+'。'
  selectionIssue=message
  $('settingsHint').textContent=message ? '请确认用途' : '已选 '+(spec.keys.length+spec.checks.length+spec.notes.length)+' 列'
  $('selectionHint').textContent=message || '已准备好。点击下方“核对备注”查看结果。'
  $('selectionHint').classList.toggle('error',Boolean(message))
}
function updatePicker() {
  clearTimeout(pickerTimer)
  if ($('advanced').checked) return
  const list=$('columns')
  const offset=list.scrollTop
  list.replaceChildren()
  $('lost').hidden=true
  $('appendOption').hidden=true
  $('appendNames').hidden=true
  $('lookalikes').hidden=true
  currentHeaders=[]
  try {
    const source=readHeader('edited')
    const live=readHeader('fresh')
    const base=$('three').checked ? readHeader('base') : null
    const activeNames=[source.header,live.names,base?.names]
    currentHeaders=activeNames
    $('appendOption').hidden=!$('append').checked && source.header.every(name=>live.names.has(name))
    for (const [i,name] of source.header.entries()) {
      const row=element('label',list)
      row.className='column-choice'
      const left=element('span',row)
      element('span',left,'第 '+(i+1)+' 列').className='columnIndex'
      element('b',left,visibleName(name)).title='手填表第 '+(i+1)+' 列 · '+visibleName(name)
      const missing=!live.names.has(name)
      const absent=base && !base.names.has(name)
      const preview=element('small',left,absent?'原始版缺少此列':missing?'新表缺少此列':source.example[i] || '首条数据为空')
      if (absent || missing) preview.className='unavailable'
      preview.title=preview.textContent
      const select=element('select',row)
      select.setAttribute('aria-label',name+' 的用途')
      for (const [key,title] of uses) {
        const option=element('option',select,title)
        option.value=key
        option.disabled=key!=='ignore' && (absent || (missing && key!=='notes'))
      }
      select.value=roles.get(name) || 'ignore'
      select.classList.toggle('chosen',select.value!=='ignore')
      select.onchange=()=>{
        roles.set(name,select.value)
        select.classList.toggle('chosen',select.value!=='ignore')
        edited()
        describeChoice(...activeNames)
      }
    }
    list.scrollTop=offset
    describeChoice(...activeNames)
  } catch (e) {
    selectionIssue=e.message
    $('settingsHint').textContent='等待表头'
    $('selectionHint').textContent=selectionIssue
    $('selectionHint').classList.add('error')
  }
}

function schedulePicker(now=false) {
  clearTimeout(pickerTimer)
  if ($('advanced').checked) return
  $('settings').open=true
  if (now) updatePicker()
  else pickerTimer=setTimeout(updatePicker,220)
}

function resetInput(input) {
  input.revision++
  input.failure = null
  input.patch=input.range=null
  input.cached = null
  input.area.value = ''
  input.original = null
  input.filename.textContent = ''
  input.filename.title = ''
}
function clearExamples() {
  sampleLoaded = false
  for (const input of inputs.values()) resetInput(input)
  $('three').checked=false
  $('config').value=''
  $('settings').open=true
  policy()
  setLayout({keys:[],checks:[],notes:[]})
  edited()
  $('guide').hidden=false
  invalidate('')
  $('edited').focus()
}
$('personal').onclick=()=>{
  if (dirty && [...inputs.values()].some(i=>i.area.value) &&
    !confirm('要清空本页的输入并换一组表格吗？原文件不受影响。')) return
  clearExamples()
}
$('remap').onclick=()=>{
  if (!confirm('清空全部列用途和补列设置？表格内容和身份占位值会保留，需重新选择全部用途。')) return
  edited()
  setLayout({keys:[],checks:[],notes:[],guard_placeholders:markers()})
  $('selectionHint').scrollIntoView({block:'nearest'})
}
$('advanced').onchange=()=>{edited();switchMode()}
$('append').onchange=()=>{
  edited()
  approved=new Set()
  if (currentHeaders.length) {
    describeChoice(...currentHeaders)
    if ($('append').checked) {
      const spec=JSON.parse($('config').value)
      approved=new Set(spec.notes.filter(n=>!currentHeaders[1].has(n)))
    }
  }
}

const pageSize=100
let page=0
const actions = {
  placeholder_guard:'核对字段中出现了占位值，不能据此判断身份。请核实原始数据，或在列名设置里调整占位值。',
  missing_note_column:'新表没有这一列。原始版和手填表均有此列，请确认是否恢复手填值。',
  duplicate_source:'请检查手填表里的同号记录，或增加一列定位信息。',
  duplicate_target:'新表里有多个候选位置。请增加定位列，避免选错行。',
  duplicate_baseline:'原始版里有多个候选位置，无法判断哪一条被修改。',
  missing_target:'新表中找不到这个编号。请确认是否已删除，或检查编号格式。',
  missing_baseline:'原始版中找不到这个编号。请确认是否用了正确的原始文件。',
  missing_id:'定位信息不完整，请在源文件补全后重试。',
  missing_guard:'核对信息缺失或仅含不可见字符，请补全后重试。',
  identity_changed:'编号相同，核对字段不同。请确认是否换了记录。',
  conflict:'新表已有不同内容。请与填写人确认后再决定保留哪一份。',
  applied:'已按匹配结果更新此格。',
  no_note:'手填表没有备注，保留新表原值。',
  unedited:'手填内容和原始版相同，保留新表原值。',
  already_present:'手填内容与新表相同，无需写入。'
}
function shown(v) {
  if (v===undefined) return '未匹配'
  if (v==='') return '（空）'
  // Make invisible controls inspectable without changing exported content.
  const hidden=/[\p{Default_Ignorable_Code_Point}\p{Cf}\u2800]/gu
  if (v.trim()===v && !hidden.test(v)) return v
  return JSON.stringify(v).replace(hidden,ch=>'\\u{'+ch.codePointAt(0).toString(16)+'}')
}
function cell(table,idx,name) {
  return idx ? table[idx].fields[table[0].fields.indexOf(name)] : undefined
}
// Follow MoonBit's column-major decision order. Index 0 means no unique match.
function prepareRows() {
  const r=result
  const count=r.edited.length-1
  r.lookup=new Map()
  r.log=r.codes.map((code,n)=>{
    const i=n%count+1
    const j=r.target[i-1]
    const k=r.prior[i-1]
    const name=r.layout.notes[Math.floor(n/count)]
    const decision={i,j,k,name,code}
    if (j) {
      if (!r.lookup.has(j)) r.lookup.set(j,new Map())
      r.lookup.get(j).set(name,decision)
    }
    return decision
  })
}
function showImpact(r) {
  const box=$('impact')
  box.hidden=!r.base
  if (!r.base) return
  const list=$('impactItems')
  const n=r.impact.length
  box.open=n>0 && n<=5 && $('handover').getAttribute('aria-pressed')==='true'
  $('impactTitle').textContent=n ? '对比原始版后，'+n+' 格结果不同' : '与两表补空相比，输出值相同'
  let at=0
  function more() {
    const end=Math.min(at+10,n)
    while (at<end) {
      const delta=r.impact[at++]
      const d=r.log[delta.decision_index]
      const {i,j,name}=d
      const before=cell(delta.two_way==='applied'?r.edited:r.fresh,delta.two_way==='applied'?i:j,name)
      const after=r.rows[j][r.rows[0].indexOf(name)]
      const button=element('button',list)
      element('strong',button,keyOf(i)+' · '+visibleName(name))
      element('span',button,'两表 '+shown(before))
      element('span',button,'三表 '+shown(after))
      button.onclick=()=>explain(d)
    }
    $('moreImpact').hidden=at===n
  }
  $('moreImpact').onclick=more
  more()
}
function keyOf(i) {
  const keys=result.layout.keys
  return keys.map(name=>(keys.length>1?visibleName(name)+'＝':'')+shown(cell(result.edited,i,name))).join(' · ')
}
function explain({i,j,k,name,code}) {
  const r=result
  const box=$('evidence')
  box.replaceChildren()
  box.hidden=false
  const head=element('div',box)
  head.className='pair'
  element('strong',head,keyOf(i)+' · '+name+' · '+messages.get(code))
  const close=element('button',head,'关闭')
  close.onclick=()=>{box.hidden=true}
  const cleared=code==='applied' && cell(r.edited,i,name)===''
  const reason = skipped(code)?'这格没有手填内容，不需要迁移。身份异常保留在完整记录中。':actions[code]
  element('p',box,cleared?'手填表主动清空了这一格，新表仍是原值，已同步清空。':reason)
  const wrap=element('div',box)
  wrap.className='grid'
  const table=element('table',wrap)
  const top=element('tr',element('thead',table))
  const fields=[...r.layout.keys,...r.layout.checks,name]
  for (const title of ['来源',...fields]) element('th',top,title).scope='col'
  const body=element('tbody',table)
  function line(label,data,idx) {
    const tr=element('tr',body)
    element('td',tr,label+(idx?' · 第 '+data[idx].line+' 行':''))
    if (!idx) {
      element('td',tr,'没有可对照的唯一记录').colSpan=fields.length
      return
    }
    for (const field of fields) {
      const v=cell(data,idx,field)
      const absent=data===r.fresh && r.appended.includes(field)
      const td=element('td',tr,absent?'原文件缺列':shown(v))
      if (v!==cell(r.edited,i,field)) td.className='flagged'
    }
  }
  const contrasts=[]
  for (const [label,table,index] of [['新表',r.fresh,j],['原始版',r.base,k]]) {
    if (!index || !table) continue
    for (const guard of r.layout.checks) {
      const diff=difference(cell(r.edited,i,guard),cell(table,index,guard))
      if (diff) contrasts.push(visibleName(guard)+' · '+label+'与手填表对照。'+diff)
    }
  }
  if (contrasts.length) {
    const detail=element('div',box)
    detail.className='charDiff'
    element('b',detail,'核对字段差异 · 保留原文，未自动合并')
    for (const text of contrasts) element('p',detail,text)
  }
  if (r.base && (k || code.endsWith('_baseline'))) line('原始版',r.base,k)
  line('手填表',r.edited,i)
  line('新表',r.fresh,j)
  element('strong',box,j?'合并后 · '+shown(r.rows[j][r.rows[0].indexOf(name)]):'未写入任何新表行')
  box.focus({preventScroll:true})
  box.scrollIntoView({block:'nearest'})
}
function show(tab,filter='') {
  if (!result) return
  view=tab
  page=0
  $('find').value=''
  const select=$('reason')
  select.hidden=view==='csv'
  select.replaceChildren()
  element('option',select,'全部判定').value=''
  if (view!=='csv') {
    if (tab==='audit') element('option',select,'无需更改').value='unchanged'
    if (tab==='audit' && result.log.some(d=>skipped(d.code))) {
      element('option',select,'空备注的身份异常').value='skipped'
    }
    const counts=new Map()
    for (const {code} of result.log) {
      if (tab==='audit' || needsReview(code)) counts.set(code,(counts.get(code)||0)+1)
    }
    for (const [code,num] of counts) element('option',select,messages.get(code)+' · '+num).value=code
    if (filter==='applied' && !counts.has(filter)) element('option',select,'已写入 · 0').value=filter
    select.value=filter
  }
  for (const button of document.querySelectorAll('[data-tab]')) {
    button.setAttribute('aria-pressed',String(tab===button.dataset.tab))
  }
  $('save').textContent='下载 '+names[tab]+' ↓'
  $('results').hidden=false
  render()
}
function needsReview(code) { return code!=='applied' && !normal.has(code) }
function render() {
  if (!result) return
  const r=result
  const csv=view==='csv'
  const term=$('find').value.toLowerCase()
  const filter=$('reason').value
  const contains=v=>v?.toLowerCase().includes(term)
  const items=csv ? r.rows.map((_,j)=>j).filter(j=>j && (!term || r.rows[j].some(contains))) :
    r.log.filter(({i,j,k,name,code})=>{
      if (view==='review' && !needsReview(code)) return false
      if (filter && !(filter==='skipped'?skipped(code):filter==='unchanged'?normal.has(code):filter===code)) return false
      if (!term) return true
      return [name,code,messages.get(code)].some(contains) ||
        [...r.layout.keys,...r.layout.checks,name].some(field=>
          contains(cell(r.edited,i,field)) || contains(cell(r.fresh,j,field)) ||
          contains(cell(r.base,k,field)))
    })
  $('evidence').hidden=true
  const grid=$('preview')
  grid.replaceChildren()
  const header=element('tr',element('thead',grid))
  const columns=csv?r.rows[0]:['定位记录','手填列','手填 → 新表行','判定 · 点开对照']
  for (const name of columns) element('th',header,csv ? visibleName(name) : name).scope='col'
  const body=element('tbody',grid)
  const start=page*pageSize
  const end=Math.min(start+pageSize,items.length)
  for (const item of items.slice(start,end)) {
    const tr=element('tr',body)
    if (csv) {
      for (const [col,v] of r.rows[item].entries()) {
        const td=element('td',tr)
        const d=r.lookup.get(item)?.get(columns[col])
        if (d && (d.code==='applied' || needsReview(d.code))) {
          td.className=d.code==='applied'?'written':'flagged'
          const btn=element('button',td,v ? shown(v) : (d.code==='applied'?'已清空':'待核对'))
          btn.title=messages.get(d.code)+' · 点击查看依据'
          btn.onclick=()=>explain(d)
        } else if (v==='') {
          td.className='empty'
          td.textContent='—'
          td.title='空值'
        } else td.textContent=shown(v)
      }
    } else {
      const {i,j,name,code}=item
      element('td',tr,keyOf(i))
      element('td',tr,visibleName(name))
      element('td',tr,r.edited[i].line+' → '+(j?r.fresh[j].line:'—'))
      const td=element('td',tr)
      td.className=code==='applied'?'written':needsReview(code)?'flagged':''
      const btn=element('button',td,messages.get(code))
      btn.title=code
      btn.onclick=()=>explain(item)
    }
  }
  if (!items.length) {
    const empty=term || filter?'没有符合筛选条件的记录。':view==='review'?'全部通过，无待核对项。':'只有表头。'
    element('td',element('tr',body),empty).colSpan=columns.length
  }
  $('pages').hidden=items.length<=pageSize
  $('prev').disabled=!page
  $('next').disabled=end===items.length
  $('range').textContent=items.length?(start+1)+'–'+end+' / '+items.length:'0 条'
  grid.parentElement.scrollTop=0
  grid.parentElement.scrollLeft=0
  $('caption').textContent=(items.length>pageSize?'每页 100 条。':'')+(csv
    ? '点击绿色写入格或橙色待核对格查看依据。空值标记与不可见字符转义仅用于预览。'
    : '点击判定对照原文。行号按原 CSV 实际起始行计算，下载保留英文判定码。')
  $('scrollTip').hidden=grid.scrollWidth<=grid.parentElement.clientWidth+1
}
$('find').oninput=$('reason').onchange=()=>{page=0;render()}
$('prev').onclick=()=>{page--;render()}
$('next').onclick=()=>{page++;render()}
for (const btn of document.querySelectorAll('[data-jump]')) {
  btn.onclick=()=>btn.dataset.jump==='review'?show('review'):show('audit',btn.dataset.jump)
}
function reportError({line, message}) {
  const labels = {edited:'手填表', fresh:'新表', baseline:'原始版'}
  const match = /^(edited|fresh|baseline): (.*)$/.exec(message)
  const label = match ? labels[match[1]] : '列名设置'
  const messageText = match ? match[2] : message
  const translations = new Map([
    ['inconsistent number of fields','这一行的列数和表头不同，请检查逗号和引号。'],
    ['NUL byte in CSV','检测到空字节，请从源文件重新导出 CSV UTF-8。'],
    ['settings must be an object','请用大括号包住 JSON 配置。'],
    ['guard_placeholders must be a string array','guard_placeholders 需要填写字符串数组。'],
    ['restore_missing_notes requires baseline and append_missing_notes','恢复缺列需要原始版并开启补列。'],
    ['restore_missing_notes must be a boolean','恢复设置只能填 true 或 false。'],
    ['append_missing_notes must be a boolean','补列设置只能填 true 或 false。'],
    ['settings must be arrays of column names','每项用途都应为列名数组。'],
    ['expected keys, checks, notes and optional append_missing_notes','请填写 keys、checks、notes，可选 append_missing_notes。'],
    ['missing header','请在第一行填写列名。'], ['blank header','请补齐空白列名。'],
    ['keys, checks and notes are all required','定位、核对和带回内容各至少需要一列。'],
    ['unclosed quoted field','请补上缺失的结束引号。'],
    ['quote in unquoted field','单元格里的引号需要按 CSV 格式转义。'],
    ['unexpected text after closing quote','结束引号后应当是逗号或换行。'],
    ['invalid or duplicate JSON settings','JSON 格式有误或存在重复的设置项。']
  ])
  const detail = translations.get(messageText) ?? messageText
    .replace(/^duplicate header: /,'存在重复列名 ')
    .replace(/^column assigned twice: /,'同一列被用于多个用途 ')
    .replace(/^missing column: /,'缺少列 ')
  return label + (line ? '第 ' + line + ' 行' : '') + ' · ' + detail
}
const sheetLabels={edited:'手填表',fresh:'新表',base:'原始版'}
function metrics(r) {
  return Object.entries(r.profiles).map(([sheet,p])=>({
    text:sheetLabels[sheet]+' · '+p.total+' 行，'+p.distinct+' 组有效值，最多重复 '+p.peak+
      ' 次，空缺 '+p.blank+' 行，占位 '+p.placeholders+' 行',
    ...p
  }))
}
function showProfile(r,review) {
  const notes=[...review.confirmed]
  if (r.appended.length) notes.push('已补列 · '+r.appended.map(visibleName).join('、'))
  if (review.omitted.length) notes.push('本次不带回 · '+review.omitted.map(visibleName).join('、'))
  $('decisionSummary').textContent=notes.join('。')
  $('decisionSummary').hidden=!notes.length
  const rows=metrics(r)
  const warning=rows.some(p=>p.weak || p.blank || p.placeholders)
  const label=$('profileSummary')
  label.textContent=' · '+r.layout.checks.map(visibleName).join(' + ')+(warning?' · 请检查':'')
  label.classList.toggle('warning',warning)
  $('profile').open=warning
  for (const item of rows) {
    element('p',$('metrics'),item.text).className=item.weak?'metric warning':'metric'
  }
  element('p',$('metrics'),'按核对字段组合统计。空白和占位值不能证明身份，重复值也可能是正常批次。').className='hint'
}
$('revise').onclick=()=>{
  invalidate()
  $('settings').open=true
  $('settings').scrollIntoView({block:'start'})
}
function preflight(r,config) {
  const names=[...r.layout.keys,...r.layout.checks,...r.layout.notes]
  const similar=headerRisks(r.headers,names)
  const extra=r.appended.filter(n=>!approved.has(n))
  const weak=metrics(r).filter(p=>p.risky_groups>0)
  const concern=r.safety.confirm_identity
  if (!similar.length && !extra.length && !concern) return false
  const confirmations=[]
  const choices=new Map()
  const panel=$('risk')
  function section(id,title,detail) {
    const node=element('section',$('checks'))
    node.id=id
    node.className='notice caution'
    element('h4',node,title)
    element('p',node,detail)
    return node
  }
  function consent(parent,id,label,summary) {
    const group=element('label',parent)
    const check=element('input',group)
    check.type='checkbox'
    check.id=id
    element('span',group,label)
    confirmations.push({check,summary})
  }
  if (similar.length) {
    const part=section('similar','发现容易混淆的列名','␠ 表示空格。仅按原列名匹配，不会自动合并相似列。以下是各列的首行样本。')
    for (const group of similar) {
      for (const {sheet,name,index} of group) {
        const added=sheet==='fresh' && r.appended.includes(name)
        const line=element('div',part)
        line.className='line'
        element('b',line,sheetLabels[sheet]+' · 第 '+(index+1)+' 列 · '+visibleName(name)+(added?'（将新增）':''))
        const sample=r[sheet][1]?.fields[index]
        const raw=shown(sample ?? '')
        const display=raw.length>60?raw.slice(0,60)+'…':raw
        const codes=Array.from(name,c=>c.codePointAt(0).toString(16).toUpperCase()).join(' ')
        element('span',line,(added?'原表没有此列':display)+' · 字符编码 '+codes)
      }
    }
    consent(part,'allowSimilar','已检查上面的差别，按不同列处理','相似列已按原名区分')
  }
  if (extra.length) {
    const part=section('scope','请逐列确认新增范围','这次新表缺少以下未确认的列。请按接收方需要选择，略过的列也不会出现在复核和完整记录中。')
    for (const name of extra) {
      const row=element('label',part)
      row.className='scopeRow'
      element('span',row,visibleName(name))
      const choice=element('select',row)
      choice.setAttribute('aria-label',name+' 的输出范围')
      for (const [key,label] of [['','请选择'],['skip','本次不带回'],['add','允许新增']]) {
        element('option',choice,label).value=key
      }
      choices.set(name,choice)
    }
  }
  if (concern) {
    const part=section('weak','身份核对值过于集中 · '+r.layout.checks.map(visibleName).join(' + '),
      '相同的批号或日期可能无法识别编号复用。建议增加一项独立、稳定的核对字段。')
    for (const p of weak) element('p',part,p.text+'。涉及拟写入或可恢复内容的重复组合有 '+p.risky_groups+' 组。')
    consent(part,'allowWeak','已核实这组字段足以区分记录，继续本次核对','已确认重复的核对值')
  }
  const omitted=()=>[...choices].filter(([,choice])=>choice.value==='skip').map(([n])=>n)
  function update() {
    const empty=omitted().length===r.layout.notes.length
    $('scopeHint').textContent=empty?'没有剩余的带回列，请返回调整用途。':''
    $('proceed').disabled=empty || confirmations.some(x=>!x.check.checked) ||
      [...choices.values()].some(x=>!x.value)
  }
  $('checks').onchange=update
  update()
  $('proceed').onclick=()=>{
    update()
    if ($('proceed').disabled) return
    const skip=omitted()
    const spec=JSON.parse(config)
    spec.notes=spec.notes.filter(n=>!skip.includes(n))
    run(true,false,{config:JSON.stringify(spec),omitted:skip,confirmed:confirmations.map(x=>x.summary)})
  }
  if (!$('advanced').checked) $('selectionHint').textContent='请先在核对结果中确认风险，或调整列名设置。'
  panel.hidden=false
  panel.focus({preventScroll:true})
  panel.scrollIntoView({block:'nearest'})
  return true
}

function summaries(restoring,manualRestore,review) {
  const r=result
  const count=r.log.filter(d=>skipped(d.code)).length
  $('quality').hidden=count===0
  $('qualityText').textContent=count+' 格空备注有身份异常，已归入无需更改，完整记录中保留原因。'
  $('recovery').hidden=!r.base || !r.appended.length
  $('restore').hidden=true
  if ($('recovery').hidden) return
  const extra=r.log.filter(d=>r.appended.includes(d.name) && cell(r.edited,d.i,d.name)!=='')
  const ready=extra.filter(d=>d.code==='missing_note_column').length
  const filled=extra.filter(d=>d.code==='applied').length
  const blocked=extra.length-ready-filled
  $('absentTitle').textContent='新表整列缺失 · '+r.appended.map(shown).join('、')
  $('absentDetail').textContent=(restoring || manualRestore
    ? '已恢复 '+filled+' 格。'
    : '补列后暂时留空。'+ready+' 格可从手填表恢复，含原始版中未改的内容。')+
    (blocked?'另有 '+blocked+' 格身份未通过，仍需核对。':'')+'已有列仍按三表规则处理。'
  $('restore').hidden=manualRestore || !(ready || filled)
  $('restore').textContent=restoring?'撤销本次恢复':'恢复这 '+ready+' 格手填内容'
  $('restore').onclick=()=>{ run(false,!restoring,review); $('recovery').scrollIntoView({block:'nearest'}) }
}
$('qualityView').onclick=()=>show('audit','skipped')

function run(scroll = false, restoring = false, preserved = null) {
  invalidate('')
  for (const [key,input] of inputs) {
    if (input.failure && (key!=='base' || $('three').checked)) {
      invalidate(input.failure,true)
      input.area.focus()
      return
    }
  }
  if (!$('advanced').checked) {
    updatePicker()
    if (selectionIssue) {
      $('settings').open=true
      invalidate(selectionIssue,true)
      $('selectionHint').scrollIntoView({block:'nearest'})
      return
    }
  }
  $('guide').hidden = true
  try {
    let config = preserved?.config ?? $('config').value.replace(/^\uFEFF/,'')
    if (restoring) {
      // Only after the unmodified JSON was accepted by MoonBit. Keep recovery
      // scoped to this preview; changing an input returns to conservative mode.
      const choices=JSON.parse(config)
      choices.restore_missing_notes=true
      config=JSON.stringify(choices)
    }
    const report = JSON.parse(inspect_tables(config,value('edited'),value('fresh'),$('three').checked,value('base')))
    if (report.error) {
      $('settings').open = true
      invalidate(reportError(report.error), true)
    } else {
      if (!restoring && !preserved && preflight(report,config)) return
      result = report
      if (!$('advanced').checked) {
        $('selectionHint').textContent='已完成本次核对。修改表格或列名设置后请重新核对。'
        $('selectionHint').classList.remove('error')
      }
      approved=new Set(report.appended)
      const review=preserved || {config,omitted:[],confirmed:[]}
      showProfile(report,review)
      prepareRows()
      showImpact(report)
      summaries(restoring,!restoring && JSON.parse(config).restore_missing_notes===true,review)
      for (const [key,n] of Object.entries(report.totals)) $(key).textContent = String(n)
      show('csv')
    }
  } catch {
    invalidate('核对失败。请检查文件格式，或使用命令行处理大文件。', true)
  }
  const output = document.querySelector('.output')
  if (scroll && (matchMedia('(max-width:780px)').matches || output.getBoundingClientRect().top < 0)) {
    output.scrollIntoView({block:'start'})
  }
}
function load(name, scroll = false) {
  if (dirty && !confirm('载入示例会替换当前输入，是否继续？')) return
  const example = examples[name]
  for (const [key, input] of inputs) {
    input.revision++
    input.failure=null
    input.original = example[key]
    input.area.value = example[key]
    input.patch=input.range=null
    input.filename.textContent=''
    input.filename.title=''
    input.cached=null
  }
  $('three').checked = Boolean(example.base)
  setLayout(JSON.parse(example.config))
  approved=new Set(JSON.parse(example.config).notes.filter(n=>!readHeader('fresh').names.has(n)))
  $('settings').open=false
  for (const id of Object.keys(examples)) $(id).setAttribute('aria-pressed',String(id === name))
  dirty = false
  sampleLoaded = true
  $('sampleNote').textContent = exampleNotes[name]
  $('sampleNote').hidden = false
  policy()
  run(scroll)
}
field('base','原始版')
field('edited','手填表')
field('fresh','新表')
$('three').onchange = () => { edited(); policy(); schedulePicker(true) }
$('config').oninput = edited
$('run').onclick = () => run(true)
for (const id of Object.keys(examples)) $(id).onclick = () => load(id, true)
for (const button of document.querySelectorAll('[data-tab]')) {
  button.onclick = () => show(button.dataset.tab)
}
$('save').onclick = () => {
  if (result) downloadCSV(names[view],result[view])
}
function downloadCSV(filename,contents) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([contents], {type:'text/csv;charset=utf-8'}))
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
// Prevent a drop outside a file target from replacing the current page.
for (const name of ['dragover','drop']) document.addEventListener(name,event=>{
  if (event.dataTransfer.types.includes('Files')) event.preventDefault()
})
new ResizeObserver(() => {
  if (result) $('scrollTip').hidden = $('preview').scrollWidth <= $('preview').parentElement.clientWidth + 1
}).observe($('preview').parentElement)
load('travel')

// The comparison has no access to the contents of the workbench. All scoring
// uses the two hand-authored answer keys, never the solver's current output.
function setupTrial() {
  const order=$('order')
  let records=[]
  let started,task,method
  function reset() {
    records=[]
    order.selectedIndex=Math.floor(Math.random()*4)
    $('trialResults').replaceChildren()
    $('receipt').hidden=$('again').hidden=$('assignment').hidden=true
    $('trialSetup').hidden=$('startTrial').hidden=false
    $('startTrial').textContent='开始第一轮计时'
    $('phase').textContent=''
  }
  $('tryTrial').onclick=()=>{
    $('trial').open=true
    $('trial').scrollIntoView({block:'start'})
  }
  $('toWorkbench').onclick=()=>{
    $('personal').scrollIntoView({block:'center'})
    $('personal').focus({preventScroll:true})
  }
  $('again').onclick=reset
  $('startTrial').onclick=()=>{
    const i=records.length
    const n=Number(order.value)
    task=trialSet(((n>>1)^i)?'B':'A')
    method=((n%2)^i)?'RowAnchor':'常用方法'
    $('trialSetup').hidden=$('startTrial').hidden=true
    $('assignment').hidden=false
    $('trialFiles').replaceChildren()
    for (const [key,label] of [['base','原始版'],['edited','手填表'],['fresh','新表']]) {
      element('button',$('trialFiles'),'下载'+label).onclick=()=>
        downloadCSV(task.code+'-'+label+'.csv',trialCSV(task[key]))
    }
    $('phase').textContent='第 '+(i+1)+' / 2 轮 · '+task.code+' · '+method+' · 计时中'
    $('trialTask').textContent='用「'+task.header[0]+'」定位，用「'+task.header[1]+'」核对身份，带回「'+task.header[2]+'」。'
    $('toWorkbench').hidden=method!=='RowAnchor'
    $('trialTip').textContent=method==='RowAnchor'?'回到上方「用自己的表格」，勾选「对比原始版本」。下载合并结果后回到这里。':'请用自己平时的工具处理，导出 CSV UTF-8。'
    $('trialQuestion').textContent=task.probe+' 的手填内容为什么不能直接写入？'
    $('cause').value=$('answerFile').value=''
    $('helped').checked=false
    $('trialResults').replaceChildren()
    $('tryTrial').textContent='返回计时任务 ↓'
    started=performance.now()
  }
  function record(score,stop) {
    $('tryTrial').textContent='双轮对照试用 ↓'
    const seconds=Math.round((stop-started)/100)/10
    records.push({task:task.code,method,seconds,helped:$('helped').checked,...score})
    $('answerFile').value=''
    $('trialResults').replaceChildren()
    $('assignment').hidden=true
    if (records.length===1) {
      $('phase').textContent='第一轮已记录。两轮完成后一起显示结果。'
      $('startTrial').textContent='开始第二轮计时'
      $('startTrial').hidden=false
    } else {
      $('phase').textContent='两轮已结束 · 仅反映本次操作，含下载和选文件的时间'
      for (const x of records) {
        const summary=x.status==='abandoned'?'未完成':x.status==='structure'?'表头、行序、编号或凭据与新表不符，未评分':
          '误写 '+x.wrong+' 格，漏改 '+x.missed+' 格，原因判断'+(x.explained?'正确':'有误')
        element('p',$('trialResults'),x.task+' · '+x.method+' · '+x.seconds+' 秒 · '+(x.helped?'有人协助':'独立操作')+' · '+summary)
      }
      $('receipt').hidden=$('again').hidden=false
    }
  }
  $('finishTrial').onclick=async()=>{
    const file=$('answerFile').files[0]
    const cause=$('cause').value
    if (!file || !cause) {
      $('trialResults').textContent='请先选择原因和本轮合并结果。计时仍在继续。'
      return
    }
    const stop=performance.now()
    $('abandon').disabled=$('finishTrial').disabled=true
    try {
      if (file.size>65536) throw Error()
      const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
      const parsed=JSON.parse(preview_csv(text))
      if (parsed.error || parsed.truncated) throw Error()
      record(trialScore(task,parsed.rows,cause),stop)
    } catch {
      $('trialResults').textContent='无法读取这份试用结果。请选择小于 64 KB 的 UTF-8 CSV。计时仍在继续。'
    } finally {
      $('abandon').disabled=$('finishTrial').disabled=false
    }
  }
  $('abandon').onclick=()=>record({status:'abandoned'},performance.now())
  $('receipt').onclick=()=>downloadCSV('trial.csv',trialCSV([
    ['round','task','method','seconds','helped','status','wrong','missed','explained'],
    ...records.map((x,i)=>[i+1,x.task,x.method,x.seconds,x.helped,x.status,x.wrong??'',x.missed??'',x.explained??''])
  ]))
  reset()
}
setupTrial()

// Only anonymous receipts enter this analysis. Discard stale async reads.
let batch=0
$('forget').onclick=()=>{
  batch++
  $('receipts').value=''
  $('summary').replaceChildren()
}
$('receipts').onchange=async()=>{
  const id=++batch, box=$('summary')
  const files=Array.from($('receipts').files)
  box.replaceChildren()
  if (!files.length) return
  if (files.length>200 || files.some(f=>f.size>4096)) {
    box.textContent='请选择最多 200 份记录，每份不超过 4 KB。'
    return
  }
  try {
    const data=await Promise.all(files.map(async f=>new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer())))
    if (id!==batch) return
    const stats=JSON.parse(summarize_trials(JSON.stringify(data)))
    if (stats.error) {
      box.textContent='第 '+stats.error.line+' 份'+(stats.error.message==='duplicate'?'与前面的记录重复':'格式或分数不一致')+'，请核实后重新选择。'
      return
    }
    for (const [label,item] of [['常用方法',stats.usual],['RowAnchor',stats.tool]]) {
      element('p',box,label+' · 独立全对 '+item.independent+'/'+stats.pairs+'，有人协助 '+item.helped+'，未完成 '+item.abandoned+'，结构有误 '+item.structure+'。可评分 '+item.scored+' 轮中，误写 '+item.wrong+' 格，漏改 '+item.missed+' 格，原因答对 '+item.explained+' 轮。')
    }
    const gap=stats.median
    element('strong',box,!stats.timed?'没有两轮都独立全对的记录，不比较耗时。':
      '仅比较两轮都独立全对的 '+stats.timed+' 组。常用方法用时减去 RowAnchor 用时，差值中位数为 '+gap.toFixed(1)+' 秒。')
  } catch {
    if (id===batch) box.textContent='无法读取，请重新选择试用页导出的 UTF-8 CSV。'
  }
}
