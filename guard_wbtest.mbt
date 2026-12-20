///|
test "check placeholders in all three versions, even during column recovery" {
  let spec : Layout = {
    keys: ["rack"],
    checks: ["area", "tag"],
    notes: ["todo"],
  }
  let source = "rack,area,tag,todo\n02,N,A,verify"
  let missing = "rack,area,tag,todo\n02,N,未建档,verify"
  let dst = "rack,area,tag\n02,N,A"
  for
    tables in [
      (missing, source, dst),
      (source, missing, dst),
      (source, source, "rack,area,tag\n02,N,未建档"),
    ] {
    let (before, edited, fresh) = tables
    guard trace_refresh(
        edited,
        fresh,
        spec,
        baseline=before,
        append_missing_notes=true,
        restore_missing_notes=true,
      )
      is Ok(t) else {
      fail("valid")
    }
    assert_eq(t.report.changes[0].status, PlaceholderGuard)
    assert_eq(t.output[1][3], "")
    assert_eq(t.appended, ["todo"])
  }
}

///|
test "marker override applies only to guard checks, never normalizes visible matches" {
  let a = item("NULL", " n/A ", "NULL")
  let b = item("NULL", " n/A ", "")
  assert_eq(carry([a], [b]).decisions[0].status, PlaceholderGuard)
  assert_eq(carry([a], [b], guard_placeholders=[]).rows, [a])
  assert_eq(
    carry([a], [item("NULL", "N/A", "")], guard_placeholders=[]).decisions[0].status,
    IdentityChanged,
  )
  assert_eq(rebase([b], [a], [b], guard_placeholders=["n/a"]).rows, [b])
  assert_eq(
    carry([item("1", "未\u{200b}知", "x")], [item("1", "未知", "")]).decisions[0].status,
    PlaceholderGuard,
  )
}

///|
test "guard concentration uses complete tuples and excludes missing rows" {
  let csv = "i,b,t,n\n1,x,A,a\n2,x,A,b\n3,x,A,c\n4,x,A,d\n5,x,B,e\n6,x,,f\n7,x,NULL,g\n8,y,A,h"
  let spec : Layout = { keys: ["i"], checks: ["b", "t"], notes: ["n"], }
  guard trace_refresh(csv, csv, spec) is Ok(t) else { fail("valid") }
  assert_eq(t.profiles["fresh"], {
    total: 8,
    blank: 1,
    placeholders: 1,
    distinct: 3,
    peak: 4,
    weak: false,
    risky_groups: 0,
  })
  let five = "i,b,t,n\n1,x,A,x\n2,x,A,y\n3,x,A,z\n4,x,A,k\n5,x,B,t"
  guard trace_refresh(five, five, spec) is Ok(u) else { fail("valid") }
  assert_true(u.profiles["edited"].weak)
}

///|
test "risk follows actual writes and recovery even with one active note" {
  let spec : Layout = { keys: ["k"], checks: ["g"], notes: ["n"], }
  let head = "k,g,n\n1,A,\n2,A,\n3,A,\n4,A,\n5,A,\n"
  let dst = head + "6,B,"
  guard trace_refresh(head + "6,B,ok", dst, spec) is Ok(a) else {
    fail("valid")
  }
  assert_eq(a.profiles["edited"].risky_groups, 0)
  guard trace_refresh(dst + "\n7,A,ok", dst + "\n7,A,", spec) is Ok(b) else {
    fail("valid")
  }
  assert_eq(b.profiles["fresh"].risky_groups, 1)
  let src = dst + "\n7,A,ok"
  guard trace_refresh(
      src,
      "k,g\n7,A",
      spec,
      baseline=src,
      append_missing_notes=true,
    )
    is Ok(c) else {
    fail("valid")
  }
  assert_eq(c.profiles["base"].risky_groups, 1)
}
