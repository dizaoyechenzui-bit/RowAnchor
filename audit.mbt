///|
/// Stable machine-readable codes. A consumer need not parse the Debug output.
pub fn Status::code(self : Status) -> String {
  match self {
    Applied => "applied"
    AlreadyPresent => "already_present"
    Unedited => "unedited"
    NoNote => "no_note"
    EmptySkipped(reason) => "no_note_" + reason.code()
    MissingNoteColumn => "missing_note_column"
    Conflict => "conflict"
    MissingId => "missing_id"
    PlaceholderGuard => "placeholder_guard"
    MissingGuard => "missing_guard"
    MissingTarget => "missing_target"
    MissingBaseline => "missing_baseline"
    DuplicateSource => "duplicate_source"
    DuplicateTarget => "duplicate_target"
    DuplicateBaseline => "duplicate_baseline"
    IdentityChanged => "identity_changed"
  }
}

///|
pub fn Status::needs_review(self : Status) -> Bool {
  match self {
    Applied | AlreadyPresent | Unedited | NoNote | EmptySkipped(_) => false
    _ => true
  }
}

///|
/// Counts refer to cells. Each edited record contributes one decision per note column.
#derive(Eq, Debug, ToJson)
pub(all) struct Totals {
  applied : Int32
  unchanged : Int32
  review : Int32
}

///|
pub fn Report::totals(self : Report) -> Totals {
  let mut review = 0
  let mut applied = 0
  for change in self.changes {
    if change.status.needs_review() {
      review += 1
    } else if change.status == Applied {
      applied += 1
    }
  }
  { applied, unchanged: self.changes.length() - review - applied, review, }
}

///|
/// Produce a review queue with source line numbers, no IDs or annotation text.
/// The caller controls column names; share only if those labels are safe.
pub fn Report::audit_csv(self : Report, review_only~ : Bool = true) -> String {
  let lines = [["column", "edited_line", "fresh_line", "status"]]
  for c in self.changes {
    if !review_only || c.status.needs_review() {
      lines.push([
        c.column,
        c.source_line.to_string(),
        c.target_line.map_or("", n => n.to_string()),
        c.status.code(),
      ])
    }
  }
  encode_csv(lines)
}
