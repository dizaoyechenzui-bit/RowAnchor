///|
test "append only missing annotation columns, ordered and explicitly enabled" {
  let schema = sample_layout()
  let edited = "site,slot,ticket,note,owner\nA,01,T1,early,Rae"
  let live = "ticket,slot,site,train\nT3,02,B,01\nT1,01,A,03"
  assert_true(refresh(edited, live, schema) is Err(_))
  guard refresh(edited, live, schema, append_missing_notes=true) is Ok(r) else {
    fail("append")
  }
  assert_eq(
    r.csv,
    encode_csv([
      ["ticket", "slot", "site", "train", "note", "owner"],
      ["T3", "02", "B", "01", "", ""],
      ["T1", "01", "A", "03", "early", "Rae"],
    ]),
  )
  assert_eq(r.totals().applied, 2)
  guard refresh(edited, r.csv, schema, append_missing_notes=true) is Ok(again) else {
    fail("rerun")
  }
  assert_eq(again.csv, r.csv)
  assert_eq(again.totals().applied, 0)
}

///|
test "preserve existing conflicts when only some note columns are missing" {
  let edited = "site,slot,ticket,note,owner\nA,01,T1,early,Rae"
  let live = "slot,site,owner,ticket\n01,A,Ben,T1"
  guard refresh(edited, live, sample_layout(), append_missing_notes=true)
    is Ok(r) else {
    fail("partial")
  }
  assert_eq(
    r.csv,
    encode_csv([
      ["slot", "site", "owner", "ticket", "note"],
      ["01", "A", "Ben", "T1", "early"],
    ]),
  )
  assert_eq(r.changes.map(c => c.status), [Applied, Conflict])
}

///|
test "never infer a key, guard or previous note or repair a ragged row" {
  let schema = sample_layout()
  let edited = "site,slot,ticket,note,owner\nA,01,T1,early,Rae"
  let missing = "site,slot,ticket\nA,01,T1"
  for
    bad in [
      "site,ticket",
      "site,slot",
      missing + ",too-wide",
      missing + "\nA,02",
    ] {
    assert_true(
      refresh(edited, bad, schema, append_missing_notes=true) is Err(_),
    )
  }
  assert_true(
    refresh(missing, edited, schema, append_missing_notes=true) is Err(_),
  )
  assert_true(
    refresh(
      edited,
      missing,
      schema,
      baseline=missing,
      append_missing_notes=true,
    )
    is Err(_),
  )
  // Recovery of absent columns needs explicit consent, even for new notes.
  let base = "site,slot,ticket,note,owner\nA,01,T1,late,"
  guard refresh(
      edited,
      missing,
      schema,
      baseline=base,
      append_missing_notes=true,
    )
    is Ok(r) else {
    fail("baseline")
  }
  assert_eq(r.changes.map(c => c.status), [MissingNoteColumn, MissingNoteColumn])
}

///|
test "recover only synthesized columns with valid three-way identity" {
  let head = "site,slot,ticket,note,owner\n"
  let base = head + "A,01,T,cold,Bob\nA,02,X,old,Bob\nA,03,Z,clear,Bob"
  let edited = head + "A,01,T,cold,Rae\nA,02,X,new,Bob\nA,03,Z,,Bob"
  let live = "site,slot,ticket,owner\nA,01,T,Kim\nA,02,Y,Bob\nA,03,Z,Bob"
  let spec = sample_layout()
  guard refresh(edited, live, spec, baseline=base, append_missing_notes=true)
    is Ok(a) else {
    fail("preview")
  }
  assert_eq(a.changes[0].status, MissingNoteColumn)
  assert_true(a.changes[0].status.needs_review())
  guard refresh(
      edited,
      live,
      spec,
      baseline=base,
      append_missing_notes=true,
      restore_missing_notes=true,
    )
    is Ok(b) else {
    fail("restore")
  }
  assert_eq(
    b.csv,
    encode_csv([
      ["site", "slot", "ticket", "owner", "note"],
      ["A", "01", "T", "Kim", "cold"],
      ["A", "02", "Y", "Bob", ""],
      ["A", "03", "Z", "Bob", ""],
    ]),
  )
  assert_eq(b.changes.map(c => c.status), [
    Applied,
    IdentityChanged,
    NoNote,
    Conflict,
    IdentityChanged,
    Unedited,
  ])
  assert_true(
    refresh(
      edited,
      live,
      spec,
      restore_missing_notes=true,
      append_missing_notes=true,
    )
    is Err(_),
  )
  assert_true(
    refresh(edited, live, spec, baseline=base, restore_missing_notes=true)
    is Err(_),
  )
}
