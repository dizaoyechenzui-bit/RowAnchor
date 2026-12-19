///|
/// Reapply only edits made after a baseline export. A user may deliberately
/// clear a note. If the live note has also changed, neither wins silently.
/// Rows absent from edited are left alone; removal is never a delete request.
pub fn rebase(
  baseline : Array[Entry],
  edited : Array[Entry],
  fresh : Array[Entry],
) -> Plan {
  let before = positions(baseline)
  project(edited, fresh, (src, dst) => {
    match before.get(src.id) {
      None => MissingBaseline
      Some(i) if i < 0 => DuplicateBaseline
      Some(i) => {
        let base = baseline[i]
        if base.witness.trim().is_empty() {
          MissingGuard
        } else if base.witness != src.witness {
          IdentityChanged
        } else if src.note == base.note {
          Unedited
        } else if src.note == dst.note {
          AlreadyPresent
        } else if base.note == dst.note {
          Applied
        } else {
          Conflict
        }
      }
    }
  })
}
