///|
/// Tokens are only compared to check fields. Exact matching of visible
/// keys, witnesses and annotations never uses this normalization.
pub fn default_placeholders() -> Array[String] {
  [
    "未建档", "未登记", "未知", "暂无", "待定", "不详", "未填写",
    "待补充", "不适用", "N/A", "N.A.", "NULL", "UNKNOWN", "TBD",
  ]
}

///|
fn marker_key(value : String) -> String {
  let b = StringBuilder()
  for ch in value {
    if ch.is_whitespace() || !blank_identity_char(ch) {
      b.write_char(ch)
    }
  }
  b.to_string().trim().to_owned().to_lower()
}

///|
fn marker_set(custom : Array[String]?) -> Map[String, Bool] {
  let tokens : Map[String, Bool] = Map([])
  for item in custom.unwrap_or(default_placeholders()) {
    let token = marker_key(item)
    if token != "" {
      tokens[token] = true
    }
  }
  tokens
}

///|
/// Counts describe the *combined* check tuple per record. There is no
/// identity text in this report. A concentration warning is not a veto.
#derive(ToJson, Debug, Eq)
pub(all) struct GuardProfile {
  total : Int32
  blank : Int32
  placeholders : Int32
  distinct : Int32
  peak : Int32
  weak : Bool
  risky_groups : Int32
}

///|
fn profile(index : Index, proposed : Map[String, Bool]) -> GuardProfile {
  let freq : Map[String, Int32] = Map([])
  let mut peak = 0
  let mut blank = 0
  let mut placeholders = 0
  for i, value in index.witnesses {
    if index.marked[i] {
      placeholders += 1
    } else if value == "" {
      blank += 1
    } else {
      let count = freq.get(value).unwrap_or(0) + 1
      freq[value] = count
      if count > peak {
        peak = count
      }
    }
  }
  let total = index.witnesses.length()
  let valid = total - blank - placeholders
  let distinct = freq.length()
  let weak = valid >= 5 && (peak * 5 >= valid * 4 || distinct * 5 <= valid)
  // Count only repeated check tuples involved in proposed or recoverable
  // writes. An unrelated cluster of empty rows must not hold up a unique one.
  let mut risky_groups = 0
  if weak {
    for value, count in freq {
      if count > 1 && proposed.contains(value) {
        risky_groups += 1
      }
    }
  }
  { total, blank, placeholders, distinct, peak, weak, risky_groups, }
}
