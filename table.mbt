///|
/// All three column groups must be non-empty and pairwise disjoint.
#derive(Eq, Debug)
pub(all) struct Layout {
  keys : Array[String]
  checks : Array[String]
  notes : Array[String]
}

///|
#derive(Eq, Debug)
pub(all) struct Change {
  column : String
  source_line : Int32
  target_line : Int32?
  status : Status
}

///|
pub(all) struct Report {
  csv : String
  changes : Array[Change]
}

///|
priv struct Sheet {
  marked : Array[Bool]
  original_width : Int32
  records : Array[Record]
  columns : Map[String, Int32]
  ids : Array[String]
  witnesses : Array[String]
}

///|
/// Length framing makes ["a|b", "c"] different from ["a", "b|c"].
/// An incomplete tuple is never usable as an identity.
fn tuple(fields : Array[String], indices : Array[Int32]) -> String {
  let text = StringBuilder()
  for i in indices {
    let part = fields[i]
    if blank_identity(part) {
      return ""
    }
    text.write_string(part.length().to_string())
    text.write_char(':')
    text.write_string(part)
  }
  text.to_string()
}

///|
fn sheet(
  input : String,
  spec : Layout,
  label : String,
  tokens : Map[String, Bool],
  append_missing_notes~ : Bool = false,
) -> Result[Sheet, Problem] {
  fn problem(line : Int32, message : String) -> Result[Sheet, Problem] {
    Err({ line, message: label + ": " + message, })
  }
  let records = match decode_csv(input) {
    Err(e) => return problem(e.line, e.message)
    Ok(data) => data
  }
  if records.is_empty() {
    return problem(1, "missing header")
  }
  let columns : Map[String, Int32] = Map([])
  let header = records[0].fields
  for j, name in header {
    if blank_identity(name) {
      return problem(1, "blank header")
    }
    if columns.contains(name) {
      return problem(1, "duplicate header: " + name)
    }
    columns[name] = j
  }
  let seen : Map[String, Bool] = Map([])
  let original_width = header.length()
  for group_index, group in [spec.keys, spec.checks, spec.notes] {
    if group.is_empty() {
      return problem(1, "keys, checks and notes are all required")
    }
    for name in group {
      if seen.contains(name) {
        return problem(1, "column assigned twice: " + name)
      }
      if !columns.contains(name) {
        if !append_missing_notes || group_index != 2 || blank_identity(name) {
          return problem(1, "missing column: " + name)
        }
        columns[name] = header.length()
        header.push(name)
      }
      seen[name] = true
    }
  }
  let keys = spec.keys.map(name => columns[name])
  let checks = spec.checks.map(name => columns[name])
  let marked = []
  let ids = []
  let witnesses = []
  for i = 1; i < records.length(); i = i + 1 {
    let rec = records[i]
    if rec.fields.length() != original_width {
      return problem(rec.line, "inconsistent number of fields")
    }
    // Validate the imported row width before extending our own decoded copy.
    while rec.fields.length() < header.length() {
      rec.fields.push("")
    }
    ids.push(tuple(rec.fields, keys))
    witnesses.push(tuple(rec.fields, checks))
    marked.push(checks.any(j => tokens.contains(marker_key(rec.fields[j]))))
  }
  Ok({ records, columns, ids, witnesses, original_width, marked, })
}

///|
/// Local diagnostic data. Contains private values and must not be used
/// in place of the redacted audit export. Indices include the header at 0.
pub(all) struct Trace {
  impact : Array[BaselineEffect]
  profiles : Map[String, GuardProfile]
  appended : Array[String]
  edited : Array[Record]
  fresh : Array[Record]
  baseline : Array[Record]?
  prior_indices : Array[Int32?]
  target_indices : Array[Int32?]
  output : Array[Array[String]]
  report : Report
}

///|
/// Preserve the fresh file's row order, column order and non-note values.
/// With an unedited baseline supplied, use three-way conflict detection.
/// Opt in to append missing note columns as empty cells on fresh only.
pub fn refresh(
  edited : String,
  fresh : String,
  layout : Layout,
  baseline? : String,
  append_missing_notes~ : Bool = false,
  restore_missing_notes~ : Bool = false,
  guard_placeholders? : Array[String],
  allow_weak_identity~ : Bool = false,
) -> Result[Report, Problem] {
  let preview = trace_refresh(
    edited,
    fresh,
    layout,
    baseline?,
    append_missing_notes~,
    restore_missing_notes~,
    guard_placeholders?,
  )
  match preview {
    Err(e) => Err(e)
    Ok(t) => t.release(allow_weak_identity~)
  }
}

