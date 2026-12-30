"use strict";
// 履歴には顔の周囲だけを96px四方に縮小して残す。採点・種族判定用の画像とは別。
const MonsterIcons=(()=>{
  const side=96;
  const species=new Map();
  let indexed=false;
  function valid(src){
    return typeof src==="string"&&src.length<24576&&/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(src);
  }
  function thumbnail(source,rect,standing=false){
    if(!rect)return "";
    const w=rect.x1-rect.x0,h=rect.y1-rect.y0;
    const size=Math.min(w,h)*(standing ? .86 : .92);
    if(size<16)return "";
    const x=rect.x0+(w-size)/2,y=rect.y0+(h-size)*(standing ? .16 : .4);
    const cv=document.createElement("canvas");
    cv.width=cv.height=side;
    const ctx=cv.getContext("2d");
    ctx.fillStyle="#fff9df";ctx.fillRect(0,0,side,side);
    ctx.imageSmoothingQuality="high";
    ctx.drawImage(source,x,y,size,size,0,0,side,side);
    const icon=cv.toDataURL("image/jpeg",.87);
    cv.width=cv.height=1;
    return valid(icon)?icon:"";
  }
  // 復元時に外部のURLや大きな画像を読み込まない。
  async function verify(src){
    if(!valid(src))return false;
    try{
      const image=new Image();
      image.src=src;await image.decode();
      return image.naturalWidth===side&&image.naturalHeight===side;
    }catch{return false;}
  }
  // 手動で種族を確定した履歴のアイコンを、顔がない過去の履歴でも使えるようにする。
  // 履歴を削除したときに別の保存先に画像が残らないよう、索引はメモリ内だけで作る。
  function remember(row){
    row.family?.manual.forEach((name,i)=>{
      const icon=row.members[i]?.icon;
      if(name&&valid(icon)&&(!species.has(name)||species.get(name).at<row.updatedAt)){
        species.set(name,{icon,at:row.updatedAt,id:row.id});
      }
    });
  }
  function index(rows){
    species.clear();
    rows.forEach(remember);
    indexed=true;
  }
  function update(row){
    if(!row.family)return;
    for(const [name,entry] of species){
      if(entry.id===row.id)species.delete(name);
    }
    remember(row);
  }
  async function load(){
    if(!indexed){
      const data=await Records.read();
      if(!indexed)index(data.rows);
    }
  }
  function forSpecies(name){return species.get(name)?.icon||"";}
  function get(row,i){
    const own=row.members[i]?.icon;
    if(valid(own))return own;
    return forSpecies(row.family?.manual[i]||row.family?.detected[i]);
  }
  function img(src,extra=""){
    return valid(src)?`<img class="monster-icon ${extra}" src="${src}" loading="lazy" alt="">`:"";
  }
  function button(i){
    const icon=slots[i].icon;
    return `<button type="button" class="edit-icon" data-edit-icon="${i}" aria-label="${slotLabel(i)}のアイコンを${icon?"変更":"追加"}">
      ${img(icon)||'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 7h4l2-3h6l2 3h4v13H3z"/><circle cx="12" cy="13" r="4"/></svg>'}
    </button>`;
  }
  // 手入力や以前の履歴では、正方形の画像やスクショからアイコンだけを追加できる。
  function edit(i){
    const body=guide.querySelector(".guideBody");
    const slot=slots[i];
    guide.querySelector("h2").textContent="履歴のアイコン";
    body.innerHTML=`<div class="icon-editor">
      <div class="species-target">${img(slot.icon)}<b>${esc(slot.name||slotLabel(i))}</b></div>
      <p>秘伝一覧・モンスター詳細のスクショか、正方形の顔画像を選んでください。小さなアイコンだけをこの端末の履歴に保存します。種族や採点は変わりません。</p>
      <input type="file" accept="image/*" hidden data-icon-file>
      <button type="button" class="small-btn primary" data-icon-pick>画像を選択</button>
      <div class="icon-options"></div><p role="status"></p>
      ${slot.icon?'<button type="button" class="small-btn" data-icon-clear>アイコンを外す</button>':""}
    </div>`;
    const input=body.querySelector("[data-icon-file]");
    const pick=body.querySelector("[data-icon-pick]");
    const status=body.querySelector("[role=status]");
    const choices=body.querySelector(".icon-options");
    function apply(icon){
      slot.icon=icon;
      guide.close();
      const selector='[data-edit-icon="'+i+'"]';
      app.querySelector(selector).outerHTML=button(i);
      updateDynamic();
      app.querySelector(selector)?.focus({preventScroll:true});
    }
    body.querySelector("[data-icon-clear]")?.addEventListener("click",()=>apply(""));
    pick.onclick=()=>input.click();
    input.onchange=async()=>{
      const file=input.files[0];
      if(!file)return;
      input.value="";
      pick.disabled=true;choices.replaceChildren();status.textContent="読み込み中…";
      try{
        const refs=await Capture.references(file);
        if(!guide.open||!input.isConnected)return;
        for(const ref of refs){
          if(!ref.icon)continue;
          const option=document.createElement("button");
          option.type="button";
          option.innerHTML=img(ref.icon)+esc(ref.label);
          option.onclick=()=>apply(ref.icon);
          choices.append(option);
        }
        status.textContent=choices.childElementCount?"タップしてアイコンを決定":"顔が見つかりません。正方形に切り抜いてお試しください。";
      }catch{status.textContent="画像を読み込めませんでした。";}
      finally{pick.disabled=false;}
    };
    guide.showModal();guide.scrollTop=0;
  }
  return {thumbnail,verify,index,update,load,forSpecies,get,img,button,edit};
})();
