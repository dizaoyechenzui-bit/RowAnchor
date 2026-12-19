///|
/// No filesystem or JavaScript host is required for this example.
/// A dispatch slot is reusable. Check the consignment before moving a note.
fn main {
  let columns : @rowanchor.Layout = {
    keys: ["slot"],
    checks: ["shipment"],
    notes: ["note"],
  }
  let edited = "slot,shipment,note\n01,A,call first\n02,B,keep dry\n03,C,side door"
  let fresh = "slot,shipment,note\n02,D,\n03,C,main door\n01,A,"
  match @rowanchor.refresh(edited, fresh, columns) {
    Err(problem) => println(problem.message)
    Ok(report) => {
      let totals = report.totals()
      println(
        "applied=\{totals.applied} unchanged=\{totals.unchanged} review=\{totals.review}",
      )
      println(report.csv)
      println(report.audit_csv())
    }
  }
}
