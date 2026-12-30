"""End-to-end OCR checks with synthetic list views and the bundled Tesseract worker.

Run with Python + Playwright + Chromium. No network access beyond loopback is needed.
"""
import argparse
import base64
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from shutil import which
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def picture(page, name, options):
    src = page.evaluate("()=>testShot(" + options + ")")
    return {"name": name, "mimeType": "image/jpeg", "buffer": base64.b64decode(src.split(",")[1])}


def select_once(page, selector, value):
    # Replacing a select and focusing the replacement reopens the native iOS picker.
    field = page.locator(selector).element_handle()
    field.evaluate("""el=>{
      el.focus = (...args)=>{ el.refocused=true; HTMLElement.prototype.focus.apply(el,args); };
    }""")
    page.select_option(selector, value)
    assert field.evaluate("""(el, value)=>{
      delete el.focus;
      return el.isConnected && !el.refocused && el.value===value;
    }""", value), selector
    field.dispose()


def test_common(page):
    errors = page.evaluate("""()=>{
      const failures=[];
      mode="family";
      const names=DICT.filter(d=>d.cat==="tournament"&&d.tier!=="four").map(d=>d.name);
      for(let three=0;three<=6;three++)for(let two=0;two<=11;two++){
        const lists=[[],[],[]];
        for(let k=0;k<three+two;k++){
          for(let i=0;i<3;i++){
            if(k>=three&&k%3===i)continue;
            lists[i].push(mkSecret(names[k],i+1));
          }
        }
        for(const l of lists){
          if(l.length)l.push(l[0]); // one individual cannot count twice
          l.push(mkSecret("育成論",2),mkSecret("高貴なる獣族",1));
          l.push(mkSecret("未認識（白秘伝・4枚目）",1,{cat:"tournament",tier:"weak"}));
        }
        const c=commonScore(lists);
        const expected=Math.min(25,three*5+two*2.5);
        if(c.points!==expected||c.list3.length!==three||c.list2.length!==two||
           c.list3.some(n=>c.list2.includes(n)))failures.push([three,two,c]);
        lists.forEach((list,i)=>slots[i].secrets=list);
        const {good,bad}=evaluate(computeResult());
        const mentions=items=>items.some(t=>t.includes("共通秘伝"));
        if(mentions(good)!==(expected>=20)||mentions(bad)!==(expected<=12.5))
          failures.push([three,two,expected,good,bad]);
      }
      const a=mkSecret("四大大会完全制覇",1),b=mkSecret("四大大会制覇",2);
      const c=commonScore([[a,b],[b],[a]]);
      if(c.points!==2.5||c.list2.join()!==a.name)failures.push(c);
      slots.forEach(clearSlot);
      mode="single";
      return failures;
    }""")
    assert not errors, errors
    print("Common bonus and feedback: 84 combinations, cap, duplicate names, categories and exclusions OK")


def test_scores(page):
    errors = page.evaluate("""()=>{
      const failures=[];
      const entries=DICT.filter(d=>d.cat==="tournament"&&d.tier!=="four");
      for(const [n,pts] of [0,1,1.9,2.7,3.4,4,4.6,6,5.8,5.6,5.4,5.2,5,5,5].entries()){
        const list=entries.slice(0,n).map(d=>mkSecret(d.name,2));
        if(n)list.push(list[0],mkSecret("四大大会制覇",1)); // exclude duplicate + weaker title
        list.push(mkSecret("育成論",2));
        slots[0].secrets=list;
        const result=computeResult(), sc=result.scores[0];
        const {good,bad}=evaluate(result);
        if(sc.tourCount!==n||sc.cats.tourCount!==pts||good.join().includes("大会秘伝")!==(n===7)||
           n>7&&!bad.join().includes("大会秘伝"))failures.push([n,sc.cats.tourCount,good,bad]);
      }
      const cases={retry:[0,34.9,35,35.04],progress:[35.1,36,74,74.9,74.94],trophy:[74.96,75,100]};
      for(const [art,totals] of Object.entries(cases)){
        for(const total of totals)if(scoreArt(total)!==art)failures.push([total,art,scoreArt(total)]);
      }
      for(const [i,rank] of [..."DCBAS"].entries()){
        const cutoff=50+i*10,near=cutoff-0.05-1e-13;
        if(fmt(near)!==cutoff+".0"||rankOf(near)!==rank+"ランク"||rankOf(near-0.001)===rank+"ランク")
          failures.push([rank,near,fmt(near),rankOf(near)]);
      }
      slots.forEach(clearSlot);
      return failures;
    }""")
    assert not errors, errors
    print("Tournament counts, seven-item peak, extra items, feedback, rounded rank and mascot thresholds OK")


