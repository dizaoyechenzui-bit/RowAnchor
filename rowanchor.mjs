#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { apply_notes, apply_edits } from './_build/js/release/build/bridge/bridge.js'
import { join } from 'node:path'

const help = `node rowanchor.mjs --layout settings.json --edited notes.csv --fresh export.csv
                    --out NEW_DIRECTORY [--base original.csv]
UTF-8 only. No files are sent or overwritten.
Exit codes: 0 clean, 2 error, 3 results written with review items.`

function read(path) {
  return new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(readFileSync(path))
}

function main() {
  const { values: opts } = parseArgs({
    options: {
      layout: {type: 'string'}, edited: {type: 'string'}, fresh: {type: 'string'},
      out: {type: 'string'}, base: {type: 'string'}, help: {type: 'boolean', short: 'h'}
    }
  })
  if (opts.help) {
    console.log(help)
    return 0
  }
  for (const key of ['layout', 'edited', 'fresh', 'out']) {
    if (!opts[key]) throw Error('Missing --' + key + '\n' + help)
  }
  const layout = read(opts.layout).replace(/^\uFEFF/, '')
  const edited = read(opts.edited)
  const fresh = read(opts.fresh)
  const report = JSON.parse(opts.base === undefined
    ? apply_notes(layout, edited, fresh)
    : apply_edits(layout, read(opts.base), edited, fresh))
  if (report.error) {
    const {line, message} = report.error
    throw Error((line ? 'Line ' + line + ' ' : '') + JSON.stringify(message))
  }

  // Create an exclusive output directory only after all inputs validate.
  // Write the receipt last so consumers can detect interrupted writes.
  mkdirSync(opts.out, {mode: 0o700})
  const put = (name, data) =>
    writeFileSync(join(opts.out, name), data, {mode: 0o600, flag: 'wx'})
  put('refreshed.csv', report.csv)
  put('review.csv', report.review)
  put('audit.csv', report.audit)
  const receipt = JSON.stringify(report.totals)
  put('totals.json', receipt + '\n')
  console.log(receipt)
  return report.totals.review ? 3 : 0
}

try {
  process.exitCode = main()
} catch (error) {
  console.error('RowAnchor:', error.message)
  process.exitCode = 2
}
