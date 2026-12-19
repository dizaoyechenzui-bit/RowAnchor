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
