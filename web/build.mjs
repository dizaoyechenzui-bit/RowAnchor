import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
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
  cuts: example('cuts')
})
  .replaceAll('<', '\\u003c')
const html = read('./index.html')
  .replace('/* STYLE */', () => read('./style.css'))
  .replace('/* ENTRY */', () => read('./app.mjs')
    .replace("'rowanchor:bridge'", () => JSON.stringify(moduleURL))
    .replace('/* EXAMPLES */ null', () => cases))
const dist = new URL('../dist/', import.meta.url)
mkdirSync(dist, {recursive: true})
writeFileSync(new URL('RowAnchor.html', dist), html)
console.log('Open dist/RowAnchor.html in a modern browser. No server required.')
