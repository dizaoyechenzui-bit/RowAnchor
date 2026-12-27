# RowAnchor

Reconcile annotations after a CSV refresh. Use a unique business key plus independent identity checks. Reordered rows are safe, changed identities and concurrent edits go to review.

在已有 MoonBit 工程运行 `moon add dizaoyechenzui-bit/rowanchor`，然后将以下依赖加入消费包的 moon.pkg。

```mbt nocheck
///|
import {
  "dizaoyechenzui-bit/rowanchor",
}
```

## Minimal example

```mbt check
///|
test "keep the note on the correct record" {
  let schema : @rowanchor.Layout = {
    keys: ["id"],
    checks: ["ticket"],
    notes: ["note"],
  }
  let edited = "id,ticket,note\n07,A,call\n08,B,hold"
  let fresh = "id,ticket,note\n08,C,\n07,A,"
  guard @rowanchor.refresh(edited, fresh, schema) is Ok(r) else {
    fail("invalid input")
  }
  assert_eq(r.totals().applied, 1)
  assert_eq(r.totals().review, 1)
  assert_eq(r.changes[1].status.code(), "identity_changed")
  assert_true(r.csv.contains("\"07\",\"A\",\"call\""))
}
```

## Baseline and release checks

With a baseline, deliberate clears and updates are replayed only if the live cell still has its original value. The optional comparison identifies actual output differences versus two-way blank filling. It does not modify the output.

```mbt check
///|
test "inspect before release" {
  let schema : @rowanchor.Layout = {
    keys: ["id"],
    checks: ["ticket"],
    notes: ["note"],
  }
  let original = "id,ticket,note\n1,A,phone"
  let edited = "id,ticket,note\n1,A,"
  guard @rowanchor.trace_refresh(
      edited,
      original,
      schema,
      baseline=original,
      compare_baseline=true,
    )
    is Ok(t) else {
    fail("parse")
  }
  assert_eq(t.impact.length(), 1)
  assert_false(t.safety().confirm_identity)
  guard t.release() is Ok(r) else { fail("check identity") }
  assert_eq(r.totals().applied, 1)
}
```

## Safety contract

Use refresh for ordinary imports. A proposed write relying on a repeated identity in a concentrated table returns an error unless explicitly acknowledged with allow_weak_identity=true. To inspect, call trace_refresh, then safety() and release(). The raw trace includes private values and an unapproved draft. Never export it directly. The lower-level carry/rebase array APIs assume the caller has selected reliable keys and verified the concentration of identity fields.

Keys and witnesses match literally. Full-width ASCII folding applies only to placeholder checks. Review file headers can contain business labels. Import untrusted CSV as plain text. No algorithm can detect replacement if both the key and the identity are reused.

[Offline demo, CLI, test instructions and limitations](https://github.com/dizaoyechenzui-bit/RowAnchor) · MIT
