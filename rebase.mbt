///|
/// Reapply only edits made after a baseline export. A user may deliberately
/// clear a note. If the live note has also changed, neither wins silently.
/// Rows absent from edited are left alone; removal is never a delete request.
pub fn rebase(
  baseline : Array[Entry],
  edited : Array[Entry],
  fresh : Array[Entry],
  guard_placeholders? : Array[String],
) -> Plan {
  project(edited, fresh, Some(baseline), guard_placeholders)
}
