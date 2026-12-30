"use strict";
// スクショ間の重複をまとめる処理とは独立。ここでは名前・秘伝・星を一切見ない。
// 額のランクや下辺の戦力値を避けて、イラスト中央の色の分布を比較する。
const Portraits=(()=>{
  const side=16;
  const storageKey="hiden.illustrations.v1";
  const detected=new WeakMap();
  const cells=[];
  for(let y=2;y<side-2;y++)for(let x=2;x<side-2;x++){
    if((x>9&&y<6)||(x<6&&y<4))continue;
    cells.push((y*side+x)*3);
  }
  // 図鑑の未実装枠。暗いイラストと区別するため、濃い茶色と白い記号の
  // 両方を確認する。直接比較や端末内の登録でも「？」同士を一致させない。
  function placeholder(v){
    let dark=0,white=0;
    for(const i of cells){
      const r=v[i],g=v[i+1],b=v[i+2];
      if(r<65&&g<60&&b<45&&r>=g-5&&g>b+5)dark++;
      if(b>202&&r>207&&g>207)white++;
    }
    return dark>32&&white>11&&dark+white>65;
  }
  function identify(v){return detected.get(v)||null;}
  function read(px,rect,standing=false){
    if(!rect||rect.x1-rect.x0<18||rect.y1-rect.y0<18)return null;
    const v=new Uint8Array(side*side*3);
    const dx=(rect.x1-rect.x0)/side,dy=(rect.y1-rect.y0)/side;
    for(let j=1;j<side-1;j++)for(let i=1;i<side-1;i++){
      let r=0,g=0,b=0,n=0;
      const l=Math.round(rect.x0+i*dx),t=Math.round(rect.y0+j*dy);
      const right=Math.min(px.width,Math.round(rect.x0+(i+1)*dx));
      const bottom=Math.min(px.height,Math.round(rect.y0+(j+1)*dy));
      for(let y=t;y<bottom;y++)for(let x=l;x<right;x++){
        const offset=(y*px.width+x)*4;
        r+=px.data[offset];g+=px.data[offset+1];b+=px.data[offset+2];n++;
      }
      if(!n)return null;
      const k=(j*side+i)*3;
      v[k]=Math.round(r/n);v[k+1]=Math.round(g/n);v[k+2]=Math.round(b/n);
    }
    // 一色の背景だけ、空欄などでは自動判定しない。
    const mean=cells.reduce((sum,k)=>sum+v[k]+v[k+1]+v[k+2],0)/(3*cells.length);
    const variance=cells.reduce((sum,k)=>sum+((v[k]+v[k+1]+v[k+2])/3-mean)**2,0)/cells.length;
    if(variance<3||placeholder(v))return null;
    const name=Species.identify(px,rect,standing);
    if(name)detected.set(v,name);
    // 淡い絵でも信頼できる種族判定があるときは採用する。
    return name||variance>=140?v:null;
  }
  // 抽出位置やJPEG圧縮のわずかな差を許す。単色に近い画像や色だけ似た
  // 別の絵は誤って減点しないよう、絶対誤差と明暗の相関の両方を確認する。
  function similar(a,b){
    if(!a||!b)return false;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
      const offset=3*(dy*side+dx);
      let sqA=0,sqB=0,ab=0,sumA=0,sumB=0,diff=0;
      for(const i of cells){
        const j=i+offset;
        diff+=Math.abs(a[i]-b[j])+Math.abs(a[i+1]-b[j+1])+Math.abs(a[i+2]-b[j+2]);
        const l=a[i]+a[i+1]+a[i+2],r=b[j]+b[j+1]+b[j+2];
        sqA+=l*l;sqB+=r*r;ab+=l*r;sumA+=l;sumB+=r;
      }
      const n=cells.length;
      const corr=(n*ab-sumA*sumB)/Math.sqrt((n*sqA-sumA*sumA)*(n*sqB-sumB*sumB));
      if(diff/(3*n)<21&&corr>.83)return true;
    }
    return false;
  }

  function load(){
    try{
      const list=JSON.parse(localStorage.getItem(storageKey)||"[]");
      return list.map(group=>({
        title:String(group.title).slice(0,28),
        refs:group.refs.map(s=>Uint8Array.from(atob(s),ch=>ch.charCodeAt(0)))
          .filter(a=>a.length===side*side*3&&!placeholder(a))
      })).filter(g=>g.refs.length>=2);
    }catch{return [];}
  }
  let saved=load();
  let found=new WeakMap();
  function store(groups){
    const json=JSON.stringify(groups.map(g=>({title:g.title,refs:g.refs.map(v=>btoa(String.fromCharCode(...v)))})));
    if(groups.length)localStorage.setItem(storageKey,json);
    else localStorage.removeItem(storageKey);
    saved=groups;
    found=new WeakMap();
  }
  function lookup(ref){
    if(!ref)return null;
    if(!found.has(ref)){
      const matches=saved.filter(g=>g.refs.some(other=>similar(ref,other)));
      found.set(ref,matches.length===1?matches[0]:null);
    }
    return found.get(ref);
  }
  function link(refs,title,index){
    const original=saved[index];
    const group={title:title||original?.title||"グループ"+(saved.length+1),refs:[...(original?.refs||[])]};
    for(const ref of refs){
      if(!ref)continue;
      if(saved.some(g=>g!==original&&g.refs.some(other=>similar(ref,other)))){
        return "別のグループに登録済みです。追加先を確認してください。";
      }
      if(!group.refs.some(r=>similar(r,ref)))group.refs.push(ref);
    }
    if(group.refs.length<2)return "異なるイラストを2種類以上選んでください。";
    const next=saved.slice();
    next[original?index:next.length]=group;
    store(next);
    return "";
  }
  // 履歴には判定に必要な結果だけを渡す。画像とその特徴量は含めない。
  function evidence(parent,relative){
    const a=lookup(parent),b=lookup(relative);
    return {group:a&&b?a===b:null,similar:similar(parent,relative)};
  }
  function decide({group,similar},left,right,manual){
    if(!manual&&group!==null)return {same:group,note:group?"登録が一致":"別グループ"};
    if(left&&right)return left===right?{same:true,note:"種族が一致"}:{same:false,note:"別の種族"};
    if(similar)return {same:true,note:"イラスト一致"};
    return {same:false,note:"未判定"};
  }
  function judge(parent,relative,chosenParent,chosenRelative){
    return decide(evidence(parent,relative),chosenParent||identify(parent),
      chosenRelative||identify(relative),chosenParent||chosenRelative);
  }
  return {read,identify,judge,link,similar,lookup,evidence,decide,
    groups:()=>saved,remove:i=>store(saved.filter((_,k)=>i!==k))};
})();
