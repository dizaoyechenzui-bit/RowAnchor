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
