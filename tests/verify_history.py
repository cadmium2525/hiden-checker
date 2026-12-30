"""Verify history, comparisons and portable backups in isolated browser contexts."""
import argparse
import json
from copy import deepcopy
from functools import partial
from http.server import ThreadingHTTPServer
from shutil import which
from threading import Thread

from playwright.sync_api import sync_playwright

from verify import ROOT, Handler


def press(page, action):
    page.locator(f'[data-j="{action}"]').first.tap()


def saved(page):
    page.wait_for_function(
        'document.querySelector("#record-strip [role=status]")?.textContent==="履歴に保存済み"'
    )


def quick(page, name, slot=0):
    page.tap(f'[data-act="quick"][data-slot="{slot}"][data-name="{name}"]')


def manual(page, mode):
    page.tap(f'[data-mode="{mode}"]')
    page.tap('[data-nav="manual"]')


def export(page):
    with page.expect_download() as event:
        press(page, "download")
    download = event.value
    assert download.suggested_filename.startswith("hiden-history-")
    text = download.path().read_text(encoding="utf-8")
    for key in ["imgURL", "data:image", "blob:", "avatar", "portrait", "cardIndex", "ocrMsg"]:
        assert key not in text, key
    return json.loads(text)


def upload(page, data):
    page.set_input_files("#j-file", {
        "name": "履歴.json", "mimeType": "application/json",
        "buffer": data if isinstance(data, bytes) else json.dumps(data).encode(),
    })
    page.wait_for_function("""()=>{
      const text=document.getElementById("j-preview").textContent;
      return text && !text.includes("確認中");
    }""")
    return page.inner_text("#j-preview")


def make_history(page):
    press(page, "list")
    page.wait_for_selector(".j-empty")
    page.locator('[data-nav="home"]').first.tap()
    manual(page, "single")
    page.fill('[data-monster-name="0"]', "テスト①")
    assert not page.locator(".j-strip").count()
    quick(page, "四大大会完全制覇")
    quick(page, "高貴なる獣族")
    page.tap('[data-view="detail"]')
    page.tap('[data-act="p+"]')
    page.tap('[data-star="3"]')
    press(page, "favorite")
    saved(page)
    page.reload()
    press(page, "list")
    page.wait_for_selector(".j-card")
    assert page.locator(".j-card").count() == 1
    assert page.locator(".j-star").get_attribute("aria-pressed") == "true"
    press(page, "open")
    assert page.input_value('[data-monster-name="0"]') == "テスト①"
    page.fill('[data-monster-name="0"]', "テストＡ")
    saved(page)
    page.tap('[data-nav="home"]')

    manual(page, "family")
    for i, name in enumerate(["親鳥", "風", "空"]):
        page.fill(f'[data-monster-name="{i}"]', name)
        quick(page, "四大大会完全制覇", i)
        if i < 2:
            assert not page.locator(".j-strip").count()
    quick(page, "六英雄杯・煌", 1)
    for i in [0, 1]:
        page.tap(f'[data-species="{i}"]')
        page.locator(".species-list button").first.tap()
    assert page.inner_text(".kin-title span") == "−10点"
    page.select_option('[data-same="2"]', "same")
    assert page.inner_text(".kin-title span") == "−25点"
    page.locator("#penalty").evaluate("""el=>{
      el.value=80;el.dispatchEvent(new Event("input",{bubbles:true}));
    }""")
    saved(page)
    press(page, "list")
    page.wait_for_selector(".j-card")
    assert page.locator(".j-card").count() == 2
    cards = page.locator(".j-open")
    assert "親鳥" in cards.first.inner_text()
    page.select_option('[data-filter="sort"]', "score")
    assert "テストＡ" in cards.first.inner_text()
    page.fill('[data-filter="search"]', "六英雄")
    assert cards.count() == 1 and "親鳥" in cards.first.inner_text()
    page.select_option('[data-filter="mode"]', "single")
    page.wait_for_selector(".j-none")
    press(page, "reset")
    press(page, "stars")
    assert cards.count() == 1 and "テストＡ" in cards.first.inner_text()
    page.fill('[data-filter="search"]', "テストa")
    assert cards.count() == 1
    press(page, "open")
    press(page, "pick")
    page.wait_for_selector(".j-candidate")
    assert page.locator(".j-candidate").count() == 4
    assert "テストＡ" in page.inner_text("#j-tray")
    assert page.is_disabled('[data-j="duel"]')
    page.fill('[data-filter="search"]', "六英雄")
    assert page.locator(".j-candidate").count() == 1
    page.tap(".j-candidate")
    press(page, "duel")
    assert page.locator(".versus-name strong").all_inner_texts() == ["テストＡ", "風"]
    assert "100%" in page.inner_text(".versus-top")
    assert page.locator(".versus-table").first.locator("tbody tr").count() == 13
    assert "完全制覇★1" in page.inner_text(".versus-body")
    assert "×0.75" in page.inner_text(".versus-body")
    assert "黄1・桃1" in page.inner_text(".versus-body")
    page.tap("#j-difference")
    assert not page.locator(".j-same:visible").count()
    press(page, "swap")
    assert page.locator(".versus-name strong").all_inner_texts() == ["風", "テストＡ"]
    assert page.is_checked("#j-difference")
    press(page, "pick")
    page.wait_for_selector(".j-candidate")
    assert page.input_value('[data-filter="search"]') == "六英雄"
    page.locator("#j-tray [data-j=toggle]").last.tap()
    page.fill('[data-filter="search"]', "")
    page.locator(".j-candidate").filter(has_text="祖父母2").tap()
    press(page, "duel")
    assert page.locator(".versus-name strong").all_inner_texts() == ["風", "空"]
    assert "80%" in page.inner_text(".versus-top")
    assert "−25点" not in page.inner_text(".versus-body")
    press(page, "backup")
    data = export(page)
    assert len(data["records"]) == 2
    single = next(r for r in data["records"] if r["mode"] == "single")
    assert single["favorite"] and single["members"][0]["name"] == "テストＡ"
    secrets = single["members"][0]["secrets"]
    assert secrets[0]["star"] == 3 and secrets[1]["pink"] == secrets[1]["yellow"] == 1
    print("Auto-save, reload, edits, favorites, filters, sorting, comparison and JSON export OK")
    return data


