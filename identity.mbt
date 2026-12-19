///|
/// An identity made entirely of spacing or formatting controls cannot anchor
/// a note. Preserve every character when there is also visible content.
/// This check is intentionally never used to classify annotation values.
fn blank_identity(text : String) -> Bool {
  for ch in text {
    let code = ch.to_int()
    if ch.is_whitespace() ||
      ch.is_control() ||
      code == 0x00AD ||
      code == 0x061C ||
      code == 0xFEFF ||
      (code >= 0x200B && code <= 0x200F) ||
      (code >= 0x202A && code <= 0x202E) ||
      (code >= 0x2060 && code <= 0x206F) {
      continue
    }
    return false
  }
  true
}
