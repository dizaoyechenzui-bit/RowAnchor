///|
test "blank-looking IDs, guards and headers cannot anchor annotations" {
  for
    space in [
      "\u00a0", "\u3000", "\u2000", "\u200b", "\u202f", "\uFEFF", "\u202E", "\u2060",
      "\t\u200c \u3000", "\u0000", "\u034F", "\u180E", "\u3164", "\uFE0F", "\u2800",
      "\u115F", "\u{E0061}",
    ] {
    let src = item(space, "x", "note")
    let dst = item(space, "x", "")
    assert_eq(carry([src], [dst]).decisions[0].status, MissingId)
    let a = item("a", space, "note")
    let b = item("a", space, "")
    assert_eq(carry([a], [b]).decisions[0].status, MissingGuard)
    let original = item("a", space, "")
    let edited_row = item("a", "tag", "note")
    let live = item("a", "tag", "")
    assert_eq(
      rebase([original], [edited_row], [live]).decisions[0].status,
      MissingGuard,
    )
    let header = "site,slot,ticket,note,owner"
    assert_true(
      refresh(header, header + "," + space, sample_layout()) is Err(_),
    )
    let edited = header + "\nA," + space + ",T1,ok,Tom"
    let fresh = header + "\nA," + space + ",T1,,"
    if space == "\u0000" {
      assert_true(refresh(edited, fresh, sample_layout()) is Err(_))
      continue
    }
    guard refresh(edited, fresh, sample_layout()) is Ok(result) else {
      fail("layout")
    }
    assert_eq(result.changes.map(change => change.status), [
      MissingId,
      MissingId,
    ])
    assert_eq(result.totals().applied, 0)
  }
}

///|
test "never fold visible keys or normalize note text" {
  let src = item("A\u3000", "t", "\u00a0")
  let other = item("A", "t", "")
  assert_eq(carry([src], [other]).decisions[0].status, MissingTarget)
  let exact = item("A\u3000", "t", "")
  assert_eq(carry([src], [exact]).rows[0].note, "\u00a0")
  let spaces = item("A\u3000", "t", " ")
  assert_eq(carry([src], [spaces]).decisions[0].status, Conflict)
}
