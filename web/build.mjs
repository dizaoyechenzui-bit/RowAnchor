import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
function example(name, base = false) {
  const get = path => read('../examples/' + name + '/' + path)
  return {
    config: get('layout.json').trim(), edited: get('edited.csv'),
    fresh: get('fresh.csv'), base: base ? get('base.csv') : ''
  }
}
const bridge = read('../_build/js/release/build/bridge/bridge.js')
const moduleURL = 'data:text/javascript;base64,' + Buffer.from(bridge).toString('base64')
const cases = JSON.stringify({
  travel: example('travel'),
  stock: example('stock', true),
  handover: example('handover', true),
  cuts: example('cuts')
})
  .replaceAll('<', '\\u003c')
const html = read('./index.html')
  .replace('/* STYLE */', () => read('./style.css'))
  .replace('/* ENTRY */', () => read('./app.mjs')
    .replace("import {trialSet, trialScore, trialCSV} from './trial.mjs'", () => read("./trial.mjs"))
    .replace("import {headerRisks, visibleName, editCSV, difference} from './safety.mjs'", () => read("./safety.mjs"))
    .replace("'rowanchor:bridge'", () => JSON.stringify(moduleURL))
    .replace('/* EXAMPLES */ null', () => cases))
const dist = new URL('../dist/', import.meta.url)
mkdirSync(dist, {recursive: true})
writeFileSync(new URL('RowAnchor.html', dist), html)
console.log('Open dist/RowAnchor.html in a modern browser. No server required.')

// Only release snapshots are checked in. Include the notices from the SDK
// actually used to compile this copy of the MoonBit runtime and standard library.
const verify = process.argv.includes('--verify')
if (verify || process.argv.includes('--snapshot')) {
  const core = join(process.env.MOON_HOME || join(homedir(), '.moon'), 'lib', 'core')
  const notices = [
    read('../LICENSE'), 'MoonBit core',
    ...['LICENSE', 'NOTICE'].map(file => readFileSync(join(core, file), 'utf8'))
  ].join('\n\n').replaceAll('\r\n','\n').replace(/[ \t]+$/gm,'')
    .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  const legal = '<details><summary>开源许可与第三方声明</summary>' +
    '<pre style="white-space:pre-wrap;overflow-wrap:anywhere">' + notices + '</pre></details>'
  const snapshot = html.replace('</main>', () => legal + '\n</main>')
  const folder = new URL('../demo/', import.meta.url)
  const file = new URL('RowAnchor.html', folder)
  if (verify) {
    if (readFileSync(file,'utf8') !== snapshot) {
      throw Error('Snapshot differs. Check SDK version, then run npm run snapshot and inspect the diff.')
    }
    console.log('Verified demo/RowAnchor.html byte for byte.')
  } else {
    mkdirSync(folder, {recursive:true})
    writeFileSync(file, snapshot)
    console.log('Release copy written to demo/RowAnchor.html.')
  }
}
