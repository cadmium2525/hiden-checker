"use strict";
// 画像の受付 → 個体の確認 → 選択した範囲だけを従来の採点枠に渡す。
// 写真とプレビューはこの画面のメモリ内だけで保持する。
const Capture=(()=>{
  const maxPhotos=3;
  const photos=[];
  const edits=new Map();
  let groups=[], roles=[], split=false, individual=false, pickingSlot=null;
  function release(photo){
    for(const url of photo.urls){edits.delete(url);URL.revokeObjectURL(url);}
  }
  function reset(){
    Family.reset();
    photos.forEach(release);
    photos.length=0;
    groups=[];roles=[];split=false;individual=false;pickingSlot=null;
  }
  function canReview(){return !individual&&groups.length>1;}
  function inputHTML(){
    if(individual)return activeIndices().map(i=>
      `<input type="file" accept="image/*" data-file="${i}" hidden>`).join("");
    return '<input type="file" accept="image/*" data-file="0" multiple hidden>';
  }
  function objectURL(photo,blob){
    const url=URL.createObjectURL(blob);
    photo.urls.push(url);
    return url;
  }
  async function decode(url){
    const img=new Image();
    img.src=url;
    await img.decode();
    return img;
  }
  function area(source,rect,maxWidth=Infinity,maxHeight=Infinity){
    const w=rect.x1-rect.x0,h=rect.y1-rect.y0;
    const zoom=Math.min(1,maxWidth/w,maxHeight/h);
    const cv=document.createElement("canvas");
    cv.width=Math.max(1,Math.round(w*zoom));cv.height=Math.max(1,Math.round(h*zoom));
    cv.getContext("2d").drawImage(source,rect.x0,rect.y0,w,h,0,0,cv.width,cv.height);
    return cv;
  }
  async function loadFile(file){
    const url=URL.createObjectURL(file);
    try{
      const img=await decode(url);
      // 複数枚を読み込んでも、全画面のRGBAデータは処理中の1枚分に抑える。
      return area(img,{x0:0,x1:img.naturalWidth,y0:0,y1:img.naturalHeight},1440,3600);
    }finally{URL.revokeObjectURL(url);}
  }
  // 診断中の3体に含まれていない衣装違いなども、まとめて登録できる。
  async function references(file){
    const cv=await loadFile(file);
    try{
      const px=cv.getContext("2d").getImageData(0,0,cv.width,cv.height);
      const sections=Lineage.find(px).filter(s=>s.face);
      const extra=sections.some(s=>s.detail&&s.role===0)?null:Detail.portrait(px);
      if(extra)sections.unshift({face:extra,role:0,detail:true});
      if(!sections.length&&Math.abs(cv.width/cv.height-1)<.18){
        sections.push({face:{x0:0,y0:0,x1:cv.width,y1:cv.height}});
      }
      return sections.map((s,i)=>({
        art:Portraits.read(px,s.face,s.detail&&s.role===0), src:area(cv,s.face,150,150).toDataURL(),
        icon:MonsterIcons.thumbnail(cv,s.face,s.detail&&s.role===0),
        label:s.role!=null?SLOT_LABELS.family[s.role]:"候補"+(i+1)
      })).filter(ref=>ref.art);
    }finally{cv.width=cv.height=1;}
  }
  function bitmapURL(photo,canvas,type="image/png"){
    return new Promise((resolve,reject)=>canvas.toBlob(blob=>{
      canvas.width=canvas.height=1;
      if(blob)resolve(objectURL(photo,blob));
      else reject(new Error("画像を切り出せませんでした"));
    },type,.94));
  }
  function offset(rect,bounds){
    if(!rect)return null;
    return {...rect,x0:rect.x0-bounds.x0,x1:rect.x1-bounds.x0,
      y0:rect.y0-bounds.y0,y1:rect.y1-bounds.y0};
  }
  // 詳細の親だけは、左上の固定された名前欄をカードのすぐ上に移す。
  // ステータスや他の個体を結果画像に含めず、名前も原寸のままOCRに渡す。
  function sectionImage(cv,part){
    const {bar,bounds,heading,cards}=part;
    let image=area(cv,bounds),targetBar=offset(bar,bounds);
    const localCards=cards.map(c=>offset(c,bounds));
    if(part.detail&&part.role===0){
      const label=area(cv,heading);
      const joined=document.createElement("canvas");
      joined.width=image.width;joined.height=label.height+image.height;
      const ctx=joined.getContext("2d");
      ctx.fillStyle="#fffadd";ctx.fillRect(0,0,joined.width,joined.height);
      ctx.drawImage(label,0,0);ctx.drawImage(image,0,label.height);
      for(const c of localCards){c.y0+=label.height;c.y1+=label.height;}
      targetBar=offset(bar,heading);
      image=joined;
    }
    return {image,det:{cards:localCards,targetBar,clipped:part.clipped,detail:part.detail}};
  }
  async function inspect(file){
    const photo={urls:[],sections:[]};
    try{
      const cv=await loadFile(file);
      const px=cv.getContext("2d").getImageData(0,0,cv.width,cv.height);
      const full={x0:0,x1:px.width,y0:0,y1:px.height};
      photo.thumb=await bitmapURL(photo,area(cv,full,116,162),"image/jpeg");
      const found=Lineage.find(px);
      if(!found.length){
        // 伝授タブで前の個体の末尾しかない場合は、固定の親に割り当てない。
        const det=Detail.portrait(px)?{cards:[],detail:true}:detectCards(px.data,px.width,px.height);
        const capture=await bitmapURL(photo,area(cv,full));
        photo.sections.push({photo,det,cards:det.cards,capture,
          heading:det.cards.length?await cardStrip(photo,cv,det.cards):photo.thumb});
      }
      for(const part of found){
        const {bar,bounds,cards}=part;
        const heading=bar?await bitmapURL(photo,area(cv,part.heading||{...bounds,x1:bar.x1,y1:cards[0].y0},700)):
          await cardStrip(photo,cv,cards);
        const {image,det}=sectionImage(cv,part);
        const capture=await bitmapURL(photo,image);
        const avatar=part.face?await bitmapURL(photo,area(cv,part.face,192,192)):null;
        const portrait=Portraits.read(px,part.face,part.detail&&part.role===0);
        const icon=portrait?MonsterIcons.thumbnail(cv,part.face,part.detail&&part.role===0):"";
        const power=PowerReader.read(px,part);
        photo.sections.push({...part,photo,det,heading,capture,avatar,portrait,icon,power});
      }
      cv.width=cv.height=1;
      return photo;
    }catch(err){
      release(photo);
      throw err;
    }
  }
  async function cardStrip(photo,cv,cards){
    const c=cards[0];
    const row=cards.filter(t=>Math.abs(t.y0-c.y0)<(c.y1-c.y0)*.5);
    return bitmapURL(photo,area(cv,{...c,x1:row[row.length-1].x1},660));
  }

  // 名前帯が画面外にある伝授元は、別の画像の名前・顔と、最も多く写った
  // 1枚のカード欄を組み合わせる。拡大・OCR・保存画像で同じ範囲を使う。
  async function joinHeading(best,header){
    const [label,body]=await Promise.all([decode(header.capture),decode(best.capture)]);
    const crop=best.det.cards[0].y0,sourceHeight=header.det.cards[0].y0;
    const scale=body.width/label.width;
    const height=Math.round(sourceHeight*scale);
    const cv=document.createElement("canvas");
    cv.width=body.width;cv.height=height+body.height-crop;
    const ctx=cv.getContext("2d");
    ctx.drawImage(label,0,0,label.width,sourceHeight,0,0,cv.width,height);
    ctx.drawImage(body,0,crop,body.width,body.height-crop,0,height,cv.width,body.height-crop);
    const targetBar={};
    for(const [k,v] of Object.entries(header.det.targetBar))targetBar[k]=Math.round(v*scale);
    const cards=best.det.cards.map(c=>offset(c,{x0:0,y0:crop-height}));
    return {capture:await bitmapURL(best.photo,cv),avatar:header.avatar,portrait:header.portrait,
      det:{...best.det,cards,targetBar}};
  }
  function selected({best,header}){
    if(!header)return best;
    // 選び直しても同じURLを使い、結果画面の手直しを引き継ぐ。
    if(!best.joined)best.joined=new WeakMap();
    if(!best.joined.has(header))best.joined.set(header,joinHeading(best,header));
    return best.joined.get(header);
  }

  function regroup(){
    const frames=photos.map(p=>p.sections);
    groups=split?frames.flat().map(best=>({best,parts:[best]})):Lineage.merge(frames);
    const parent=groups.findIndex(g=>g.best.indented===false);
    if(parent>0)groups.unshift(...groups.splice(parent,1));
    // 4体以上のときは、重複の見落としがあっても先頭3体で採点してしまわないようにする。
    const readable=groups.filter(g=>g.best.cards.length);
    if(readable.length>3){roles=groups.map(()=>-1);return;}
    if(readable.length&&readable.every(g=>g.best.detail&&g.best.role!=null)){
      const known=readable.map(g=>g.best.role);
      if(new Set(known).size===known.length){
        roles=groups.map(g=>g.best.cards.length?g.best.role:-1);
        return;
      }
    }
    // スクロール後の祖父母だけの1枚を先に選んでも、先頭の個体を親にしない。
    let nextRole=readable.length<=2&&readable.every(g=>g.best.indented)?1:0;
    roles=groups.map(g=>g.best.cards.length&&nextRole<3?nextRole++:-1);
  }
  function manual(){
    return '<button class="manual" data-nav="manual"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m4 15 12-12 5 5-12 12-6 1zM13 6l5 5"/></svg>画像なしで手入力する</button>';
  }
  function ocrStatus(){return '<span id="pick-ocr-status" aria-live="polite"></span>';}
  function display(view){
    screen="pick";scoreAnimToken++;
    app.innerHTML=view+inputHTML();
    window.scrollTo(0,0);
    preloadOCR();
    updatePickOcrStatus();
  }
  function pick(){
    if(screen==="result"){
      for(const sl of slots){
        if(sl.imgURL&&sl.secrets.length&&!sl.ocrErr){
          edits.set(sl.imgURL,{name:sl.name,power:sl.power,secrets:sl.secrets,ocrMsg:sl.ocrMsg});
        }
      }
    }
    const single=mode==="single";
    if(!single&&individual){pickIndividually();return;}
    if(photos.length){review();return;}
    const title=single?"単体採点":"親・祖父母採点";
    display(`<section class="screen picker ${single?"solo":"trio"}">
      ${pageHeading(title,"戻る")}
      <div class="game-panel pick-body">
        <h2>${single?"採点したい個体のスクショ":"3体の秘伝を読み取り"}</h2>
        <p class="hint">${single?"複数の個体が写っている場合は、次の画面で1体選べます。":"「秘伝一覧」または「モンスター詳細」の伝授タブで、親と伝授元2体の秘伝を撮影してください。スクロールして撮った画像も使えます。"}</p>
        <button class="pick-single" data-pick="0" data-drop="0">
          ${single?'<img class="mascot" src="assets/photo.webp" alt="">':'<span class="family"><span class="sprite"></span></span>'}
          <span class="cta">${pictureIcon}${single?"画像を選択":"画像をまとめて選択"}</span>
          <span class="sb">${single?"秘伝一覧・モンスター詳細に対応":"1〜3枚・重複は自動で整理"}</span>
        </button>
        <p class="drop-hint">ドラッグ＆ドロップでも選べます</p>
        ${single?"":'<button class="switch-pick" data-capture="individual">1体ずつ別の画像で選ぶ →</button><button class="art-library" data-manage-art>イラストの登録・管理 〉</button>'}
        <div class="pick-foot">${manual()}${ocrStatus()}</div>
      </div>
    </section>`);
  }
  function pickIndividually(){
    const chosen=slots.filter(s=>s.imgEl).length;
    display(`<section class="screen picker trio">
      ${pageHeading("親・祖父母採点","戻る")}
      <div class="game-panel pick-body">
        <h2>1体ずつ選択</h2>
        <p class="hint">親・祖父母の画像をそれぞれ選んでください。</p>
        <div class="pick-grid">${slots.map((sl,i)=>`
          <button class="pick-slot${sl.imgEl?" filled":""}" data-pick="${i}" data-drop="${i}">
            <span class="tag">${slotLabel(i)}</span>
            ${sl.imgEl?`<img src="${sl.imgURL}" alt=""><span class="done">✓ 選択済み</span><span class="sb">タップで差し替え</span>`:
              `<span class="pick-icon">${pictureIcon}</span><span class="lb">＋ 画像を選択</span>`}
          </button>`).join("")}
        </div>
        <button class="cta" data-nav="diagnose" ${chosen===3?"":"disabled"}>診断する（${chosen} / 3枚）</button>
        <button class="switch-pick" data-capture="batch">一覧をまとめて選ぶ →</button>
        <div class="pick-foot">${manual()}${ocrStatus()}</div>
      </div>
    </section>`);
  }
  function roleSelect(i){
    const options=[0,1,2,-1].map(r=>`<option value="${r}" ${r===roles[i]?"selected":""}>${r<0?"対象外":slotLabel(r)}</option>`).join("");
    return `<select data-role="${i}" aria-label="候補${i+1}の役割" ${groups[i].best.cards.length?"":"disabled"}>${options}</select>`;
  }
  // 画面の並び順ではなく、同一個体と確認できた見出しの値を使う。
  // 複数画像で読みが異なるときは誤った値で埋めない。
  function groupPower(group){
    const values=new Set(group.parts.map(p=>p.power).filter(v=>v!=null));
    return values.size===1?[...values][0]:null;
  }
  function candidate(g,i,single){
    const s=g.best,identity=g.header||s;
    const power=groupPower(g);
    const species=Portraits.identify(identity.portrait);
    const sources=g.header?[identity.photo,s.photo]:[s.photo];
    const label=individual?slotLabel(pickingSlot):sources.map(ph=>photos.indexOf(ph)+1).sort().join("・")+"枚目";
    const count=s.cards.length;
    const note=s.clipped?(s.cards.some(c=>c.starCut)?"星の一部が見切れ":"下に続く可能性あり"):
      !count?"検出できません":g.header?"名前と秘伝を結合":!s.bar&&s.detail?"名前は画面外":g.parts.length>1?"重複を統合":"";
    const content=`<span class="candidate-info">
      <img src="${identity.heading}" alt="${label}の候補${i+1}" class="${identity.bar?"name-band":"card-strip"}">
      <span class="candidate-meta">${label}・秘伝${count}件 ${species?"<b>"+esc(species)+"</b>":""}
        ${power==null?"":"<span>総合力 "+fmtPower(power)+"</span>"}
        ${note?`<b class="${s.clipped||!count?"warning":""}">${note}</b>`:""}</span>
    </span>`;
    if(single)return `<button class="candidate" data-capture="one" data-index="${i}">
      ${content}<span class="select-one">選ぶ ›</span></button>`;
    return `<div class="candidate${roles[i]<0?" unused":""}">
      <button class="inspect-part" data-capture="zoom" data-index="${i}" aria-label="候補${i+1}の秘伝を拡大">${content}</button>
      ${roleSelect(i)}
    </div>`;
  }
  function sourceList(){
    return `<div class="source-list" data-drop="0">
      ${photos.map((ph,i)=>`<button data-capture="remove" data-index="${i}" aria-label="${i+1}枚目を外す"><img src="${ph.thumb}" alt="">${i+1}枚目 <b>×</b></button>`).join("")}
      ${photos.length<maxPhotos?'<button data-pick="0" class="more">＋ 画像を追加</button>':""}
    </div>`;
  }
  function reviewState(){
    const single=mode==="single"||individual;
    const assigned=roles.filter(i=>i>=0).length;
    const clipped=groups.some((g,i)=>(single||roles[i]>=0)&&g.best.clipped);
    const missing=3-assigned;
    const readable=groups.filter(g=>g.best.cards.length).length;
    const needPhoto=readable<3;
    const prompt=individual?`${slotLabel(pickingSlot)}はどの個体ですか？`:
      single?"どの個体を採点しますか？":
      missing&&readable>3?`${readable}件の候補から3体を選んでください`:
      missing?`あと${missing}体分の${needPhoto?"画像が必要です":"役割を選んでください"}`:"親と祖父母を確認してください";
    const description=single?"採点したい個体の顔と名前、または秘伝の画像をタップしてください。":
      missing&&needPhoto?(photos.length<maxPhotos?"名前と秘伝が写った続きの画像を追加してください。":"不要な画像を外して、別の画像を追加してください。"):
      readable>3?"右の欄で親・祖父母1・祖父母2を選んでください。重複や不要な候補は「対象外」にします。":
      "名前をタップして秘伝を拡大。右の欄で役割を入れ替えられます。";
    const action=missing?assigned+" / 3体を選択中":"この3体を診断";
    return {single,readable,prompt,description,clipped,missing,action};
  }
  function review(){
    const {single,readable,prompt,description,clipped,missing,action}=reviewState();
    const title=single?"個体を選択":"3体を確認";
    const merged=groups.reduce((sum,g)=>sum+g.parts.length-1,0);
    const options=individual?'<button class="manual" data-capture="cancel">画像選択に戻る</button>':
      `${sourceList()}
       <div class="review-controls">
       ${merged||split?`<button class="manual" data-capture="split">${split?"重複をまとめる":"重複を分けて確認"}</button>`:""}
       <button class="manual" data-capture="restart">画像を選び直す</button></div>`;
    display(`<section class="screen picker review ${single?"solo":"trio"}">
      ${pageHeading(title,"最初から")}
      <div class="game-panel pick-body">
        <h2>${prompt}</h2>
        <p class="hint">${description}</p>
        ${merged?`<p class="merge-note">✓ ${photos.length}枚の画像から重なりを除き、${readable}体に整理しました</p>`:""}
        <div class="candidates">${groups.map((g,i)=>candidate(g,i,single)).join("")}</div>
        <p class="capture-error" ${clipped?"":"hidden"}>下段に見切れがあります。${individual||photos.length>=maxPhotos?"結果画面で秘伝名と星を確認してください。":"続きの画像を追加するか、結果画面で秘伝名と星を確認してください。"}</p>
        ${single?"":`<button class="cta" data-capture="confirm" ${missing?"disabled":""}>${action}</button>`}
        ${options}
        <div class="pick-foot">${manual()}${ocrStatus()}</div>
      </div>
    </section>`);
  }
  async function assign(index,group){
    const s=await selected(group);
    const img=await decode(s.capture);
    const slot=slots[index];
    clearSlot(slot);
    slot.imgEl=img;
    slot.imgURL=s.capture;
    slot.det=s.det;
    slot.avatar=s.avatar;
    slot.portrait=s.portrait;
    slot.icon=(group.header||group.best).icon||"";
    slot.power=slot.readPower=groupPower(group);
    if(edits.has(s.capture))Object.assign(slot,edits.get(s.capture));
    slot.merged=group.parts.length>1;
  }
  function releaseReplaced(){
    for(let i=photos.length-1;i>=0;i--){
      if(slots.some(slot=>photos[i].urls.includes(slot.imgURL)))continue;
      release(photos.splice(i,1)[0]);
    }
    groups=[];
    pickingSlot=null;
  }
  async function chooseOne(i){
    renderLoading();
    if(individual){
      await assign(pickingSlot,groups[i]);
      releaseReplaced();
      pickIndividually();
    }else{
      await assign(0,groups[i]);
      await startDiagnosis();
    }
  }
  async function add(fileList,slot){
    if(screen!=="pick")return;
    const files=Array.from(fileList);
    if(!files.length)return;
    if(individual&&files.length>1){toast("1体分の画像を1枚選んでください");return;}
    if(!individual&&photos.length+files.length>maxPhotos){toast("画像は合計3枚まで選べます");return;}
    renderLoading();
    setLoading("個体を探しています","名前と秘伝の位置を確認中",10);
    let failed=0;
    for(const file of files){
      try{
        const photo=await inspect(file);
        if(individual){
          pickingSlot=slot;
          photos.push(photo);
          groups=photo.sections.map(best=>({best,parts:[best]}));
        }else photos.push(photo);
      }catch(err){failed++;console.warn("画像の読み込みに失敗しました",err);}
    }
    if(failed)toast("読み込めない画像がありました。画像を選び直してください");
    if(individual&&failed){pickIndividually();return;}
    if(!photos.length){pick();return;}
    if(!individual)regroup();
    if((individual||mode==="single")&&groups.length===1)await chooseOne(0);
    else review();
  }
  async function act(action,i){
    if(action==="zoom"){
      const group=groups[i],s=await selected(group);
      if(screen==="pick"&&group===groups[i])showCapture(s.capture,"秘伝を確認");
    }else if(action==="one")return chooseOne(i);
    else if(action==="confirm"){
      if(![0,1,2].every(role=>roles.includes(role)))return;
      renderLoading();
      return Promise.all(roles.map((role,j)=>role<0?null:assign(role,groups[j]))).then(startDiagnosis);
    }else if(action==="remove"){
      release(photos.splice(i,1)[0]);
      regroup();pick();
    }else if(action==="cancel"){
      releaseReplaced();pickIndividually();
    }else if(action==="split"){
      split=!split;regroup();review();
    }else{
      slots.forEach(clearSlot);reset();
      individual=action==="individual";
      pick();
    }
  }
  function setRole(i,value){
    if(roles[i]===value)return;
    const other=roles.indexOf(value);
    if(value>=0&&other!==-1)roles[other]=roles[i];
    roles[i]=value;
    // iOSの選択メニューを閉じる途中でselectを作り直してfocusすると再び開く。
    // 元の欄、キーボードフォーカス、スクロール位置はそのままにする。
    const panel=app.querySelector(".review .pick-body");
    for(const field of panel.querySelectorAll("[data-role]")){
      const role=roles[+field.dataset.role];
      if(+field.value!==role)field.value=String(role);
      field.closest(".candidate").classList.toggle("unused",role<0);
    }
    const {prompt,description,clipped,missing,action}=reviewState();
    panel.querySelector("h2").textContent=prompt;
    panel.querySelector(".hint").textContent=description;
    panel.querySelector(".capture-error").hidden=!clipped;
    const button=panel.querySelector('[data-capture="confirm"]');
    button.disabled=!!missing;
    button.textContent=action;
  }
  return {reset,pick,add,act,setRole,canReview,references};
})();

function showCapture(src,title,isPortrait=false){
  guide.querySelector("h2").textContent=title;
  const img=new Image();
  img.src=src;img.alt=title;img.className="source-preview"+(isPortrait?" portrait-large":"");
  guide.querySelector(".guideBody").replaceChildren(img);
  guide.showModal();guide.scrollTop=0;
}
