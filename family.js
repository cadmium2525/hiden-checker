"use strict";
// 同じ親と祖父母の組に対して行った手動指定のみを引き継ぐ。
// 画像を差し替えたときや親を入れ替えたときに、前の判定を流用しない。
const Family=(()=>{
  const overrides=new Map();
  const chosen=new Map();
  let restored=null;
  function key(i){return slots[i].imgURL||i;}
  function pairKey(i){
    return JSON.stringify([key(0),key(i)]);
  }
  function reset(){
    overrides.clear();chosen.clear();restored=null;
  }
  function restore(state){
    reset();
    if(!state)return;
    restored=state;
    state.manual.forEach((name,i)=>{if(name)chosen.set(key(i),name);});
    state.choices.forEach((value,i)=>overrides.set(pairKey(i+1),value));
  }
  function calculate(){
    return fromState({
      detected:restored?.detected||slots.map(s=>Portraits.identify(s.portrait)||""),
      matches:restored?.matches||[1,2].map(i=>Portraits.evidence(slots[0].portrait,slots[i].portrait)),
      manual:slots.map((s,i)=>chosen.get(key(i))||""),
      choices:[1,2].map(i=>overrides.get(pairKey(i))||"auto")
    });
  }
  function fromState(state){
    const {detected,manual,matches,choices}=state;
    const species=detected.map((name,i)=>manual[i]||name);
    const pairs=[1,2].map(i=>{
      const auto=Portraits.decide(matches[i-1],species[0],species[i],manual[0]||manual[i]);
      const choice=choices[i-1];
      return {index:i,choice,auto,same:choice==="auto"?auto.same:choice==="same"};
    });
    const hits=pairs.filter(p=>p.same);
    const penalty=[0,10,25][hits.length];
    const reason=hits.length===2?"3体とも同じモンスター":
      hits.length===1?"親と"+SLOT_LABELS.family[hits[0].index]+"が同じモンスター":"親との一致なし";
    return {pairs,penalty,reason,species,state};
  }
  function image(i,interactive=true,species=""){
    const slot=slots[i];
    const src=slot.icon||slot.avatar;
    if(!src)return MonsterIcons.img(MonsterIcons.forSpecies(species),"portrait");
    const picture='<img class="portrait" src="'+esc(src)+'" alt="">';
    return interactive?'<button class="portrait-zoom" data-portrait="'+i+'" aria-label="'+
      slotLabel(i)+'のイラストを拡大">'+picture+'</button>':picture;
  }
  function summary(res){
    const {penalty,reason}=res.family;
    if(!penalty)return "親との一致による減点なし";
    return reason+"（−"+penalty+"点）　"+fmt(res.beforePenalty)+"点 → "+fmt(res.total)+"点"+
      (penalty>res.beforePenalty?"（下限0点）":"");
  }
  function matchNote(pair){
    return !pair?"比較元":pair.choice==="auto"?pair.auto.note:
      pair.same?"同じと指定":"別と指定";
  }
  function penaltyLabel(value){return value?"−"+value+"点":"減点なし";}
  function panel(res){
    if(!res.family||missingSlots(res).length)return "";
    const {pairs,penalty,species}=res.family;
    const withArt=slots.some((s,i)=>s.avatar||s.icon||MonsterIcons.forSpecies(species[i]));
    const rows=slots.map((s,i)=>{
      const pair=pairs[i-1];
      const label=species[i]||"種族を選択";
      const source=chosen.has(key(i))?"手動指定":species[i]?"自動判定":"未判定";
      const selection=!pair?"":`<select data-same="${i}" aria-label="${slotLabel(i)}は親と同じモンスターですか">
        ${[["auto","自動"],["same","同じ"],["different","別"]].map(([key,label])=>
          '<option value="'+key+'" '+(key===pair.choice?'selected':'')+'>'+label+'</option>').join("")}
      </select>`;
      return `<div class="relative${pair?.same?" match":""}">
        <span class="member-label">${slotLabel(i)}</span>
        ${withArt?image(i,true,species[i])||'<span class="portrait blank">?</span>':""}
        <b>${esc(s.name||"名前なし")}</b>
        <button type="button" class="species-button${chosen.has(key(i))?" chosen":""}" data-species="${i}"
          aria-label="${slotLabel(i)}の種族を選択　${source} ${esc(species[i]||"")}" aria-haspopup="dialog">
          <span>${esc(label)}</span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9l7 7 7-7"/></svg>
        </button>
        <span class="match-note">${matchNote(pair)}</span>
        ${selection}
      </div>`;
    }).join("");
    return `<section class="kinship game-panel" id="kinship">
      <div class="kin-title"><h2>親との一致</h2>
        <span class="${penalty?"deduct":""}">${penaltyLabel(penalty)}</span></div>
      <div class="family-row">${rows}</div>
      <p>${slots.some(s=>s.portrait)?"イラストから種族を判定します。":"個体名は判定に使いません。"}種族はタップして変更できます。祖父母ごとに「同じ」「別」も指定できます。</p>
      <p>親と同じ種族が1体なら−10点、2体なら−25点。祖父母同士だけの一致は減点しません。</p>
      ${slots.filter(s=>s.portrait).length>=2||Portraits.groups().length?
        '<button class="open-group" data-manage-art>イラストの登録・管理 〉</button>':""}
    </section>`;
  }
  function select(i,value){
    if(value==="auto")overrides.delete(pairKey(i));
    else overrides.set(pairKey(i),value);
    // 役割と同じく、変更したselectをDOMに残す。
    const {pairs,penalty}=updateDynamic({keepKinship:true}).family;
    const panel=app.querySelector("#kinship");
    const badge=panel.querySelector(".kin-title span");
    badge.classList.toggle("deduct",penalty>0);
    badge.textContent=penaltyLabel(penalty);
    const row=panel.querySelector('[data-same="'+i+'"]').closest(".relative");
    row.classList.toggle("match",pairs[i-1].same);
    row.querySelector(".match-note").textContent=matchNote(pairs[i-1]);
  }

  // 立ち絵など自動で読めない個体だけ選び直せる。指定は今回の画像に限る。
  function chooseSpecies(i){
    const body=guide.querySelector(".guideBody");
    const current=chosen.get(key(i))||"";
    const auto=restored?.detected[i]??Portraits.identify(slots[i].portrait);
    guide.querySelector("h2").textContent=slotLabel(i)+"の種族を選択";
    const option=(value,text)=>`<button type="button" data-kind="${esc(value)}"
      aria-pressed="${current===value}">${esc(text)}</button>`;
    body.innerHTML=`<div class="species-picker">
      <div class="species-target">${image(i,false)}
        <b>${esc(slots[i].name||slotLabel(i))}</b></div>
      ${slots[i].icon?'<p class="note">種族と顔アイコンをこの端末に保存します。</p>':""}
      ${option("","自動判定を使う（"+(auto||"未判定")+"）")}
      <div class="species-list">${Species.names.map(name=>option(name,name)).join("")}</div>
    </div>`;
    const list=body.querySelector(".species-list");
    MonsterIcons.load().then(()=>{
      if(!list.isConnected)return;
      for(const btn of list.children){
        const thumb=MonsterIcons.forSpecies(btn.dataset.kind);
        if(thumb)btn.insertAdjacentHTML("afterbegin",MonsterIcons.img(thumb));
      }
    });
    body.querySelectorAll("[data-kind]").forEach(button=>button.onclick=()=>{
      const value=button.dataset.kind;
      if(value)chosen.set(key(i),value);
      else chosen.delete(key(i));
      // 種族を直した相手についてだけ「同じ／別」の指定を解除して再判定。
      if(i===0||i===1)overrides.delete(pairKey(1));
      if(i===0||i===2)overrides.delete(pairKey(2));
      guide.close();
      updateDynamic();
      app.querySelector('[data-species="'+i+'"]')?.focus({preventScroll:true});
    });
    guide.showModal();
    guide.scrollTop=0;
  }

  // 端末内の登録は明示的な操作でのみ行う。スクショや個体名は保存しない。
  function manage(){
    const groups=Portraits.groups();
    const pairs=calculate().pairs;
    const available=slots.map((s,i)=>s.portrait?i:null).filter(i=>i!=null);
    const refs=slots.map(s=>s.portrait);
    const body=guide.querySelector(".guideBody");
    guide.querySelector("h2").textContent="イラストの登録・管理";
    body.innerHTML=`<div class="manage-art">
      <p>${Species.names.length}種族は登録せずに照合できます。立ち絵や新しいイラストを同じ扱いにしたいときは、ここでまとめると次回からこのブラウザで使えます。</p>
        <button type="button" class="small-btn" data-add-art>＋ スクショからイラストを追加</button>
        <input type="file" data-art-files multiple accept="image/*" hidden>
        <p class="note">伝授タブ・秘伝一覧のスクショ、または正方形に切り抜いたアイコンに対応しています。</p>
        <div class="art-choices">
          ${available.map(i=>`<label>${image(i,false)}<b>${slotLabel(i)}</b>
            <span>${esc(slots[i].name)}</span>
            <input type="checkbox" value="${i}" ${i===0||pairs[i-1].same?"checked":""}></label>`).join("")}
        </div>
        <label>登録先<select data-art-group><option value="-1">新しいグループ</option>
        ${groups.map((g,i)=>`<option value="${i}">${esc(g.title)} に追加</option>`).join("")}</select></label>
        <label>グループ名（任意）<input type="text" maxlength="28" data-group-title placeholder="例　通常版と衣装違い"></label>
        <p class="note">保存するのは登録名とイラストの特徴だけです。元画像は保存・送信しません。</p>
        <button class="small-btn" type="button" data-register>同じモンスターとして登録</button>
      <p class="group-message" role="status"></p>
      ${groups.length?`<h3>このブラウザに登録済み</h3>
        ${groups.map((g,i)=>`<div class="saved-group"><b>${esc(g.title)}（${g.refs.length}種類）</b>
          <button type="button" data-forget="${i}">削除</button></div>`).join("")}`:""}
    </div>`;
    const message=body.querySelector(".group-message");
    const failure="登録を変更できません。ブラウザの保存設定と空き容量を確認してください。";
    const fileInput=body.querySelector("[data-art-files]");
    const register=body.querySelector("[data-register]");
    const addArt=body.querySelector("[data-add-art]");
    const choices=body.querySelector(".art-choices");
    let photoCount=0;
    addArt.onclick=()=>fileInput.click();
    fileInput.onchange=async()=>{
      const files=Array.from(fileInput.files);
      if(!files.length)return;
      let added=0,failed=0;
      addArt.disabled=register.disabled=true;
      for(const [n,file] of files.entries()){
        addArt.textContent="読み込み中　"+(n+1)+" / "+files.length;
        try{
          const results=await Capture.references(file);
          if(!guide.open||!fileInput.isConnected)return;
          photoCount++;
          if(!results.length)failed++;
          for(const {art,src,label} of results){
            if(refs.some(other=>Portraits.similar(other,art)))continue;
            const i=refs.push(art)-1;
            choices.insertAdjacentHTML("beforeend",`<label>
              <img src="${src}" alt="" class="portrait"><b>${photoCount}枚目</b><span>${label}</span>
              <input type="checkbox" value="${i}" ${results.length===1?"checked":""}></label>`);
            added++;
          }
        }catch{failed++;}
      }
      fileInput.value="";
      addArt.disabled=register.disabled=false;
      addArt.textContent="＋ スクショからイラストを追加";
      const feedback=failed?failed+"枚はイラストを見つけられませんでした。正方形に切り抜いて再度選んでください。":
        added?"同じ扱いにするイラストにチェックを入れてください。":"同じイラストはすでに候補にあります。";
      body.querySelector(".note").textContent=feedback;
      message.textContent="";
    };
    register.addEventListener("click",()=>{
      const indices=[...body.querySelectorAll("input:checked")].map(el=>+el.value);
      if(!indices.length){message.textContent="イラストを選んでください。";return;}
      try{
        const err=Portraits.link(indices.map(i=>refs[i]),
          body.querySelector("[data-group-title]").value.trim(),+body.querySelector("[data-art-group]").value);
        if(err){message.textContent=err;return;}
      }catch{message.textContent=failure;return;}
      if(indices.includes(0))indices.forEach(i=>{
        if(i<slots.length)chosen.delete(key(i));
        if(i>0&&i<slots.length)overrides.delete(pairKey(i));
      });
      guide.close();updateDynamic();toast("同じモンスターとして登録しました");
    });
    body.querySelectorAll("[data-forget]").forEach(button=>button.onclick=()=>{
      if(!button.dataset.confirm){
        button.dataset.confirm="yes";button.textContent="削除を確定";return;
      }
      try{Portraits.remove(+button.dataset.forget);}
      catch{message.textContent=failure;return;}
      manage();updateDynamic();
    });
    if(!guide.open)guide.showModal();
    guide.scrollTop=0;
  }
  return {calculate,fromState,restore,panel,summary,select,chooseSpecies,manage,reset};
})();