def test_scenario(page):
    failures = page.evaluate("""()=>{
      const errors=[];
      const totals=ALLOC.reduce((sum,[,,cap])=>sum+cap,0);
      if(Math.abs(totals-100)>1e-9)errors.push(["category caps",totals]);
      const extra=[mkSecret("六英雄杯・煌",1),mkSecret("桔梗賞制覇",3)];
      const full=[...extra,mkSecret("育成論",3),mkSecret("ミカエル記念",2)];
      const options=[
        ["星統べる六天",[6,6.5,7]],["傷だらけのプライド",[6,6.5,7]],
        ["白と黒の境界線",[5,5.5,6]],["トーブルの護り手・ロード",[5.5,6,7]]
      ];
      for(const [name,curve] of options)for(let star=1;star<=3;star++){
        const s=mkSecret(name,star),points=curve[star-1];
        for(const other of [[],extra,full]){
          const sc=scoreMonster([...other,s]),white=scoreMonster(other);
          if(sc.detail[s.id]!==points||sc.cats.scenFaction!==points||
             sc.cats.otherWhite!==white.cats.otherWhite||sc.tourCount!==white.tourCount||
             other.some(o=>sc.detail[o.id]!==white.detail[o.id]))errors.push([name,star,sc]);
        }
      }
      if(scoreMonster(full).cats.otherWhite!==4.2)errors.push("white cap");
      const best=mkSecret("トーブルの護り手・ロード",3),other=mkSecret("星統べる六天",1);
      for(const pair of [[best,other],[other,best]]){
        const sc=scoreMonster(pair);
        if(sc.cats.scenFaction!==7||sc.detail[other.id]!==0||sc.rawTotal!==7||
           sc.total!==7*0.45)errors.push(["exclusive",sc]);
      }
      const derby=[1,2,3].map(star=>scoreMonster([mkSecret("モンスターダービー",star)]).cats.derby);
      if(derby.join()!=="2.4,4.2,6")errors.push(["derby",derby]);
      const aliases=[mkSecret("モンダビ",3),mkSecret("モンスターダービー",2),mkSecret("ハクタク・妖",1)];
      const fromNames=scoreMonster(aliases);
      if(fromNames.tourCount!==1||fromNames.cats.derby!==6||fromNames.cats.boss!==3||
         aliases[2].name!=="ハクタク")errors.push(["aliases",fromNames]);
      if(commonScore([[best],[best],[best]]).points!==0)errors.push("shared faction");
      return errors;
    }""")
    assert not failures, failures
    print("Scenario and faction scores, independent caps, exclusivity and derby scores OK")


def test_four_and_noble(page):
    failures = page.evaluate("""()=>{
      const errors=[];
      const complete="四大大会完全制覇",four="四大大会制覇";
      for(const [name,curve] of [[complete,[11,20.5,22.5]],[four,[9,16,18]]]){
        for(const star of [1,2,3]){
          const s=mkSecret(name,star),sc=scoreMonster([s,mkSecret("ウィナーズ杯",1)]);
          const factor=star===1?0.75:1;
          if(sc.detail[s.id]!==curve[star-1]||sc.cats.four!==curve[star-1]+.75||
             sc.factor!==factor||sc.coreMissing||sc.total!==sc.rawTotal*factor)
            errors.push([name,star,sc]);
        }
      }
      const noCore=scoreMonster([mkSecret("ウィナーズ杯",1)]);
      if(noCore.factor!==.45||!noCore.coreMissing)errors.push(["no core",noCore]);
      const p=mkSecret(complete,1),q=mkSecret(four,3);
      for(const both of [[p,q],[q,p]]){
        const sc=scoreMonster(both);
        if(sc.cats.four!==11||sc.factor!==0.75||sc.detail[q.id]!==0)errors.push(["both",sc]);
      }
      for(const [count,[yellow,pink,points]] of [
        [0,0,0],[1,0,8],[0,1,13],[1,1,17.5],[2,1,21.5],[1,2,24],[0,3,26]
      ].entries()){
        const s=mkSecret("高貴なる幻霊",3,{yellow,pink}),sc=scoreMonster([s]);
        if(secretStrength(s)!==count||sc.cats.noble!==points||sc.detail[s.id]!==points)
          errors.push(["stars",count,sc]);
      }
      const overflow=scoreMonster([mkSecret("高貴なる幻霊",3,{pink:3}),mkSecret("高貴なる魔族",3,{pink:1})]);
      if(overflow.cats.noble!==26)errors.push("aggregate noble cap");
      for(const d of DICT.filter(x=>x.cat==="faction")){
        const sc=scoreMonster([mkSecret(d.name,3)]);
        if(sc.cats.scenFaction!==7)errors.push([d.name,sc.cats.scenFaction]);
      }
      const cards=[
        ["丈夫さ",2],["近距離適性",2],["遠距離技（黄）",3],["ウィナーズ杯",1],
        ["M-1グランプリ",2],["六英雄杯・琥",3],[complete,1],["桔梗賞制覇",1],
        ["モンスターダービー",1],["スナイプ",1],["育成論",1],["高貴なる怪物",3,{yellow:1,pink:2}]
      ].map(([name,star,opt])=>mkSecret(name,star,opt));
      mode="single";
      slots[0].secrets=cards;
      const r=computeResult(),sc=r.scores[0],ev=evaluate(r);
      if(fmt(sc.rawTotal)!=="66.1"||fmt(sc.total)!=="49.6"||
         !ev.bad.some(t=>t.includes("完全制覇★1"))||!correctionNotes([sc])[0].includes("× 0.75"))
        errors.push(["one star",sc,ev]);
      mode="family";
      slots[1].secrets=[mkSecret("モンスターダービー",1)];
      slots[2].secrets=[mkSecret("モンスターダービー",2)];
      const group=computeResult(),team=evaluate(group);
      if(group.common.points!==5||Math.abs(group.total-(group.scores.reduce((n,v)=>n+v.total,0)/4+5))>1e-9||
         team.good.some(t=>t.includes("完全制覇"))||!team.bad.some(t=>t.includes("★1")))
        errors.push(["family",group,team]);
      slots.forEach(clearSlot);
      mode="single";
      return errors;
    }""")
    assert not failures, failures
    print("Four-tournament tiers, individual factors, 49.6 point example, noble and faction maximums OK")


