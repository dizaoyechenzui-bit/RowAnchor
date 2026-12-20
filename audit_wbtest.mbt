///|
test "line-only triage data stays separate from private annotations" {
  let a = "key,check,msg\n009,b,\"private\nline\"\n002,a,secret\n003,b,d\n004,x,"
  let b = "key,check,msg\n002,b,\n009,b,\n004,x,ok"
  let layout : Layout = { keys: ["key"], checks: ["check"], notes: ["msg"], }
  guard refresh(a, b, layout) is Ok(report) else { fail("valid tables") }
  assert_eq(report.totals(), { applied: 1, unchanged: 1, review: 2, })
  assert_eq(
    report.audit_csv(),
    encode_csv([
      ["column", "edited_line", "fresh_line", "status"],
      ["msg", "4", "2", "identity_changed"],
      ["msg", "5", "", "missing_target"],
    ]),
  )
  let log = report.audit_csv(review_only=false)
  assert_false(log.contains("secret"))
  assert_false(log.contains("009"))
  assert_false(log.contains("private"))
  guard decode_csv(log) is Ok(rows) else { fail("invalid audit") }
  assert_eq(rows.length(), 5)
}

///|
test "all blocked assignments are visible, each under its own code" {
  let blocked : Array[Status] = [
    MissingId,
    MissingGuard,
    DuplicateSource,
    DuplicateTarget,
    DuplicateBaseline,
    MissingBaseline,
    MissingTarget,
    IdentityChanged,
    Conflict,
  ]
  let seen : Map[String, Bool] = Map([])
  for reason in blocked {
    assert_true(reason.needs_review())
    assert_false(seen.contains(reason.code()))
    seen[reason.code()] = true
  }
  for benign in [Applied, AlreadyPresent, Unedited, NoNote] {
    assert_false(benign.needs_review())
  }
}

///|
test "empty skips retain reasons but never mask deletion requests or duplicates" {
  let layout : Layout = { keys: ["i"], checks: ["v"], notes: ["n"], }
  let edited = "i,v,n\n1,X,\n2,Y,\n2,Y,ok\n3,A, "
  let live = "i,v,n\n2,Y,"
  guard refresh(edited, live, layout) is Ok(r) else { fail("refresh") }
  assert_eq(r.totals(), { applied: 0, unchanged: 2, review: 2, })
  assert_true(r.audit_csv(review_only=false).contains("no_note_missing_target"))
  assert_true(
    r.audit_csv(review_only=false).contains("no_note_duplicate_source"),
  )
  assert_false(r.audit_csv().contains("no_note_"))
  assert_eq(r.changes[2].status, DuplicateSource)
  assert_eq(r.changes[3].status, MissingTarget)
  guard refresh(edited, live, layout, baseline=edited) is Ok(t) else {
    fail("rebase")
  }
  assert_eq(t.totals().review, 4)
}
