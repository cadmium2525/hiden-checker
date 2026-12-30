// Synthetic input for browser tests. No screenshots or account data are stored.
// Coordinates are in a 591 x 1280 viewport, before scaling and scrolling.
function testShot({scroll=0,scale=1,quality=.86,items, end=1039,trim=0, long=false,blank=false,detail=false,
                   powers=[],digitOffsets=[],faces=[0,1,2],names=["リオ","カイ","レオン"]}={}) {
  const palettes={
    status:["#6898c8","#c3deff","ステータス"],apt:["#75af39","#c8f7a6","適性"],
    skill:["#ca505c","#ffcbca","技"],white:["#969694","#f5f5f5","大会"],
    noramon:["#e9b841","#ffefc3","ノラモン"],boss:["#e48110","#ffd03b","ボスモン"],
    faction:["#04a953","#a1fbd3","陣営"],solomon:["#ff7550","#ffc28d","ソロモン"],
    monrui:["#ad51e6","#eacbff","モン類"],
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
      text(l,x+w/2,yy,color,detail?15.3:13.3,"center",kind==="noble"?"#0455ab":"#fff");
    });
    for(let k=0;k<3;k++) {
      const code=typeof value==="number"?(k<value?"y":"g"):value[k];
      star(x+w*.5+(k-1)*w*.125,y+w*.35,({y:"#ffc600",g:"#cbcbcb",p:"#f45d91"})[code]);
    }
  }
  function icon(cx,cy,r,id){
    // Distinct synthetic portraits, with a common border and small rank badge.
    ctx.save();ctx.translate(cx,cy);ctx.scale(r/22,r/22);
    ctx.beginPath();ctx.arc(0,0,22,0,Math.PI*2);ctx.clip();
    rect(-22,-22,44,44,["#262c46","#ff9c21","#da346f","#56a6ad"][id]);
    rect(-15,-14,30,35,["#4a426c","#9e2f02","#312767","#183f65"][id],13);
    rect(-10,-7,20,21,"#ffdab3",9);
    rect(-7,-3,4,5,"#2b1730");rect(3,-3,4,5,"#2b1730");
    rect(-16,-17,15+id*4,13,["#111022","#fcc335","#551368","#1495a5"][id],4);
    ctx.restore();
  }
  // Independent vector digits, including both sizes of the numeric label.
  function power(value,x,y,small=false){
    if(value==null)return;
    const glyphs=[
      "M3 7.5 Q3 1.4 7.5 1.4 Q12 1.4 12 7.5 Q12 13.6 7.5 13.6 Q3 13.6 3 7.5",
      "M4 2H8V15",
      "M3 5 C3 0 12 0 12 4.6 C12 8.5 3 7.5 3 13.3 H13.4",
      "M3 4.8 Q3 1.4 7.5 1.4 Q12 1.4 12 4.4 Q12 7.3 8 7.3 H6 M8 7.3 Q12.2 7.3 12.2 10.4 Q12.2 13.6 7.5 13.6 Q3 13.6 3 10",
      "M14 10.8H2.7L10 1.5H10.6V15",
      "M13 1.8H4L3.5 7 Q12.2 5 12.2 10 Q12.2 13.6 7.5 13.6 Q3 13.6 3 10",
      "M11.6 4 Q11 1.4 7.5 1.4 Q3 1.4 3 7.5 Q3 13.6 7.5 13.6 Q12 13.6 12 10 Q12 6 7.3 6 Q4 6 3 8",
      "M1.7 1.9H12.4V2.4L5.8 14.9",
      "M7.5 7.2 Q3 7 3 4.2 Q3 1.4 7.5 1.4 Q12 1.4 12 4.2 Q12 7.2 7.5 7.2 Q3 7.2 3 10.4 Q3 13.6 7.5 13.6 Q12 13.6 12 10.4 Q12 7.2 7.5 7.2",
      "M3.4 11 Q4 13.6 7.5 13.6 Q12 13.6 12 7.5 Q12 1.4 7.5 1.4 Q3 1.4 3 5 Q3 9 7.7 9 Q11 9 12 7"
    ];
    const text=String(value),comma=!small&&text.length>3,step=small?5.5:15.15;
    ctx.save();ctx.translate(x,y);
    ctx.scale(step/15,step/15);
    ctx.translate(-7.5*text.length-(comma?2.7:0),-7.5);
    ctx.strokeStyle="white";ctx.lineWidth=3.1;ctx.lineJoin="round";
    for(let j=0;j<text.length;j++){
      if(comma&&j===text.length-3){
        ctx.stroke(new Path2D("M3 11L2.6 16"));ctx.translate(5.4,0);
      }
      // Simulate rasterization rounding for one digit without moving the rest of the label.
      const offset=small?0:digitOffsets[j]||0;
      ctx.translate(offset,0);
      ctx.stroke(new Path2D(glyphs[text[j]]));ctx.translate(15-offset,0);
    }
    ctx.restore();
  }
  if(detail){
    const data=[
      [["status","かしこさ",2],["apt","中距離適性",3],["skill","近距離技（赤）",3],
       ["white","グレイテスト4",2],["white","ワールド\nモンスターズ杯",1],["white","ウィナーズ杯",1],
       ["white","四大大会\n完全制覇",2],["white","モンスター\nダービー",3],["noramon","フェニックス",1],
       ["white","育成論",2],["noble","高貴なる幻霊","ppy"]],
      [["status","丈夫さ",2],["apt","森林適性",3],["skill","遠距離技（青）",1],
       ["faction","それぞれの育成論\n友人",2],["white","グレイテスト4",1],["white","ワールド\nモンスターズ杯",1],
       ["white","ウィナーズ杯",2],["white","M-1グランプリ",1],["white","モンスター\nダービー",3],
       ["road","紅華の先導者","pyy"],["noble","高貴なる獣族",1]],
      [["status","ライフ",2],["apt","遠距離適性",2],["skill","遠距離技（緑）",2],
       ["white","ワールド\nモンスターズ杯",1],["white","ウィナーズ杯",3],["white","M-1グランプリ",1],
       ["white","四大大会\n完全制覇",2],["white","桔梗賞\n制覇",1],["white","六英雄杯・紅",1],
       ["boss","ムー",2],["white","育成論",2],["solomon","ソロモンの鍵\n（卯月）",1],
       ["road","紅華の先導者","ppy"],["noble","高貴なる獣族","pyy"]]
    ];
    rect(0,0,591,1280,"#261c15");rect(4,153,583,992,"#fffadd",22);
    rect(4,153,583,50,"#6b5a41",15);text("モンスター詳細",296,177,"white",21);
    rect(4,203,583,320,"#94c29a");
    rect(4,222,237,35,"#583608",8);rect(10,229,21,21,"#363647",11);
    text(names[0],36,238,"#fff",18,"left");rect(210,225,29,29,"#539431",14);
    rect(254,220,236,33,"#e92018");rect(249,268,330,240,"#fff4d1",13);
    icon(124,376,115,faces[0]);rect(20,466,180,43,"#161833",12);
    power(powers[0],140,496);
    for(let k=0;k<4;k++)rect(23+k*141,535,122,39,k===2?"#ff9f18":"#f7d693",9);
    text("伝授",367,554,"#fff",20,"center","#88441a");
    rect(567,582,8,459,"#746953",4);
    rect(567,582+scroll*.43,8,196,"#feebae",4);
    ctx.save();ctx.beginPath();ctx.rect(15,582,545,460);ctx.clip();
    text("秘伝",278,593-scroll,"#553311",16);text("伝授元秘伝",278,917-scroll,"#553311",17);
    const roster=data.map((cards,i)=>({name:names[i],cards,face:faces[i]}));
    (items?items(roster):roster).forEach(({name,cards,face},i)=>{
      const y=[576,944,1275][i]-scroll;
      if(i){
        rect(47,y,496,25,"#563010",12);icon(46,y+7,22,face);
        rect(24,y+26,42,9,"#222222",4);text("MF",61,y-9,"#fff",10,"center","#881466");
        power(powers[i],45,y+30,true);
        text(String(i),78,y+12,"#fff",16,"left");text("体目",92,y+12,"#fff",16,"left");
        text(name,135,y+12,"#fff",16,"left");
      }
      cards.forEach((c,k)=>card(30+k%3*171.5,y+40+Math.floor(k/3)*71.75,164.5,c));
    });
    ctx.restore();
    rect(214,1060,164,64,"#f1cf79",10);text("とじる",296,1090,"#492f11",21);
    return cv.toDataURL(quality===1?"image/png":"image/jpeg",quality);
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
