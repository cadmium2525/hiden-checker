"""PWA, offline OCR, thumbnail storage and optional backups. Only loopback is used."""
import argparse
import base64
from copy import deepcopy
from functools import partial
from http.server import ThreadingHTTPServer
import json
import secrets
from shutil import which
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

from verify import Handler, ROOT, picture, select_once
from verify_history import export, manual, press, quick, saved, upload

SCOPE = "/hiden-checker/"


class AppServer(Handler):
    """Use the same URL layout as Pages. Simulate a new release and a real server outage."""
    offline = False
    updated = False

    def do_GET(self):
        if not self.path.startswith(SCOPE):
            self.send_error(404)
            return
        if self.offline:
            self.close_connection = True
            return
        self.path = "/" + self.path[len(SCOPE):]
        if self.updated and self.path == "/sw-assets.js":
            text = (ROOT / "sw-assets.js").read_text().replace('RELEASE="', 'RELEASE="update-')
            self.send_response(200)
            self.send_header("Content-Type", "application/javascript")
            self.end_headers()
            self.wfile.write(text.encode())
            return
        super().do_GET()


def check_shell(page, url, webkit):
    page.goto(url)
    page.wait_for_selector("#offline-state.ready")
    page.wait_for_function("!!navigator.serviceWorker.controller")
    summary = page.evaluate("""async()=>{
        const reg=await navigator.serviceWorker.ready;
        const manifest=await (await fetch(document.querySelector("link[rel=manifest]").href)).json();
        for(const entry of manifest.icons){
          const img=new Image(); img.src=entry.src; await img.decode();
          if(entry.sizes!==img.naturalWidth+'x'+img.naturalHeight)throw Error(entry.src);
        }
        const keys=await caches.keys();
        const cached=await (await caches.open(keys[0])).keys();
        return [reg.scope,manifest.display,new URL(manifest.start_url,reg.scope).href,
          cached.map(r=>r.url),document.querySelector('meta[name=viewport]').content];
    }""")
    assert summary[:3] == [url, "standalone", url]
    assert all(item.startswith(url) for item in summary[3])
    assert url + "assets/ocr/jpn.traineddata" in summary[3]
    assert url + "assets/folio.pack" in summary[3]
    assert "maximum-scale=1" in summary[4] and "user-scalable=no" in summary[4]
    assert page.evaluate("""()=>{
        const test=(type,props={})=>{
          const e=Object.assign(new Event(type,{cancelable:true}),props);
          document.dispatchEvent(e);return e.defaultPrevented;
        };
        return test("gesturestart")&&test("gesturechange")&&test("wheel",{ctrlKey:true})&&
          test("keydown",{ctrlKey:true,key:"+"})&&test("touchmove",{touches:[1,2]})&&
          !test("wheel")&&!test("touchmove",{touches:[1]})&&!test("keydown",{key:"+"});
    }""")
    if not webkit:
        cdp = page.context.new_cdp_session(page)
        cdp.send("Page.enable")
        errors = cdp.send("Page.getInstallabilityErrors")["installabilityErrors"]
        assert not errors, errors
        cdp.detach()
    print("Standalone app, scoped cache, icon sizes, installability and zoom prevention OK")


def check_update(page):
    # Installing an update must not clear a draft.
    manual(page, "single")
    page.fill("[data-monster-name]", "入力中")
    page.evaluate('caches.open("unrelated-app").then(cache=>cache.put("/other",new Response("keep")))')
    AppServer.updated = True
    page.evaluate("navigator.serviceWorker.ready.then(reg=>reg.update()).then(()=>true)")
    page.wait_for_function("navigator.serviceWorker.ready.then(reg=>!!reg.waiting)")
    assert page.input_value("[data-monster-name]") == "入力中"
    page.tap('[data-nav="home"]')
    with page.expect_navigation():
        page.tap("[data-update]")
    page.wait_for_selector("#offline-state.ready")
    keys = page.evaluate("caches.keys()")
    assert len(keys) == 2 and "unrelated-app" in keys and any(":update-" in k for k in keys)
    assert page.is_hidden("[data-update]")
    print("New release waits for the user and leaves unrelated caches alone")


