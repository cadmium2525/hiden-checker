"use strict";
const Journal=(()=>{
  const icons={
    list:'<path d="M3 12a9 9 0 1 0 2-5L3 10M3 4v6h6M12 7v5l3.5 2"/>',
    pick:'<path d="M12 3v18M3 6h5v12H3zM16 6h5v12h-5z"/>',
    backup:'<path d="M14 3H5v18h14V8l-5-5v5h5M12 10v7m-3-3 3 3 3-3"/>',
    star:'<path d="m12 2 3 6.4 7 .9-5.1 5 1.3 7-6.2-3.4-6.2 3.4 1.3-7-5.1-5 7-.9z"/>',
    trash:'<path d="M3 6h18M9 6V3h6v3m-10 0 1 15h12l1-15M10 10v7m4-7v7"/>',
    search:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
    download:'<path d="M12 2v13m-5-5 5 5 5-5M3 16v5h18v-5"/>',
    upload:'<path d="M12 16V3M7 8l5-5 5 5M3 16v5h18v-5"/>'
  };
  const tabs={list:"診断履歴",pick:"2体を比較",backup:"バックアップ"};
  function icon(key){return `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[key]}</svg>`;}
  function menu(page){
    return `<div class="journal-menu" role="group" aria-label="履歴・比較・バックアップ">
      ${Object.entries(tabs).map(([key,label])=>`<button data-j="${key}" ${page===key?'aria-current="page"':""}>${icon(key)}${label}</button>`).join("")}
    </div>`;
  }
  const dates=new Intl.DateTimeFormat("ja-JP",{year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hour12:false});
  const defaults=()=>({search:"",mode:"all",favorites:false,sort:"new",limit:20});
  let active=null,signature="",saveState="";
  const photos=new Map();
  let page="",rows=[],dbState={},query=defaults(),selected=[],upload=null,serial=0;
  const members=new Map(),scores=new Map();
  const byId=id=>rows.find(row=>row.id===id);
  const title=member=>member.name.trim()||"名前なし";
  const norm=s=>s.normalize("NFKC").toLowerCase().replace(/[\s　]/g,"");
  function releaseList(){
    dbState={};rows=[];upload=null;
    scores.clear();members.clear();
  }
  function reset(){
    begin();releaseList();photos.clear();selected=[];
    query=defaults();page="";serial++;
  }
  function begin(){
    active=null;signature="";saveState="";
  }
  function star(row){
    return `<button class="j-star" data-j="favorite" data-record="${row.id}" aria-label="お気に入り" aria-pressed="${row.favorite}">${icon("star")}</button>`;
  }
  function strip(){
    const box=document.getElementById("record-strip");
    if(!box||!active)return;
    const labels={busy:"保存中…",saved:"履歴に保存済み",error:"端末に未保存"};
    box.innerHTML=`<div class="j-strip">
      ${star(active)}
      <span role="status">${labels[saveState]}</span>
      <button data-j="list">${icon("list")}履歴</button>
      <button data-j="pick">${icon("pick")}比較</button></div>
      ${saveState==="error"?'<p class="j-warning">ブラウザの保存設定と空き容量を確認してください。ページを閉じる前に<button data-j="backup">バックアップ</button>できます。<button data-j="retry">再試行</button></p>':""}`;
  }
  async function write(row){
    saveState="busy";strip();
    let state="saved";
    try{await Records.save(row);}catch{state="error";}
    if(active!==row)return;
    saveState=state;
    const status=document.querySelector("#record-strip [role=status]");
    if(status&&state==="saved")status.textContent="履歴に保存済み";
    else strip();
  }
  function track(result){
    const box=document.getElementById("record-strip");
    if(missingSlots(result).length){
      if(active)box.innerHTML='<p class="j-warning">入力中です。全枠に秘伝がそろうまで、前の履歴を残します。</p>';
      return;
    }
    const data=Records.snapshot(result);
    const next=JSON.stringify(data);
    const photoKey=slots[0].imgURL?JSON.stringify(result.idx.map(i=>slots[i].imgURL)):"";
    // 同じ読み取り画面で、別の個体を見た後に選び直しても履歴を増やさない。
    if(!active&&photoKey&&photos.has(photoKey))active=photos.get(photoKey);
    if(active&&signature===next){
      if(!box.childElementCount||!box.querySelector(".j-strip"))strip();
      return;
    }
    signature=next;
    const now=Date.now();
    active={...data,id:active?.id||Records.createId(),createdAt:active?.createdAt||now,
      updatedAt:Math.max(now,active?.createdAt||0),favorite:active?.favorite||false,score:shownScore(result.total)};
    if(photoKey)photos.set(photoKey,active);
    write(active);
  }
  function openRecord(row){
    if(!row)return;
    serial++;page="";releaseList();
    // 同じ診断を開き直すときはメモリ内の確認用画像を引き続き使える。
    if(active?.id!==row.id||!slots[0].imgURL){
      slots.forEach(clearSlot);Capture.reset();photos.clear();
      mode=row.mode;
      row.members.forEach((m,i)=>{
        slots[i].name=m.name;
        // 手動で決めたカテゴリを、後から追加された同名の辞書項目で変えない。
        slots[i].secrets=m.secrets.map(s=>({...s,id:uid++}));
      });
      Family.restore(row.family);
      includeImages=false;
    }
    penalty=row.rate/100;
    updateStarScales();
    active=row;
    saveState=Records.isPending(row.id)?"error":"saved";
    signature=JSON.stringify(Records.snapshot(computeResult()));
    renderResult(false);
    window.scrollTo(0,0);
    app.focus({preventScroll:true});
  }
  function indexRows(){
    for(const row of rows){
      const result=Records.recalculate(row);
      scores.set(row.id,result);
      row.members.forEach((member,i)=>{
        const key=row.id+"-"+i;
        members.set(key,{key,row,index:i,member,name:title(member),role:SLOT_LABELS[row.mode][i],
          date:dates.format(row.createdAt),score:result.scores[i]});
      });
    }
    selected=selected.filter(key=>members.has(key));
  }
  async function show(next,fromResult=false){
    const token=++serial;
    page=next;upload=null;
    screen="journal";scoreAnimToken++;
    if(fromResult&&page==="pick"){
      selected=active.mode==="single"?[active.id+"-0"]:[];
      query=defaults();
    }
    const data=await Records.read();
    if(serial!==token||screen!=="journal")return;
    releaseList();
    dbState=data;rows=data.rows;
    if(page!=="backup")indexRows();
    draw();
  }
  function frame(content){
    const label=page==="duel"?"比較結果":tabs[page];
    const heading=page==="duel"?
      '<div class="screen-head"><button class="back-btn" data-j="pick">← 選び直す</button><h1><i></i>比較結果<i></i></h1></div>':
      pageHeading(label,"ホーム");
    const warning=dbState.failed?"履歴を読み込めません。ブラウザの保存設定を確認してください。":
      dbState.unsaved?dbState.unsaved+"件を端末に保存できませんでした。ページを閉じる前にバックアップしてください。":"";
    return `<section class="screen journal j-${page}">${heading}
      ${menu(page==="duel"?"pick":page)}
      ${warning?`<p class="j-warning" role="alert">${warning}</p>`:""}
      ${content}</section>`;
  }
  function draw(){
    const content=page==="duel"?Comparison.view(selected.map(k=>members.get(k))):
      page==="backup"?backupView():browse();
    app.innerHTML=frame(content);
    if(page==="list"||page==="pick")renderRows();
    window.scrollTo(0,0);
    app.focus({preventScroll:true});
  }
  function filters(){
    return `<div class="game-panel j-filters">
      <label class="j-search">${icon("search")}<input type="search" data-filter="search" value="${esc(query.search)}" placeholder="モンスター名・秘伝名で検索" aria-label="モンスター名・秘伝名で検索"></label>
      <div class="j-options">
        <button class="j-only" data-j="stars" aria-pressed="${query.favorites}">${icon("star")}お気に入り</button>
        <select data-filter="mode" aria-label="診断モード">
          ${[["all","すべて"],["single","単体"],["family","親・祖父母"]].map(([v,t])=>`<option value="${v}" ${query.mode===v?"selected":""}>${t}</option>`).join("")}
        </select>
        <select data-filter="sort" aria-label="並び順">
          ${[["new","新着順"],["score","得点順"]].map(([v,t])=>`<option value="${v}" ${query.sort===v?"selected":""}>${t}</option>`).join("")}
        </select>
      </div>
    </div>`;
  }
  function browse(){
    if(!rows.length)return `<div class="game-panel j-empty">
      <img src="assets/write.webp" alt=""><h2>まだ診断履歴がありません</h2>
      <p>採点するとこのブラウザに自動保存されます。<br>親・祖父母の履歴からも1体ずつ選んで比較できます。</p>
      <button class="small-btn primary" data-nav="home">診断を始める</button>
      <button class="j-link" data-j="backup">ファイルから復元する</button></div>`;
    return `${filters()}
      ${page==="pick"?'<div id="j-tray" class="game-panel"></div>':""}
      <div class="j-count" role="status"></div><div id="j-rows"></div>`;
  }
  function hasText(member,value){
    return !value||norm(member.name).includes(value)||member.secrets.some(s=>norm(s.name).includes(value));
  }
  function renderRows(){
    const el=document.getElementById("j-rows");
    if(!el)return;
    const pick=page==="pick",value=norm(query.search);
    const items=pick?[...members.values()]:rows.map(row=>({row,score:scores.get(row.id)}));
    const filtered=items.filter(({row,member})=>
      (!query.favorites||row.favorite)&&(query.mode==="all"||query.mode===row.mode)&&
      (member?hasText(member,value):row.members.some(m=>hasText(m,value))));
    filtered.sort((a,b)=>(query.sort==="score"&&b.score.total-a.score.total)||b.row.createdAt-a.row.createdAt);
    const count=filtered.length,shown=filtered.slice(0,query.limit);
    document.querySelector(".j-count").textContent=pick?
      `${count}体から比較したい2体を選択`:`${count}件の履歴　最新の基準で再採点`;
    el.innerHTML=shown.map(pick?selectCard:historyCard).join("")+
      (shown.length<count?'<button class="small-btn j-more" data-j="more">もっと見る</button>':"")+
      (!count?'<div class="game-panel j-none">該当する履歴がありません<button class="j-link" data-j="reset">絞り込みを解除</button></div>':"");
    if(pick)tray();
  }
  function historyCard({row,score}){
    const one=row.mode==="single",first=row.members[0];
    const count=row.members.reduce((n,m)=>n+m.secrets.filter(s=>s.needCheck).length,0);
    const old=fmt(row.score)!==fmt(score.total);
    return `<article class="game-panel j-card">
      <div class="j-meta"><span class="j-kind ${row.mode}">${one?"単体":"親・祖父母"}</span>
        <time>${dates.format(row.createdAt)}</time>${star(row)}
        <button data-j="delete" data-record="${row.id}" aria-label="この履歴を削除">${icon("trash")}</button></div>
      <button class="j-open" data-j="open" data-record="${row.id}">
        <img src="assets/${scoreArt(score.total)}.webp" loading="lazy" alt="">
        <span class="j-summary">
          <strong>${one?"":'<small>親</small>'}${esc(title(first))}</strong>
          ${one?`秘伝${first.secrets.length}個 ・ 大会${score.scores[0].tourCount}個`:
            `祖父母　${esc(title(row.members[1]))}・${esc(title(row.members[2]))}<br>共通秘伝 ${fmtPts(score.common.points)} / 25点`}
          ${count?`<em>要確認 ${count}件</em>`:""}
          ${row.rate!==100?`<em>発動阻害 ${row.rate}%</em>`:""}
        </span>
        <span class="j-score"><b>${fmt(score.total)}</b> 点<br><span>${rankOf(score.total)}</span>
          ${old?`<small>保存時 ${fmt(row.score)}点</small>`:""}</span>
        <span class="j-arrow" aria-hidden="true">›</span>
      </button>
    </article>`;
  }
  function selectCard(item){
    const {row,key,member,name,score,role,date}=item;
    const pos=selected.indexOf(key);
    const parent=row.mode==="family"&&item.index!==0?"親 "+title(row.members[0])+" ・ ":"";
    return `<button class="j-candidate" data-j="toggle" data-key="${key}" aria-pressed="${pos>=0}">
      <span class="j-letter" data-pos="${pos}">${pos===-1?"＋":"AB"[pos]}</span>
      <span class="j-summary">
        <strong><small>${role}</small>${esc(name)}${row.favorite?'<span class="j-gold"> ★</span>':""}</strong>
        ${esc(parent)}秘伝${member.secrets.length}個 ・ 大会${score.tourCount}個<br>${date}
        ${member.secrets.some(s=>s.needCheck)?"<em>要確認</em>":""}
      </span><span class="j-score"><b>${fmt(score.total)}</b> 点</span></button>`;
  }
  function tray(){
    const tray=document.getElementById("j-tray");
    tray.innerHTML=`<div class="j-pair">${[0,1].map(i=>{
      const m=members.get(selected[i]);
      return `<button data-j="toggle" data-key="${m?.key||""}" ${m?'aria-label="'+esc(m.name)+'を選択解除"':"disabled"}>
        <span class="j-letter" data-pos="${i}">${"AB"[i]}</span><b>${m?esc(m.name):"未選択"}</b>${m?"×":""}</button>`;
    }).join("")}</div><button class="small-btn primary" data-j="duel" ${selected.length<2?"disabled":""}>${selected.length<2?"あと"+(2-selected.length)+"体":"比較する"}</button>`;
  }

  // バックアップと削除
  function fileFor(rows){
    const date=new Date();
    const day=[date.getFullYear(),date.getMonth()+1,date.getDate()].map(n=>String(n).padStart(2,"0")).join("");
    return new File([Records.backup(rows)],"hiden-history-"+day+".json",{type:"application/json"});
  }
  function backupView(){
    const single=rows.filter(r=>r.mode==="single").length;
    let canShare=false;
    try{canShare=navigator.share&&navigator.canShare?.({files:[fileFor([])]});}catch{}
    return `<section class="game-panel j-box">
      <h2>${icon("download")}履歴をファイルに保存</h2>
      <div class="j-stats"><b>${rows.length}<small> 件</small></b>
        <div>単体 ${single}件　親・祖父母 ${rows.length-single}件<br>お気に入り ${rows.filter(r=>r.favorite).length}件</div>
      </div>
      <p>名前・秘伝・星・採点設定・親との一致判定・お気に入りをまとめて保存します。スクショとイラストの登録データは含みません。</p>
      <div class="j-file-actions"><button class="small-btn primary" data-j="download" ${rows.length?"":"disabled"}>${icon("download")}JSONを保存</button>
      ${canShare?'<button class="small-btn" data-j="share" '+(rows.length?"":"disabled")+'>共有する</button>':""}</div>
      <p class="j-note">機種変更やブラウザのデータ削除の前に、ファイルを別の場所に保管してください。</p>
    </section>
    <section class="game-panel j-box">
      <h2>${icon("upload")}ファイルから復元</h2>
      <p>このツールで保存したJSONファイルを選んでください。内容を確認してから、まだない履歴だけを追加できます。</p>
      <input id="j-file" type="file" accept=".json,application/json" hidden>
      <button class="small-btn" data-j="upload" ${dbState.failed?"disabled":""}>${icon("upload")}ファイルを選択</button>
      <div id="j-preview" role="status"></div>
    </section>
    <section class="game-panel j-box j-remove">
      <h2>このブラウザの履歴を削除</h2>
      <p>1件ずつ消すときは、履歴のごみ箱ボタンを使ってください。</p>
      <button data-j="clear" ${!rows.length||dbState.failed?"disabled":""}>${icon("trash")}履歴をすべて削除</button>
    </section>`;
  }
  async function prepare(file){
    const preview=document.getElementById("j-preview");
    const token=++serial;
    upload=null;
    preview.textContent="ファイルを確認中…";
    try{
      const incoming=await Records.parse(file);
      if(token!==serial||!preview.isConnected)return;
      const ids=new Set(rows.map(row=>row.id));
      upload=incoming.filter(row=>!ids.has(row.id));
      const count=upload.length,skip=incoming.length-count;
      preview.innerHTML=`<div class="j-import"><b>${esc(file.name)}</b>
        <p>ファイル内 ${incoming.length}件　追加 ${count}件　登録済み ${skip}件</p>
        <p>${count?"登録済みの履歴は上書きしません。":"追加する履歴はありません。"}</p>
        ${count?'<button class="small-btn primary" data-j="merge">'+count+'件を復元する</button>':""}
        <button class="j-link" data-j="cancel">閉じる</button></div>`;
      preview.scrollIntoView({block:"nearest"});
    }catch(error){
      if(token===serial)preview.textContent=error.message;
    }
  }
  async function exportFile(share){
    // 画面で確認した件数を保存し、共有ダイアログをタップと同じ処理内で開く。
    if(!rows.length)throw new Error("empty");
    const file=fileFor(rows);
    if(share){
      try{await navigator.share({files:[file]});}
      catch(error){if(error.name!=="AbortError")toast("共有できませんでした。「JSONを保存」をお試しください。");}
      return;
    }
    const link=document.createElement("a");
    link.href=URL.createObjectURL(file);
    link.download=file.name;
    document.body.appendChild(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(link.href),60000);
  }
  function confirmDelete(row){
    const all=!row;
    const ids=all?rows.map(r=>r.id):[row.id];
    guide.querySelector("h2").textContent=all?"履歴をすべて削除":"履歴を1件削除";
    const body=guide.querySelector(".guideBody");
    body.innerHTML=`<div class="j-confirm">
      <p>${all?"このブラウザの履歴"+rows.length+"件を、お気に入りも含めてすべて削除します。":
        esc(row.members.map(title).join("・"))+"（"+dates.format(row.createdAt)+"）の診断履歴を削除します。"}</p>
      <p>この操作は取り消せません。</p>
      <button class="small-btn" autofocus>キャンセル</button>
      <button class="small-btn" data-erase>${all?"すべて削除":"削除する"}</button></div>`;
    body.querySelector("button").onclick=()=>guide.close();
    body.querySelector("[data-erase]").onclick=async e=>{
      e.currentTarget.disabled=true;
      try{
        await Records.remove(ids);
        if(all||active?.id===row.id)begin();
        for(const [key,r] of photos)if(all||r.id===row.id)photos.delete(key);
        guide.close();
        await show(page);
        toast("履歴を削除しました");
      }catch{guide.close();toast("削除できませんでした。ブラウザの設定をご確認ください。");}
    };
    guide.showModal();
  }
  async function favorite(button){
    const result=screen==="result";
    const row=result?active:byId(button.dataset.record);
    if(!row)return;
    const changed={...row,favorite:!row.favorite};
    if(active?.id===row.id)active=changed;
    for(const [key,r] of photos)if(r.id===row.id)photos.set(key,changed);
    if(result){await write(changed);return;}
    rows[rows.indexOf(row)]=changed;
    button.setAttribute("aria-pressed",String(changed.favorite));
    if(query.favorites)renderRows();
    try{await Records.save(changed);}
    catch{await show("list");}
  }
  function toggle(key){
    const pos=selected.indexOf(key);
    if(pos>=0)selected.splice(pos,1);
    else if(selected.length===2){toast("選んだ個体を1体外してから追加してください");return;}
    else if(members.has(key))selected.push(key);
    tray();
    for(const b of app.querySelectorAll(".j-candidate")){
      const n=selected.indexOf(b.dataset.key);
      b.setAttribute("aria-pressed",String(n!==-1));
      const label=b.querySelector(".j-letter");
      label.dataset.pos=n;label.textContent=n===-1?"＋":"AB"[n];
    }
  }
  async function act(button){
    const {j:action,record,key}=button.dataset;
    if(Object.hasOwn(tabs,action)){
      if(screen==="journal"&&page!==action&&!(page==="duel"&&action==="pick"))query=defaults();
      return show(action,screen==="result");
    }
    switch(action){
      case "open":openRecord(byId(record));break;
      case "retry":return write(active);
      case "favorite":return favorite(button);
      case "delete":if(byId(record))confirmDelete(byId(record));break;
      case "clear":confirmDelete(null);break;
      case "stars":
        query.favorites=!query.favorites;query.limit=20;
        button.setAttribute("aria-pressed",String(query.favorites));renderRows();break;
      case "reset":query=defaults();draw();break;
      case "more":query.limit+=20;renderRows();break;
      case "toggle":toggle(key);break;
      case "duel":if(selected.length===2){page="duel";draw();}break;
      case "swap":{
        const diff=document.getElementById("j-difference").checked;
        selected.reverse();draw();
        document.getElementById("j-difference").checked=diff;
        break;
      }
      case "download":case "share":return exportFile(action==="share");
      case "upload":document.getElementById("j-file").click();break;
      case "cancel":upload=null;document.getElementById("j-preview").replaceChildren();break;
      case "merge":{
        if(!upload?.length)return;
        button.disabled=true;
        const token=++serial;
        const added=await Records.merge(upload);
        if(token!==serial)return;
        query=defaults();
        await show("list");
        toast(added+"件の履歴を復元しました");
        break;
      }
    }
  }
  app.addEventListener("click",e=>{
    const button=e.target.closest("[data-j]");
    if(!button)return;
    act(button).catch(()=>{
      button.disabled=false;
      toast("操作を完了できませんでした。保存設定と空き容量を確認してください。");
    });
  });
  app.addEventListener("input",e=>{
    if(e.target.dataset.filter==="search"){
      query.search=e.target.value;query.limit=20;renderRows();
    }
  });
  app.addEventListener("change",e=>{
    const field=e.target;
    if(field.id==="j-file"&&field.files.length){
      prepare(field.files[0]);field.value="";
    }
    if(["mode","sort"].includes(field.dataset.filter)){
      query[field.dataset.filter]=field.value;query.limit=20;renderRows();
    }
  });
  return {menu,reset,begin,track};
})();