def test_scenario_list(page):
    # Compare two complete builds from the same scrolled list with an unrelated card above.
    shot = picture(page, "comparison.jpg", r"""{
      scale:1.45,quality:.91,items:([p,a,b])=>[
        {...p,y:182,noBar:true,cards:[["road","紅華の先導者","pyy"]]},
        {...a,y:310,cards:[
          ["status","かしこさ",2],["apt","中距離適性",3],["skill","近距離技（赤）",3],
          ["white","グレイテスト4",2],["white","ワールド\nモンスターズ杯",1],["white","ウィナーズ杯",1],
          ["white","四大大会\n完全制覇",2],["white","モンスター\nダービー",3],["noramon","フェニックス",1],
          ["white","育成論",2],["noble","高貴なる幻霊","ppy"]]},
        {...b,y:627,cards:[
          ["status","かしこさ",2],["apt","中距離適性",2],["skill","遠距離技（青）",2],
          ["faction","トーブルの護り手\nロード",3],["white","六英雄杯・煌",1],["white","グレイテスト4",3],
          ["white","ワールド\nモンスターズ杯",2],["white","ウィナーズ杯",1],["white","四大大会\n完全制覇",3],
          ["white","桔梗賞\n制覇",3],["noramon","ベルフェゴール",1],["noramon","ラブカ",2],
          ["noramon","セイリュウ",1],["boss","ハクタク・妖",1],["monrui","魔族",1],
          ["noble","高貴なる魔族","pyy"],["road","紅華の先導者","ppy"]]}
      ]}""")
    prior = page.evaluate("Records.read().then(d=>d.rows.length)")
    page.tap('[data-mode="single"]')
    page.set_input_files('[data-file="0"]', shot)
    for i, count, score in [(0, 11, "79.0"), (1, 17, "80.7"), (0, 11, "79.0")]:
        if page.locator('[data-nav="pick"]').count():
            page.tap('[data-nav="pick"]')
        page.wait_for_selector(".candidate")
        assert page.locator(".candidate").count() == 2
        page.tap(f'[data-capture="one"][data-index="{i}"]')
        page.wait_for_selector("#score-num", timeout=150000)
        assert page.locator(".sec").count() == count
        assert page.inner_text("#score-num") == score, page.inner_text(".slot-panel")
        if i:
            assert "トーブルの護り手・ロード★3（7点満点）" in page.inner_text(".eval.good")
            assert page.evaluate("computeResult().scores[0].cats.otherWhite") == 3.75
        else:
            assert "シナリオ・陣営なし" in page.inner_text(".eval.bad")
        page.wait_for_function('document.querySelector(".j-strip [role=status]")?.textContent==="履歴に保存済み"')
    # One list, two distinct scores. Choosing the first candidate again must reuse its record.
    page.tap('[data-j="pick"]')
    page.wait_for_selector(".j-candidate")
    assert page.locator(".j-candidate").count() == prior + 2
    page.locator(".j-candidate").filter(has_text="80.7").tap()
    page.tap('[data-j="duel"]')
    assert "B が 1.7点" in page.inner_text(".versus-message")
    page.tap('.back-btn[data-j="pick"]')
    page.tap('[data-nav="home"]')
    print("Comparison list: 28 secret cards, two history records after reselection, 1.7 point gap OK")


def test_result_art(page):
    # Check which artwork is actually painted to the exported PNG after changing a score.
    page.evaluate("""()=>{
      const proto=CanvasRenderingContext2D.prototype;
      window.originalDrawImage=proto.drawImage;
      window.drawn=[];
      proto.drawImage=function(image,...args){
        if(image instanceof HTMLImageElement)window.drawn.push(image.getAttribute("src"));
        return originalDrawImage.call(this,image,...args);
      };
      mode="single";
      slots[0].secrets=[
        mkSecret("四大大会完全制覇",2),mkSecret("高貴なる獣族",3,{yellow:2,pink:1}),
        mkSecret("モンスターダービー",3),mkSecret("中距離技（赤）",3),
        mkSecret("近距離適性",3),mkSecret("六英雄杯・煌",3),mkSecret("トーブルの護り手・ロード",3)
      ];
      renderResult(false);
    }""")

    def check(points, name):
        assert page.inner_text("#score-num") == points
        src = "assets/" + name + ".webp"
        assert page.get_attribute(".score-line .mascot", "src") == src
        page.evaluate("window.drawn=[]")
        page.tap('[data-nav="export"]')
        page.wait_for_function("document.getElementById('export-img').naturalWidth>0")
        assert page.evaluate("window.drawn") == ["assets/field.webp", src]
        page.tap("#export-close")

    check("75.5", "trophy")
    page.tap('[data-view="detail"]')
    page.tap('.sec:nth-child(3) [data-star="2"]')
    check("73.7", "progress")
    page.tap('.sec:nth-child(1) .del')
    check("23.6", "retry")
    page.evaluate("""()=>{
      CanvasRenderingContext2D.prototype.drawImage=window.originalDrawImage;
      delete window.originalDrawImage;
      delete window.drawn;
      renderHome();
    }""")
    print("Score edits and PNG export use the same artwork for all three scores")


