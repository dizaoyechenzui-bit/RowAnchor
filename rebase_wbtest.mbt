///|
test "only changed cells move, including intentional clearing" {
  let base = [
    item("1", "a", "old"),
    item("2", "b", "keep"),
    item("3", "c", "prior"),
  ]
  let edit = [item("3", "c", "new"), item("2", "b", "keep"), item("1", "a", "")]
  let live = [base[0], item("2", "b", "external"), base[2]]
  let p = rebase(base, edit, live)
  assert_eq(p.rows.map(r => r.note), ["", "external", "new"])
  assert_eq(p.decisions.map(d => d.status), [Applied, Unedited, Applied])
  assert_eq(rebase(base, edit, p.rows).decisions.map(d => d.status), [
    AlreadyPresent,
    Unedited,
    AlreadyPresent,
  ])
}

///|
test "diverging updates are not silently overwritten" {
  let base = [item("a", "1", "old")]
  for live in ["external", ""] {
    let target = [item("a", "1", live)]
    let p = rebase(base, [item("a", "1", "local")], target)
    assert_eq(p.decisions[0].status, Conflict)
    assert_eq(p.rows, target)
  }
}

///|
test "a patch cannot borrow identity from a different baseline" {
  let a = item("a", "1", "hello")
  let b = item("a", "1", "")
  assert_eq(rebase([], [a], [b]).decisions[0].status, MissingBaseline)
  assert_eq(rebase([b, b], [a], [b]).decisions[0].status, DuplicateBaseline)
  assert_eq(
    rebase([item("a", "9", "")], [a], [b]).decisions[0].status,
    IdentityChanged,
  )
  assert_eq(
    rebase([b], [a], [item("a", "9", "")]).decisions[0].status,
    IdentityChanged,
  )
  assert_eq(rebase([b], [], [a]).rows, [a])
}
