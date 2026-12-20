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
  detail~ : Bool = false,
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
  let restore_missing_notes = match options.get("restore_missing_notes") {
    None | Some(False) => false
    Some(True) => true
    _ => return error_json(0, "restore_missing_notes must be a boolean")
  }
  options.remove("restore_missing_notes")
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
    @anchor.trace_refresh(
      edited,
      fresh,
      layout,
      baseline?,
      append_missing_notes~,
      restore_missing_notes~,
    ) {
    Err(e) => error_json(e.line, e.message)
    Ok(trace) => {
      let report = trace.report
      let out : Json = {
        "csv": @json.to_json(report.csv),
        "review": @json.to_json(report.audit_csv()),
        "audit": @json.to_json(report.audit_csv(review_only=false)),
        "totals": @json.to_json(report.totals()),
      }
      if detail && out is Object(payload) {
        payload["appended"] = @json.to_json(trace.appended)
        payload["edited"] = @json.to_json(trace.edited)
        payload["fresh"] = @json.to_json(trace.fresh)
        payload["base"] = trace.baseline.map_or(null, b => @json.to_json(b))
        payload["prior"] = @json.to_json(
          trace.prior_indices.map(n => n.unwrap_or(0)),
        )
        payload["target"] = @json.to_json(
          trace.target_indices.map(n => n.unwrap_or(0)),
        )
        payload["rows"] = @json.to_json(trace.output)
        payload["codes"] = @json.to_json(
          report.changes.map(c => c.status.code()),
        )
        payload["layout"] = @json.to_json(fields)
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

///|
/// Opt in to private, local-only evidence. Keep CLI exports unchanged.
#export_name("inspect_tables")
pub fn inspect_tables(
  config : String,
  edited : String,
  fresh : String,
  three : Bool,
  base : String,
) -> String {
  execute(
    config,
    edited,
    fresh,
    if three {
      Some(base)
    } else {
      None
    },
    detail=true,
  )
}
