// Compare two policies on the exact offline trial inputs. No participant data.
import {apply_notes,apply_edits,preview_csv} from '../_build/js/release/build/bridge/bridge.js'
import {trialSet,trialCSV,trialScore} from '../web/trial.mjs'

export function replay(code) {
  const task=trialSet(code)
  const [id,check,note]=task.header
  const spec=JSON.stringify({keys:[id],checks:[check],notes:[note]})
  const [base,edited,fresh]=[task.base,task.edited,task.fresh].map(trialCSV)
  return [apply_notes(spec,edited,fresh),apply_edits(spec,base,edited,fresh)].map((out,i)=>{
    const report=JSON.parse(out)
    if (report.error) throw Error(report.error.message)
    const rows=JSON.parse(preview_csv(report.csv)).rows
    const {wrong,missed}=trialScore(task,rows,undefined)
    return {code,tables:i+2,rows:rows.length-1,wrong,missed,
            matches:rows.length-1-wrong-missed,review:report.totals.review}
  })
}
for (const code of ['A','B']) console.log(JSON.stringify(replay(code)))
