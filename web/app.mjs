import {apply_notes, apply_edits, preview_csv} from 'rowanchor:bridge'

const examples = /* EXAMPLES */ null
const exampleNotes = {
  travel: '东区 007 的行程没变，集合地点跟到新位置。西区 007 换了行程，旧备注不会带过去。',
  stock: 'A1 的备注被主动清空。C5 的两次修改不同，保留新表的“已出库”。',
  cuts: '新表缺少审片列，已补上“修改意见”和“复核人”。S02 更换了素材版本，S04 被删，旧意见都留待核对。'
}
const $ = id => document.getElementById(id)
const messages = new Map(Object.entries({
  applied: '已写入', unedited: '人工未改', no_note: '原备注为空',
  already_present: '新版已有相同内容', conflict: '备注冲突，保留新版',
  missing_id: '编号不全', missing_guard: '核对字段不全',
  missing_target: '新版已无此行', missing_baseline: '原始版无此行',
  duplicate_source: '手填表编号重复', duplicate_target: '新表编号重复',
  duplicate_baseline: '原始版编号重复', identity_changed: '核对字段不符'
}))
const normal = new Set(['already_present','unedited','no_note'])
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
  result = null
  $('results').hidden = true
  $('preview').replaceChildren()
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
  // Textareas normalize CRLF. Keep the original file until the user types.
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
  area.oninput = () => {
    input.original = null
    input.revision++
    filename.textContent=''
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
      invalidate('请一次拖入一个 CSV 文件。',true)
      return
    }
    acceptFile(e.dataTransfer.files[0])
  }
  async function acceptFile(selected) {
    if (/\.(xlsx?|xlsm|ods)$/i.test(selected.name)) {
      invalidate('请先将工作表另存为 CSV UTF-8，再读取。原来的输入未改变。',true)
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
      input.original=raw
      area.value=raw
      filename.textContent=selected.name
      filename.title=selected.name
      input.cached=null
      schedulePicker(true)
      const next = $('advanced').checked ? '请检查手动配置。' : selectionIssue || '请确认所选列的用途。'
      invalidate('已读取' + title + '。' + next)
    } catch {
      if (version===input.revision) {
        invalidate(title+'读取失败，请选择非空的 UTF-8 CSV 文件。'+(area.value?'保留了之前的输入。':''),true)
      }
    } finally {
      reading--
      $('run').disabled=reading!==0
    }
  }
}
function startImport(key) {
  if (!sampleLoaded) return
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
    ? '与手填前的原始版相比，只同步你改过的内容，包括主动清空。'
    : '只补齐新表的空白备注。可粘贴 CSV，或读取本机 UTF-8 文件。'
}
function value(key) {
  const input = inputs.get(key)
  return input.original ?? input.area.value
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

function switchMode() {
  $('rawConfig').hidden = !$('advanced').checked
  $('selection').hidden = $('advanced').checked
  if ($('advanced').checked) $('settingsHint').textContent = '手动配置'
  else updatePicker()
}

function setLayout(spec) {
  $('advanced').checked = false
  $('append').checked = spec.append_missing_notes === true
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
  if (error) throw new Error(input.title + '第 ' + error.line + ' 行的 CSV 引号格式有误。')
  const [header, example = []] = rows
  if (!header?.length || header.some(name=>!name.trim())) throw new Error(input.title+'有空列名，请补齐表头。')
  const names = new Set(header)
  if (header.length !== names.size) throw new Error(input.title+'有重名的列，请先改成不同的列名。')
  if (names.size<2 && header[0].includes('\t')) throw new Error('请从表格软件另存为 CSV UTF-8 文件后读取。')
  input.cached = {header,example,names,revision:input.revision}
  return input.cached
}
function describeChoice(editedNames, liveNames, beforeNames) {
  const spec = {keys:[],checks:[],notes:[]}
  for (const name of editedNames) {
    const use=roles.get(name)
    if (use && use!=='ignore') spec[use].push(name)
  }
  if ($('append').checked) spec.append_missing_notes=true
  $('config').value=JSON.stringify(spec)
  const required = ['keys','checks','notes'].filter(group=>!spec[group].length)
  const missing = [...spec.keys,...spec.checks,...($('append').checked ? [] : spec.notes)]
    .filter(name=>!liveNames.has(name))
  const noBase = beforeNames && [...spec.keys,...spec.checks,...spec.notes].find(name=>!beforeNames.has(name))
  let message=''
  if (noBase) message='原始版中缺少“'+noBase+'”，请检查表头或调整用途。'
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
  $('appendOption').hidden=true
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
      element('b',left,name).title=name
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
$('advanced').onchange=()=>{edited();switchMode()}
$('append').onchange=()=>{
  edited()
  if (currentHeaders.length) describeChoice(...currentHeaders)
}

function show(tab) {
  if (!result) return
  view = tab
  for (const button of document.querySelectorAll('[data-tab]')) {
    button.setAttribute('aria-pressed', String(tab === button.dataset.tab))
  }
  const {rows, truncated} = JSON.parse(preview_csv(result[tab]))
  const grid = $('preview')
  grid.replaceChildren()
  const header = element('tr', element('thead', grid))
  const columns = tab === 'csv' ? rows[0] : ['备注列','手填表行','新表行','判定']
  for (const name of columns) element('th',header,name).scope = 'col'
  const body = element('tbody',grid)
  for (const row of rows.slice(1)) {
    const tr = element('tr',body)
    for (const [i,text] of row.entries()) {
      const cell = element('td',tr,text)
      if (tab !== 'csv' && i === 3) {
        cell.textContent = messages.get(text) ?? text
        cell.title = text
        if (text === 'applied') cell.className = 'written'
        else if (!normal.has(text)) cell.className = 'flagged'
      } else if (text === '') {
        cell.className = 'empty'
        cell.textContent = '—'
        cell.title = '空值'
      }
    }
  }
  if (rows.length === 1) {
    const empty = element('td',element('tr',body),tab === 'review' ? '全部通过，无待核对项。' : '只有表头。')
    empty.colSpan = columns.length
  }
  grid.parentElement.scrollTop = 0
  grid.parentElement.scrollLeft = 0
  const info = tab === 'csv' ? '保留新表顺序。「—」表示空值，不会写进文件。'
    : '行号按原 CSV 的实际行数计算，表头为第 1 行。下载保留英文判定码。'
  $('caption').textContent = (truncated ? '只预览前 100 条，下载包含全部记录。' : '') + info
  $('save').textContent = '下载 ' + names[tab] + ' ↓'
  $('results').hidden = false
  $('scrollTip').hidden = grid.scrollWidth <= grid.parentElement.clientWidth + 1
}
function reportError({line, message}) {
  const labels = {edited:'手填表', fresh:'新表', baseline:'原始版'}
  const match = /^(edited|fresh|baseline): (.*)$/.exec(message)
  const label = match ? labels[match[1]] : '列名设置'
  const messageText = match ? match[2] : message
  const translations = new Map([
    ['inconsistent number of fields','这一行的列数和表头不同，请检查逗号和引号。'],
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
function run(scroll = false) {
  invalidate('')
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
    const config = $('config').value.replace(/^\uFEFF/,'')
    const report = JSON.parse($('three').checked
      ? apply_edits(config, value('base'),value('edited'),value('fresh'))
      : apply_notes(config, value('edited'),value('fresh')))
    if (report.error) {
      $('settings').open = true
      invalidate(reportError(report.error), true)
    } else {
      result = report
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
    input.original = example[key]
    input.area.value = example[key]
    input.filename.textContent=''
    input.filename.title=''
    input.cached=null
  }
  $('three').checked = Boolean(example.base)
  setLayout(JSON.parse(example.config))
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
  if (!result) return
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([result[view]], {type:'text/csv;charset=utf-8'}))
  link.download = names[view]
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
