///|
test "reject misspelled, duplicate or malformed options without leaking notes" {
  for
    spec in [
      "{}", "1", "bad", "{\"keys\":[\"k\"],\"keys\":[\"k\"],\"checks\":[\"c\"],\"notes\":[\"n\"]}",
      "{\"keys\":[],\"checks\":[],\"notes\":[],\"maybe\":[]}",
    ] {
    let result = apply_notes(spec, "private", "")
    assert_true(result.contains("\"error\""))
    assert_false(result.contains("private"))
  }
}

///|
test "dispatch to the correct cell policy" {
  let config = "{\"keys\":[\"k\"],\"checks\":[\"c\"],\"notes\":[\"n\"]}"
  let live = "k,c,n\n1,t,base"
  let edit = "k,c,n\n1,t,new"
  assert_true(apply_notes(config, edit, live).contains("\"review\":1"))
  assert_true(apply_edits(config, live, edit, live).contains("\"applied\":1"))
}

///|
test "trace reuses the actual match even when keys move and lines wrap" {
  let config = "{\"keys\":[\"k\"],\"checks\":[\"c\"],\"notes\":[\"n\"]}"
  let live = "k,c,n\n2,b,\"x\ny\"\n1,a,old"
  let edit = "k,c,n\n1,a,\n2,b,local"
  let base = "k,c,n\n1,a,old\n2,b,"
  let view = inspect_tables(config, edit, live, true, base)
  assert_true(view.contains("\"prior\":[1,2]"))
  assert_true(view.contains("\"target\":[2,1]"))
  assert_true(view.contains("\"codes\":[\"applied\",\"conflict\"]"))
  assert_false(apply_edits(config, base, edit, live).contains("\"codes\":"))
}