def test_title_matches(page):
    # A title written in a different font should be left to OCR if the visual match is unclear.
    report = page.evaluate("""()=>{
    let n=0,errors=[];
    const seen=new Set();
    for(const name of Object.keys(TITLE_FEATURES)){
      if(!DICT_MAP[name])errors.push(["missing dictionary entry",name]);
    }
    for(const [cat,filter] of Object.entries(CARD_POOLS)){
     if(cat==='unknown')continue;
     const pool=DICT.filter(filter);
     for(const d of pool){
      const key=d.name;
      if(seen.has(key))continue;
      seen.add(key);
      const label=key.length>7?key.slice(0,Math.ceil(key.length/2))+'\\n'+key.slice(Math.ceil(key.length/2)):key;
      for(const scale of [.66,1,2]){
       const cv=document.createElement('canvas');cv.width=Math.round(149*scale);cv.height=Math.round(61*scale);
       const ctx=cv.getContext('2d');ctx.scale(scale,scale);
       ctx.fillStyle=cat==='noble'?'#0057b6':'#efeeee';ctx.fillRect(0,0,150,61);
       ctx.fillStyle=cat==='noble'?'#ffffff':'#553111';ctx.font='900 13.5px "Noto Sans CJK JP"';ctx.textAlign='center';ctx.textBaseline='middle';
       label.split('\\n').forEach((line,j)=>ctx.fillText(line,74.5,27+(key.length>7?(j-.5)*13:0)));
       const data=ctx.getImageData(0,0,cv.width,cv.height).data;
       const result=TitleMatch.lookup(data,cv.width,{x0:0,x1:cv.width,y0:0,catKey:cat},pool);
       if(result&&result.entry.name!==key)errors.push([cat,scale,key,result.entry.name,result.certain]);
       n++;
      }
     }
    }
    return {n,errors};
    }""")
    assert not report["errors"], report["errors"]
    print(report["n"], "alternate-font labels without false substitutions")


def test_name_marks(page):
    checks = page.evaluate("""async ()=>{
      const read=async (name,...variants)=>{
        const worker={recognize:async()=>({data:{text:variants.shift()}})};
        return checkVoicing(worker,document.createElement("canvas"),name);
      };
      return [
        await read("バル","パル","パル","パル"),
        await read("バル","パル","バル","パル"),
        await read("パル","バロ","バロ","バロ"),
        await read("パル","バル","バル","バル")
      ];
    }""")
    assert checks == ["パル", "バル", "パル", "バル"], checks


def test_layout(page, sweep):
    scales = [.66, .68, .75, .82, .92, 1, 1.01, 1.1, 1.25, 1.333, 1.414,
              1.5, 1.625, 1.77, 1.875, 2, 2.15, 2.25, 2.4] if sweep else [.68, 1, 2]
    scrolls = [167, 174, 181, 204, 236.6, 267, 303.5, 320.4] if sweep else [174, 303.5]
    edge_scrolls = list(range(60, 480, 4)) if sweep else [92, 120, 344, 364, 376]
    mixed_sizes = [1, .84, 1.18, 1.36, 1.5, 1.78, 2, 2.4] if sweep else [.84, 1.5]
    failures = page.evaluate("""async ([scales,scrolls,edges,mixed])=>{
      async function find(options) {
        const img=new Image();img.src=testShot(options);await img.decode();
        return Lineage.find(imagePixels(img));
      }
      const errors=[];
      for(const scale of scales){
        const first=await find({scale,quality:.83});
        for(const scroll of scrolls){
          const next=await find({scale,scroll,quality:.72});
          for(const frames of [[first,next],[next,first]]){
            const groups=Lineage.merge(frames);
            const counts=groups.map(g=>g.best.cards.length);
            if(counts.join(",")!=="8,11,13" || groups.some(g=>g.best.clipped)){
              errors.push([scale,scroll,counts,groups.map(g=>g.best.clipped)]);
            }
          }
        }
      }
      const original=await find({});
      for(const scroll of edges){
        const next=await find({scroll,quality:.82});
        for(const frames of [[original,next],[next,original]]){
          const best=Lineage.merge(frames).map(g=>g.best);
          if(best.length!==3 || best[0].cards.length!==8 || best[1].cards.length!==11 ||
              best.some(s=>s.partialName) || scroll>=167&&best[2].cards.length!==13){
            errors.push(["scroll",scroll,best.map(s=>[s.cards.length,s.partialName])]);
          }
        }
      }
      for(const scale of mixed){
        const next=await find({scroll:174,scale,quality:.85});
        for(const frames of [[original,next],[next,original]]){
          if(Lineage.merge(frames).map(g=>g.best.cards.length).join(",")!=="8,11,13"){
            errors.push(["mixed",scale]);
          }
        }
      }
      const sameName=await find({items:([p,a,b])=>[{...b,name:a.name,y:300}]});
      const differentCards=await find({items:([p,a,b])=>[{...a,cards:b.cards,y:300}]});
      const identical=await find({items:([p,a])=>[{...a,y:250},{...a,y:600}]});
      if(Lineage.merge([[original[1]],sameName]).length!==2)errors.push("same name");
      if(Lineage.merge([[original[1]],differentCards]).length!==2)errors.push("same portrait");
      if(Lineage.merge([identical,identical]).length!==2)errors.push("within-frame duplicate");
      if(Lineage.merge([original,original,original]).length!==3)errors.push("repeated file");
      if((await find({blank:true})).length)errors.push("blank");
      return errors;
    }""", [scales, scrolls, edge_scrolls, mixed_sizes])
    assert not failures, failures
    print(f"{len(scales)*len(scrolls)} size / scroll pairs, {len(edge_scrolls)} crop positions and "
          f"{len(mixed_sizes)} mixed sizes in both orders, identity guards OK")


