///|
fn error_json(line : Int32, message : String) -> String {
  let error : Json = {
    "line": @json.to_json(line),
    "message": @json.to_json(message),
  }
  let out : Json = { "error": error }
  out.stringify()
}

///|
fn execute(
  config : String,
  edited : String,
  fresh : String,
  baseline : String?,
) -> String {
  let raw = @json.parse(config, reject_duplicate_keys=true) catch {
    _ => return error_json(0, "invalid or duplicate JSON settings")
  }
  guard raw is Object(options) else {
    return error_json(0, "settings must be an object")
  }
  let append_missing_notes = match options.get("append_missing_notes") {
    None | Some(False) => false
    Some(True) => true
    _ => return error_json(0, "append_missing_notes must be a boolean")
  }
  options.remove("append_missing_notes")
  let fields : Map[String, Array[String]] = @json.from_json(raw) catch {
    _ => return error_json(0, "settings must be arrays of column names")
  }
  guard fields is { "keys": keys, "checks": checks, "notes": notes, .. } &&
    fields.length() == 3 else {
    return error_json(
      0, "expected keys, checks, notes and optional append_missing_notes",
    )
  }
  let layout : @anchor.Layout = { keys, checks, notes, }
  match
    @anchor.refresh(edited, fresh, layout, baseline?, append_missing_notes~) {
    Err(e) => error_json(e.line, e.message)
    Ok(report) => {
      let out : Json = {
        "csv": @json.to_json(report.csv),
        "review": @json.to_json(report.audit_csv()),
        "audit": @json.to_json(report.audit_csv(review_only=false)),
        "totals": @json.to_json(report.totals()),
      }
      out.stringify()
    }
  }
}

///|
/// ESM entry point for filling empty cells from annotated data.
#export_name("apply_notes")
pub fn apply_notes(config : String, edited : String, fresh : String) -> String {
  execute(config, edited, fresh, None)
}

///|
/// ESM entry point for three-way replay using an unedited baseline.
#export_name("apply_edits")
pub fn apply_edits(
  config : String,
  baseline : String,
  edited : String,
  fresh : String,
) -> String {
  execute(config, edited, fresh, Some(baseline))
}
