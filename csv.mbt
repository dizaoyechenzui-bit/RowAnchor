///|
/// Logical CSV records with their one-based physical starting lines.
#derive(Eq, Debug, ToJson)
pub(all) struct Record {
  line : Int32
  fields : Array[String]
}

///|
#derive(Eq, Debug)
pub(all) struct Problem {
  line : Int32
  message : String
}

///|
priv enum Phase {
  Start
  Bare
  Quoted
  Closed
}

///|
/// Decode comma-separated text in one pass. LF, CRLF and CR are supported.
/// Preserve quoted line endings, whitespace and leading zeroes exactly.
pub fn decode_csv(input : String) -> Result[Array[Record], Problem] {
  let records : Array[Record] = []
  let mut fields : Array[String] = []
  let field = StringBuilder()
  let mut line = 1
  let mut start_line = 1
  let mut phase : Phase = Start
  let mut first = true
  let mut cr = false
  for c in input {
    if first {
      first = false
      if c == '\uFEFF' {
        continue
      }
    }
    if c == '\u0000' {
      return Err({ line, message: "NUL byte in CSV", })
    }
    let paired = cr && c == '\n'
    cr = c == '\r'
    if c == '\r' || c == '\n' {
      if !paired {
        line += 1
      }
      if phase is Quoted {
        field.write_char(c)
      } else if !paired {
        fields.push(field.to_string())
        records.push({ line: start_line, fields, })
        start_line = line
        phase = Start
        field.reset()
        fields = []
      }
      continue
    }
    if c == ',' && !(phase is Quoted) {
      fields.push(field.to_string())
      field.reset()
      phase = Start
      continue
    }
    match (phase, c) {
      (Start, '"') => phase = Quoted
      (Quoted, '"') => phase = Closed
      (Closed, '"') => {
        field.write_char('"')
        phase = Quoted
      }
      (Closed, _) =>
        return Err({ line, message: "unexpected text after closing quote", })
      (Bare, '"') => return Err({ line, message: "quote in unquoted field", })
      (Quoted, _) => field.write_char(c)
      _ => {
        field.write_char(c)
        phase = Bare
      }
    }
  }
  if phase is Quoted {
    return Err({ line: start_line, message: "unclosed quoted field", })
  }
  if !fields.is_empty() || !(phase is Start) {
    fields.push(field.to_string())
    records.push({ line: start_line, fields, })
  }
  Ok(records)
}

///|
/// Serialize non-empty records with CRLF separators, quoting every field.
/// This preserves cell text, including spreadsheet formulas. Import as text.
pub fn encode_csv(rows : Array[Array[String]]) -> String {
  let out = StringBuilder()
  for cells in rows {
    for j, cell in cells {
      if j != 0 {
        out.write_char(',')
      }
      out.write_char('"')
      for c in cell {
        if c == '"' {
          out.write_char('"')
        }
        out.write_char(c)
      }
      out.write_char('"')
    }
    out.write_string("\r\n")
  }
  out.to_string()
}
