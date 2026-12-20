///|
test "BOM, multiline quoted data and physical positions" {
  let got = decode_csv("\uFEFFid,note\r\n01,\"a,\r\nb\"\"🍐\"\r3,\n4,\"\"")
  assert_eq(
    got,
    Ok([
      { line: 1, fields: ["id", "note"], },
      { line: 2, fields: ["01", "a,\r\nb\"🍐"], },
      { line: 4, fields: ["3", ""], },
      { line: 5, fields: ["4", ""], },
    ]),
  )
}

///|
test "malformed quotes fail closed with real line information" {
  for
    (bad, expected) in [("a\r\nb\"c", 2), ("a\n\"bad\nrow", 2), ("\"a\"x,c", 1)] {
    guard decode_csv(bad) is Err(issue) else { fail("accepted bad CSV") }
    assert_eq(issue.line, expected)
  }
}

///|
test "CSV round trip includes empty fields and exact whitespace" {
  let rows = [["", "a", ""], ["\uFEFF42", "a  ", "a\"b"], ["\n\r", "\r\n", ","]]
  guard decode_csv(encode_csv(rows)) is Ok(decoded) else { fail("round trip") }
  assert_eq(decoded.map(x => x.fields), rows)
  assert_eq(decode_csv(""), Ok([]))
  assert_eq(decode_csv("a,"), Ok([{ line: 1, fields: ["a", ""], }]))
}

///|
test "reject embedded NUL with physical line, including quoted cells" {
  guard decode_csv("id,n\r\n1,\"a\r\nb\u0000\"") is Err(problem) else {
    fail("accepted NUL")
  }
  assert_eq(problem.line, 3)
  assert_eq(problem.message, "NUL byte in CSV")
}
