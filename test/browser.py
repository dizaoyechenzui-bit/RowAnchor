"""Optional integration test. Requires Playwright for Python and a local browser.
Build dist/RowAnchor.html with npm run demo first. No network is needed at runtime.
"""
from pathlib import Path
import csv
import io
import os
import sys
from tempfile import TemporaryDirectory

from playwright.sync_api import sync_playwright


def check(browser, folder):
    page = browser.new_page(viewport={"width": 1336, "height": 920},
                            accept_downloads=True, offline=True)
    page.set_default_timeout(6000)
    errors = []
    requests = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("request", lambda r: requests.append(r.url[:50])
            if r.url.startswith(("http://", "https://")) else None)
    snapshot = "--snapshot" in sys.argv
    directory = "demo" if snapshot else "dist"
    page.goto((Path(__file__).resolve().parents[1] / directory / "RowAnchor.html").as_uri())
    if snapshot:
        assert "MIT License" in page.locator("main > details pre").text_content()
        assert "Apache License" in page.locator("main > details pre").text_content()
    page.on("dialog", lambda d: d.accept())

    def text(selector):
        return page.locator(selector).inner_text()

    def click(selector):
        page.locator(selector).click()

    def totals():
        return [int(text("#" + key)) for key in ("applied", "unchanged", "review")]

    def download(name):
        with page.expect_download() as pending:
            click("#save")
        file = pending.value
        assert file.suggested_filename == name
        path = folder / name
        file.save_as(path)
        return list(csv.reader(io.StringIO(path.read_bytes().decode("utf-8"), newline="")))

    assert totals() == [2, 1, 5]
    rows = download("refreshed.csv")
    assert rows[1][-2:] == ["高", "会场二楼"]
    assert rows[2][-2:] == ["", ""]
    assert rows[3][-1] == "西门集合, 带证件"
    click("[data-tab=review]")
    assert "核对字段不符" in text("#preview")
    queue = download("review.csv")
    assert len(queue) == 6 and "conflict" in [r[-1] for r in queue]
    click("[data-tab=audit]")
    assert len(download("audit.csv")) == 9
    click("#stock")
    assert totals() == [2, 1, 1]
    rows = download("refreshed.csv")
    assert [r[-1] for r in rows[1:]] == ["已验收", "已出库", "", "已盘点"]
    click("td.written button:text-is('已清空')")
    assert "临时留样" in text("#evidence") and "主动清空" in text("#evidence")
    click("[data-jump=review]")
    click("#preview td button")
    assert all(v in text("#evidence") for v in ("待上架", "移至冷库", "已出库", "C5"))
    click("#handover")
    assert totals()==[2,1,2]
    assert "3 格" in text("#impactTitle")
    assert page.locator("#impactItems button").count()==3
    page.locator("#impactItems button").first.click()
    assert "主动清空" in text("#evidence")
    assert [r[-1] for r in download("refreshed.csv")[1:]]==["","延至周五","","请勿倒置",""]
    click("[data-tab=review]")
    assert "␠" not in text("#preview thead")
    assert "已完成" in page.locator("#selectionHint").text_content()
    click("#cuts")
    assert page.is_hidden("#impact")
    assert totals() == [4, 0, 4] and not page.is_checked("#three")
    assert "S02" in text("#sampleNote")
    rows = download("refreshed.csv")
    assert rows[0][-2:] == ["修改意见", "复核人"]
    assert rows[1][-2:] == ["背景音乐调低", "周"]
    assert rows[2][-2:] == ["片头字幕提前两帧", "林"]
    assert rows[3][-2:] == rows[4][-2:] == ["", ""]
    click("[data-tab=review]")
    assert len(download("review.csv")) == 5
    page.select_option("#reason","identity_changed")
    page.fill("#find","删掉结尾")
    assert page.locator("#preview tbody tr").count()==1
    page.locator("#preview button").first.click()
    assert all(v in text("#evidence") for v in ("B13-v1","B13-v2","S02"))
    assert "删掉结尾" not in str(download("review.csv"))
    assert len(download("review.csv")) == 5
    click("[data-tab=csv]")
    if "--capture" in sys.argv:
        page.evaluate("scrollTo(0,0)")
        page.screenshot(path=str(Path(__file__).resolve().parents[1]/"demo"/"video-review.png"))
    page.set_viewport_size({"width": 375, "height": 830})
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.fill("#fresh", "x,y,z")
    assert page.locator("#results").is_hidden()
    click("#run")
    assert "新表缺少" in text("#message") and page.locator("#save").is_hidden()

    # No JSON. Make a new table from scratch and map exact, quoted headers.
    click("#personal")
    assert page.is_visible("#guide") and not page.is_visible("#config")
    assert all(page.input_value("#" + name) == "" for name in ("base", "edited", "fresh"))
    page.fill("#edited", '编号,批次,"回访,备注",其他\n001,甲,周五去,内勤\n002,乙,待复查,内勤')
    page.fill("#fresh", "批次,编号\n丙,002\n甲,001")
    click("#run")
    assert "还需选择" in text("#selectionHint")

    def set_roles(*roles):
        for index, role in enumerate(roles):
            page.locator("#columns select").nth(index).select_option(role)

    set_roles("keys", "checks", "notes")
    click("#run")
    assert "允许在新表末尾" in text("#message") and page.is_hidden("#save")
    click("#append")
    click("#run")
    assert totals() == [1, 0, 1]
    assert download("refreshed.csv") == [
        ["批次", "编号", "回访,备注"], ["丙", "002", ""], ["甲", "001", "周五去"]]
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.fill("#fresh", "批次,编号,编号\n甲,001,001")
    click("#run")
    assert "重名" in text("#selectionHint") and page.is_hidden("#save")
    page.fill("#fresh", "批次,编号\n甲,001,多出一列")
    click("#run")
    assert "新表第 2 行" in text("#message") and "列数" in text("#message")

    # A local upload from the three-way example must never silently keep demo rows.
    click("#stock")
    picker = page.locator("input[type=file]").nth(1)

    def select(data):
        picker.set_input_files({"name": "source.csv", "mimeType": "text/csv", "buffer": data})
        page.wait_for_function("() => !document.getElementById('run').disabled")

    title = "id,tag,note\r\n"
    select(("\ufeff" + title + "001,ok,收到").encode())
    assert not page.is_checked("#three") and page.input_value("#fresh") == ""
    assert page.input_value("#base") == "" and "source.csv" in text("#fields")
    page.locator("#fresh").evaluate("""(el, data) => {
      const dt = new DataTransfer()
      dt.items.add(new File([data], 'fresh.csv', {type:'text/csv'}))
      el.dispatchEvent(new DragEvent('drop', {dataTransfer:dt, bubbles:true, cancelable:true}))
    }""", title + "001,ok,")
    page.wait_for_function("() => !document.getElementById('run').disabled")
    set_roles("keys", "checks", "notes")
    click("#run")
    assert download("refreshed.csv")[1] == ["001", "ok", "收到"]
    select(b"\xff")
    click("#run")
    assert page.is_hidden("#save") and "暂停" in text("#message")
    select((title+"001,ok,收到").encode())
    click("#three")
    page.fill("#base", title + "001,ok,以前的备注")
    page.fill("#fresh", title + "001,ok,以前的备注")
    page.fill("#edited", title + "001,ok,")
    click("#run")
    assert totals() == [1, 0, 0] and download("refreshed.csv")[1][-1] == ""
    page.set_viewport_size({"width": 320, "height": 760})
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

    # Pasting over a selected example also starts a clean import.
    click("#travel")
    page.locator("#edited").evaluate("""(el, data) => {
      el.select()
      const dt = new DataTransfer()
      dt.setData('text/plain', data)
      el.dispatchEvent(new ClipboardEvent('paste', {clipboardData:dt, cancelable:true}))
    }""", title + "3,ok,own")
    assert page.input_value("#fresh") == "" and "3,ok,own" in page.input_value("#edited")
    click("#personal")
    click("#advanced")
    page.fill("#config", '{"keys":["id"],"checks":["tag"],"notes":["note"]}')
    payload = '<img src=x onerror=alert(1)>'
    source = title + '1,ok,"a\r\nb"\r\n2,yes,' + payload

    select(b"\xff")
    assert "UTF-8" in text("#message") and page.input_value("#edited") == ""
    select(source.encode())
    page.fill("#fresh", title + "2,yes,\n1,ok,")
    click("#run")
    assert totals() == [2, 0, 0]
    assert page.locator("#preview img").count() == 0
    assert download("refreshed.csv")[1:] == [["2", "yes", payload], ["1", "ok", "a\r\nb"]]
    click("[data-tab=review]")
    assert "无待核对项" in text("#preview")
    page.fill("#fresh", title + "".join(f"{i},ok,\n" for i in range(1, 115)))
    click("#run")
    assert page.is_visible("#weak") and page.is_hidden("#save")
    click("#allowWeak")
    click("#proceed")
    assert page.locator("#preview tbody tr").count() == 100
    assert "100" in text("#caption") and len(download("refreshed.csv")) == 115
    click("#next")
    assert page.locator("#preview tbody tr").count()==14
    page.fill("#find","114")
    assert page.locator("#preview tbody tr").count()==1
    assert len(download("refreshed.csv")) == 115
    click("[data-jump=review]")
    assert "核对字段不符" in text("#preview")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

    # Work through two genuine local file pickers using fresh synthetic data.
    click("#personal")
    page.set_viewport_size({"width": 1280, "height": 900})
    old = folder / "交接单.csv"
    new = folder / "重排后.csv"
    old.write_bytes(('\ufeff区,柜号,运单,交接记录,负责人\r\n'
                     '南,007,A,"带上""钥匙"",\r\n下午",何\r\n'
                     '南,7,B,送到东门,周\r\n北,007,C,交保安,姚\r\n'
                     '南,008,\u3164,不能写,陈\r\n').encode())
    new.write_bytes(('柜号,区,运单,负责人\r\n7,南,B,方\r\n'
                     '007,北,D,\r\n007,南,A,\r\n008,南,\u3164,').encode())
    for idx,path in enumerate([old,new],1):
        with page.expect_file_chooser() as choose:
            page.locator("button.pick").nth(idx).click()
        choose.value.set_files(path)
        page.wait_for_function("() => !document.getElementById('run').disabled")
    set_roles("keys","keys","checks","notes","notes")
    click("#append")
    click("#run")
    assert totals()==[3,0,5]
    assert download("refreshed.csv")==[
        ["柜号","区","运单","负责人","交接记录"], ["7","南","B","方","送到东门"],
        ["007","北","D","",""], ["007","南","A","何",'带上"钥匙",\r\n下午'],
        ["008","南","\u3164","",""]]
    click("[data-jump=review]")
    page.select_option("#reason","conflict")
    click("#preview td button")
    assert all(v in text("#evidence") for v in ("周","方","第 4 行","第 2 行"))
    assert ["负责人","4","2","conflict"] in download("review.csv")
    click("[data-tab=audit]")
    assert len(download("audit.csv"))==9
    assert old.read_bytes().startswith(b"\xef\xbb\xbf") and b"007" in new.read_bytes()
    # Replacing the edited file must not silently shrink a composite key or guard.
    for roles in [("keys","keys","checks","notes"),("checks","keys","checks","notes")]:
        click("#personal")
        select("门店,票号,日期,备注\n南店,007,12月,南店留货".encode())
        page.fill("#fresh","门店,票号,日期,备注\n北店,007,12月,")
        click("#run")
        set_roles(*roles)
        click("#run")
        assert totals()==[0,0,1]
        select("票号,日期,备注\n007,12月,南店留货".encode())
        click("#run")
        assert page.is_hidden("#save") and "门店" in text("#lostList")
        click("#advanced")
        click("#run")
        assert page.is_hidden("#save") and "门店" in text("#message")
        click("#advanced")
        page.fill("#edited","票号,备注,门店,日期\n007,南店留货,南店,12月")
        click("#run")
        assert totals()==[0,0,1]
        page.fill("#edited","票号,备注,日期\n007,南店留货,12月")
        click("#run")
        assert page.is_hidden("#save")
        click("#remap")
        assert all(v=="ignore" for v in page.locator("#columns select").evaluate_all("xs=>xs.map(x=>x.value)"))
        click("#run")
        assert page.is_hidden("#save")
    click("#personal")
    # Simulate replacing the full contents via paste, then ensure the prior role
    # cannot revive after an explicit reset and a later file import.
    select("编号,批次,备注,负责人\n1,B,复数,高".encode())
    page.fill("#fresh","编号,批次,备注,负责人\n1,B,,")
    click("#run")
    set_roles("keys","checks","notes","notes")
    click("#run")
    page.locator("#edited").evaluate("""(el, csv) => {
        el.select()
        el.setRangeText(csv)
        el.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertFromPaste',data:csv}))
    }""","编号,批次,负责人\n1,B,高")
    click("#run")
    assert page.is_hidden("#save") and "备注" in text("#lostList")
    click("#remap")
    select("编号,批次,备注,负责人\n1,B,复数,高".encode())
    click("#run")
    assert page.is_hidden("#save")
    click("#personal")
    header="编号,批次,备注,负责人\n"
    click("#three")
    page.fill("#base",header+"001,A,冷藏,周\n002,B,原文,胡")
    page.fill("#edited",header+"001,A,冷藏,张\n002,B,新文,胡")
    page.fill("#fresh","编号,批次,负责人\n001,A,林\n002,C,胡")
    click("#run")
    set_roles("keys","checks","notes","notes")
    click("#append")
    click("#run")
    assert "1 格可" in text("#recovery") and totals()==[0,0,4]
    click("#restore")
    assert totals()==[1,0,3]
    assert download("refreshed.csv")[1:]==[["001","A","林","冷藏"],["002","C","胡",""]]
    click("#restore")
    assert totals()==[0,0,4]
    click("#restore")
    page.fill("#fresh","编号,批次,负责人\n001,A,林")
    click("#run")
    assert totals()==[0,0,4]
    click("#personal")
    page.fill("#edited",title+"".join(f"{i},X,\n" for i in range(120))+"999,Y,返工")
    page.fill("#fresh",title+"999,Y,")
    click("#run")
    set_roles("keys","checks","notes")
    click("#run")
    assert totals()==[1,120,0] and "120" in text("#quality")
    click("#qualityView")
    assert "空备注" in text("#preview")
    assert len(download("audit.csv"))==122
    click("[data-tab=review]")
    assert len(download("review.csv"))==1
    click("#personal")
    page.fill("#edited",title+"1,Ｎ／Ａ,危险")
    page.fill("#fresh",title+"1,Ｎ／Ａ,")
    click("#run")
    set_roles("keys","checks","notes")
    click("#run")
    assert totals()==[0,0,1] and download("refreshed.csv")[1][-1]==""
    page.fill("#edited",title+"1,南厅,归还\n2,南厅,")
    page.fill("#fresh",title+"1,南厅,\n2,南厅,")
    click("#run")
    assert page.is_visible("#weak") and page.is_hidden("#save")
    click("#allowWeak")
    click("#proceed")
    assert totals()==[1,1,0]
    click("#run")
    assert not page.is_checked("#allowWeak")
    # Mixed confirmations, canceled preview, opt-out and audit scope.
    click("#personal")
    page.set_viewport_size({"width":390,"height":844})
    page.fill("#edited","位,单,留言,私注\n"+"".join(f"{i},秋,提货,财务{i}\n" for i in range(5)))
    page.fill("#fresh","位,单,私注\n1,秋,\n")
    click("#run")
    set_roles("keys","checks","notes","notes")
    click("#append")
    page.fill("#fresh","位,单,留言\u200b\n1,秋,总部\n")
    click("#run")
    assert page.is_hidden("#save") and page.is_disabled("#proceed")
    assert "200B" in text("#similar") and "总部" in text("#similar")
    assert "私注" in text("#scope") and "单" in text("#weak")
    click("#allowSimilar")
    click("#allowWeak")
    assert page.is_disabled("#proceed")
    click("#revise")
    assert page.is_hidden("#risk") and page.is_hidden("#save")
    click("#run")
    assert not page.is_checked("#allowWeak") and not page.is_checked("#allowSimilar")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    click("#allowSimilar")
    click("#allowWeak")
    page.select_option("#scope select","skip")
    click("#proceed")
    assert download("refreshed.csv")==[["位","单","留言\u200b","留言"],["1","秋","总部","提货"]]
    for kind in ("audit","review"):
        click("[data-tab="+kind+"]")
        assert "私注" not in str(download(kind+".csv"))
    click("#run")
    assert page.is_disabled("#proceed")
    page.fill("#edited","位,单,留言,私注\n1,无单,危险,内部")
    assert page.is_hidden("#risk")
    page.fill("#fresh","位,单,留言,私注\n1,无单,,")
    click("#markerPanel summary")
    page.fill("#markers",page.input_value("#markers")+"\n无单")
    click("#run")
    assert totals()==[0,0,2]
    click("[data-tab=review]")
    assert download("review.csv")[1][-1]=="placeholder_guard"
    click("#defaults")
    assert page.is_hidden("#save")
    click("#run")
    assert totals()==[2,0,0]
    # A remap is not permission to discard a user's glossary.
    page.fill("#markers",page.input_value("#markers")+"\n无单")
    page.fill("#edited","位,单,交接\n1,无单,危险")
    page.fill("#fresh","位,单,交接\n1,无单,")
    click("#run")
    click("#remap")
    set_roles("keys","checks","notes")
    click("#run")
    assert totals()==[0,0,1]
    assert download("refreshed.csv")[1][-1]==""

    # Edit one field in a document with mixed line endings.
    click("#personal")
    click("#three")
    raw='位,签,留言\r\n01,U,"开\r\n灯"\r\n02,V,"关\r门"\n03,W,'
    for n,s in enumerate([raw,raw,raw.replace("关\r门","已锁")]):
        page.locator("input[type=file]").nth(n).set_input_files(
          dict(name="mixed.csv",mimeType="text/csv",buffer=s.encode()))
        page.wait_for_function("() => !document.getElementById('run').disabled")
    set_roles("keys","checks","notes")
    page.focus("#edited")
    page.keyboard.press("Control+End")
    page.keyboard.insert_text("登记")
    click("#run")
    assert totals()==[1,2,0]
    assert download("refreshed.csv")[1:]==[["01","U","开\r\n灯"],["02","V","已锁"],["03","W","登记"]]

    click("#personal")
    long="检修调度中心工单后续处理记录"
    page.fill("#edited",f"位置,单据,{long}内,{long}外\nA,e\u0301,工时,地址")
    page.fill("#fresh",f"位置,单据,{long}内,{long}外\nA,é,,")
    click("#run")
    set_roles("keys","checks","notes","ignore")
    assert page.locator("#columns b").evaluate_all("xs=>xs.every(x=>x.scrollWidth<=x.clientWidth+1)")
    click("#run")
    click("[data-tab=review]")
    click("#preview td button")
    assert all(s in text("#evidence") for s in ("U+0301","U+00E9","第 1 个字符"))

    # Exercise both measurement rounds through downloads and real file input.
    page.set_viewport_size({"width":1280,"height":900})
    click("#tryTrial")
    page.select_option("#order","1")
    def trial_download(selector):
        with page.expect_download() as pending:
            selector.click()
        return pending.value.path().read_bytes()
    for i,reason in enumerate(("conflict","reused")):
        click("#startTrial")
        files=[trial_download(page.locator("#trialFiles button").nth(j)) for j in range(3)]
        if not i:
            click("#personal")
            click("#three")
            for j,data in enumerate(files):
                page.locator("input[type=file]").nth(j).set_input_files(
                    dict(name="trial.csv",mimeType="text/csv",buffer=data))
                page.wait_for_function("() => !document.getElementById('run').disabled")
            set_roles("keys","checks","notes")
            click("#run")
            answer=trial_download(page.locator("#save"))
        else:
            assert page.is_hidden("#receipt")
            answer=files[2]  # Unmodified target misses the three edits.
        page.select_option("#cause",reason)
        page.set_input_files("#answerFile",dict(name="anon.csv",mimeType="text/csv",buffer=answer))
        click("#finishTrial")
    raw_receipt=trial_download(page.locator("#receipt"))
    receipt=list(csv.reader(io.StringIO(raw_receipt.decode())))
    click("#pool summary")
    upload=dict(name="trial.csv",mimeType="text/csv",buffer=raw_receipt)
    page.set_input_files("#receipts",upload)
    page.get_by_text("不比较耗时",exact=False).wait_for()
    assert "独立全对 1/1" in text("#summary") and "漏改 3 格" in text("#summary")
    page.set_input_files("#receipts",[upload,upload])
    page.get_by_text("与前面的记录重复",exact=False).wait_for()
    assert "独立全对" not in text("#summary")
    click("#forget")
    assert not text("#summary")
    assert receipt[1][5:]==["pass","0","0","true"]
    assert receipt[2][5:]==["incomplete","0","3","true"]
    assert all(word not in str(receipt) for word in ("anon.csv","按铃","转寄"))
    click("#again")
    click("#startTrial")
    click("#abandon")
    click("#startTrial")
    click("#abandon")
    assert text("#trialResults").count("未完成")==2
    assert not errors, errors
    assert not requests, requests
    print("Offline demo passed on desktop and mobile widths, including all downloads.")
    page.close()


if __name__ == "__main__":
    with sync_playwright() as p, TemporaryDirectory() as tmp:
        browser = p.chromium.launch(channel=os.environ.get("BROWSER_CHANNEL"), headless=True)
        check(browser, Path(tmp))
        browser.close()
