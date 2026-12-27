#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { apply_notes, apply_edits } from './_build/js/release/build/bridge/bridge.js'
import { headerRisks, visibleName } from './web/safety.mjs'
import { join } from 'node:path'

const help = `node rowanchor.mjs --layout settings.json --edited notes.csv --fresh export.csv
                    (--check | --out NEW_DIRECTORY) [--base original.csv]
UTF-8 only. No files are sent or overwritten. --check prints counts without writing files.
--profile prints identity counts, release decision and appended names to stderr.
--allow-weak-identity confirms repeated identity checks for this invocation only.
--allow-similar-headers accepts distinct but lookalike column names.
--allowed-added JSON_ARRAY restricts new columns to the exact names in the list.
Exit codes: 0 clean, 2 error, 3 review required, 4 identity approval needed (no output).`

function read(path) {
  return new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(readFileSync(path))
}

function main() {
  const { values: opts, tokens } = parseArgs({
    tokens: true,
    options: {
      profile:{type:'boolean'}, 'allow-weak-identity':{type:'boolean'}, 'allow-similar-headers':{type:'boolean'}, 'allowed-added':{type:'string'},
      layout: {type: 'string'}, edited: {type: 'string'}, fresh: {type: 'string'},
      out: {type: 'string'}, check: {type: 'boolean'}, base: {type: 'string'}, help: {type: 'boolean', short: 'h'}
    }
  })
  const seen = new Set()
  for (const token of tokens) {
    if (token.kind !== 'option') continue
    if (seen.has(token.name)) throw Error('Repeated option --' + token.name)
    seen.add(token.name)
  }
  if (opts.help) {
    console.log(help)
    return 0
  }
  if (Boolean(opts.check) === (opts.out !== undefined) || opts.out === '') {
    throw Error('Choose one of --check or --out NEW_DIRECTORY')
  }
  for (const key of ['layout', 'edited', 'fresh']) {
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

  const spec=JSON.parse(layout)
  const risk=headerRisks(report.headers,[...spec.keys,...spec.checks,...spec.notes])
  if (risk.length && !opts['allow-similar-headers']) {
    const labels=risk.flat().map(c=>c.sheet+'['+(c.index+1)+'] '+visibleName(c.name))
    throw Error('Similar headers: '+JSON.stringify(labels)+'; check names before using --allow-similar-headers')
  }
  if (opts['allowed-added']!==undefined) {
    const allowed=JSON.parse(opts['allowed-added'])
    if (!Array.isArray(allowed) || !allowed.every(n=>typeof n==='string')) throw Error('--allowed-added requires a JSON string array')
    const more=report.appended.filter(n=>!allowed.includes(n))
    if (more.length) throw Error('Unapproved added columns: '+JSON.stringify(more))
  }
  if (opts.profile) console.error(JSON.stringify({profiles:report.profiles,appended:report.appended,safety:report.safety}))
  else if (Object.values(report.profiles).some(p=>p.weak)) console.error('Repeated identity checks: use --profile to inspect counts.')
  if (report.safety.confirm_identity && !opts['allow-weak-identity']) {
    if (!opts.profile) console.error('RowAnchor: weak_identity in '+report.safety.affected_tables.join(', ')+
      '. Verify the check columns or explicitly confirm with --allow-weak-identity. No files written.')
    return 4
  }
  const receipt = JSON.stringify(report.totals)
  if (!opts.check) {
    // Create an exclusive output directory only after all inputs validate.
    // Write the receipt last so consumers can detect interrupted writes.
    mkdirSync(opts.out, {mode: 0o700})
    const put = (name, data) =>
      writeFileSync(join(opts.out, name), data, {mode: 0o600, flag: 'wx'})
    put('refreshed.csv', report.csv)
    put('review.csv', report.review)
    put('audit.csv', report.audit)
    put('totals.json', receipt + '\n')
  }
  console.log(receipt)
  return report.totals.review ? 3 : 0
}

try {
  process.exitCode = main()
} catch (error) {
  console.error('RowAnchor:', error.message)
  process.exitCode = 2
}
