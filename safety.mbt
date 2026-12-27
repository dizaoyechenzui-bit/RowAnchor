///|
/// Non-sensitive release decision. The labels are table roles, never cell data.
/// A concentrated tuple needs approval only when a proposed edit or column
/// recovery actually relies on it. Ordinary row conflicts stay in the report.
#derive(ToJson, Debug, Eq)
pub(all) struct SafetyCheck {
  confirm_identity : Bool
  affected_tables : Array[String]
  proposed : Int32
  recoverable : Int32
  review : Int32
}

///|
/// Inspect the draft locally. No raw columns or cell contents enter this summary.
pub fn Trace::safety(self : Trace) -> SafetyCheck {
  let affected = []
  for name in ["edited", "fresh", "base"] {
    if self.profiles.get(name) is Some(profile) && profile.risky_groups > 0 {
      affected.push(name)
    }
  }
  let totals = self.report.totals()
  let mut recoverable = 0
  for change in self.report.changes {
    if change.status == MissingNoteColumn {
      recoverable += 1
    }
  }
  {
    confirm_identity: !affected.is_empty(),
    affected_tables: affected,
    proposed: totals.applied,
    recoverable,
    review: totals.review,
  }
}

///|
/// Authorize this draft only. Acknowledging repeated guards cannot bypass a
/// missing ID, changed witness, placeholder or concurrent edit.
pub fn Trace::release(
  self : Trace,
  allow_weak_identity~ : Bool = false,
) -> Result[Report, Problem] {
  if !allow_weak_identity && self.safety().confirm_identity {
    return Err({
      line: 0,
      message: "weak_identity: verify repeated check fields before release",
    })
  }
  Ok(self.report)
}

///|
/// A real output difference relative to filling blanks without a baseline.
/// decision_index is zero-based in report.changes. No cell text is copied.
/// Column names may be sensitive. Keep the trace local.
#derive(ToJson, Debug, Eq)
pub(all) struct BaselineEffect {
  decision_index : Int32
  source_line : Int32
  target_line : Int32
  column : String
  two_way : String
  three_way : String
}
