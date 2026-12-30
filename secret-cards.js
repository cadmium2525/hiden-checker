"use strict";

// 画面と保存用PNGで、配色、改行位置、星の並びをそろえる。
const SecretCards=(()=>{
  // ジャンル名、枠・見出し、両端、中央。順番はゲームの秘伝一覧に合わせる。
  const colors={
    status:["ステータス","#2261a4","#8bc4ff","#edf7ff"],
    aptDist:["距離適性","#387525","#9de374","#f4ffe4"],
    aptTerrain:["地形適性","#387525","#9de374","#f4ffe4"],
    skill:["技","#ae3249","#ff9aab","#fff1ee"],
    scenario:["シナリオ","#166565","#8adacf","#fafffa"],
    faction:["陣営","#087859","#52efb3","#ecfff5"],
    tournament:["大会","#565866","#bdc1cc","#fdfdfb"],
    noramon:["ノラモン","#965609","#ffcd55","#fff9d7"],
    boss:["ボスモン","#9a3507","#ff8c2d","#fff2a7"],
    monrui:["モン類","#7935a7","#cc88ff","#f9edff"],
    ex:["EXトレ","#4e6070","#afbdca","#f8fcff"],
    solomon:["ソロモン","#ab4729","#ffad7a","#fff2e6"],
    noble:["ノーブル","#03549c","#17a8fb","#9cf5ff"],
    road:["ロード","#94131e","#e62933","#ffb585"],
    other:["その他","#73553f","#dfc5a5","#fff9ed"]
  };
  const order=Object.keys(colors);
  function sorted(list){
    // 採点と履歴の入力順には触れない。
    return list.slice().sort((a,b)=>order.indexOf(a.cat)-order.indexOf(b.cat));
  }
  function special(cat){return cat==="noble"||cat==="road";}
  function starText(s){
    return special(s.cat)?`☆${secretStrength(s)}（黄${s.yellow}・ピンク${s.pink}）`:"★"+s.star;
  }
  const font=size=>`900 ${size}px "Hiragino Kaku Gothic ProN","Noto Sans CJK JP","Yu Gothic",sans-serif`;
  // 接頭辞、括弧の前などで分け、2行目が記号や小書き仮名から始まらないようにする。
  function lines(ctx,text){
    if(ctx.measureText(text).width<=167)return [text];
    const chars=Array.from(text);
    if(chars.length>20)return [chars.slice(0,10).join(""),chars.slice(10,19).join("")+"…"];
    let min=Infinity,best=[text];
    for(let j=1;j<chars.length;j++){
      const a=chars.slice(0,j).join(""),b=chars.slice(j).join("");
      const w=Math.max(ctx.measureText(a).width,ctx.measureText(b).width);
      const bad=/^[）・、。ーァィゥェォッャュョ]/.test(b)||/（$/.test(a);
      const boundary=/^(完全制覇|制覇|ダービー|モンスターズ杯|チャンピオンズ|（)/.test(b)||a.endsWith("・");
      if(a.endsWith("・")&&a.length<=9)return [a,b];
      const cost=w+(bad?100:0)-(boundary?52:0);
      if(cost<min){min=cost;best=[a,b];}
    }
    return best;
  }
  function star(ctx,x,y,kind){
    const [edge,light,base]={
      pink:["#9e205d","#ffb0db","#f13380"],
      yellow:["#ac6702","#fff583","#ffba00"],
      empty:["#787a84","#f7f8fb","#bcbfc8"]
    }[kind];
    const g=ctx.createLinearGradient(x,y-11,x,y+9);
    g.addColorStop(0,light);g.addColorStop(.78,base);
    ctx.beginPath();
    for(let j=0;j<10;j++){
      const t=Math.PI*(j/5-.5),r=j%2?6.4:13;
      ctx.lineTo(x+Math.cos(t)*r,y+Math.sin(t)*r);
    }
    ctx.closePath();ctx.fillStyle=g;ctx.fill();
    ctx.strokeStyle=edge;ctx.lineWidth=1.65;ctx.stroke();
  }
  const W=180,H=110;
  function rect(ctx,x,y,w,h,r){
    ctx.beginPath();
    if(ctx.roundRect)ctx.roundRect(x,y,w,h,r);
    else ctx.rect(x,y,w,h);
  }
  function paint(ctx,s,x,y,width,points=""){
    const [type,edge,side,middle]=colors[s.cat]||colors.other;
    const dual=special(s.cat);
    ctx.save();
    ctx.translate(x,y);ctx.scale(width/W,width/W);
    ctx.lineJoin="round";
    const g=ctx.createLinearGradient(0,0,W,0);
    [[0,side],[.27,middle],[.73,middle],[1,side]].forEach(([p,c])=>g.addColorStop(p,c));
    rect(ctx,1,2,W-2,H-11,10);
    ctx.fillStyle=g;ctx.fill();ctx.lineWidth=2;ctx.strokeStyle=edge;ctx.stroke();
    ctx.save();ctx.clip();
    for(let p=0;p<=W;p+=13){
      for(const k of [4,97]){
        ctx.beginPath();
        ctx.moveTo(p-6,k);ctx.lineTo(p,k-6);ctx.lineTo(p+6,k);ctx.lineTo(p,k+6);
        ctx.fillStyle=k===4?"#ffffff8f":"#46200826";ctx.fill();
      }
    }
    if(dual||s.cat==="boss"){
      ctx.fillStyle="#ffffff52";
      for(let j=0;j<3;j++){
        const a=136+j*14;
        ctx.beginPath();ctx.moveTo(a,100);ctx.lineTo(a+40,15);ctx.lineTo(a+14,100);ctx.fill();
      }
    }
    ctx.textBaseline="middle";ctx.font=font(16);
    const tag=ctx.measureText(type).width+19;
    ctx.fillStyle=edge;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(tag+6,0);ctx.lineTo(tag-3,24);
    ctx.lineTo(0,24);ctx.fill();ctx.fillStyle="#fff";ctx.textAlign="left";
    ctx.fillText(type,7,12);
    ctx.textAlign="right";ctx.font=font(16);
    const mark=points||(dual?"☆"+secretStrength(s):"");
    if(mark){
      ctx.lineWidth=4;ctx.strokeStyle="#ffffffcc";ctx.strokeText(mark,W-6,14,W-tag-12);
      ctx.fillStyle=edge;ctx.fillText(mark,W-6,14,W-tag-12);
    }
    ctx.textAlign="center";ctx.font=font(22);
    const rows=lines(ctx,s.name);
    if(rows.length===2)ctx.font=font(20);
    rows.forEach((line,j)=>{
      const base=54+(j-(rows.length-1)/2)*22;
      ctx.lineWidth=4;ctx.strokeStyle=dual?edge:"#fffffff0";
      ctx.strokeText(line,90,base,167);
      ctx.fillStyle=dual?"#fff":"#412918";
      ctx.fillText(line,90,base,167);
    });
    ctx.restore();
    const pink=dual?s.pink:0,yellow=dual?s.yellow:s.star;
    if(pink+yellow<=3){
      for(let k=0;k<3;k++)star(ctx,90+28*(k-1),94,k<pink?"pink":k<pink+yellow?"yellow":"empty");
    }else{
      // 手動調整や過去の履歴で3枠を超える組み合わせも内訳を失わない。
      star(ctx,47,94,"pink");star(ctx,101,94,"yellow");
      ctx.font=font(18);ctx.textAlign="left";ctx.fillStyle="#412918";
      ctx.fillText("×"+pink,61,93);ctx.fillText("×"+yellow,115,93);
    }
    ctx.restore();
  }
  // 連続入力で変更のないカードのビットマップを作り直さない。
  function collect(root){
    return new Map([...root.querySelectorAll("[data-card]")].map(el=>[el.dataset.card,el]));
  }
  function render(root,i,previous){
    const secrets=new Map(slots[i].secrets.map(s=>[s.id,s]));
    for(const button of root.querySelectorAll("[data-card]")){
      const cv=button.querySelector("canvas");
      const old=previous.get(button.dataset.card);
      if(old?.title===button.title){
        cv.replaceWith(old.querySelector("canvas"));
        continue;
      }
      cv.width=W*2;cv.height=H*2;
      paint(cv.getContext("2d"),secrets.get(+button.dataset.card),0,0,cv.width);
    }
  }
  function layout(colWidth,count){
    const pad=colWidth>600?32:17,gap=colWidth>600?14:7;
    const w=(colWidth-4*pad-2*gap)/3;
    const pitch=w*H/W+gap;
    return {pad,gap,w,pitch,height:96+Math.ceil(count/3)*pitch+pad};
  }
  function exportBook(ctx,i,score,x,y,colWidth){
    const list=sorted(slots[i].secrets);
    const {pad,gap,w,pitch,height}=layout(colWidth,list.length);
    ctx.save();
    rect(ctx,x+pad,y+2,colWidth-2*pad,height-pad-2,18);
    ctx.fillStyle="#fff9df";ctx.fill();
    ctx.strokeStyle="#8f6336";ctx.lineWidth=3;ctx.stroke();
    rect(ctx,x+pad+9,y+13,colWidth-2*pad-18,54,15);
    ctx.fillStyle="#583417";ctx.fill();
    ctx.textBaseline="middle";ctx.textAlign="left";ctx.fillStyle="white";
    ctx.font=font(colWidth>600?30:23);
    ctx.fillText(slotDisplayName(i),x+pad+24,y+39,colWidth-pad*2-164);
    ctx.textAlign="right";ctx.fillStyle="#ffdc80";
    ctx.fillText("秘伝 "+list.length+"個",x+colWidth-pad-22,y+39,132);
    list.forEach((s,j)=>{
      const points=score.detail[s.id]||0;
      paint(ctx,s,x+pad*2+(j%3)*(w+gap),y+80+Math.floor(j/3)*pitch,w,
        (points>0?"+":"")+fmtPts(points)+"点");
    });
    ctx.restore();
  }
  return {order,sorted,special,starText,collect,render,layout,exportBook};
})();
