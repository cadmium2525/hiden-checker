"""Run the in-browser classifier with private gallery images. No files are uploaded or saved."""
import argparse
from base64 import b64encode
from collections import Counter, defaultdict
from functools import partial
from http.server import ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from shutil import which
import sys
from threading import Thread
from urllib.parse import urlsplit

from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

from verify import Handler, ROOT, picture

sys.path.insert(0, str(ROOT / "tools"))
from build_species import roster


def jpeg(im, quality=85):
    data = BytesIO()
    im.save(data, "JPEG", quality=quality)
    return data.getvalue()


def round_icon(tile, size):
    # The gallery has square frames. Scoring views have round borders, a
    # top-right rank badge and, in the detail tab, power text below.
    cv = Image.new("RGB", (176, 176), "#fffadd")
    ctx = ImageDraw.Draw(cv)
    ctx.rectangle((88, 32, 175, 145), "#714718")
    ctx.ellipse((1, 1, 174, 174), fill="#b88c41")
    mask = Image.new("L", cv.size, 0)
    ImageDraw.Draw(mask).ellipse((7, 7, 169, 169), fill=255)
    top = Image.new("RGB", cv.size, "#fff5df")
    top.paste(tile.resize((166, 166), Image.Resampling.LANCZOS), (5, 5))
    cv.paste(top, (0, 0), mask)
    ctx.rounded_rectangle((111, 1, 175, 65), 16, "#6942c7")
    ctx.rounded_rectangle((111, 32, 175, 57), 6, "#a005ae")
    ctx.polygon([(119, 7), (137, 19), (150, 6), (161, 13), (153, 41), (127, 41)], fill="#77f2ff")
    ctx.text((125, 34), "MR", fill="white")
    ctx.rounded_rectangle((11, 152, 165, 175), 6, "#080717")
    return cv.resize((size, size), Image.Resampling.LANCZOS)


def check_catalog(page, tiles):
    errors = []
    for start in range(0, len(tiles), 32):
        batch = []
        for name, kind, tile in tiles[start:start+32]:
            # Test both the original lighting, and bright in-game thumbnails
            # generated from the dimmed unowned portraits.
            images = [tile.resize((55, 55), Image.Resampling.LANCZOS)]
            if kind == "dim":
                tile = tile.point(lambda v: round(v / .545))
            images.append(round_icon(tile, 42))
            for img in images:
                src = "data:image/jpeg;base64," + b64encode(jpeg(img)).decode()
                batch.append([name, kind, src])
        errors += page.evaluate("""async batch=>{
          const errors=[];
          for(const [name,kind,src] of batch){
            const img=new Image();img.src=src;await img.decode();
            const px=imagePixels(img);
            const ref=Portraits.read(px,{x0:0,y0:0,x1:px.width,y1:px.height});
            const found=Portraits.identify(ref);
            if(kind==="placeholder"?ref!==null:found!==name){
              errors.push([name,kind,px.width,found]);
            }
          }
          return errors;
        }""", batch)
    assert not errors, errors
    print("Original lighting and 42px round badges on all portraits OK. Placeholders ignored.")


def check_views(page, groups):
    def select(data):
        page.tap('[data-mode="family"]')
        page.set_input_files('[data-file="0"]', data)
        page.wait_for_selector(".candidate")
        assert page.locator(".candidate").count() == 3

    def run(names, penalty):
        labels = page.locator(".candidate-meta").all_inner_texts()
        assert all(name in label for name, label in zip(names, labels)), labels
        page.tap('[data-capture="confirm"]')
        page.wait_for_selector("#kinship", timeout=180000)
        assert page.evaluate("computeResult().family.species") == names
        check(penalty)

    def check(penalty):
        values = page.evaluate("""()=>{
          const r=computeResult();return [r.beforePenalty,r.total,r.family.penalty];
        }""")
        assert values[2] == penalty and values[1] == max(0, values[0] - penalty), values
        displayed = f"{int(values[1] * 10 + .5) / 10:.1f}"
        assert page.inner_text("#score-num") == displayed
        assert page.inner_text("#live-num") == displayed

    def change(index, name, penalty):
        page.tap(f'[data-species="{index}"]')
        assert page.locator("[data-kind]").count() == len(groups) + 1
        page.tap(f'[data-kind="{name}"]')
        check(penalty)

    def shot(scroll, detail, icons):
        options = "{quality:1,scroll:" + str(scroll) + ",detail:" + str(detail).lower() + "}"
        file = picture(page, f"test-{scroll}.jpg", options)
        view = Image.open(BytesIO(file["buffer"])).convert("RGB")
        if detail:
            # A small portrait within the larger fixed panel simulates a change of framing.
            view.paste(icons[0].resize((137, 137)), (56, 266))
            positions = [(24, 929, 44), (24, 1260, 44)]
            icons = icons[1:]
        else:
            positions = [(44, 279, 60), (75, 548, 42), (75, 866, 42)]
        for icon, (x, y, size) in zip(icons, positions):
            if (582 if detail else 219) <= y - scroll and y - scroll + size <= 1040:
                view.paste(round_icon(icon, size), (x, y-scroll))
        file["buffer"] = jpeg(view, 92)
        return file

    # Distinct art from the same species, including a dimmed reference, must
    # stay distinct during scroll deduplication, then count once in scoring.
    icons = [groups["ピクシー"][0], groups["ピクシー"][-1], groups["ドラゴン"][0]]
    select([shot(y, False, icons) for y in (174, 0)])
    run(["ピクシー", "ピクシー", "ドラゴン"], 10)
    change(2, "ピクシー", 25)
    change(0, "ケンタウロス", 0)
    change(0, "", 25)
    change(2, "", 10)
    page.select_option('[data-same="1"]', "different")
    check(0)
    page.tap('[data-nav="home"]')
    icons = [groups["アーク"][0], groups["ヒノトリ"][2], groups["ヒノトリ"][-2]]
    select([shot(y, True, icons) for y in (616, 0, 324)])
    run(["アーク", "ヒノトリ", "ヒノトリ"], 0)
    change(0, "ヒノトリ", 25)
    change(0, "", 0)
    print("Overlapping list, detail tab, corrected species, manual overrides and score OK")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    counts = Counter()
    tiles = []
    groups = defaultdict(list)
    for name, kind, tile in roster(args.archive):
        counts[kind] += 1
        if not tile:
            continue
        tiles.append((name, kind, tile))
        if kind != "placeholder":
            groups[name].append(tile)
    print("Private source:", dict(counts))
    assert len(groups) == 34 and counts["normal"] + counts["dim"] == 383
    assert counts["dim"] > 0 and counts["placeholder"] == 37 and counts["empty"] == 40
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=ROOT))
    Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as runner:
        browser = runner.chromium.launch(executable_path=which("chromium"))
        page = browser.new_page(viewport={"width": 390, "height": 844}, reduced_motion="reduce",
                                is_mobile=True, has_touch=True)
        page.set_default_timeout(10000)
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.on("request", lambda req: errors.append(req.url) if
                urlsplit(req.url).hostname not in [None, "127.0.0.1"] or req.method != "GET" else None)
        page.goto(f"http://127.0.0.1:{server.server_port}/")
        page.add_script_tag(path=ROOT / "tests" / "fixture.js")
        assert page.evaluate("Species.names") == sorted(groups)
        check_catalog(page, tiles)
        check_views(page, groups)
        assert not errors, errors
        browser.close()
    server.shutdown()


if __name__ == "__main__":
    main()