def restore(page, data):
    press(page, "backup")
    page.wait_for_selector("#j-file", state="attached")
    assert page.is_disabled('[data-j="download"]')
    assert "追加 2件" in upload(page, data)
    press(page, "merge")
    page.wait_for_selector(".j-card")
    page.reload()
    press(page, "list")
    page.locator(".j-open").filter(has_text="親鳥").tap()
    saved(page)
    assert page.input_value("#penalty") == "80"
    assert page.input_value('[data-same="2"]') == "same"
    assert page.inner_text(".kin-title span") == "−25点"
    assert page.locator(".species-button.chosen").count() == 2
    press(page, "list")
    page.locator(".j-open").filter(has_text="テストＡ").tap()
    assert page.locator('[data-j="favorite"]').get_attribute("aria-pressed") == "true"
    page.tap('[data-view="detail"]')
    page.tap('[data-act="p+"]')
    saved(page)
    press(page, "list")
    press(page, "backup")
    assert "登録済み 2件" in upload(page, data)
    assert page.locator('[data-j="merge"]').count() == 0
    current = export(page)
    record = next(r for r in current["records"] if r["mode"] == "single")
    assert record["members"][0]["secrets"][1]["pink"] == 2
    print("Restore into empty browser, manual species, penalty, settings and repeat import OK")

    # The entire file must be valid before any records can be merged.
    bad = deepcopy(data)
    bad["records"][0]["id"] = "b" * 32
    bad["records"][1]["members"][0]["secrets"][0]["star"] = 10
    for invalid in [bad, b"{", {}, dict(data, version=80), dict(data, records=[record, record])]:
        assert "ファイル" in upload(page, invalid) or "バージョン" in page.inner_text("#j-preview")
        assert not page.locator('[data-j="merge"]').count()
    assert export(page)["records"] == current["records"]

    # Simulate a backup from an older scoring formula with a free text name.
    new = deepcopy(record)
    name = '<img id="untrusted" src="missing">'
    new.update(id="a" * 32, score=0)
    new["members"][0]["name"] = name
    new["members"][0]["secrets"][0].update(needCheck=True, candidates=["テスト", name])
    assert "追加 1件" in upload(page, dict(data, records=[record, new]))
    press(page, "merge")
    page.wait_for_selector(".j-card")
    assert page.locator(".j-card").count() == 3
    item = page.locator(".j-open").filter(has_text="untrusted")
    assert "保存時 0.0点" in item.inner_text()
    assert item.locator(".j-score b").inner_text() != "0.0"
    assert not page.locator("#untrusted").count()
    item.tap()
    assert page.input_value('[data-monster-name="0"]') == name
    assert not page.locator("#untrusted").count()
    page.tap('[data-act="accept"]')
    saved(page)
    press(page, "list")
    press(page, "delete")
    page.tap(".j-confirm button:not([data-erase])")
    assert page.locator(".j-card").count() == 3
    press(page, "delete")
    page.tap("[data-erase]")
    page.wait_for_function("document.querySelectorAll('.j-card').length===2")
    press(page, "backup")
    press(page, "clear")
    page.tap("[data-erase]")
    page.wait_for_selector('[data-j="download"]:disabled')
    press(page, "list")
    page.wait_for_selector(".j-empty")
    print("Validation, safe rendering, recalculation, review badges and confirmed deletion OK")