def check_numeric_reading(page):
    page.add_script_tag(path=ROOT / "tests" / "fixture.js")
    result = page.evaluate("""async()=>{
        const tests=[];
        for(const scale of [1,1.5,2]){
          // At 2x density, moving only the leading 5 by one pixel previously produced 62,217.
          for(const [value,shift] of [[52217,0],[52217,.5],[62217,0],[36268,0],[56565,0],[42935,0],[40172,0],[null,0]]){
            const shot=new Image();
            shot.src=testShot({detail:true,scale,powers:[value],digitOffsets:[shift],trim:20});
            await shot.decode();
            const cv=document.createElement("canvas");cv.width=shot.width;cv.height=shot.height;
            const ctx=cv.getContext("2d");ctx.drawImage(shot,0,0);
            const px=ctx.getImageData(0,0,cv.width,cv.height);
            const section=Lineage.find(px)[0];
            tests.push([value,PowerReader.read(px,section),PowerReader.read(px,{...section,detail:false}),
                        PowerReader.read(px,{...section,partialName:true}),scale,shift]);
            cv.width=cv.height=1;
          }
        }
        return tests;
    }""")
    for expected, actual, other, partial_name, scale, shift in result:
        assert expected == actual and other is None and partial_name is None, (expected, actual, scale, shift)
    print("Parent power 52,217 vs 62,217, digit offsets, blanks, crops and unsupported views OK")


def check_offline_ocr(page):
    pictures = [
        picture(page, f"shot-{pos}.jpg",
                "{detail:true,scale:1.5,powers:[52217,41172,45417],scroll:" + str(pos) + "}")
        for pos in (0, 324, 616)
    ]
    page.tap('[data-mode="family"]')
    page.set_input_files('[data-file="0"]', [pictures[2], pictures[0], pictures[1]])
    page.wait_for_selector('[data-capture="confirm"]')
    assert page.locator(".candidate").count() == 3
    assert "52,217" in page.locator(".candidate-meta").first.inner_text()
    page.tap('[data-capture="confirm"]')
    page.wait_for_selector("#kinship", timeout=150000)
    saved(page)
    assert page.evaluate("slots.every(s=>s.secrets.length && !s.ocrErr && s.icon)")
    assert page.evaluate("slots.map(s=>s.power)") == [52217, 41172, 45417]
    assert page.input_value('[data-power="0"]') == "52,217"
    assert page.evaluate("parseFloat(getComputedStyle(document.querySelector('[data-power]')).fontSize)>=16")
    score = page.inner_text("#score-num")
    page.fill('[data-power="0"]', "52000")
    page.fill('[data-power="1"]', "")
    page.locator('[data-power="1"]').blur()
    saved(page)
    assert page.inner_text("#score-num") == score
    page.tap('[data-nav="pick"]')
    select_once(page, '[data-role="1"]', "0")
    page.tap('[data-capture="confirm"]')
    page.wait_for_selector("#kinship")
    assert page.evaluate("slots.map(s=>s.power)") == [None, 52000, 45417]
    page.tap('[data-nav="pick"]')
    select_once(page, '[data-role="0"]', "0")
    page.tap('[data-capture="confirm"]')
    page.wait_for_selector("#kinship")
    page.tap('[data-species="0"]')
    page.tap('[data-kind="アーク"]')
    saved(page)
    parent = page.evaluate("slots[0].icon")
    record_id = page.get_attribute("#record-strip [data-record]", "data-record")
    assert page.evaluate("slots.map(s=>s.power)") == [52000, None, 45417]
    page.reload()
    press(page, "list")
    record = page.locator(f'.j-open[data-record="{record_id}"]')
    record.wait_for()
    assert record.locator(".j-fact img").count() == 3
    assert record.locator(":scope > .monster-icon").get_attribute("src") == parent
    record.tap()
    page.wait_for_selector("#kinship")
    assert page.get_attribute('[data-portrait="0"] img', "src") == parent
    assert page.inner_text('[data-species="0"]') == "アーク"
    page.tap('[data-species="0"]')
    page.wait_for_selector('[data-kind="アーク"] img')
    assert page.get_attribute('[data-kind="アーク"] img', "src") == parent
    page.tap("#guide form button")
    page.tap('[data-nav="home"]')
    page.tap('[data-mode="single"]')
    page.set_input_files('[data-file="0"]', pictures[1])
    page.tap('[data-capture="one"][data-index="0"]')
    page.wait_for_selector("#score-num", timeout=120000)
    saved(page)
    assert page.evaluate("slots[0].power") == 41172
    print("Offline family/single OCR, selection, manual corrections, chosen species and saved faces OK")
    return pictures[0]


