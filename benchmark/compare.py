"""Deterministic synthetic comparison. No spreadsheet or network needed unless --excel is given."""
import argparse
import csv
import json
import random
import subprocess
import tempfile
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def inputs():
    # Construct truth from the assigned event, independent of any lookup implementation.
    source, targets = [], []
    for i in range(1000):
        event = i % 20
        ident = f"K{i:05}"
        tag = f"T{i:05}"
        note = f"Note{i:05}"
        current = ""
        expected = ""
        kind = "safe"
        if event < 12:
            expected = note
        elif event in (12, 13):
            kind = "reassigned"
        elif event == 14:
            kind = "duplicate_source"
            source.append([ident, tag, note+"B"])
        elif event == 15:
            kind = "duplicate_target"
            targets.append(([ident, tag, ""], "", kind))
        elif event == 16:
            kind = "blank_guard"
            tag = ""
        elif event == 17:
            kind = "conflict"
            current = expected = "Live"+str(i)
        elif event == 18:
            kind = "new"
        else:
            kind = "already_present"
            current = expected = note
        if kind != "new":
            source.append([ident, tag, note])
        targets.append(([ident, tag+"X" if kind == "reassigned" else tag, current], expected, kind))
    rng = random.Random(51473)
    rng.shuffle(source)
    rng.shuffle(targets)
    return source, targets


def compare(excel=False):
    src, cases = inputs()
    live = [row for row, _, _ in cases]
    left = Counter(row[0] for row in src)
    right = Counter(row[0] for row in live)
    first = {}
    for key, tag, note in src:
        first.setdefault(key, (tag, note))
    models = [[], [], []]
    for key, tag, current in live:
        witness, msg = first.get(key, (None, ""))
        by_id = current or msg
        guarded = by_id if tag and tag == witness else current
        unique = guarded if left[key] == right[key] == 1 else current
        for col, value in zip(models, (by_id, guarded, unique)):
            col.append(value)

    with tempfile.TemporaryDirectory() as tmp:
        d = Path(tmp)
        for name, rows in (("edited", src), ("fresh", live)):
            with (d / (name+".csv")).open("w", newline="", encoding="utf8") as f:
                writer = csv.writer(f)
                writer.writerow(["id", "ticket", "note"])
                writer.writerows(rows)
        (d/"layout.json").write_text(json.dumps(dict(keys=["id"], checks=["ticket"], notes=["note"])))
        run = subprocess.run(["node", "rowanchor.mjs", "--layout", d/"layout.json", "--edited",
                              d/"edited.csv", "--fresh", d/"fresh.csv", "--out", d/"results"],
                             cwd=ROOT, capture_output=True, text=True)
        assert run.returncode == 3, run.stderr
        with (d/"results"/"refreshed.csv").open(encoding="utf8", newline="") as f:
            header, *result = csv.reader(f)
        assert header == ["id","ticket","note"]
        assert [r[:2] for r in result] == [r[:2] for r in live]
        if excel:
            subprocess.run(["powershell.exe", "-NoProfile", "-NonInteractive", "-File",
                            ROOT/"benchmark"/"excel.ps1", d], check=True)
            with (d/"excel.csv").open(encoding="utf-8-sig", newline="") as f:
                actual = list(csv.reader(f))
            assert actual == [list(row) for row in zip(*models)], "Excel and formula model differ"
            print("Excel and portable model agree on all three formula columns.")
    methods = dict(zip(["id", "id_guard", "id_guard_unique"], models))
    methods["RowAnchor"] = [r[2] for r in result]
    scores = {}
    for name, values in methods.items():
        wrong, missed = Counter(), 0
        for ((_, _, old), wanted, kind), got in zip(cases, values, strict=True):
            if got != wanted:
                if got != old:
                    wrong[kind] += 1
                if old != wanted:
                    missed += 1
        scores[name] = dict(correct=sum(got == c[1] for got,c in zip(values,cases)),
                            wrong=sum(wrong.values()), missed=missed, by_reason=dict(wrong))
    print(json.dumps(dict(rows=len(cases), scores=scores, totals=json.loads(run.stdout)), indent=2))
    assert [x["wrong"] for x in scores.values()] == [300, 150, 0, 0]
    assert all(x["missed"] == 0 for x in scores.values())


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--excel", action="store_true", help="also verify formulas in desktop Excel (Windows)")
    compare(parser.parse_args().excel)
