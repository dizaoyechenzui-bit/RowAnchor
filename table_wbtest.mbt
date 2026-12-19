///|
fn sample_layout() -> Layout {
  { keys: ["site", "slot"], checks: ["ticket"], notes: ["note", "owner"], }
}

///|
test "multi-column edits, header permutations and physical line numbers" {
  let a = "site,slot,ticket,note,owner\nA,01,T1,\"up\nstairs\",Tim\nA,1,T2,late,Bo"
  let b = "other,slot,site,ticket,owner,note\r\n*,1,A,T2,Ann,\r\n=,01,A,T1,,"
  guard refresh(a, b, sample_layout()) is Ok(report) else { fail("schema") }
  assert_eq(
    report.csv,
    encode_csv([
      ["other", "slot", "site", "ticket", "owner", "note"],
      ["*", "1", "A", "T2", "Ann", "late"],
      ["=", "01", "A", "T1", "Tim", "up\nstairs"],
    ]),
  )
  assert_eq(report.changes.map(c => c.status), [
    Applied,
    Applied,
    Applied,
    Conflict,
  ])
  assert_eq(report.changes[1].source_line, 4)
  assert_eq(report.changes[1].target_line, Some(2))
}

///|
test "composite identities cannot collide through separators" {
  let fields = ["a:b", "c", "a", "b:c", "  "]
  assert_not_eq(tuple(fields, [0, 1]), tuple(fields, [2, 3]))
  assert_eq(tuple(fields, [0, 4]), "")
}

///|
test "do not produce partial output on invalid schema" {
  let spec = sample_layout()
  let ok = "site,slot,ticket,note,owner"
  for
    bad in [
      "",
      "site,site,ticket,note,owner",
      "site,ticket,note,owner",
      ok + "\na,b",
      ok + ",",
    ] {
    assert_true(refresh(ok, bad, spec) is Err(_))
  }
  assert_true(refresh(ok, ok, { ..spec, checks: [], }) is Err(_))
  assert_true(refresh(ok, ok, { ..spec, notes: ["slot"], }) is Err(_))
}

///|
test "baseline and fresh can each have an independent column order" {
  let spec : Layout = { keys: ["id"], checks: ["ticket"], notes: ["note"], }
  let a = "id,ticket,note\n001,x,"
  let b = "note,id,ticket\nhello,001,x"
  let c = "ticket,note,id\nx,hello,001"
  guard refresh(a, b, spec, baseline=c) is Ok(r) else { fail("baseline") }
  assert_eq(r.changes[0].status, Applied)
  assert_eq(r.csv, encode_csv([["note", "id", "ticket"], ["", "001", "x"]]))
}
