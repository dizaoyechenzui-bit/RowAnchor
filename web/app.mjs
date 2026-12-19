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
  const input = {area, block, original:null, revision:0}
  inputs.set(key,input)
  area.oninput = () => {
    input.original = null
    input.revision++
    edited()
  }
  file.onchange = async () => {
    const selected = file.files[0]
    file.value = ''
    if (!selected) return
    const version = ++input.revision
    edited()
    reading++
    $('run').disabled = true
    try {
      const bytes = await selected.arrayBuffer()
      if (version !== input.revision) return
      input.original = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes)
      area.value = input.original
      invalidate('已读取' + title + '。请核对列名设置，再运行。')
    } catch {
      if (version === input.revision) {
        input.original = null
        area.value = ''
        invalidate(title + '读取失败，请选择 UTF-8 编码的 CSV。',true)
      }
    } finally {
      reading--
      $('run').disabled = reading !== 0
    }
  }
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
}
function run(scroll = false) {
  invalidate('')
  try {
    const config = $('config').value.replace(/^\uFEFF/,'')
    const report = JSON.parse($('three').checked
      ? apply_edits(config, value('base'),value('edited'),value('fresh'))
      : apply_notes(config, value('edited'),value('fresh')))
    if (report.error) {
      const {line,message} = report.error
      $('settings').open = true
      invalidate((line ? '第 ' + line + ' 行 · ' : '列名设置有误 · ') + message, true)
    } else {
      result = report
      for (const [key,n] of Object.entries(report.totals)) $(key).textContent = String(n)
      show('csv')
    }
  } catch {
    invalidate('核对失败。请检查文件格式，或使用命令行处理大文件。', true)
  }
  if (scroll && matchMedia('(max-width:780px)').matches) {
    document.querySelector('.output').scrollIntoView({block:'start'})
  }
}
function load(name) {
  if (dirty && !confirm('载入示例会替换当前输入，是否继续？')) return
  const example = examples[name]
  for (const [key, input] of inputs) {
    input.revision++
    input.original = example[key]
    input.area.value = example[key]
  }
  $('config').value = example.config
  $('three').checked = Boolean(example.base)
  for (const id of Object.keys(examples)) $(id).setAttribute('aria-pressed',String(id === name))
  dirty = false
  $('sampleNote').textContent = exampleNotes[name]
  $('sampleNote').hidden = false
  policy()
  run()
}
field('base','原始版')
field('edited','手填表')
field('fresh','新表')
$('three').onchange = () => { edited(); policy() }
$('config').oninput = edited
$('run').onclick = () => run(true)
for (const id of Object.keys(examples)) $(id).onclick = () => load(id)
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
load('travel')
