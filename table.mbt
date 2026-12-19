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
    if part.trim().is_empty() {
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
    if name.trim().is_empty() {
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
        if !append_missing_notes || group_index != 2 || name.trim().is_empty() {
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
  }
  Ok({ records, columns, ids, witnesses, })
}

///|
fn column(data : Sheet, name : String) -> Array[Entry] {
  let slot = data.columns[name]
  data.ids.mapi((i, id) => {
    let witness = data.witnesses[i]
    let note = data.records[i + 1].fields[slot]
    Entry::{ id, witness, note, }
  })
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
) -> Result[Report, Problem] {
  let src = match sheet(edited, layout, "edited") {
    Ok(value) => value
    Err(e) => return Err(e)
  }
  let dst = match sheet(fresh, layout, "fresh", append_missing_notes~) {
    Ok(value) => value
    Err(e) => return Err(e)
  }
  let original = match baseline {
    None => None
    Some(text) =>
      match sheet(text, layout, "baseline") {
        Err(e) => return Err(e)
        Ok(b) => Some(b)
      }
  }
  let output = dst.records.map(r => r.fields.copy())
  let changes = []
  for name in layout.notes {
    let a = column(src, name)
    let b = column(dst, name)
    let plan = match original {
      None => carry(a, b)
      Some(base) => rebase(column(base, name), a, b)
    }
    for d in plan.decisions {
      if d.status == Applied && d.target is Some(j) {
        output[j + 1][dst.columns[name]] = plan.rows[j].note
      }
      changes.push(Change::{
        column: name,
        source_line: src.records[d.source + 1].line,
        target_line: d.target.map(j => dst.records[j + 1].line),
        status: d.status,
      })
    }
  }
  Ok({ csv: encode_csv(output), changes, })
}
