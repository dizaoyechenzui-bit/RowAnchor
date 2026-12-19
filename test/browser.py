"""Optional integration test. Requires Playwright for Python and a local browser.
Build dist/RowAnchor.html with npm run demo first. No network is needed at runtime.
"""
from pathlib import Path
import csv
import io
import os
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
    page.goto((Path(__file__).resolve().parents[1] / "dist/RowAnchor.html").as_uri())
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
    click("#cuts")
    assert totals() == [4, 0, 4] and not page.is_checked("#three")
    assert "S02" in text("#sampleNote")
    rows = download("refreshed.csv")
    assert rows[0][-2:] == ["修改意见", "复核人"]
    assert rows[1][-2:] == ["背景音乐调低", "周"]
    assert rows[2][-2:] == ["片头字幕提前两帧", "林"]
    assert rows[3][-2:] == rows[4][-2:] == ["", ""]
    click("[data-tab=review]")
    assert len(download("review.csv")) == 5
    page.set_viewport_size({"width": 375, "height": 830})
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.fill("#fresh", "x,y,z")
    assert page.locator("#results").is_hidden()
    click("#run")
    assert "missing column" in text("#message") and page.locator("#save").is_hidden()

    click("#travel")
    if not page.locator("#config").is_visible():
        click("#settings summary")
    page.fill("#config", '{"keys":["id"],"checks":["tag"],"notes":["note"]}')
    title = "id,tag,note\r\n"
    payload = '<img src=x onerror=alert(1)>'
    source = title + '1,ok,"a\r\nb"\r\n2,yes,' + payload
    picker = page.locator("input[type=file]").nth(1)

    def select(data):
        picker.set_input_files({"name": "source.csv", "mimeType": "text/csv", "buffer": data})
        page.wait_for_function("() => !document.getElementById('run').disabled")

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
    assert page.locator("#preview tbody tr").count() == 100
    assert "100" in text("#caption") and len(download("refreshed.csv")) == 115
    assert not errors, errors
    assert not requests, requests
    print("Offline demo passed on desktop and mobile widths, including all downloads.")
    page.close()


if __name__ == "__main__":
    with sync_playwright() as p, TemporaryDirectory() as tmp:
        browser = p.chromium.launch(channel=os.environ.get("BROWSER_CHANNEL"), headless=True)
        check(browser, Path(tmp))
        browser.close()
