///|
/// An identity made entirely of spacing or formatting controls cannot anchor
/// a note. Preserve every character when there is also visible content.
/// This check is intentionally never used to classify annotation values.
fn blank_identity(text : String) -> Bool {
  for ch in text {
    let code = ch.to_int()
    if ch.is_whitespace() ||
      ch.is_control() ||
      // Invisible fillers, variation selectors and tag characters can
      // survive a copy/paste even in a visually empty cell.
      code == 0x034F ||
      (code >= 0x115F && code <= 0x1160) ||
      (code >= 0x17B4 && code <= 0x17B5) ||
      (code >= 0x180B && code <= 0x180F) ||
      code == 0x2800 ||
      code == 0x3164 ||
      code == 0xFFA0 ||
      (code >= 0xFE00 && code <= 0xFE0F) ||
      (code >= 0xFFF9 && code <= 0xFFFB) ||
      (code >= 0x1BCA0 && code <= 0x1BCA3) ||
      (code >= 0x1D173 && code <= 0x1D17A) ||
      (code >= 0xE0000 && code <= 0xE01EF) ||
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