def test_ui(page):
    first = picture(page, "one.jpg", "{}")
    second = picture(page, "two.jpg", "{scroll:174}")
    all_three = picture(page, "long.jpg", "{long:true}")
    detail = picture(page, "solo.jpg", "{items:([p])=>[p]}")
    leading = picture(page, "top.jpg", "{items:([p,a,b])=>[{...p,noBar:true},a,b]}")
    blank = picture(page, "blank.jpg", "{blank:true}")

    def select(*images, slot=0):
        page.set_input_files(f'[data-file="{slot}"]', list(images))

    def review_counts(expected):
        page.wait_for_selector(".candidate")
        counts = page.locator(".candidate-meta").evaluate_all(
            r"""els=>els.map(el=>Number(el.textContent.match(/秘伝(\d+)件/)[1]))""")
        assert counts == expected, counts

    def tap(selector):
        page.tap(selector)

    def read():
        page.wait_for_selector("#score-hero", timeout=180000)
        return page.evaluate("slots.map(s=>[s.name,s.secrets.length])")

    def check_width():
        assert page.evaluate("document.body.scrollWidth<=innerWidth")
        assert page.evaluate("""!Array.from(document.querySelectorAll('.candidate, .screen-head h1, .pick-body, .cta'))
          .some(el=>el.getBoundingClientRect().right>innerWidth+1)""")

    tap('[data-mode="family"]')
    select(second)
    review_counts([11, 13])
    assert page.is_disabled('[data-capture="confirm"]')
    assert page.input_value('[data-role="0"]') == "1"
    select(first)
    review_counts([8, 11, 13])
    check_width()
    tap('[data-capture="split"]')
    assert page.locator(".candidate").count() == 5
    assert page.is_disabled('[data-capture="confirm"]')
    for index, role in [(2, "0"), (0, "1"), (1, "2")]:
        select_once(page, f'[data-role="{index}"]', role)
    assert page.is_enabled('[data-capture="confirm"]')
    assert page.locator(".candidate.unused").count() == 2
    select_once(page, '[data-role="1"]', "-1")
    assert page.is_disabled('[data-capture="confirm"]')
    assert "2 / 3" in page.inner_text('[data-capture="confirm"]')
    assert page.locator(".candidate.unused").count() == 3
    tap('[data-capture="split"]')
    review_counts([8, 11, 13])
    tap('[data-capture="zoom"]')
    page.wait_for_selector("#guide img", state="visible")
    tap("#guide button")
    select_once(page, '[data-role="1"]', "0")
    assert page.input_value('[data-role="0"]') == "1"
    select_once(page, '[data-role="0"]', "0")
    assert page.input_value('[data-role="1"]') == "1"
    tap('[data-capture="confirm"]')
    family = read()
    assert [n for name, n in family] == [8, 11, 13], family
    assert [name for name, n in family[1:]] == ["ドラゴン", "ハヤテ"], family
    data = page.evaluate("""()=>({common:computeResult().common, total:fmt(computeResult().total),
      cards:slots.map(s=>s.secrets.map(c=>[c.name,c.star,c.yellow,c.pink]))})""")
    print("OCR:", family, data["common"], data["total"])
    assert data["common"]["list3"] == ["六英雄杯・煌"], data
    assert set(data["common"]["list2"]) == {"四大大会完全制覇", "グレイテスト4", "モンスターダービー"}, data
    assert data["cards"][2][-1] == ["高貴なる獣族", 3, 2, 1], data
    assert data["common"]["points"] == 12.5, data
    assert data["total"] == "44.7", data
    assert "共通秘伝 12.5 / 25点" in page.inner_text(".eval.bad")
    assert "共通秘伝" not in page.inner_text(".eval.good")
    assert page.get_attribute(".score-line .mascot", "src") == "assets/progress.webp"
    assert all(not card[0].startswith("未認識") for group in data["cards"] for card in group), data
    # Compare every card, including its per-character stars, with the generated source.
    expected = page.evaluate("""()=>{
      let expected;
      testShot({items:items=>{
        expected=items.map(i=>i.cards.map(([_,label,rating])=>[label.replace(/\\s/g,""),typeof rating==="number"?rating:rating.length]));
        return items;
      }});
      return expected;
    }""")
    assert [[card[:2] for card in group] for group in data["cards"]] == expected, data
    check_width()
    for index, power in enumerate(["42935", "35,478", ""]):
        page.fill(f'[data-power="{index}"]', power)
    assert page.inner_text("#score-num") == data["total"]
    if page.locator(".warn-row").count() > 1:
        tap(".review-link")
        assert page.evaluate("document.activeElement===document.querySelector('.warn-row')")
        tap('.live-score [data-jump="next-check"]')
        assert page.evaluate("document.activeElement===document.querySelectorAll('.warn-row')[1]")
        tap('.live-score [data-jump="score-hero"]')
        assert page.evaluate('document.activeElement.id==="score-hero"')
    tap('[data-nav="export"]')
    page.wait_for_selector("#export-img")
    assert page.evaluate('document.querySelector("#export-img").naturalWidth>0')
    tap("#export-close")
    tap('[data-nav="pick"]')
    # Power stays with the chosen monster if parent and grandparent are swapped.
    select_once(page, '[data-role="1"]', "0")
    tap('[data-capture="confirm"]')
    assert read() == [family[1], family[0], family[2]]
    assert page.evaluate("slots.map(s=>s.power)") == [35478, 42935, None]
    tap('[data-nav="pick"]')
    tap('[data-capture="remove"][data-index="1"]')
    review_counts([11, 13])
    tap('[data-capture="restart"]')
    select(all_three)
    review_counts([8, 11, 13])
    assert not page.locator(".merge-note").count()
    tap('[data-nav="home"]')

    tap('[data-mode="single"]')
    select(first)
    review_counts([8, 11, 6])
    assert page.is_visible(".capture-error")
    assert page.locator("#score-hero").count() == 0
    tap('[data-capture="one"][data-index="1"]')
    single = read()
    assert single == [family[1], ["", 0], ["", 0]], single
    assert page.input_value("[data-power]") == ""
    assert page.evaluate('slots[0].secrets.map(c=>[c.name,c.star,c.yellow,c.pink])') == data["cards"][1]
    if page.locator(".source-card").count():
        page.locator(".source-card").first.tap()
        assert page.is_visible("#guide img")
        tap("#guide button")
    page.locator('[data-star="3"]').first.tap()
    page.fill("[data-power]", "12345")
    tap('[data-nav="pick"]')
    tap('[data-capture="one"][data-index="1"]')
    read()
    assert page.evaluate('slots[0].secrets[0].star') == 3
    assert page.input_value("[data-power]") == "12,345"
    tap('[data-nav="pick"]')
    select(second)
    review_counts([8, 11, 13])
    tap('[data-capture="restart"]')
    select(detail)
    assert read()[0][1] == 8
    tap('[data-nav="home"]')
    print("Family, role swaps, single selection, reselect, PNG export OK")

    tap('[data-mode="single"]')
    select(leading)
    review_counts([8, 11, 6])
    tap('[data-nav="home"]')
    tap('[data-mode="single"]')
    select(blank)
    assert read()[0][1] == 0
    assert page.is_visible(".missing")
    tap('[data-nav="home"]')
    tap('[data-mode="family"]')
    tap('[data-capture="individual"]')
    select(first)
    review_counts([8, 11, 6])
    tap('[data-capture="one"][data-index="0"]')
    for index in [1, 2]:
        page.wait_for_selector('[data-nav="diagnose"]')
        select(second, slot=index)
        tap(f'[data-capture="one"][data-index="{index - 1}"]')
    tap('[data-nav="diagnose"]')
    assert read() == family
    tap('[data-nav="home"]')
    tap('[data-mode="family"]')
    tap('[data-nav="manual"]')
    for i in range(3):
        page.locator(f'.quick button[data-slot="{i}"]').first.tap()
    assert page.inner_text("#score-num") == "11.8"  # (11 + 1) × 0.75 × 0.75 + 5
    print("Partial header, empty image, individual slots and manual entry OK")


