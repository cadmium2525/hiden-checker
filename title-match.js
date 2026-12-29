"use strict";
// 端末のフォントによる違いや小さい文字の潰れを補う。秘伝名だけを
// 64×16の濃度分布に変換し、既知の字形と比較。アイコン・名前・星は使わない。
const TitleMatch=(()=>{
  const w=64,h=16,n=w*h;
  let samples;
  function read(data,width,card){
    const cw=card.x1-card.x0;
    const cells=new Float32Array(n);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      if(i<11&&j<3)continue; // 左上のカテゴリ札
      for(let t=.25;t<1;t+=.5)for(let s=.25;s<1;s+=.5){
        const x=card.x0+cw*(.084+(i+s)*.013)-.5;
        const y=card.y0+cw*(.081+(j+t)*.013)-.5;
        const a=Math.floor(x),b=Math.floor(y),dx=x-a,dy=y-b;
        const k=(b*width+a)*4;
        const channel=p=>(1-dy)*((1-dx)*data[p]+dx*data[p+4])+
          dy*((1-dx)*data[p+4*width]+dx*data[p+4*width+4]);
        const ink=Math.min((189-channel(k+1))/135,(210-channel(k))/122);
        cells[j*w+i]+=.25*Math.max(0,Math.min(1,ink));
      }
    }
    return cells;
  }
  function decode(src){
    const v=new Float32Array(n);
    const bytes=atob(src);
    for(let i=0;i<n;i++)v[i]=((bytes.charCodeAt(i>>1)>>(i%2*4))&15)/15;
    return v;
  }
  // 小さいカードに合わせて輪郭を少しだけぼかす。
  function blur(v,k){
    for(const step of [1,w]){
      const u=v.slice();
      for(let i=step;i<n-step;i++){
        if(step===1&&(i%w===0||i%w===w-1))continue;
        u[i]=v[i]*(1-2*k)+(v[i-step]+v[i+step])*k;
      }
      v=u;
    }
    return v;
  }
  function compare(q,ref,category){
    // 標準位置の前後2マスを探索し、相関のピークから小数位置を求める。
    const corr=new Float32Array(25);
    let best=0;
    for(let dy=-2,k=0;dy<=2;dy++)for(let dx=-2;dx<=2;dx++,k++){
      let ab=0,aa=0,bb=0;
      for(let y=Math.max(0,dy);y<Math.min(h,h+dy);y++){
        for(let i=y*w+Math.max(0,dx),end=y*w+Math.min(w,w+dx);i<end;i++){
          const a=q[i],b=ref[i-dy*w-dx];
          ab+=a*b;aa+=a*a;bb+=b*b;
        }
      }
      corr[k]=ab/Math.sqrt(aa*bb||1);
      if(corr[k]>corr[best])best=k;
    }
    if(corr[best]<.77)return null;
    const refine=(d,j)=>j===0||j===4?0:.5*(corr[best+d]-corr[best-d])/
      Math.max(.00001,2*corr[best]-corr[best-d]-corr[best+d]);
    const dx=best%5-2+refine(1,best%5),dy=Math.floor(best/5)-2+refine(5,Math.floor(best/5));
    const x0=Math.floor(dx),y0=Math.floor(dy),fx=dx-x0,fy=dy-y0;
    let aa=0,bb=0,ab=0,ta=0,tb=0,tab=0;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=(y-y0)*w+x-x0;
      const a=q[y*w+x],b=x-x0<1||x-x0>=w||y-y0<1||y-y0>=h?0:
        (1-fy)*((1-fx)*ref[i]+fx*ref[i-1])+fy*((1-fx)*ref[i-w]+fx*ref[i-w-1]);
      aa+=a*a;bb+=b*b;ab+=a*b;
      // 全体に加えて、六英雄杯の末尾、距離や技の色、ノーブルの種別など
      // 同じシリーズの中で異なる文字の領域を個別に比較する。
      const area=category==="noble"?x>=34&&x<52&&y>2&&y<14:
        category==="aptDist"?x>=12&&x<22:
        category==="skill"?(x>=6&&x<15)||(x>=43&&x<51):
        category==="road"?x>=9&&x<26:x>=44&&x<54;
      if(area){ta+=a*a;tb+=b*b;tab+=a*b;}
    }
    return {score:ab/Math.sqrt(aa*bb||1),focus:tab/Math.sqrt(ta*tb||1)};
  }
  function rank(data,width,card,pool){
    if(!samples){
      samples=new Map();
      for(const [name,src] of Object.entries(TITLE_FEATURES)){
        const v=decode(src);
        samples.set(name,[v,blur(v,.046),blur(v,.14)]);
      }
    }
    const size=card.x1-card.x0;
    if(size<70)return [];
    const level=size>=210?0:size>=132?1:2;
    const q=read(data,width,card);
    const results=[];
    for(const entry of pool){
      const refs=samples.get(entry.name);
      if(!refs)continue;
      const result=compare(q,refs[level],entry.cat);
      if(!result)continue;
      const cup=entry.name.startsWith("六英雄杯・");
      const split=cup||["skill","aptDist","road","noble"].includes(entry.cat);
      const confidence=split ? .55*result.score+.45*result.focus : result.score;
      results.push({entry,confidence,cup,...result});
    }
    return results.sort((a,b)=>b.confidence-a.confidence);
  }
  function lookup(data,width,card,pool){
    if(typeof TITLE_FEATURES==="undefined"||card.catKey==="unknown")return null;
    const [best,next]=rank(data,width,card,pool);
    if(!best)return null;
    const {entry,confidence,score,focus,cup}=best;
    const gap=confidence-(next?.confidence||0);
    // 漢字2文字のモン類は余白と画数が似やすく、見本が1種類だけだと
    // 次点との得点差も使えない。ほぼ同じ字形のときだけ採用する。
    if(entry.cat==="monrui"&&score<.982)return null;
    // 最後の漢字や技の色が別でも全文では高い相関が出る。
    // 十分な差がない場合は通常のOCRに任せる。
    if(cup){
      if(focus<.959||gap<.01||score<.935)return null;
      // 「煌」「琥」は字の左側が似ている。十分な解像度があるときは
      // 共通の「六英雄杯」によって縮まる全体の差に加え、末尾だけの差も使う。
      const clearSuffix=card.x1-card.x0>=180&&score>.98&&gap>.018&&focus-(next?.focus||0)>.03;
      return {entry,certain:score>.976&&focus>.98&&(gap>.026||clearSuffix)};
    }
    if(entry.cat==="noble"){
      if(confidence<.915||focus<.93||gap<.021)return null;
      return {entry,certain:score>.98&&focus>.986&&gap>.045};
    }
    if(entry.cat==="skill"||entry.cat==="aptDist"){
      if(gap<.008||confidence<.95||focus<.94)return null;
      return {entry,certain:(score>.989&&focus>.986&&gap>.02)||(score>.997&&focus>.997&&gap>.014)};
    }
    if(entry.cat==="faction"||entry.cat==="solomon"){
      if(score<.977)return null;
      return {entry,certain:false};
    }
    if(entry.cat==="road"||entry.cat==="aptTerrain"){
      if(gap<.02||confidence<.938)return null;
      return {entry,certain:score>.987&&gap>.04};
    }
    if(gap<.048||score<.914)return null;
    return {entry,certain:score>.965&&gap>.08};
  }
  // 登録されていない秘伝でも、スクロール前後で同じ文字列か比較できる。
  function sameText(a,b){
    return (compare(a,b)?.score||0)>=.88;
  }
  return {lookup,read,sameText};
})();
