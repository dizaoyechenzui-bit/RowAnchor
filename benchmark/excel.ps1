param([Parameter(Mandatory=$true)][string]$Folder)
$ErrorActionPreference='Stop'
# Only the synthetic ASCII fixture is accepted. No existing workbook is opened.
function Set-SyntheticTable($Sheet, $File, $Start) {
    $rows = @(Import-Csv -LiteralPath $File)
    $matrix = [object[,]]::new($rows.Count,3)
    for ($i=0; $i -lt $rows.Count; $i++) {
        $cells = @($rows[$i].id, $rows[$i].ticket, $rows[$i].note)
        for ($j=0; $j -lt 3; $j++) {
            if ($cells[$j] -notmatch '^[a-zA-Z0-9]*$') { throw 'Unexpected synthetic input' }
            $matrix[$i,$j] = [string]$cells[$j]
        }
    }
    $range = $Sheet.Range($Start).Resize($rows.Count,3)
    $range.NumberFormat = '@'
    $range.Value2 = $matrix
    return $rows.Count
}
$app = New-Object -ComObject Excel.Application
$book = $null
try {
    $app.Visible = $false
    $app.DisplayAlerts = $false
    $app.EnableEvents = $false
    $book = $app.Workbooks.Add()
    $sheet = $book.Worksheets.Item(1)
    $a = Set-SyntheticTable $sheet (Join-Path $Folder 'edited.csv') 'A1'
    $b = Set-SyntheticTable $sheet (Join-Path $Folder 'fresh.csv') 'E1'
    $sheet.Range("H1:H$b").FormulaR1C1 = '=IF(RC7<>"",RC7,IFERROR(VLOOKUP(RC5,R1C1:R{0}C3,3,FALSE),""))' -f $a
    $sheet.Range("I1:I$b").FormulaR1C1 = '=IFERROR(IF(AND(RC6<>"",RC6=VLOOKUP(RC5,R1C1:R{0}C3,2,FALSE)),RC8,RC7),RC7)' -f $a
    $sheet.Range("J1:J$b").FormulaR1C1 = '=IF(AND(COUNTIF(R1C1:R{0}C1,RC5)=1,COUNTIF(R1C5:R{1}C5,RC5)=1),RC9,RC7)' -f $a,$b
    $sheet.Calculate()
    $data = $sheet.Range("H1:J$b").Value2
    $lines = for ($r=1; $r -le $b; $r++) { $data[$r,1],$data[$r,2],$data[$r,3] -join ',' }
    $lines | Set-Content -LiteralPath (Join-Path $Folder 'excel.csv') -Encoding UTF8
    Write-Output "Excel $($app.Version) / $b targets / 3 formula columns"
} finally {
    if ($null -ne $book) { $book.Close($false) }
    $app.Quit()
    [void][Runtime.InteropServices.Marshal]::FinalReleaseComObject($app)
}