def test_detail_layout(page, sweep):
    scales = [.68, .77, .88, 1, 1.01, 1.25, 1.38, 1.5, 1.625, 1.77,
              1.875, 2, 2.15, 2.25, 2.4] if sweep else [1, 2]
    qualities = [.7, .88, 1] if sweep else [.86]
    errors = page.evaluate("""async ([scales,qualities])=>{
      async function shot(scroll,options){
        const img=new Image();
        img.src=testShot({detail:true,scroll,...options});
        await img.decode();
        const px=imagePixels(img);
        return Lineage.find(px).map(s=>({...s,art:Portraits.read(px,s.face)}));
      }
      const orders=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
      const errors=[];
      for(const scale of scales)for(const quality of qualities){
        const frames=[];
        for(const y of [0,324,616])frames.push(await shot(y,{scale,quality}));
        for(const order of orders){
          const groups=Lineage.merge(order.map(i=>frames[i]));
          const roles=groups.map(g=>g.best.role);
          const counts=groups.map(g=>g.best.cards.length);
          if(roles.join()!=="0,1,2"||counts.join()!=="11,11,14"||
            !groups[2].best.cards.at(-1).starCut){
            errors.push(["detail",scale,quality,order,roles,counts]);
          }
        }
      }
      // Identical names, different illustrations. Two distinct roles must survive
      // even if their portraits match and they have common secrets.
      const patterns=[[0,1,2],[0,0,2],[0,1,0],[0,0,0],[0,1,1],[1,1,0],[2,2,2],[3,3,1]];
      for(const scale of (scales.length>2?[.75,1,1.5,2]:[1])){
        for(const faces of patterns){
          const frames=[];
          for(const y of [0,324,616])frames.push(await shot(y,{scale,faces,names:["リオ","リオ","リオ"]}));
          const groups=Lineage.merge(frames);
          if(groups.length!==3){errors.push(["merge",scale,faces]);continue;}
          const refs=groups.map(g=>g.best.art);
          const pairs=refs.slice(1).map(x=>Portraits.judge(refs[0],x).same);
          if(pairs.some((same,i)=>same!==(faces[0]===faces[i+1])))errors.push(["art",scale,faces,pairs]);
        }
      }
      return errors;
    }""", [scales, qualities])
    assert not errors, errors[:10]
    print(f"Detail tab: {len(scales)*len(qualities)} combinations, six upload orders, portraits OK")


