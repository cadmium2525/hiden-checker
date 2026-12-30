"use strict";

// 入力途中のジャンル・星・検索語は個体ごとに保持し、診断履歴やバックアップには含めない。
const Manual=(()=>{
  const states=new WeakMap();
  const genres=SecretCards.order.filter(cat=>cat!=="other");
  const index={quick:QUICK.map(name=>DICT_MAP[name])};
  for(const cat of genres)index[cat]=DICT.filter(d=>d.cat===cat);
  for(const cat of ["noramon","boss"])index[cat].sort((a,b)=>a.name.localeCompare(b.name,"ja"));
  const normalize=text=>text.normalize("NFKC").toLowerCase().replace(/[\s・]/g,"")
    .replace(/[ぁ-ゖ]/g,c=>String.fromCharCode(c.charCodeAt(0)+96));
  const terms=new Map(DICT.map(d=>[d,[d.name,...d.aliases].map(normalize)]));
  function exact(text){
    const key=normalize(text);
    return DICT_MAP[text.trim()]||DICT.find(d=>terms.get(d).includes(key));
  }
  function state(i){
    const sl=slots[i];
    if(!states.has(sl))states.set(sl,{
      detail:!!sl.imgEl||sl.secrets.some(s=>s.needCheck),edit:null,open:!sl.secrets.length,
      genre:"quick",star:1,dualStar:1,search:false,query:"",custom:FREE_CATS[0][0]
    });
    return states.get(sl);
  }
  const panel=i=>document.getElementById("slot-"+i);
  const hidden=flag=>flag?" hidden":"";
  const icon=path=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
  const loupe=icon("M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM16 16l6 6");
  const list=icon("M3 5h1m5 0h12M3 12h1m5 0h12M3 19h1m5 0h12");
  const grid=icon("M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z");
  function presetButtons(n,dual,attr){
    return `<div class="star-presets${dual?" dual":""}" role="group" aria-label="星の数">${
      Array.from({length:dual?6:3},(_,k)=>`<button type="button" ${attr}="${k+1}" aria-pressed="${n===k+1}"
        aria-label="${dual?"☆":"★"}${k+1}"><span aria-hidden="true">★</span>${k+1}</button>`).join("")
    }</div>`;
  }
  function book(i,score){
    const sl=slots[i], st=state(i);
    if(!sl.secrets.length){
      st.open=true;st.edit=null;
      return sl.imgEl?"":`<div class="book book-empty">
        <div class="book-bar"><h3>秘伝一覧 <small>0個</small></h3></div>
        <img src="assets/write.webp" alt="">
        <p>選んだ秘伝がここに並びます</p>
      </div>`;
    }
    if(!findSecret(i,st.edit))st.edit=null;
    const current=findSecret(i,st.edit),cards=SecretCards.sorted(sl.secrets);
    const editOrder=2*Math.floor(cards.indexOf(current)/3)+1;
    const label=slotLabel(i);
    const item=(s,j)=>{
      const title=`${s.name}　${CAT_LABEL[s.cat]}　${SecretCards.starText(s)}`;
      return `<button class="secret-card" data-card="${s.id}" aria-expanded="${current===s}"
        aria-controls="rows-${i}" style="order:${2*Math.floor(j/3)}" title="${esc(title)}" aria-label="${s.needCheck?"要確認　":""}${esc(title)}を編集">
        <canvas aria-hidden="true">${esc(title)}</canvas>${s.needCheck?'<b aria-hidden="true">!</b>':""}</button>`;
    };
    const dual=current&&SecretCards.special(current.cat);
    return `<div class="book${st.detail?" in-detail":""}">
      <div class="book-bar">
        <h3>秘伝一覧 <small>${cards.length}個</small></h3>
        <div class="book-tabs" role="group" aria-label="${label}の表示形式">
          <button data-view="cards" aria-pressed="${!st.detail}">${grid}カード</button>
          <button data-view="detail" aria-pressed="${st.detail}">${list}詳細</button>
        </div>
      </div>
      <div class="book-body">
        ${st.detail?"":cards.map(item).join("")}
        <div class="secret-list" id="rows-${i}" style="order:${editOrder}"${hidden(!st.detail&&!current)}>
          ${sl.secrets.map(s=>secretRowHTML(i,s,score.detail[s.id]||0,!st.detail&&s!==current)).join("")}
          ${dual?`<div class="dual-edit">${presetButtons(secretStrength(current),true,"data-set-strength")}</div>`:""}
          ${current?`<div class="close-edit"><span>${dual?"ピンク★は黄色★2つ分":"星をタップして変更"}</span>
            <button data-edit-done>完了</button></div>`:""}
        </div>
      </div>
      ${st.detail||current?"":'<p class="book-tip">カードをタップして星や名前を編集</p>'}
    </div>`;
  }
  function isDual(st){
    if(!st.search)return SecretCards.special(st.genre);
    if(!st.query.trim())return false;
    const items=matches(st);
    return items.length?items.every(d=>SecretCards.special(d.cat)):SecretCards.special(st.custom.split("|")[0]);
  }
  function ratings(st){
    const dual=isDual(st);
    return presetButtons(dual?st.dualStar:st.star,dual,"data-preset")+
      (dual?'<span class="star-help">☆4〜6はピンクの星を含みます</span>':"");
  }
  function matches(st){
    if(!st.search)return index[st.genre];
    const key=normalize(st.query);
    return key?DICT.filter(d=>terms.get(d).some(word=>word.includes(key))):[];
  }
  function choices(i){
    const st=state(i),names=new Set(slots[i].secrets.map(s=>s.name));
    const items=matches(st);
    let previous;
    const group=d=>{
      if(st.search)return "";
      if(d.cat==="tournament"&&st.genre==="tournament"){
        if(d.tier==="weak")return "その他の大会";
        if(d.tier==="mid")return "中堅大会";
        return "四大大会・モンスターダービー";
      }
      if(d.cat==="skill")return d.name.match(/（(.)）/)?.[1]||"色指定なし";
      return "";
    };
    return items.map(d=>{
      const added=names.has(d.name),title=group(d);
      const heading=title&&title!==previous?`<div class="shelf-title">${title}</div>`:"";
      previous=title;
      return heading+`<button data-act="quick" data-name="${esc(d.name)}" data-slot="${i}"
        data-genre-color="${d.cat}"${added?' aria-disabled="true"':""}>
        <span>${esc(d.name)}</span><b aria-hidden="true">${added?"✓":"＋"}</b>${added?'<span class="sr-only">追加済み</span>':""}</button>`;
    }).join("")||(st.query.trim()?'<p>辞書に一致する秘伝がありません</p>':'<p>略称やひらがなでも検索できます</p>');
  }
  function catalog(i){
    const st=state(i);
    return `<div class="addbox">
      <div class="catalog-head">
        <button class="open-catalog" data-open-catalog aria-expanded="${st.open}" aria-controls="catalog-${i}">
          ${icon("M12 4v16M4 12h16")}秘伝を追加${icon("m6 9 6 6 6-6")}</button>
        <button class="search-switch" data-search-switch>${st.open&&st.search?list+"ジャンルに戻る":loupe+"名前で検索"}</button>
      </div>
      <div class="catalog" id="catalog-${i}"${hidden(!st.open)}>
        <div class="catalog-tools">
          <label class="genre-field"${hidden(st.search)}><span>ジャンル <b>${index[st.genre].length}件</b></span>
            <select data-genre="${i}" aria-label="秘伝のジャンル">
              <option value="quick">よく使う秘伝</option>
              ${genres.map(cat=>`<option value="${cat}"${st.genre===cat?" selected":""}>${CAT_LABEL[cat]}</option>`).join("")}
            </select>
          </label>
          <label class="name-field"${hidden(!st.search)}>
            <input type="search" maxlength="512" autocomplete="off" data-addname="${i}" value="${esc(st.query)}"
              aria-label="追加する秘伝名" placeholder="秘伝名や略称を入力">
          </label>
          <div class="add-stars">${ratings(st)}</div>
        </div>
        <div class="quick">${choices(i)}</div>
        <div class="custom-entry"${hidden(!st.search||!st.query.trim()||exact(st.query))}>
          <label for="cat-${i}">辞書にない秘伝をこの名前で追加</label>
          <select id="cat-${i}" data-addcat="${i}" aria-label="辞書にない秘伝のカテゴリ">
            ${FREE_CATS.map(([value,text])=>`<option value="${value}"${value===st.custom?" selected":""}>${text}</option>`).join("")}
          </select>
          <button class="small-btn primary" data-act="add" data-slot="${i}">追加</button>
        </div>
      </div>
    </div>`;
  }
  function html(i,score){
    return `<div class="secret-editor" data-editor="${i}">
      <div class="book-wrap">${book(i,score)}</div>${catalog(i)}
    </div>`;
  }
  function paint(i,cards){
    SecretCards.render(panel(i),i,cards);
  }
  function refreshBook(i){
    const root=panel(i),cards=SecretCards.collect(root);
    root.querySelector(".book-wrap").innerHTML=book(i,scoreMonster(slots[i].secrets));
    paint(i,cards);
  }
  // 端末の選択メニューを開き直さないよう、select自体は差し替えない。
  function refreshChoices(i){
    const st=state(i),root=panel(i),shelf=root.querySelector(".quick");
    shelf.innerHTML=choices(i);
    shelf.scrollTop=0;
    root.querySelector(".genre-field b").textContent=index[st.genre].length+"件";
    root.querySelector(".add-stars").innerHTML=ratings(st);
    root.querySelector(".custom-entry").hidden=!st.search||!st.query.trim()||!!exact(st.query);
  }
  function starOptions(cat,n){
    if(!SecretCards.special(cat))return {};
    const pink=Math.max(0,n-3);
    return {yellow:n-2*pink,pink};
  }
  function add(i,button){
    const st=state(i);
    const input=button.dataset.name||st.query.trim();
    if(!input)return;
    const d=DICT_MAP[input];
    const [cat,tier]=d?[d.cat,d.tier]:st.custom.split("|");
    const n=SecretCards.special(cat)&&isDual(st)?st.dualStar:st.star;
    const secret=mkSecret(input,Math.min(n,3),{cat,tier,...starOptions(cat,n)});
    const previous=st.query;
    if(!d)st.query="";
    if(!addSecret(i,secret,button))st.query=previous;
  }
  function toggle(i,edit){
    const st=state(i);
    st.edit=st.edit===edit?null:edit;
    refreshBook(i);
    const root=panel(i);
    const el=root.querySelector(`[data-card="${edit}"]`);
    el?.focus({preventScroll:true});
    if(st.edit!==null)root.querySelector(".secret-list").scrollIntoView({block:"nearest"});
  }
  function click(button){
    const root=button.closest("[data-editor]");
    if(!root)return false;
    const i=+root.dataset.editor,st=state(i),data=button.dataset;
    if(data.view){
      st.detail=data.view==="detail";st.edit=null;
      refreshBook(i);
      root.querySelector(`[data-view="${data.view}"]`).focus({preventScroll:true});
    }else if(data.card)toggle(i,+data.card);
    else if("editDone" in data)toggle(i,st.edit);
    else if(data.setStrength){
      const s=findSecret(i,st.edit),n=+data.setStrength;
      Object.assign(s,starOptions(s.cat,n),{star:Math.min(n,3)});
      renderResult(false,button);
    }else if("openCatalog" in data||"searchSwitch" in data){
      if("searchSwitch" in data){st.search=!st.open||!st.search;st.open=true;}
      else st.open=!st.open;
      root.querySelector(".addbox").outerHTML=catalog(i);
      if(st.open&&st.search)root.querySelector("[data-addname]").focus({preventScroll:true});
      else root.querySelector("[data-open-catalog]").focus({preventScroll:true});
    }else if(data.preset){
      st[isDual(st)?"dualStar":"star"]=+data.preset;
      root.querySelectorAll("[data-preset]").forEach(el=>el.setAttribute("aria-pressed",el===button));
    }else if(data.act==="quick"||data.act==="add"){
      if(button.getAttribute("aria-disabled")!=="true")add(i,button);
    }else return false;
    return true;
  }
  function change(el){
    if(el.dataset.genre!==undefined){
      const i=+el.dataset.genre,st=state(i);
      st.genre=el.value;
      st.custom=FREE_CATS.find(([key])=>key.split("|")[0]===st.genre)?.[0]||FREE_CATS[0][0];
      refreshChoices(i);
    }else if(el.dataset.addcat!==undefined){
      const i=+el.dataset.addcat;
      state(i).custom=el.value;
      panel(i).querySelector(".add-stars").innerHTML=ratings(state(i));
    }
  }
  function search(el){
    const i=+el.dataset.addname;
    state(i).query=el.value;
    refreshChoices(i);
  }
  function submit(el){
    const i=+el.dataset.addname,st=state(i);
    if(!st.query.trim())return;
    const items=matches(st);
    const d=exact(st.query)||(items.length===1?items[0]:null);
    if(d){
      const option=[...panel(i).querySelectorAll("[data-act=quick]")].find(b=>b.dataset.name===d.name);
      option?.click();
    }else if(!items.length)panel(i).querySelector("[data-act=add]").click();
  }
  function showWarnings(){
    for(const i of activeIndices()){
      const st=state(i);
      if(st.detail||!slots[i].secrets.some(s=>s.needCheck))continue;
      st.detail=true;st.edit=null;
      refreshBook(i);
    }
  }
  function showAll(){
    for(const i of activeIndices()){
      const st=state(i);
      st.detail=false;st.edit=null;st.open=false;
      refreshBook(i);
      panel(i).querySelector(".addbox").outerHTML=catalog(i);
    }
  }
  // 結果やカードの追加でページの高さが変わっても、続けて同じ位置で操作できるようにする。
  // iOSではタップしたボタンにフォーカスが来ないため、実際の操作元を使う。
  function remember(el){
    const root=el?.closest("[data-editor]");
    if(!root)return null;
    const i=+root.dataset.editor;
    const row=el.closest("[data-row]");
    const selector=el.closest(".addbox")?".addbox":row?`[data-row="${row.dataset.row}"]`:".secret-list";
    const top=root.querySelector(selector).getBoundingClientRect().top;
    const original=root.getBoundingClientRect().top;
    const scrolls=[...app.querySelectorAll(".quick")].map(s=>s.scrollTop);
    const focused=document.activeElement===el&&el.matches("button");
    return ()=>{
      app.querySelectorAll(".quick").forEach((s,j)=>{s.scrollTop=scrolls[j];});
      const editor=panel(i).querySelector("[data-editor]");
      const next=editor.querySelector(selector);
      window.scrollBy(0,next?next.getBoundingClientRect().top-top:editor.getBoundingClientRect().top-original);
      if(focused){
        const button=[...editor.querySelectorAll("button")].find(b=>
          Object.entries(el.dataset).every(([k,v])=>b.dataset[k]===v));
        if(button?.getClientRects().length)button.focus({preventScroll:true});
        else editor.querySelector("[data-open-catalog]").focus({preventScroll:true});
      }
    };
  }
  return {html,paint,click,change,search,submit,showWarnings,showAll,remember,reset:sl=>states.delete(sl)};
})();
