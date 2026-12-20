"""Run sealed or newly generated file-replacement sessions through an offline browser."""
import csv
import io
import json
import os
import sys
import hashlib
from pathlib import Path
from collections import Counter
from playwright.sync_api import sync_playwright


def exercise(p, c):
    def upload(index, content):
        p.locator('input[type=file]').nth(index).set_input_files(
            {"name":f"source-{index}.csv","mimeType":"text/csv","buffer":content.encode()})
        p.wait_for_function("() => !document.getElementById('run').disabled")

    def get(tab="csv"):
        p.click(f'[data-tab={tab}]')
        with p.expect_download() as event:
            p.click("#save")
        data = event.value.path().read_bytes().decode("utf-8")
        return list(csv.reader(io.StringIO(data,newline=""),strict=True))

    def counts():
        return [int(p.inner_text("#"+k)) for k in ("applied","unchanged","review")]

    p.click("#personal")
    if "base" in c:
        p.check("#three")
        upload(0,c["base"])
    upload(1,c["old"])
    upload(2,c["fresh"])
    for index, role in enumerate(c["roles"]):
        p.locator("#columns select").nth(index).select_option(role)
    if c.get("append"):
        p.check("#append")
    p.click("#run")
    if c["kind"]=="empty" and p.is_visible("#weak"):
        assert not p.is_visible("#save")
        p.check("#allowWeak")
        p.click("#proceed")
    assert p.is_visible("#save"), "valid initial inputs rejected"
    if "replacement" in c:
        upload(1,c["replacement"])
        assert not p.is_visible("#save"), "stale download"
        p.click("#run")
    actual = dict(kind=c["kind"], passed=False)
    if c["expect"] == "stop":
        if p.is_visible("#save"):
            actual["unexpected_export"]=True
            rows=get()
            actual["changed_without_mapping"]=sum(x!=y for r,s in zip(c["original"],rows,strict=True)
                                                  for x,y in zip(r,s,strict=True))
        else:
            actual["passed"]=c["missing"] in p.inner_text("#message")
        return actual
    if not p.is_visible("#save"):
        actual['blocked']=True
        return actual
    rows=get()
    actual.update(counts=counts(), output=rows==c["expect"])
    passed=actual["output"] and actual["counts"]==c["counts"]
    if "audit" in c:
        log=get("audit")
        queue=get("review")
        actual["excess_review"]=max(0,len(queue)-1-c["counts"][2])
        actual["retained_reasons"]=sum(x[-1]=="no_note_missing_target" for x in log[1:])
        passed = (passed and len(log)==c["audit"]+1 and len(queue)==2 and
                  queue[1][-1]=="conflict" and actual["retained_reasons"]==c["extra"])
    if "restored" in c:
        actual["recoverable"]=p.is_visible("#restore")
        if actual["recoverable"]:
            p.click("#restore")
            actual["restored"]=get()==c["restored"] and counts()==c["final"]
            p.click("#restore")
            actual["undo"]=get()==c["expect"]
        passed=passed and actual.get("restored",False) and actual.get("undo",False)
    actual["passed"]=passed
    return actual


def run(browser, path, cases):
    p=browser.new_page(offline=True,accept_downloads=True)
    p.set_default_timeout(10000)
    errors=[]
    p.on('dialog',lambda d:d.accept())
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.on('request',lambda r:errors.append(r.url[:40]) if r.url.startswith('http') else None)
    p.goto(path.resolve().as_uri())
    results=[]
    for i,c in enumerate(cases):
        results.append(exercise(p,c))
        if (i+1)%10==0:
            print(path.name, i+1, "sessions completed",flush=True)
    p.close()
    assert not errors,errors
    print(path.name,Counter(r['kind'] for r in results if r["passed"]),flush=True)
    return dict(sha256=hashlib.sha256(path.read_bytes()).hexdigest(),results=results)


if __name__=="__main__":
    dataset, output, *pages = map(Path,sys.argv[1:])
    assert pages and not output.exists()
    cases=json.loads(dataset.read_bytes())["cases"]
    report={"dataset":hashlib.sha256(dataset.read_bytes()).hexdigest(),"pages":[]}
    with sync_playwright() as pw:
        b=pw.chromium.launch(channel=os.environ.get("BROWSER_CHANNEL"),headless=True)
        for path in pages:
            report["pages"].append(run(b,path,cases))
        b.close()
    with output.open("x",encoding="utf8") as f:
        json.dump(report,f,indent=2)
    assert all(r["passed"] for r in report["pages"][-1]["results"]), "candidate failures"