def test_hidden_header(page, sweep):
    # Only the first row and label of grandparent 1 are in the first image.
    # All of its cards, but no name, are above the second label in the next image.
    errors = page.evaluate("""async sweep=>{
      const errors=[];
      const orders=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
      async function shot(scroll,scale,options={}){
        const img=new Image();
        img.src=testShot({detail:true,faces:[0,0,0],scroll,scale,...options});
        await img.decode();
        return Lineage.find(imagePixels(img));
      }
      for(const scale of (sweep?[.68,.8,1,1.25,1.5,2,2.4]:[1])){
        const first=await shot(0,scale),last=await shot(616,scale);
        for(const scroll of (sweep?[388,392,398]:[392])){
          const middle=await shot(scroll,scale);
          if(middle.length!==2||middle[0].bar||middle[0].face||middle[0].role!==1||middle[1].role!==2){
            errors.push(["roles",scale,scroll,middle.map(s=>[s.role,!!s.bar,s.cards.length])]);
            continue;
          }
          for(const order of orders){
            const groups=Lineage.merge(order.map(i=>[first,middle,last][i]));
            const result=groups.map(g=>[g.best.role,g.best.cards.length,!!g.header]);
            if(groups.length!==3||groups[1].header!==first[1]||groups[1].best!==middle[0]||
               groups.map(g=>g.best.cards.length).join()!=="11,11,14"||
               groups.map(g=>g.best.role).join()!=="0,1,2"){
              errors.push(["merge",scale,scroll,order,result]);
            }
          }
        }
      }
      const first=await shot(0,1);
      for(const options of [{names:["アカネ","カイ","レオン"]},
         {items:items=>{items[1].cards.splice(0,3,...items[2].cards.slice(0,3));return items;}}]){
        const other=await shot(392,1,options);
        if(Lineage.merge([first,other]).some(g=>g.header))errors.push(["unrelated frames"]);
      }
      return errors;
    }""", sweep)
    assert not errors, errors[:8]
    print("Hidden name, overlapping first row, identical portraits, all orders and unrelated frames OK")


def test_family(page):
    images = [picture(page, f"detail-{offset}.jpg",
                      "{detail:true,scroll:" + str(offset) + "}") for offset in (0, 324, 616)]

    def check(expected):
        before, after, penalty, scores, common = page.evaluate("""()=>{
          const r=computeResult();
          return [r.beforePenalty,r.total,r.family.penalty,r.scores.map(s=>s.total),r.common];
        }""")
        assert penalty == expected and after == max(0, before - expected), (before, after, penalty)
        # The UI rounds half up. Python's float formatting rounds exact ties to even.
        displayed = f"{int(after * 10 + .5) / 10:.1f}"
        assert page.inner_text("#score-num") == displayed
        assert page.inner_text("#live-num") == displayed
        assert page.locator(".family-penalty").count() == (1 if expected else 0)
        return scores, common

    def choose(index, value):
        select_once(page, f'[data-same="{index}"]', value)

    page.tap('[data-mode="family"]')
    page.tap("[data-manage-art]")
    page.set_input_files("[data-art-files]", [images[0], images[2]])
    page.wait_for_selector("[data-register]:enabled")
    assert page.locator(".art-choices input").count() == 3
    page.locator(".art-choices input").nth(1).check()
    page.locator(".art-choices input").nth(2).check()
    page.tap("[data-register]")
    assert page.is_hidden("#guide")
    assert page.evaluate("Portraits.groups()[0].refs.length") == 2
    page.tap("[data-manage-art]")
    page.tap("[data-forget]")
    page.tap("[data-forget]")
    page.tap("#guide form button")
    page.set_input_files('[data-file="0"]', [images[2], images[0], images[1]])
    page.wait_for_selector('[data-capture="confirm"]')
    assert [page.input_value(f'[data-role="{i}"]') for i in range(3)] == ["0", "1", "2"]
    assert page.locator(".candidate").count() == 3
    page.tap('[data-capture="confirm"]')
    page.wait_for_selector("#kinship", timeout=180000)
    family = page.evaluate("slots.map(s=>[s.name,s.secrets.map(c=>[c.name,c.yellow,c.pink])])")
    print("Detail tab OCR:", [(s[0], len(s[1])) for s in family])
    assert [s[0] for s in family] == ["リオ", "カイ", "レオン"], family
    expected = page.evaluate(r"""()=>{
      let expected;
      testShot({detail:true,items:items=>{
        expected=items.map(i=>i.cards.map(([_,name,r])=>[
          name.replace(/\s/g,"").replace("育成論友人","育成論・友人"),
          typeof r==="number"?r:r.split("y").length-1,
          typeof r==="number"?0:r.split("p").length-1]));
        return items;
      }});
      return expected;
    }""")
    assert [s[1] for s in family] == expected, family
    assert page.evaluate("slots[2].secrets.slice(-2).every(s=>s.needCheck)")
    assert page.evaluate("slots[2].secrets[11].cat==='solomon'")
    baseline = check(0)
    assert page.evaluate("computeResult().common.points") == 20
    assert "共通秘伝 20 / 25点" in page.inner_text(".eval.good")
    assert "共通秘伝" not in page.inner_text(".eval.bad")
    for index, species, penalty in [(0, "ケンタウロス", 0), (2, "ケンタウロス", 10),
                                    (1, "ケンタウロス", 25), (0, "アーク", 0),
                                    (0, "", 0), (1, "", 0), (2, "", 0)]:
        page.tap(f'[data-species="{index}"]')
        page.tap(f'[data-kind="{species}"]')
        assert check(penalty) == baseline
    for i in (1, 2):
        page.fill(f'[data-monster-name="{i}"]', family[0][0])
        assert check(0) == baseline
        choose(i, "same")
        assert check(10) == baseline
        choose(i, "different")
        assert check(0) == baseline
    choose(1, "same")
    choose(2, "same")
    assert check(25) == baseline
    page.tap('[data-portrait="1"]')
    assert page.is_visible("#guide img")
    page.tap("#guide form button")
    page.tap("[data-manage-art]")
    assert page.locator("[data-register]").bounding_box()["width"] > 200
    alternate = picture(page, "alternate.jpg", "{detail:true,faces:[3,1,2]}")
    page.set_input_files("[data-art-files]", alternate)
    page.wait_for_selector("[data-register]:enabled")
    assert page.locator(".art-choices input").count() == 4
    page.locator(".art-choices input").last.check()
    page.fill("[data-group-title]", "テスト")
    page.tap("[data-register]")
    assert page.is_hidden("#guide")
    assert page.evaluate("Portraits.groups()[0].refs.length") == 4
    assert page.inner_text("#kinship").count("登録が一致") == 2
    assert check(25) == baseline
    page.tap('[data-nav="export"]')
    page.wait_for_selector("#export-img")
    page.tap("#export-close")
    # Reload tests persistent grouping without relying on the monsters' names.
    hidden = picture(page, "cropped.jpg", "{detail:true,scroll:392}")
    page.reload()
    page.tap('[data-mode="family"]')
    page.set_input_files('[data-file="0"]', [images[2], hidden, images[0]])
    page.wait_for_selector(".candidate")
    assert page.locator(".candidate").count() == 3
    assert "名前と秘伝を結合" in page.locator(".candidate-meta").nth(1).inner_text()
    page.tap('[data-capture="zoom"][data-index="1"]')
    page.wait_for_selector("#guide img")
    page.tap("#guide form button")
    page.tap('[data-capture="confirm"]')
    page.wait_for_selector("#kinship", timeout=180000)
    assert page.evaluate("slots[1].name") == family[1][0]
    assert page.evaluate("slots[1].secrets.map(c=>[c.name,c.yellow,c.pink])") == family[1][1]
    assert check(25) == baseline
    choose(1, "different")
    assert check(10) == baseline
    page.tap("[data-manage-art]")
    page.tap("[data-forget]")
    page.tap("[data-forget]")
    page.tap("#guide form button")
    assert check(0) == baseline
    page.tap('[data-nav="home"]')
    page.tap('[data-mode="single"]')
    page.set_input_files('[data-file="0"]', images[1])
    page.wait_for_selector(".candidate")
    assert page.locator(".candidate").count() == 2
    page.tap('[data-capture="one"][data-index="0"]')
    page.wait_for_selector("#score-num", timeout=150000)
    assert page.evaluate("slots[0].secrets.map(c=>[c.name,c.yellow,c.pink])") == family[1][1]
    assert page.evaluate("computeResult().family===null && !document.querySelector('#kinship')")
    page.tap('[data-nav="home"]')
    page.tap('[data-mode="family"]')
    page.tap('[data-nav="manual"]')
    for i in range(3):
        page.locator(f'.quick button[data-slot="{i}"]').first.tap()
    check(0)
    choose(1, "same")
    check(10)
    choose(2, "same")
    check(25)
    assert page.inner_text("#score-num") == "0.0"
    assert page.get_attribute(".score-line .mascot", "src") == "assets/retry.webp"
    page.tap('[data-nav="home"]')
    print("Detail OCR, visual grouping, corrections, reload, floor, single and manual modes OK")


