///|
test "placeholder width folds for detection only" {
  for
    marker in [
      "Ｎ／Ａ", " ｎ／a ", "Ｎ．Ａ．", "ＴＢＤ", "待分配",
    ] {
    let plan = carry([item("1", marker, "secret")], [item("1", marker, "")])
    assert_eq(plan.decisions[0].status, PlaceholderGuard)
    assert_eq(plan.rows[0].note, "")
  }
  let old = [item("X", "Ｋ９", "a")]
  assert_eq(
    carry(old, [item("X", "K9", "")]).decisions[0].status,
    IdentityChanged,
  )
  assert_eq(
    carry(old, [item("X", "Ｋ９", "")], guard_placeholders=["k9"]).decisions[0].status,
    PlaceholderGuard,
  )
}

///|
test "guard weak writes on tiny tables and never skip checks on override" {
  let layout : Layout = { keys: ["id"], checks: ["ref"], notes: ["note"], }
  let src = "id,ref,note\n1,A,a\n2,A,b\n3,A,c"
  let dst = "id,ref,note\n1,A,\n2,A,live\n3,B,"
  guard trace_refresh(src, dst, layout) is Ok(t) else { fail("parse") }
  assert_eq(t.safety(), {
    confirm_identity: true,
    affected_tables: ["edited"],
    proposed: 1,
    recoverable: 0,
    review: 2,
  })
  assert_true(t.release() is Err(_))
  assert_true(refresh(src, dst, layout) is Err(_))
  guard refresh(src, dst, layout, allow_weak_identity=true) is Ok(r) else {
    fail("allow")
  }
  assert_eq(r.changes.map(x => x.status), [Applied, Conflict, IdentityChanged])
  assert_true(refresh(src, src, layout) is Ok(_))
}

///|
test "counterfactual covers deletions, missing baseline and unchanged output" {
  let spec : Layout = { keys: ["i"], checks: ["w"], notes: ["n"], }
  let base = "i,w,n\n1,X,a\n2,Y,b\n3,Z,t"
  let src = "i,w,n\n1,X,\n2,Y,b\n3,Z,u\n4,F,e"
  let dst = "i,w,n\n4,F,\n3,Z,v\n2,Y,\n1,X,a"
  guard trace_refresh(src, dst, spec, baseline=base, compare_baseline=true)
    is Ok(t) else {
    fail("compare")
  }
  assert_eq(t.impact.map(x => x.decision_index), [0, 1, 3])
  assert_eq(t.impact.map(x => x.two_way), ["no_note", "applied", "applied"])
  assert_eq(t.impact.map(x => x.three_way), [
    "applied", "unedited", "missing_baseline",
  ])
  assert_eq(t.impact.map(x => x.target_line), [5, 4, 2])
  assert_true(trace_refresh(src, dst, spec, compare_baseline=true) is Err(_))
}

///|
test "inspect pending recovery even when only the original is concentrated" {
  let spec : Layout = { keys: ["i"], checks: ["w"], notes: ["n"], }
  let base = "i,w,n\n1,X,a\n2,X,b"
  guard trace_refresh(
      "i,w,n\n1,X,a",
      "i,w\n1,X",
      spec,
      baseline=base,
      append_missing_notes=true,
      compare_baseline=true,
    )
    is Ok(t) else {
    fail("compare")
  }
  assert_eq(t.safety().affected_tables, ["base"])
  assert_eq(t.safety().recoverable, 1)
  assert_eq(t.impact[0].three_way, "missing_note_column")
  assert_true(t.release() is Err(_))
}
