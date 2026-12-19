///|
test "preview preserves quoted fields and only limits the display" {
  let csv = StringBuilder()
  csv.write_string("trip,note\r\n")
  for i = 0; i < 100; i = i + 1 {
    csv.write_string(i.to_string() + ",\"6,7\"\r\n")
  }
  let full = preview_csv(csv.to_string())
  assert_true(full.contains("[\"99\",\"6,7\"]"))
  assert_true(full.contains("\"truncated\":false"))
  let cut = preview_csv(csv.to_string() + "last,hidden")
  assert_false(cut.contains("hidden"))
  assert_true(cut.contains("\"truncated\":true"))
  assert_true(preview_csv("un\"expected").contains("\"line\":1"))
}