def test_nobles(page):
    errors = page.evaluate("""async ()=>{
      const worker=await ensureOCRWorker();
      const errors=[];
      const names=DICT.filter(CARD_POOLS.noble).map(d=>d.name);
      for(const scale of [1, 1.77, 2]){
        for(const name of names){
          const img=new Image();
          img.src=testShot({scale,quality:scale===2?1:.86,scroll:174,items:([p,a,b])=>{
            b.cards.at(-1)[1]=name;
            return [b];
          }});
          await img.decode();
          if(scale===2){
            const cv=document.createElement("canvas");
            cv.width=591;cv.height=1280;
            const ctx=cv.getContext("2d");
            ctx.imageSmoothingQuality="high";
            ctx.drawImage(img,0,0,cv.width,cv.height);
            img.src=cv.toDataURL("image/jpeg",.84);
            await img.decode();
          }
          const px=imagePixels(img);
          const card=Lineage.find(px)[0].cards.at(-1);
          const [r]=await recognizeCards(worker,px.data,px.width,px.height,[card],null,bitmapCanvas);
          if(r.name!==name||r.yellow!==2||r.pink!==1)errors.push([scale,name,r]);
        }
      }
      return errors;
    }""")
    assert not errors, errors
    print("Noble names and star colors, including downscaled JPEG, OK")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--sweep", action="store_true")
    parser.add_argument("--detail", action="store_true", help="Only test the transmission tab and the family score")
    args = parser.parse_args()
    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=ROOT))
    Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as runner:
        browser = runner.chromium.launch(executable_path=which("chromium"))
        page = browser.new_page(viewport={"width": 390, "height": 844},
                                is_mobile=True, has_touch=True, reduced_motion="reduce")
        page.set_default_timeout(10000)
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.on("request", lambda req: errors.append(req.url) if
                urlsplit(req.url).hostname not in [None, "127.0.0.1"] or req.method != "GET" else None)
        page.goto(f"http://127.0.0.1:{server.server_port}/")
        page.add_script_tag(path=ROOT / "tests" / "fixture.js")
        test_common(page)
        test_scores(page)
        test_scenario(page)
        test_four_and_noble(page)
        test_result_art(page)
        test_title_matches(page)
        test_name_marks(page)
        if not args.detail:
            test_scenario_list(page)
            test_layout(page, args.sweep)
            test_ui(page)
            if args.sweep:
                test_nobles(page)
            page.tap('[data-nav="home"]')
        test_detail_layout(page, args.sweep)
        test_hidden_header(page, args.sweep)
        test_family(page)
        assert not errors, errors
        browser.close()
    server.shutdown()


if __name__ == "__main__":
    main()
