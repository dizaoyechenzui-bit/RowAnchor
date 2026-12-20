// The answer key is specified by hand, independent of the merge algorithm.
// Index, credential, original, edit, new, expected and optional new credential.
export function trialSet(code) {
  const second=code==='B'
  const cases=second ? [
    ['P52','F29','晚场','早场','午场','午场'],
    ['P76','F70','','一排,靠窗','','一排,靠窗'],
    ['P31','F05','带队','','带队',''],
    ['P17','F44','','临时改签','','','F89'],
    ['P26','F75','自取','自取','已退','已退'],
    ['P88','F16','候补','留座','候补','留座'],
    ['P45','F61','','楼上','楼上','楼上'],
    ['P11','F03','隔座','隔座','','']
  ] : [
    ['M37','V03','待取','交班','待取','交班'],
    ['M92','V11','到付','到付','',''],
    ['M45','V10','','送后门','','','V20'],
    ['M16','V07','保温','','保温',''],
    ['M25','V12','按铃','按铃','自取','自取'],
    ['M83','V15','','转寄','转寄','转寄'],
    ['M61','V40','收件','改派','退回','退回'],
    ['M04','V33','','二楼,前台','','二楼,前台']
  ]
  const header=second?['席号','票据','接待备注']:['箱位','运单','派送备注']
  const order=second?[5,1,7,4,0,2,6,3]:[3,6,1,4,7,0,2,5]
  const table=(col,indices)=>[header,...indices.map(i=>{
    const row=cases[i]
    return [row[0],(col>=4 && row[6]) || row[1],row[col]]
  })]
  return {
    code,header,base:table(2,[6,4,0,2,7,3,5,1]),edited:table(3,[0,1,2,3,4,5,6,7]),
    fresh:table(4,order),answer:table(5,order),
    probe:second?'P17':'M61',reason:second?'reused':'conflict'
  }
}

export function trialScore(task,rows,reason) {
  const sameShape=rows.length===task.answer.length && rows.every((row,i)=>
    row.length===3 && row[0]===task.answer[i][0] && row[1]===task.answer[i][1] &&
    (i!==0 || row[2]===task.header[2]))
  if (!sameShape) return {status:'structure'}
  let wrong=0,missed=0
  for (let i=1;i<rows.length;i++) {
    if (rows[i][2]===task.answer[i][2]) continue
    if (rows[i][2]===task.fresh[i][2]) missed++
    else wrong++
  }
  const explained=reason===task.reason
  return {status:wrong || missed || !explained?'incomplete':'pass',wrong,missed,explained}
}

export function trialCSV(rows) {
  return rows.map(row=>row.map(c=>'"'+String(c).replaceAll('"','""')+'"').join(',')).join('\r\n')+'\r\n'
}