///|
/// Use the same reconciliation pass to retain row provenance for local inspection.
pub fn trace_refresh(
  edited : String,
  fresh : String,
  layout : Layout,
  baseline? : String,
  append_missing_notes~ : Bool = false,
  restore_missing_notes~ : Bool = false,
  guard_placeholders? : Array[String],
  compare_baseline~ : Bool = false,
) -> Result[Trace, Problem] {
  if compare_baseline && baseline is None {
    return Err({ line: 0, message: "compare_baseline requires baseline", })
  }
  if restore_missing_notes && (!append_missing_notes || baseline is None) {
    return Err({
      line: 0,
      message: "restore_missing_notes requires baseline and append_missing_notes",
    })
  }
  let tokens = marker_set(guard_placeholders)
  let src = match sheet(edited, layout, "edited", tokens) {
    Ok(value) => value
    Err(e) => return Err(e)
  }
  let dst = match sheet(fresh, layout, "fresh", tokens, append_missing_notes~) {
    Ok(value) => value
    Err(e) => return Err(e)
  }
  let original = match baseline {
    None => None
    Some(text) =>
      match sheet(text, layout, "baseline", tokens) {
        Err(e) => return Err(e)
        Ok(b) => Some(b)
      }
  }
  let output = dst.records.map(r => r.fields.copy())
  let changes = []
  fn index(data : Sheet) -> Index {
    index_rows(data.ids, data.witnesses, data.marked)
  }
  let left = index(src)
  let right = index(dst)
  let old = original.map(index)
  let proposed : Map[String, Bool] = Map([])
  let links = src.ids.mapi((i, _) => align(left, right, old, i))
  // Optional counterfactual uses the same parsed tables and the same
  // decision engine. A missing or conflicting baseline must not contaminate it.
  let pairs = if compare_baseline {
    src.ids.mapi((i, _) => align(left, right, None, i))
  } else {
    []
  }
  let impact = []
  let appended = []
  for name in layout.notes {
    let a = src.columns[name]
    let b = dst.columns[name]
    let absent = b >= dst.original_width
    if absent {
      appended.push(name)
    }
    let c = original.map_or(0, base => base.columns[name])
    for i, link in links {
      let record = src.records[i + 1]
      let note = record.fields[a]
      // A missing export column gives no evidence of a concurrent deletion.
      // Recovery applies only to synthesized cells after all three identities pass.
      let status = if absent && original is Some(_) && link.blocked is None {
        if note == "" {
          NoNote
        } else if restore_missing_notes {
          Applied
        } else {
          MissingNoteColumn
        }
      } else {
        resolve_cell(
          link,
          note,
          j => dst.records[j + 1].fields[b],
          k => original.unwrap().records[k + 1].fields[c],
          two_way=original is None,
        )
      }
      if compare_baseline && link.target is Some(j) {
        let two = resolve_cell(
          pairs[i],
          note,
          t => dst.records[t + 1].fields[b],
          _ => "",
          two_way=true,
        )
        // A new decision code alone is not a changed cell. Compare values.
        let live = dst.records[j + 1].fields[b]
        if (two == Applied) != (status == Applied) && note != live {
          impact.push(BaselineEffect::{
            decision_index: changes.length(),
            source_line: record.line,
            target_line: dst.records[j + 1].line,
            column: name,
            two_way: two.code(),
            three_way: status.code(),
          })
        }
      }
      if status == Applied || status == MissingNoteColumn {
        proposed[left.witnesses[i]] = true
      }
      if status == Applied && link.target is Some(j) {
        output[j + 1][b] = note
      }
      changes.push(Change::{
        column: name,
        source_line: record.line,
        target_line: link.target.map(j => dst.records[j + 1].line),
        status,
      })
    }
  }
  let profiles : Map[String, GuardProfile] = {
    "edited": profile(left, proposed),
    "fresh": profile(right, proposed),
  }
  if old is Some(o) {
    profiles["base"] = profile(o, proposed)
  }
  Ok({
    profiles,
    impact,
    appended,
    edited: src.records,
    fresh: dst.records,
    baseline: original.map(b => b.records),
    prior_indices: links.map(l => l.prior.map(i => i + 1)),
    target_indices: links.map(l => l.target.map(i => i + 1)),
    output,
    report: { csv: encode_csv(output), changes, },
  })
}
