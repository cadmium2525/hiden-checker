"""Touch tests for choosing and editing secret cards. No game images are needed."""
import argparse
from functools import partial
from http.server import ThreadingHTTPServer
from shutil import which
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

from verify import Handler, ROOT, select_once
from verify_history import manual, press, quick, saved


def choose(page, genre, stars, name, slot=0):
    select_once(page, f'[data-genre="{slot}"]', genre)
    page.tap(f'#slot-{slot} [data-preset="{stars}"]')
    quick(page, name, slot)


def check_catalog(page):
    manual(page, "single")
    dictionary = page.evaluate("DICT.map(d=>[d.cat,d.name])")
    cats = set(cat for cat, name in dictionary)
    available = page.locator("[data-genre] option").evaluate_all("els=>els.map(e=>e.value)")
    assert len(cats) == 14 and len(dictionary) == 184
    assert ["noramon", "ハスタ"] in dictionary
    assert available[0] == "quick" and set(available[1:]) == cats
    for cat in available[1:]:
        select_once(page, "[data-genre]", cat)
        expected = [name for family, name in dictionary if family == cat]
        names = page.locator(".quick button").evaluate_all("els=>els.map(e=>e.dataset.name)")
        assert sorted(names) == sorted(expected), cat
        assert len(names) == len(set(names))
        assert page.locator("[data-preset]").count() == (6 if cat in ("noble", "road") else 3)
    choose(page, "noramon", 2, "カワズモー")
    assert page.locator(".quick button").count() == 27
    assert page.locator('[data-name="カワズモー"]').get_attribute("aria-disabled") == "true"
    page.locator('[data-name="カワズモー"]').evaluate("b=>b.click()")
    assert page.locator(".secret-card").count() == 1
    # Adding a row should not lose the genre or reset the scrolled list.
    page.eval_on_selector(".quick", "el=>el.scrollTop=el.scrollHeight")
    y = page.locator(".quick").bounding_box()["y"]
    scroll = page.eval_on_selector(".quick", "el=>el.scrollTop")
    for item in ["ラブカ", "ハスタ", "ヤオビクニ"]:
        quick(page, item)
        assert page.input_value("[data-genre]") == "noramon"
        assert page.locator("[data-preset='2']").get_attribute("aria-pressed") == "true"
        assert abs(page.eval_on_selector(".quick", "el=>el.scrollTop") - scroll) < 2
        assert abs(page.locator(".quick").bounding_box()["y"] - y) < 3
    assert page.evaluate("slots[0].secrets.map(s=>s.star)") == [2]*4
    print("All dictionary entries, category selection, duplicates and repeat additions OK")


def check_edits(page):
    page.tap('[data-card][title^="カワズモー"]')
    assert page.locator(".sec:visible").count() == 1
    page.tap('.sec:visible [data-star="3"]')
    assert "★3" in page.locator('[data-card][aria-expanded=true]').get_attribute("title")
    page.tap("[data-edit-done]")
    page.tap('[data-card][title^="ヤオビクニ"]')
    page.tap(".sec:visible .del")
    assert page.locator(".secret-card").count() == 3
    assert not page.locator('[data-name="ヤオビクニ"]').get_attribute("aria-disabled")
    choose(page, "noble", 6, "高貴なる獣族")
    assert "☆6（黄0・ピンク3）" in page.locator('[data-card][title^="高貴"]').get_attribute("title")
    assert page.evaluate("computeResult().scores[0].cats.noble") == 26
    page.tap('[data-card][title^="高貴"]')
    page.tap('[data-set-strength="4"]')
    assert "☆4（黄2・ピンク1）" in page.locator('[data-card][title^="高貴"]').get_attribute("title")
    page.tap('[data-view="detail"]')
    assert page.locator(".sec:visible").count() == 4
    page.tap('[data-view="cards"]')
    assert not page.locator(".sec:visible").count()
    page.tap('[data-search-switch]')
    page.fill('[data-addname]', 'もんだび')
    assert not page.is_visible(".custom-entry")
    assert page.locator("[data-preset]").count() == 3
    page.tap('[data-preset="3"]')
    page.press('[data-addname]', 'Enter')
    assert page.locator('[data-card][title^="モンスターダービー"][title$="★3"]').count() == 1
    page.fill('[data-addname]', "ﾗﾌﾟｶ")
    assert page.locator('[data-name="ラブカ"]').get_attribute("aria-disabled") == "true"
    page.fill('[data-addname]', '見本<img id="test">')
    page.select_option('[data-addcat]', 'ex|')
    page.tap('[data-act="add"]')
    assert not page.locator("#test").count()
    assert page.evaluate("slots[0].secrets.at(-1).cat") == "ex"
    page.tap('[data-card][title^="見本"]')
    page.fill(".sec:visible .nm", "育成論")
    page.tap("[data-edit-done]")
    assert not page.is_visible("[data-edit-done]")
    assert page.locator('[data-card][title^="育成論"]').count() == 1
    page.tap('[data-card][title^="育成論"]')
    page.fill(".sec:visible .nm", "護り手")
    page.tap('.sec:visible [data-star="2"]')
    assert page.locator('[data-card][title^="護り手"][title$="★2"]').count() == 1
    page.tap('[data-edit-done]')
    page.tap('[data-search-switch]')
    choose(page, "scenario", 3, "星統べる六天")
    choose(page, "faction", 3, "トーブルの護り手・ロード")
    choose(page, "aptDist", 2, "近距離適性")
    choose(page, "aptTerrain", 1, "海岸適性")
    choose(page, "tournament", 1, "四大大会制覇")
    choose(page, "tournament", 2, "四大大会完全制覇")
    assert page.evaluate("slots[0].secrets.slice(-3).map(s=>s.name)") == [
        "トーブルの護り手・ロード", "海岸適性", "四大大会完全制覇"
    ]
    assert page.locator('[data-card]').first.get_attribute("title").startswith("海岸適性")
    assert page.locator('[data-card]').last.get_attribute("title").startswith("高貴なる獣族")
    saved(page)
    print("Inline editing, star colors, alias search, custom secrets and exclusive categories OK")


