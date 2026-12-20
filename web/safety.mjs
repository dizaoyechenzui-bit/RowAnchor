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
