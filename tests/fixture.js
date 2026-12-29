// Synthetic input for browser tests. No screenshots or account data are stored.
// Coordinates are in a 591 x 1280 viewport, before scaling and scrolling.
function testShot({scroll=0,scale=1,quality=.86,items, end=1039,trim=0, long=false,blank=false}={}) {
  const palettes={
    status:["#6898c8","#c3deff","ステータス"],apt:["#75af39","#c8f7a6","適性"],
    skill:["#ca505c","#ffcbca","技"],white:["#969694","#f5f5f5","大会"],
    noramon:["#e9b841","#ffefc3","ノラモン"],boss:["#e48110","#ffd03b","ボスモン"],
    road:["#b20c09","#f52324","ロード"],noble:["#1f7fe0","#88e3fa","ノーブル"]
  };
  const common=[
    ["status","ちから",2],["apt","火山適性",2],["skill","中距離技（赤）",1],
    ["white","六英雄杯・煌",2],["white","グレイテスト4",2],["noramon","スピナー",3],
    ["white","育成論",1],["road","晧白の先導者","ppy"]
  ];
  const upper=[
    ["status","ちから",2],["apt","砂漠適性",1],["skill","近距離技（白）",3],
    ["white","六英雄杯・煌",1],["white","ウィナーズ杯",1],["white","四大大会\n完全制覇",2],
    ["white","モンスター\nダービー",2],["noramon","ディノ",1],["noramon","マグマハート",1],
    ["white","育成論",2],["road","晧白の先導者","pyy"]
  ];
  const lower=[
    ["status","丈夫さ",2],["apt","零距離適性",2],["skill","遠距離技（青）",2],
    ["white","六英雄杯・煌",1],["white","グレイテスト4",2],["white","ワールド\nモンスターズ杯",1],
    ["white","四大大会\n完全制覇",2],["white","桔梗賞\n制覇",3],["white","モンスター\nダービー",1],
    ["noramon","ラブカ",3],["boss","ヒノトリ",1],["white","護り手",1],["noble","高貴なる獣族","pyy"]
  ];
  const examples=[
    {name:"あおぞら！！",color:"#cdd5ee",y:301,parent:true,cards:common},
    {name:"ドラゴン",color:"#43cbe2",y:557,cards:upper},
    {name:"ハヤテ",color:"#665545",y:875,cards:lower}
  ];
  const cv=document.createElement("canvas");
  cv.width=Math.round(591*scale);
  cv.height=Math.round(((long?1480:1280)-2*trim)*scale);
  const ctx=cv.getContext("2d");
  ctx.scale(scale,scale);
  ctx.translate(0,-trim);
  function rect(x,y,w,h,col,r=0){
    ctx.fillStyle=col;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();
  }
  function text(s,x,y,col,size,align="center",outline=null){
    ctx.font='900 '+size+'px "Noto Sans CJK JP", sans-serif';
    ctx.textAlign=align;ctx.textBaseline="middle";
    if(outline){ctx.lineWidth=2;ctx.strokeStyle=outline;ctx.strokeText(s,x,y);}
    ctx.fillStyle=col;ctx.fillText(s,x,y);
  }
  function star(x,y,col){
    ctx.beginPath();
    for(let a=0;a<10;a++){
      const r=a%2?4:8,phi=Math.PI*(a/5-.5);
      ctx.lineTo(x+Math.cos(phi)*r,y+Math.sin(phi)*r);
    }
    ctx.closePath();ctx.fillStyle=col;ctx.fill();
    ctx.strokeStyle="#76552480";ctx.lineWidth=1;ctx.stroke();
  }
  function card(x,y,w,info){
    const [kind,label,value]=info;
    const [dark,light,tag]=palettes[kind];
    const h=w*.37;
    rect(x,y,w,h,dark,4);
    const gradient=ctx.createLinearGradient(x,y,x+w,y);
    gradient.addColorStop(0,dark);gradient.addColorStop(.14,light);
    gradient.addColorStop(.8,light);gradient.addColorStop(1,dark);
    rect(x+1,y+1,w-2,h-2,gradient,3);
    for(let i=0;i<13;i++){
      text("◆",x+6+i*(w-12)/12,y+3,"#ffffff77",8);
      text("◆",x+6+i*(w-12)/12,y+h-3,"#77684740",8);
    }
    ctx.save();ctx.translate(x+2,y+11);ctx.rotate(-.2);
    text(tag,0,0,dark,12,"left","#fff");ctx.restore();
    const lines=label.split("\n");
    const color=kind==="noble"?"#fff":"#472c10";
    lines.forEach((l,j)=>{
      const yy=y+h*.49+(j-(lines.length-1)/2)*h*.26;
      text(l,x+w/2,yy,color,13.3,"center",kind==="noble"?"#0455ab":"#fff");
    });
    for(let k=0;k<3;k++) {
      const code=typeof value==="number"?(k<value?"y":"g"):value[k];
      star(x+w*.5+(k-1)*w*.125,y+w*.35,({y:"#ffc600",g:"#cbcbcb",p:"#f45d91"})[code]);
    }
  }
  function section(item){
    const {name,color,parent,cards,noBar}=item;
    const y=item.y-scroll;
    const left=parent?76:90,cw=parent?149:140;
    if(!noBar){
      const cx=parent?74:96,cy=y+(parent?8:12);
      rect(cx,y,540-cx,25,"#563010",12);
      if(!parent)text("伝授元",139,y-8,"#523011",14);
      rect(cx-(parent?30:21),cy-(parent?30:21),parent?60:42,parent?60:42,color,35);
      text("★",cx,cy,"#fff",30);
      text(name,parent?114:128,y+12,"#fff",16,"left");
    }
    cards.forEach((c,k)=>card(left+k%3*(cw+8.5),y+(parent?41:39)+Math.floor(k/3)*(parent?62:58.5),cw,c));
  }
  const stop=long?1230:end;
  rect(0,0,591,1600,"#32291d");
  rect(0,75,591,stop+99,"#6a9389");
  rect(4,153,583,stop-48,"#fdfadd",18);
  rect(4,153,583,50,"#6a5c45",12);
  text("秘伝一覧",295,178,"white",21);
  rect(564,230,8,stop-230,"#80765e",4);
  ctx.save();
  ctx.beginPath();ctx.rect(25,219,520,stop-219);ctx.clip();
  if(!blank){
    rect(48,300-scroll,2,580,"#59331a");
    (items?items(examples):examples).forEach(section);
  }
  ctx.restore();
  rect(214,stop+20,164,67,"#f1cf79",10);
  text("とじる",296,stop+50,"#492f11",21);
  return cv.toDataURL(quality===1?"image/png":"image/jpeg",quality);
}
