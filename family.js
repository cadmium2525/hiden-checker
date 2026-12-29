"use strict";
// 同じ親と祖父母の組に対して行った手動指定のみを引き継ぐ。
// 画像を差し替えたときや親を入れ替えたときに、前の判定を流用しない。
const Family=(()=>{
  const overrides=new Map();
  function pairKey(i){
    return JSON.stringify([slots[0].imgURL||0,slots[i].imgURL||i]);
  }
  function calculate(){
    const pairs=[1,2].map(i=>{
      const auto=Portraits.judge(slots[0].portrait,slots[i].portrait);
      const choice=overrides.get(pairKey(i))||"auto";
      return {index:i,choice,auto,same:choice==="auto"?auto.same:choice==="same"};
    });
    const hits=pairs.filter(p=>p.same);
    const penalty=[0,10,25][hits.length];
    const reason=hits.length===2?"3体とも同じモンスター":
      hits.length===1?"親と"+slotLabel(hits[0].index)+"が同じモンスター":"親との一致なし";
    return {pairs,penalty,reason};
  }
  function image(i,interactive=true){
    const slot=slots[i];
    if(!slot.avatar)return "";
    const picture='<img class="portrait" src="'+slot.avatar+'" alt="">';
    return interactive?'<button class="portrait-zoom" data-portrait="'+i+'" aria-label="'+
      slotLabel(i)+'のイラストを拡大">'+picture+'</button>':picture;
  }
  function summary(res){
    const {penalty,reason}=res.family;
    if(!penalty)return "親との一致による減点なし";
    return reason+"（−"+penalty+"点）　"+fmt(res.beforePenalty)+"点 → "+fmt(res.total)+"点"+
      (penalty>res.beforePenalty?"（下限0点）":"");
  }
  function panel(res){
    if(!res.family||missingSlots(res).length)return "";
    const {pairs,penalty}=res.family;
    const withArt=slots.some(s=>s.avatar);
    const rows=slots.map((s,i)=>{
      const pair=pairs[i-1];
      const note=!pair?"比較元":pair.choice==="auto"?pair.auto.note:
        pair.same?"同じと指定":"別と指定";
      const selection=!pair?"":`<select data-same="${i}" aria-label="${slotLabel(i)}は親と同じモンスターですか">
        ${[["auto","自動"],["same","同じ"],["different","別"]].map(([key,label])=>
          '<option value="'+key+'" '+(key===pair.choice?'selected':'')+'>'+label+'</option>').join("")}
      </select>`;
      return `<div class="relative${pair?.same?" match":""}">
        <span class="member-label">${slotLabel(i)}</span>
        ${withArt?image(i)||'<span class="portrait blank">?</span>':""}
        <b>${esc(s.name||"名前なし")}</b>
        <span class="match-note">${note}</span>
        ${selection}
      </div>`;
    }).join("");
    return `<section class="kinship game-panel" id="kinship">
      <div class="kin-title"><h2>親との一致</h2>
        <span class="${penalty?"deduct":""}">${penalty?"−"+penalty+"点":"減点なし"}</span></div>
      <div class="family-row">${rows}</div>
      <p>${withArt?"イラストで自動判定します。":"名前は判定に使いません。"}判定が違うときは「同じ」か「別」を選んでください。</p>
      <p>親と1体が同じなら−10点、3体とも同じなら−25点。祖父母同士だけの一致は減点しません。</p>
      ${slots.filter(s=>s.portrait).length>=2||Portraits.groups().length?
        '<button class="open-group" data-manage-art>イラストの登録・管理 〉</button>':""}
    </section>`;
  }
  function select(i,value){
    if(value==="auto")overrides.delete(pairKey(i));
    else overrides.set(pairKey(i),value);
    updateDynamic();
    app.querySelector('[data-same="'+i+'"]')?.focus({preventScroll:true});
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
      <p>同じモンスターとして判定するイラストを選んでください。次回からもこのブラウザで使えます。</p>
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
  return {calculate,panel,summary,select,manage,reset:()=>overrides.clear()};
})();
