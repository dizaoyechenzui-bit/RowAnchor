///|
/// Aggregate exported two-round trials locally. No filename, identifier,
/// free text or cell data appears in the result or the error response.
#derive(ToJson)
priv struct Method {
  mut independent : Int32
  mut helped : Int32
  mut abandoned : Int32
  mut structure : Int32
  mut scored : Int32
  mut wrong : Int32
  mut missed : Int32
  mut explained : Int32
}

///|
fn Method::new() -> Method {
  {
    independent: 0,
    helped: 0,
    abandoned: 0,
    structure: 0,
    scored: 0,
    wrong: 0,
    missed: 0,
    explained: 0,
  }
}

///|
fn Method::count(self : Method, row : Array[String]) -> Result[Double?, Unit] {
  let seconds = @string.parse_double(row[3]) catch { _ => return Err(()) }
  guard seconds.is_finite() && seconds >= 0 && seconds < 1.0e10 else {
    return Err(())
  }
  guard row[4] == "true" || row[4] == "false" else { return Err(()) }
  if row[4] == "true" {
    self.helped += 1
  }
  if row[5] == "structure" || row[5] == "abandoned" {
    guard row[6] == "" && row[7] == "" && row[8] == "" else { return Err(()) }
    if row[5] == "structure" {
      self.structure += 1
    } else {
      self.abandoned += 1
    }
    return Ok(None)
  }
  let wrong = @string.parse_int(row[6]) catch { _ => return Err(()) }
  let missed = @string.parse_int(row[7]) catch { _ => return Err(()) }
  guard wrong >= 0 &&
    wrong <= 8 &&
    missed >= 0 &&
    missed <= 8 - wrong &&
    (row[8] == "true" || row[8] == "false") else {
    return Err(())
  }
  let pass = wrong + missed == 0 && row[8] == "true"
  guard row[5] == (if pass { "pass" } else { "incomplete" }) else {
    return Err(())
  }
  self.scored += 1
  self.wrong += wrong
  self.missed += missed
  if row[8] == "true" {
    self.explained += 1
  }
  if pass && row[4] == "false" {
    self.independent += 1
    Ok(Some(seconds))
  } else {
    Ok(None)
  }
}

///|
fn opposite(a : String, b : String, x : String, y : String) -> Bool {
  (a == x && b == y) || (a == y && b == x)
}

///|
#export_name("summarize_trials")
pub fn summarize_trials(input : String) -> String {
  let files : Array[String] = @json.from_json(@json.parse(input)) catch {
    _ => return error_json(0, "input")
  }
  guard files.length() > 0 && files.length() <= 200 else {
    return error_json(0, "count")
  }
  let usual = Method::new()
  let tool = Method::new()
  let saved : Array[Double] = []
  let seen : Map[String, Bool] = Map([])
  let header = [
    "round", "task", "method", "seconds", "helped", "status", "wrong", "missed",
    "explained",
  ]
  for i, file in files {
    guard @anchor.decode_csv(file) is Ok(rows) &&
      rows.length() == 3 &&
      rows[0].fields == header else {
      return error_json(i + 1, "format")
    }
    let a = rows[1].fields
    let b = rows[2].fields
    guard a.length() == 9 &&
      b.length() == 9 &&
      a[0] == "1" &&
      b[0] == "2" &&
      opposite(a[1], b[1], "A", "B") &&
      opposite(a[2], b[2], "常用方法", "RowAnchor") else {
      return error_json(i + 1, "pair")
    }
    let key = @anchor.encode_csv([a, b])
    if seen.contains(key) {
      return error_json(i + 1, "duplicate")
    }
    seen[key] = true
    let (left, right) = if a[2] == "常用方法" { (a, b) } else { (b, a) }
    guard usual.count(left) is Ok(t1) && tool.count(right) is Ok(t2) else {
      return error_json(i + 1, "score")
    }
    if t1 is Some(x) && t2 is Some(y) {
      saved.push(x - y)
    }
  }
  saved.sort()
  let n = saved.length()
  let median : Json = if n == 0 {
    null
  } else {
    @json.to_json((saved[(n - 1) / 2] + saved[n / 2]) / 2.0)
  }
  let result : Json = {
    "pairs": @json.to_json(files.length()),
    "usual": @json.to_json(usual),
    "tool": @json.to_json(tool),
    "timed": @json.to_json(n),
    "median": median,
  }
  result.stringify()
}
