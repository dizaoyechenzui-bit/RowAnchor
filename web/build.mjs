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
const comparePlatform = process.argv.includes('--compare-platform')
if (verify || comparePlatform || process.argv.includes('--snapshot')) {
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
  if (comparePlatform) {
    // Windows must reproduce the entire release. On another compiler host,
    // isolate the generated JS and compare every other byte, including notices.
    const separate = text => {
      const modules = [...text.matchAll(/data:text\/javascript;base64,([A-Za-z0-9+/=]+)/g)]
      if (modules.length !== 1) throw Error('Expected exactly one MoonBit module')
      return [text.replace(modules[0][0],''), Buffer.from(modules[0][1],'base64').toString('utf8')]
    }
    const [published, a] = separate(readFileSync(file,'utf8'))
    const [rebuilt, b] = separate(snapshot)
    if (published !== rebuilt) throw Error('Offline page differs outside the generated module')
    // rc3 on Windows prints powers as 1e+012; Linux prints 1e+12.
    // Accept only this spelling change inside numeric literals of these
    // two generated core tables. Never rewrite user strings or shipped JS.
    const powers = source => source.replace(
      /^var _M0FPC(?:28internal7strconv5table|14json12pow10__table) = \[[0-9e+., ]+\];$/gm,
      line => line.replace(/\b1e\+0(\d\d)\b/g,'1e+$1'))
    if (powers(a) !== powers(b)) throw Error('Generated JS differs beyond core exponent spelling')
    console.log('Verified offline HTML and compiled JS. Host length delta:',a.length-b.length)
  } else if (verify) {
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
