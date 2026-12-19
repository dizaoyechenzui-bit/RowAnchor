///|
/// One manual annotation on a record. The witness is an independent, stable
/// identity check (e.g. a shipment ID for a reusable dispatch slot).
#derive(Eq, Debug)
pub(all) struct Entry {
  id : String
  witness : String
  note : String
}

///|
#derive(Eq, Debug)
pub(all) enum Status {
  Applied
  AlreadyPresent
  NoNote
  MissingId
  DuplicateSource
  DuplicateTarget
  MissingTarget
  MissingGuard
  IdentityChanged
  Conflict
  Unedited
  MissingBaseline
  DuplicateBaseline
}

///|
/// Each decision refers to zero-based data row positions.
/// A target is present only when a single destination can be identified.
#derive(Eq, Debug)
pub(all) struct Decision {
  source : Int32
  target : Int32?
  status : Status
}

///|
pub(all) struct Plan {
  rows : Array[Entry]
  decisions : Array[Decision]
}

///|
fn positions(rows : Array[Entry]) -> Map[String, Int32] {
  let index : Map[String, Int32] = Map([])
  for i, row in rows {
    if index.contains(row.id) {
      index[row.id] = -1
    } else {
      index[row.id] = i
    }
  }
  index
}

///|
fn match_entry(src : Entry, dest : Entry) -> Status {
  if src.note == "" {
    NoNote
  } else if dest.note == src.note {
    AlreadyPresent
  } else if dest.note != "" {
    Conflict
  } else {
    Applied
  }
}

///|
/// Refresh a single annotation column. Never overwrite a nonempty note.
/// Both arguments remain untouched. Unknown target rows stay in output order.
pub fn carry(previous : Array[Entry], fresh : Array[Entry]) -> Plan {
  project(previous, fresh, match_entry)
}

///|
fn project(
  previous : Array[Entry],
  fresh : Array[Entry],
  resolve : (Entry, Entry) -> Status,
) -> Plan {
  let left = positions(previous)
  let right = positions(fresh)
  let rows = fresh.copy()
  let decisions : Array[Decision] = []
  for i, src in previous {
    let (target, status) : (Int32?, Status) = if src.id.trim().is_empty() {
      (None, MissingId)
    } else if left[src.id] < 0 {
      (None, DuplicateSource)
    } else {
      match right.get(src.id) {
        None => (None, MissingTarget)
        Some(j) if j < 0 => (None, DuplicateTarget)
        Some(j) => {
          let dst = fresh[j]
          let outcome = if src.witness.trim().is_empty() ||
            dst.witness.trim().is_empty() {
            MissingGuard
          } else if src.witness != dst.witness {
            IdentityChanged
          } else {
            resolve(src, dst)
          }
          (Some(j), outcome)
        }
      }
    }
    if target is Some(j) && status == Applied {
      rows[j] = { ..fresh[j], note: src.note, }
    }
    decisions.push({ source: i, target, status, })
  }
  { rows, decisions, }
}
