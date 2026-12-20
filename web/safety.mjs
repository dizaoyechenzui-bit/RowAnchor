// Comparison here is ONLY for warnings. It must never choose a match.
const hiddenHeader = /[\p{Default_Ignorable_Code_Point}\p{Cf}\u2800]/gu

function fingerprint(name) {
  return name.replace(hiddenHeader,'').normalize('NFKC').toLowerCase().replace(/\s+/gu,'')
}

export function visibleName(name) {
  return name.replace(hiddenHeader, ch=>'⟨U+'+ch.codePointAt(0).toString(16).toUpperCase()+'⟩')
    .replace(/\s/gu, ch=>ch===' '?'␠':ch==='\t'?'⇥':ch==='\n'?'↵':ch==='\r'?'␍':
      '⟨U+'+ch.codePointAt(0).toString(16).toUpperCase()+'⟩')
}

export function headerRisks(headers, selected) {
  const selectedKeys=new Set(selected.map(fingerprint))
  const groups=new Map()
  for (const [sheet,names] of Object.entries(headers)) {
    names.forEach((name,index)=>{
      const key=fingerprint(name)
      if (!selectedKeys.has(key)) return
      if (!groups.has(key)) groups.set(key,[])
      groups.get(key).push({sheet,index,name})
    })
  }
  return [...groups.values()].filter(group=>new Set(group.map(c=>c.name)).size>1)
}

// Browser offsets are UTF-16 positions in an LF-only view. Splice only the
// changed range into the raw import so other fields keep their exact bytes.
export function editCSV(raw,next,selection) {
  if (raw==null || !raw.includes('\r')) return next
  const old=raw.replace(/\r\n?/g,'\n')
  if (old===next) return raw
  let start=selection?.[0] ?? 0
  let tail=old.length-(selection?.[1] ?? old.length)
  if (!selection || start+tail>next.length ||
      !next.startsWith(old.slice(0,start)) || !next.endsWith(old.slice(old.length-tail))) {
    // Undo, autocomplete and IME replacements need not use the selection.
    start=0
    tail=0
    const limit=Math.min(next.length,old.length)
    while (start<limit && old[start]===next[start]) start++
    while (start+tail<limit && old[old.length-1-tail]===next[next.length-1-tail]) tail++
  }
  function offset(pos) {
    let i=0
    while (pos-- > 0) {
      if (raw[i]==='\r' && raw[i+1]==='\n') i++
      i++
    }
    return i
  }
  const prefix=raw.slice(0,offset(start))
  const suffix=raw.slice(offset(old.length-tail))
  const patch=next.slice(start,next.length-tail)
  // A lone CR meeting LF at the splice would collapse two visible breaks.
  const join=(a,b)=>a.endsWith('\r') && b.startsWith('\n') ? a+'\n'+b : a+b
  return join(join(prefix,patch),suffix)
}

export function difference(a,b) {
  if (a===b) return ''
  const left=Array.from(a), right=Array.from(b)
  let i=0
  while (left[i]===right[i]) i++
  const describe=chars=>chars.length===i?'已结束':chars.slice(i,i+3).map(c=>
    visibleName(c)+' (U+'+c.codePointAt(0).toString(16).toUpperCase().padStart(4,'0')+')').join(' ')
  const why=a.normalize('NFC')===b.normalize('NFC')?'同形字符的组合方式不同。':
    a.normalize('NFKC')===b.normalize('NFKC')?'字符的宽度或兼容形式不同。':''
  return why+'从第 '+(i+1)+' 个字符开始不同。手填表 '+describe(left)+'，对照表 '+describe(right)
}
