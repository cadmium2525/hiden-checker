"""Verify history, comparisons and portable backups in isolated browser contexts."""
import argparse
import json
from copy import deepcopy
from functools import partial
from http.server import ThreadingHTTPServer
from shutil import which
from threading import Thread

from playwright.sync_api import sync_playwright

from verify import ROOT, Handler, select_once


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


def check_power(page):
    def enter(slot, value, expected):
        selector = f'[data-power="{slot}"]'
        page.fill(selector, value)
        page.press(selector, "Enter")
        assert page.input_value(selector) == expected

    def add_noramon(slot, name, stars):
        select_once(page, f'[data-genre="{slot}"]', "noramon")
        page.tap(f'#slot-{slot} [data-preset="{stars}"]')
        quick(page, name, slot)

    manual(page, "family")
    assert page.locator('[data-power][inputmode="numeric"]').count() == 3
    enter(0, "４２，９３５", "42,935")
    for i, name in enumerate(["シギー", "セシル", "ファントム"]):
        page.fill(f'[data-monster-name="{i}"]', name)
        add_noramon(i, "カワズモー" if i else "ラブカ", [2, 3, 1][i])
        if i < 2:
            assert not page.locator(".j-strip").count()
    saved(page)
    before = page.inner_text("#score-num")
    enter(1, "35478", "35,478")
    enter(2, "34,395", "34,395")
    enter(0, "０", "0")
    enter(0, "", "")
    assert page.locator(".indiv .power-tag").count() == 2
    enter(0, "42935", "42,935")
    for invalid in ["-3", "3.5", "42,93", "abc", "9007199254740992"]:
        enter(0, invalid, "42,935")
    assert page.inner_text("#score-num") == before
    press(page, "favorite")
    saved(page)
    page.reload()
    press(page, "list")
    press(page, "open")
    assert page.locator("[data-power]").evaluate_all("els=>els.map(e=>e.value)") == [
        "42,935", "35,478", "34,395"
    ]
    assert page.inner_text("#score-num") == before
    page.tap('[data-nav="home"]')
    manual(page, "single")
    assert not page.input_value("[data-power]")
    page.fill("[data-monster-name]", "風")
    quick(page, "モンスターダービー")
    add_noramon(0, "カワズモー", 2)
    saved(page)
    before = page.inner_text("#score-num")
    enter(0, "40000", "40,000")
    saved(page)
    assert page.inner_text("#score-num") == before
    assert page.inner_text("#score-hero .power-tag") == "総合力 40,000"
    press(page, "list")
    press(page, "backup")
    data = export(page)
    assert len(data["records"]) == 2
    family = next(r for r in data["records"] if r["mode"] == "family")
    assert [m["power"] for m in family["members"]] == [42935, 35478, 34395]
    assert next(r for r in data["records"] if r["mode"] == "single")["members"][0]["power"] == 40000
    print("Per-monster power input, validation, full-width digits, reload and unchanged scores OK")
    return data


def check_filters(page, data):
    single = next(r for r in data["records"] if r["mode"] == "single")
    press(page, "backup")
    page.wait_for_selector("#j-file", state="attached")
    for value in [-1, "1", False, 1.2, 2**53]:
        invalid = deepcopy(single)
        invalid["members"][0]["power"] = value
        assert "形式" in upload(page, dict(data, records=[invalid]))
        assert not page.locator('[data-j="merge"]').count()
    custom = '見本<img id="custom-secret">'
    for n, name in enumerate(["未入力", "ゼロ"]):
        record = deepcopy(single)
        record["id"] = str(n) * 32
        member = record["members"][0]
        member["name"] = name
        if n:
            member["power"] = 0
        else:
            del member["power"]
        secret = member["secrets"][0]
        secret.update(name="高貴なる獣族", cat="noble", tier="", yellow=0 if n else 3, pink=n*3)
        member["secrets"][1].update(name=custom, cat="other", tier="")
        data["records"].append(record)
    assert "追加 4件" in upload(page, data)
    press(page, "merge")
    page.wait_for_selector(".j-card")
    cards = page.locator(".j-open")

    def select(field, value):
        select_once(page, f'[data-filter="{field}"]', value)

    def order(*names):
        titles = cards.locator(".j-summary strong").all_inner_texts()
        assert [t.removeprefix("親") for t in titles] == list(names), titles

    select("sort", "power")
    order("シギー", "風", "ゼロ", "未入力")
    select("sort", "powerAsc")
    order("ゼロ", "風", "シギー", "未入力")
    assert page.is_disabled("[data-j=names]")
    select("genre", "noramon")
    assert page.is_visible("#j-names")
    btn = page.locator('[data-j=secret][data-name="カワズモー"]')
    assert btn.locator("small").inner_text() == "2件"
    btn.tap()
    assert page.is_hidden("#j-names")
    select("sort", "power")
    # The 42,935 parent lacks the selected secret. Only its grandparents qualify.
    order("風", "シギー")
    assert cards.last.locator(".j-fact.hit b").all_inner_texts() == ["★3", "★1"]
    select("sort", "stars")
    order("シギー", "風")
    press(page, "stars")
    order("シギー")
    press(page, "stars")
    page.fill("[data-filter=search]", "しぎー")
    assert not cards.count()
    page.fill("[data-filter=search]", "もんだび")
    order("風")
    page.fill("[data-filter=search]", "ふぁんとむ")
    order("シギー")
    assert cards.first.locator(".j-fact.hit b").all_inner_texts() == ["★1"]
    page.fill("[data-filter=search]", "")
    press(page, "pick")
    candidates = page.locator(".j-candidate")
    candidates.first.wait_for()
    assert candidates.count() == 3
    press(page, "names")
    assert btn.locator("small").inner_text() == "3体"
    btn.tap()
    assert [t.splitlines()[0] for t in candidates.locator("strong").all_inner_texts()] == [
        "祖父母1セシル ★", "単体風", "祖父母2ファントム ★"
    ]
    candidates.nth(0).tap()
    candidates.nth(1).tap()
    press(page, "duel")
    assert page.locator(".versus-side .power-tag").all_inner_texts() == ["総合力 35,478", "総合力 40,000"]
    press(page, "list")
    select("genre", "noble")
    assert page.input_value("[data-filter=sort]") == "new"
    assert page.eval_on_selector('[data-filter=sort] option[value=stars]', 'o=>o.disabled && o.hidden')
    page.tap('[data-j=secret][data-name="高貴なる獣族"]')
    select("sort", "starsAsc")
    order("未入力", "ゼロ")
    assert cards.locator(".j-match").all_inner_texts() == ["高貴なる獣族 ☆3", "高貴なる獣族 ☆6"]
    select("genre", "other")
    page.locator("[data-j=secret]").filter(has_text=custom).tap()
    assert not page.locator("#custom-secret").count()
    assert cards.count() == 2
    select("sort", "power")
    press(page, "reset")
    order("シギー", "風", "ゼロ", "未入力")
    print("Power sorting, missing values, secret categories, names, stars, family matches and comparison OK")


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
            powers = check_power(fresh())
            check_filters(fresh(), powers)
            no_storage(fresh())
            check_scoring_edits(fresh())
            assert not errors, errors
        finally:
            browser.close()
            server.shutdown()


if __name__ == "__main__":
    run()