def check_icons(page, photo):
    page.tap('[data-nav="home"]')
    manual(page, "single")
    page.fill("[data-monster-name]", "手入力")
    quick(page, "四大大会完全制覇")
    saved(page)
    score = page.inner_text("#score-num")
    page.tap("[data-edit-icon]")
    assert page.locator("[data-icon-pick]").bounding_box()["width"] > 120
    page.set_input_files("[data-icon-file]", photo)
    page.wait_for_selector(".icon-options button")
    assert page.locator(".icon-options button").first.bounding_box()["width"] >= 76
    page.locator(".icon-options button").first.tap()
    saved(page)
    assert page.inner_text("#score-num") == score
    assert page.get_attribute("[data-edit-icon] img", "src").startswith("data:image/jpeg;base64,")
    page.reload()
    press(page, "list")
    first = page.locator(".j-open").first
    assert "手入力" in first.inner_text()
    assert first.locator(".monster-icon").count() == 1
    press(page, "pick")
    page.wait_for_selector(".j-candidate")
    for i in (0, 1):
        page.locator(".j-candidate").nth(i).tap()
    press(page, "duel")
    page.wait_for_selector(".versus-art")
    assert page.locator(".versus-art.monster-icon").count() == 2
    press(page, "pick")
    press(page, "backup")
    page.wait_for_selector("#j-with-icons")
    assert not page.is_checked("#j-with-icons")
    without = export(page)
    assert not any("icon" in m for r in without["records"] for m in r["members"])
    page.check("#j-with-icons")
    with page.expect_download() as event:
        press(page, "download")
    data = json.loads(event.value.path().read_text())
    assert all("icon" in m for r in data["records"] for m in r["members"])
    assert not any(key in json.dumps(data) for key in ("blob:", "imgURL", "portrait", "avatar", "ocrMsg"))
    for value in ("https://invalid.example/face.png", "data:image/jpeg;base64,/9j/AAAA"):
        invalid = deepcopy(data)
        invalid["records"][0]["members"][0]["icon"] = value
        assert "正しくありません" in upload(page, invalid)
    press(page, "clear")
    page.tap("[data-erase]")
    page.wait_for_selector('[data-j="download"]:disabled')
    assert page.evaluate("MonsterIcons.forSpecies('アーク')") == ""
    assert "追加 " + str(len(data["records"])) + "件" in upload(page, data)
    press(page, "merge")
    page.wait_for_selector(".j-open")
    assert page.locator(".j-open > .monster-icon").count() == len(data["records"])
    page.locator(".j-open").first.tap()
    page.tap("[data-edit-icon]")
    page.tap("[data-icon-clear]")
    saved(page)
    page.reload()
    press(page, "list")
    assert "手入力" in first.inner_text()
    assert not first.locator(".monster-icon").count()
    print("Manual icon, comparison, backup opt-in, validation, deletion, restore and removal OK")


def check_closed_book(page):
    # Only a generated throwaway credential is used in this public test.
    assert page.locator("#book").is_enabled()
    page.tap("#book")
    gate = page.locator("#book-gate[open]")
    gate.wait_for()
    dummy = b"HD1-" + base64.urlsafe_b64encode(secrets.token_bytes(32)).rstrip(b"=")
    gate.locator("input[type=file]").set_input_files({
        "name": "test.txt", "mimeType": "text/plain", "buffer": dummy})
    page.wait_for_function("document.querySelector('#book-gate .gate-error')?.textContent.includes('この鍵')")
    assert page.locator("#app .home").count() == 1
    assert page.locator("#book-gate input[type=file]").input_value() == ""
    assert page.locator("#book-gate input[type=password]").input_value() == ""
    gate.locator('button[aria-label="閉じる"]').tap()
    gate.wait_for(state="detached")
    print("Book entry point, offline lock and rejection of an unrelated key OK")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--webkit", action="store_true")
    args = parser.parse_args()
    handler = partial(AppServer, directory=ROOT)
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, \
            sync_playwright() as runner, TemporaryDirectory() as profile:
        Thread(target=server.serve_forever, daemon=True).start()
        url = f"http://127.0.0.1:{server.server_port}{SCOPE}"
        engine = runner.webkit if args.webkit else runner.chromium
        ctx = engine.launch_persistent_context(
            profile, executable_path=engine.executable_path if args.webkit else which("chromium"),
            viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True,
            reduced_motion="reduce", locale="ja-JP")
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.set_default_timeout(20000)
        problems = []
        page.on("pageerror", lambda err: problems.append(str(err)))
        page.on("request", lambda r: problems.append([r.method, r.url[:100]])
                if urlsplit(r.url).hostname not in [None, "127.0.0.1"] or r.method != "GET" else None)
        try:
            check_shell(page, url, args.webkit)
            check_update(page)
            AppServer.offline = True
            reply = page.reload()
            assert reply.ok and reply.from_service_worker
            page.wait_for_selector("#offline-state.ready")
            check_closed_book(page)
            check_numeric_reading(page)
            photo = check_offline_ocr(page)
            check_icons(page, photo)
            assert not problems, problems
        finally:
            ctx.close()
            server.shutdown()


if __name__ == "__main__":
    main()
