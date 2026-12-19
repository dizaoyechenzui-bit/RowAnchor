///|
fn item(id : String, witness : String, note : String) -> Entry {
  { id, witness, note, }
}

///|
test "follow the same entity across a reorder, preserve new rows and input" {
  let a = item("001", "N", "Friday")
  let b = item("1", "N", "Monday")
  let fresh = [
    item("1", "N", ""),
    item("X", "S", "extra"),
    item("001", "N", ""),
  ]
  let result = carry([a, b], fresh)
  assert_eq(result.rows, [b, fresh[1], a])
  assert_eq(result.decisions.map(d => d.target), [Some(2), Some(0)])
  assert_eq(fresh[0].note, "")
  assert_eq(carry([a, b], result.rows).decisions[0].status, AlreadyPresent)
}

///|
test "review every ambiguous or incomplete identity, even with equal notes" {
  let a = item("A", "one", "ok")
  let b = item("A", "one", "")
  assert_eq(carry([a, a], [b]).decisions.map(d => d.status), [
    DuplicateSource,
    DuplicateSource,
  ])
  assert_eq(carry([a], [b, b]).decisions[0].status, DuplicateTarget)
  assert_eq(carry([a], []).decisions[0].status, MissingTarget)
  assert_eq(
    carry([item("  ", "one", "abc")], [b]).decisions[0].status,
    MissingId,
  )
  assert_eq(carry([a], [item("A", "", "")]).decisions[0].status, MissingGuard)
  assert_eq(
    carry([a], [item("A", "two", "ok")]).decisions[0].status,
    IdentityChanged,
  )
}

///|
test "conflicting destination survives, absent notes cannot clear it" {
  let fresh = [item("K", "v1", "edited")]
  let result = carry([item("K", "v1", "old")], fresh)
  assert_eq(result.decisions[0].status, Conflict)
  assert_eq(result.rows, fresh)
  assert_eq(carry([item("K", "v1", "")], fresh).decisions[0].status, NoNote)
}
