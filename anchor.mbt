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
  EmptySkipped(Status)
  MissingNoteColumn
  MissingId
  DuplicateSource
  DuplicateTarget
  MissingTarget
  MissingGuard
  PlaceholderGuard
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
priv struct Index {
  marked : Array[Bool]
  ids : Array[String]
  witnesses : Array[String]
  positions : Map[String, Int32]
}

///|
fn index_rows(
  ids : Array[String],
  witnesses : Array[String],
  marked : Array[Bool],
) -> Index {
  let positions : Map[String, Int32] = Map([])
  for i, id in ids {
    positions[id] = if positions.contains(id) { -1 } else { i }
  }
  { ids, witnesses, positions, marked, }
}

///|
fn index_entries(rows : Array[Entry], tokens : Map[String, Bool]) -> Index {
  index_rows(
    rows.map(e => e.id),
    rows.map(e => e.witness),
    rows.map(e => tokens.contains(marker_key(e.witness))),
  )
}

///|
/// Align once per source row, independently of the number of annotation columns.
/// Never expose an arbitrary target for a duplicate key.
priv struct Link {
  target : Int32?
  prior : Int32?
  blocked : Status?
}

///|
fn align(src : Index, dst : Index, base : Index?, i : Int32) -> Link {
  let id = src.ids[i]
  let witness = src.witnesses[i]
  fn stop(status : Status) -> Link {
    { target: None, prior: None, blocked: Some(status), }
  }
  if blank_identity(id) {
    return stop(MissingId)
  }
  if src.positions[id] < 0 {
    return stop(DuplicateSource)
  }
  guard dst.positions.get(id) is Some(j) else { return stop(MissingTarget) }
  if j < 0 {
    return stop(DuplicateTarget)
  }
  let target = Some(j)
  let check = dst.witnesses[j]
  if src.marked[i] || dst.marked[j] {
    return { target, prior: None, blocked: Some(PlaceholderGuard), }
  }
  if blank_identity(witness) || blank_identity(check) {
    return { target, prior: None, blocked: Some(MissingGuard), }
  }
  if witness != check {
    return { target, prior: None, blocked: Some(IdentityChanged), }
  }
  guard base is Some(old) else {
    return { target, prior: None, blocked: None, }
  }
  guard old.positions.get(id) is Some(k) else {
    return { target, prior: None, blocked: Some(MissingBaseline), }
  }
  if k < 0 {
    return { target, prior: None, blocked: Some(DuplicateBaseline), }
  }
  let prior = Some(k)
  let blocked = if old.marked[k] {
    Some(PlaceholderGuard)
  } else if blank_identity(old.witnesses[k]) {
    Some(MissingGuard)
  } else if old.witnesses[k] != witness {
    Some(IdentityChanged)
  } else {
    None
  }
  { target, prior, blocked, }
}

///|
fn resolve_cell(
  link : Link,
  note : String,
  live : (Int32) -> String,
  before : (Int32) -> String,
  two_way~ : Bool,
) -> Status {
  if link.blocked is Some(reason) {
    // Only a two-way empty annotation is provably non-actionable.
    // Keep the identity diagnostic for the full audit trail.
    if two_way && note == "" {
      return EmptySkipped(reason)
    }
    return reason
  }
  guard link.target is Some(j) else { return MissingTarget }
  let expected = link.prior.map_or("", before)
  if note == expected {
    if link.prior is None {
      NoNote
    } else {
      Unedited
    }
  } else if note == live(j) {
    AlreadyPresent
  } else if expected != live(j) {
    Conflict
  } else {
    Applied
  }
}

///|
/// Refresh a single annotation column. Never overwrite a nonempty note.
pub fn carry(
  previous : Array[Entry],
  fresh : Array[Entry],
  guard_placeholders? : Array[String],
) -> Plan {
  project(previous, fresh, None, guard_placeholders)
}

///|
fn project(
  previous : Array[Entry],
  fresh : Array[Entry],
  baseline : Array[Entry]?,
  custom : Array[String]?,
) -> Plan {
  let tokens = marker_set(custom)
  let src = index_entries(previous, tokens)
  let dst = index_entries(fresh, tokens)
  let old = baseline.map(rows => index_entries(rows, tokens))
  let rows = fresh.copy()
  let decisions : Array[Decision] = []
  for i, entry in previous {
    let link = align(src, dst, old, i)
    let status = resolve_cell(
      link,
      entry.note,
      j => fresh[j].note,
      k => baseline.unwrap()[k].note,
      two_way=baseline is None,
    )
    if status == Applied && link.target is Some(j) {
      rows[j] = { ..fresh[j], note: entry.note, }
    }
    decisions.push({ source: i, target: link.target, status, })
  }
  { rows, decisions, }
}
