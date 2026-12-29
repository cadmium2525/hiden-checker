"use strict";
// 小さい文字や区別しにくい同名大会の末尾を、端末の日本語フォントで補助判定。
// フォントデータや画像を取得・送信せず、辞書内の近い候補だけを比較する。
const CardShapes=(()=>{
  const samples=new Map();
  const cols=48,rows=9;
  function normalize(mask,w,h,top=0,bottom=h) {
    let x0=w,y0=h,x1=0,y1=0;
    for(let y=top;y<bottom;y++)for(let x=0;x<w;x++){
      if(mask[y*w+x]<.38)continue;
      x0=Math.min(x0,x);x1=Math.max(x1,x+1);
      y0=Math.min(y0,y);y1=Math.max(y1,y+1);
    }
    if(y1-y0<4||x1-x0<5)return null;
    const v=new Float32Array(cols*rows);
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
      let sum=0;
      for(let k=0;k<4;k++)for(let l=0;l<4;l++){
        const x=x0+Math.floor((x1-x0)*(i+(k+.5)/4)/cols);
        const y=y0+Math.floor((y1-y0)*(j+(l+.5)/4)/rows);
        sum+=mask[y*w+x];
      }
      v[j*cols+i]=sum/16;
    }
    return {v,width:x1-x0,height:y1-y0};
  }
  function template(text){
    if(samples.has(text))return samples.get(text);
    const cv=document.createElement("canvas");
    cv.width=text.length*32+10;cv.height=48;
    const ctx=cv.getContext("2d");
    ctx.font='900 32px "Hiragino Sans","Noto Sans CJK JP","Yu Gothic",sans-serif';
    ctx.textBaseline="middle";ctx.fillText(text,5,24);
    const data=ctx.getImageData(0,0,cv.width,cv.height).data;
    const mask=new Float32Array(cv.width*cv.height);
    for(let i=0;i<mask.length;i++)mask[i]=data[i*4+3]/255;
    const result=normalize(mask,cv.width,cv.height);
    samples.set(text,result);
    return result;
  }
  function lines(data,w,card){
    const cw=card.x1-card.x0;
    // ノーブルは水色の上に白抜き。青の成分が強い下地では、赤成分に
    // 着目すると、縮小で灰色になった細い部分も文字として取り出せる。
    if(card.catKey==="noble"){
      const sw=Math.round(cw*.70),sh=Math.round(cw*.166);
      const sx=card.x0+Math.round(cw*.15),sy=card.y0+Math.round(cw*.104);
      const mask=new Float32Array(sw*sh);
      for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){
        const p=((sy+y)*w+sx+x)*4;
        if((x<sw*.18&&y<sh*.19)||data[p+1]<135||data[p+2]<130)continue;
        mask[y*sw+x]=Math.min(1,Math.max(0,(data[p]-155)/45));
      }
      const line=normalize(mask,sw,sh);
      return line?[line]:[];
    }
    const pad=Math.round(cw*.07), sw=cw-2*pad,sh=Math.round(cw*.225);
    const start=card.y0+Math.round(cw*.076);
    const mask=new Float32Array(sw*sh);
    const counts=new Float32Array(sh);
    for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){
      const p=((start+y)*w+card.x0+pad+x)*4;
      const r=data[p],g=data[p+1],b=data[p+2];
      // 隅のカテゴリ札を除き、秘伝名の濃茶色だけを残す。
      if(r-b<15||g>135||r>172||r-g<5||b>128)continue;
      if(y<sh*.22&&x<sw*.18)continue;
      const v=Math.min(1,(135-g)/84);
      mask[y*sw+x]=v;counts[y]+=v;
    }
    const all=normalize(mask,sw,sh);
    if(!all)return [];
    if(all.height<cw*.129)return [all];
    let cut=Math.round(sh/2);
    for(let y=Math.floor(sh*.41);y<sh*.60;y++)if(counts[y]<counts[cut])cut=y;
    const pair=[normalize(mask,sw,sh,0,cut),normalize(mask,sw,sh,cut,sh)];
    return pair.every(Boolean)?pair:[all];
  }
  function units(text){
    let sum=0;
    for(const c of text)sum+=/[a-z0-9A-Z-]/.test(c) ? .57 : 1;
    return sum;
  }
  function distance(line,text,cw){
    const widthDiff=Math.abs(line.width/(cw*.094)-units(text));
    if(widthDiff>1.35)return 1;
    const ref=template(text);
    if(!ref)return 1;
    let diff=0,total=0;
    for(let i=0;i<ref.v.length;i++){
      diff+=Math.abs(line.v[i]-ref.v[i]);
      total+=line.v[i]+ref.v[i];
    }
    return diff/Math.max(total,1)+.08*widthDiff;
  }
  function compare(data,w,card,pool){
    const parts=lines(data,w,card);
    const cw=card.x1-card.x0;
    if(!parts.length)return [];
    const ranked=[];
    for(const entry of pool){
      const name=entry.name;
      let d=1;
      if(parts.length===1)d=distance(parts[0],name,cw);
      else{
        for(let k=1;k<name.length;k++){
          const a=distance(parts[0],name.slice(0,k),cw);
          if(a>=.65)continue;
          const b=distance(parts[1],name.slice(k),cw);
          d=Math.min(d,(a+b)/2);
        }
      }
      if(d<.65)ranked.push({name,d});
    }
    return ranked.sort((a,b)=>a.d-b.d);
  }
  return {compare};
})();
