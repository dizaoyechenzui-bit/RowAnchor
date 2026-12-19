///|
/// Preview the header and up to 100 records with the same dialect as refresh.
/// Keep previews separate so CLI users never pay for a second decode.
#export_name("preview_csv")
pub fn preview_csv(csv : String) -> String {
  match @anchor.decode_csv(csv) {
    Err(e) => error_json(e.line, e.message)
    Ok(records) => {
      let rows : Array[Array[String]] = []
      for i, rec in records {
        if i == 101 {
          break
        }
        rows.push(rec.fields)
      }
      let out : Json = {
        "rows": @json.to_json(rows),
        "truncated": @json.to_json(records.length() > rows.length()),
      }
      out.stringify()
    }
  }
}