def no_storage(page):
    page.evaluate("""Object.defineProperty(window, "indexedDB", {
        get(){throw new Error("storage disabled");}, configurable:true
    })""")
    manual(page, "single")
    quick(page, "四大大会制覇")
    page.wait_for_selector("#record-strip .j-warning")
    press(page, "backup")
    assert len(export(page)["records"]) == 1
    print("Unavailable browser storage still allows direct backup OK")


def check_scoring_edits(page):
    page.tap("[data-guide=rules]")
    assert page.locator("#guide .noble-scale span").count() == 6
    assert page.locator("#guide .noble-scale .peak").inner_text().splitlines() == ["☆6", "26点"]
    assert page.locator("#guide [data-scale=four] [role=cell]").all_inner_texts() == [
        "11点", "20.5点", "22.5点", "9点", "16点", "18点"
    ]
    assert page.locator("#guide [data-scale=story] [role=cell]").last.inner_text() == "7点"
    page.tap("#guide button")
    manual(page, "single")
    quick(page, "四大大会完全制覇")
    assert "× 0.75" in page.inner_text("#score-hero")
    assert "完全制覇★1" in page.inner_text(".eval.bad")
    page.tap('[data-view="detail"]')
    page.tap('[data-star="2"]')
    assert not page.locator("#score-hero .correction").count()
    quick(page, "高貴なる獣族")
    page.tap('[data-act="y-"]')
    for _ in range(3):
        page.tap('[data-act="p+"]')
    assert page.is_disabled('[data-act="p+"]') and page.is_disabled('[data-act="y+"]')
    assert "ノーブル☆6（26点満点）" in page.inner_text(".eval.good")
    quick(page, "星統べる六天")
    page.tap('[data-search-switch]')
    page.fill('[data-addname="0"]', "トーブルの護り手・ロード")
    page.tap('[data-preset="3"]')
    quick(page, "トーブルの護り手・ロード")
    saved(page)
    assert page.locator(".sec").count() == 3
    assert "トーブルの護り手・ロード★3（7点満点）" in page.inner_text(".eval.good")
    assert page.inner_text("#score-num") == "54.5"  # 20.5 + 1 + 26 + 7
    page.tap('[data-search-switch]')
    page.tap('[data-preset="1"]')
    quick(page, "傷だらけのプライド")
    assert page.locator(".sec").count() == 3
    assert page.inner_text("#score-num") == "53.5"
    print("Displayed scoring rules, one-star correction, pink stars and scenario/faction replacement OK")


def run():
    parser = argparse.ArgumentParser()
    parser.add_argument("--webkit", action="store_true")
    args = parser.parse_args()
    errors = []
    with sync_playwright() as p, ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=ROOT)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        engine = p.webkit if args.webkit else p.chromium
        browser = engine.launch(executable_path=engine.executable_path if args.webkit else which("chromium"))

        def fresh():
            page = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True,
                                    is_mobile=True, reduced_motion="reduce")
            page.set_default_timeout(8000)
            page.on("pageerror", lambda ex: errors.append(str(ex)))
            page.goto(f"http://127.0.0.1:{server.server_port}/")
            return page

        try:
            data = make_history(fresh())
            restore(fresh(), data)
            no_storage(fresh())
            check_scoring_edits(fresh())
            assert not errors, errors
        finally:
            browser.close()
            server.shutdown()


if __name__ == "__main__":
    run()