def check_layout(page):
    for width in [320, 360, 375, 390, 430, 768, 815, 1280]:
        page.set_viewport_size({"width": width, "height": 844})
        errors = page.evaluate("""()=>{
          const result=[];
          const cards=[...document.querySelectorAll(".secret-card")];
          const boxes=cards.map(e=>e.getBoundingClientRect());
          if(document.documentElement.scrollWidth>innerWidth)result.push("overflow");
          if(boxes[0].y!==boxes[2].y||boxes[3].y<=boxes[2].y)result.push("columns");
          for(const card of cards){
            const cv=card.querySelector("canvas");
            if(cv.getBoundingClientRect().height<44)result.push("small target");
            if(!cv.getContext("2d").getImageData(60,60,1,1).data[3])result.push("not painted");
          }
          return result;
        }""")
        assert not errors, (width, errors)
    page.set_viewport_size({"width": 390, "height": 844})
    print("Painted three-column cards and touch sizes, 320px–1280px OK")


def check_family(page):
    page.tap('[data-nav="home"]')
    manual(page, "family")
    page.tap('#slot-1 [data-search-switch]')
    page.fill('[data-addname="1"]', 'もんだび')
    choose(page, "tournament", 2, "モンスターダービー")
    assert page.input_value('[data-addname="1"]') == 'もんだび'
    quick(page, "モンスターダービー", 1)
    choose(page, "noramon", 1, "カワズモー", 2)
    assert page.input_value('[data-genre="0"]') == "tournament"
    assert page.input_value('[data-genre="2"]') == "noramon"
    assert page.evaluate("computeResult().common.points") == 2.5
    page.tap('#slot-2 [data-search-switch]')
    page.fill('[data-addname="2"]', 'モンダビ')
    quick(page, "モンスターダービー", 2)
    assert page.evaluate("computeResult().common.points") == 5
    saved(page)
    score = page.inner_text("#score-num")
    page.tap("#slot-0 [data-view=detail]")
    page.tap(".jump-book")
    assert page.locator(".secret-card:visible").count() == 4
    assert not page.locator(".catalog:visible").count()
    page.tap("#slot-2 [data-open-catalog]")
    assert page.input_value('[data-addname="2"]') == "モンダビ"
    press(page, "list")
    page.locator(".j-open").filter(has_text="祖父母").first.tap()
    assert page.inner_text("#score-num") == score
    assert page.locator(".secret-card").count() == 4
    assert page.locator(".catalog:visible").count() == 0
    page.tap('[data-nav=export]')
    page.wait_for_function("document.querySelector('#export-img').naturalWidth===1560")
    page.tap("#export-close")
    print("Family drafts, common secrets, saved history, reopening and family PNG OK")


def check_road(page):
    page.tap('[data-nav="home"]')
    manual(page, "single")
    choose(page, "road", 1, "紅華の先導者")
    page.tap('[data-view="detail"]')
    for step, yellow, pink in [("y+",2,0), ("y+",3,0), ("y-",2,0), ("p+",2,1), ("p-",2,0)]:
        page.tap(f'[data-act="{step}"]')
        saved(page)
        secret = page.evaluate("""async()=> {
          const rows = (await Records.read()).rows;
          return rows.find(r=>r.members[0].secrets[0].name==="紅華の先導者").members[0].secrets[0];
        }""")
        assert (secret["star"],secret["yellow"],secret["pink"])==(yellow+pink,yellow,pink)
    print("Road star counts saved after yellow and pink edits OK")


def run():
    parser = argparse.ArgumentParser()
    parser.add_argument("--webkit", action="store_true")
    args = parser.parse_args()
    errors = []
    with sync_playwright() as p, ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=ROOT)) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        engine = p.webkit if args.webkit else p.chromium
        browser = engine.launch(executable_path=engine.executable_path if args.webkit else which("chromium"))
        page = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True,
                                reduced_motion="reduce", color_scheme="dark" if args.webkit else "light")
        page.set_default_timeout(8000)
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.on("request", lambda req: errors.append(req.url) if
                urlsplit(req.url).hostname not in [None, "127.0.0.1"] or req.method != "GET" else None)
        page.goto(f"http://127.0.0.1:{server.server_port}/")
        try:
            check_catalog(page)
            check_edits(page)
            check_layout(page)
            check_family(page)
            check_road(page)
            assert not errors, errors
        finally:
            browser.close()
            server.shutdown()


if __name__ == "__main__":
    run()
