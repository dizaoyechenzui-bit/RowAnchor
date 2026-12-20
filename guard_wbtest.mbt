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
  })
  let five = "i,b,t,n\n1,x,A,x\n2,x,A,y\n3,x,A,z\n4,x,A,k\n5,x,B,t"
  guard trace_refresh(five, five, spec) is Ok(u) else { fail("valid") }
  assert_true(u.profiles["edited"].weak)
}
