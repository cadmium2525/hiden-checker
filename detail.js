"use strict";
// モンスター詳細では、名前と立ち絵だけが固定。伝授タブの中だけスクロールする。
// 位置は画面幅を基準とし、上下の余白や画面の縦横比には依存しない。
const Detail=(()=>{
  function stripe(px,y,l,r,match){
    const w=px.width,d=px.data,step=Math.max(1,Math.floor(w/400));
    let hits=0;
    for(let x=Math.round(l*w);x<r*w;x+=step){
      const i=(y*w+x)*4;
      if(match(d[i],d[i+1],d[i+2]))hits++;
    }
    return hits*step/((r-l)*w);
  }
  function plate(px){
    const w=px.width;
    const brown=(r,g,b)=>r>42&&r<140&&g>20&&g<97&&r-g>16&&g-b>16&&b<50;
    const orange=(r,g,b)=>r>193&&r-g>26&&g>82&&g-b>42&&b<113;
    let start=-1;
    for(let y=0;y<=px.height;y++){
      const coverage=y<px.height?stripe(px,y,.013,.343,brown):0;
      // 名前の白文字で、圧縮後に茶色の帯が途中で分断されることがある。
      // 上下の縁は従来の条件で検出し、文字が重なる内側だけ余裕を持たせる。
      const inside=start>=0&&y-start>w*.008&&y-start<w*.044;
      if(coverage>(inside ? .23 : .55)){
        if(start<0)start=y;
        continue;
      }
      if(start<0)continue;
      const y0=start;
      start=-1;
      if(y-y0<.038*w||y-y0>.077*w)continue;
      // 画面左の名前欄と、その下のオレンジの「伝授」タブの両方が必要。
      let first=-1,last=-1,n=0;
      for(let j=y+Math.round(.4*w);j<Math.min(px.height,y+w*.608);j++){
        if(stripe(px,j,.535,.708,orange)>.43){
          if(first<0)first=j;
          last=j;n++;
        }
      }
      if(n<w*.016||last-first>w*.085)continue;
      const top=Math.round((first+last)*.5+.046*w);
      return {y0,y1:y,top};
    }
    return null;
  }
  function viewportBottom(px,top){
    const w=px.width;
    // スクロールバーの濃いレールと明るいつまみ。末尾が星の途中になる場合もある。
    const rail=(r,g,b)=>(r<182&&g<174&&b<146)||(r>196&&g>162&&r-b>46&&b<195);
    let end=top,lines=0;
    for(let y=top;y<px.height;y++){
      if(stripe(px,y,.958,.974,rail)>.26){end=y+1;lines++;}
      if(y-end>.026*w)break;
    }
    return lines>w*.23 ? end : Math.min(px.height,top+Math.round(.78*w));
  }
  function statusTop(px,top,end){
    // 上に残ったロードやノーブルを親と誤認しないよう先頭行の配色で確認。
    const blue=(r,g,b)=>b>169&&b-r>22&&b-g>3&&g>110;
    const green=(r,g,b)=>g>149&&g-r>15&&g-b>16;
    const red=(r,g,b)=>r>181&&r-g>27&&r-b>25&&Math.abs(g-b)<52;
    const w=px.width;
    for(let y=top;y<end-w*.072;y++){
      if(stripe(px,y,.067,.312,blue)<.32)continue;
      const t=y+Math.round(.031*w);
      if(stripe(px,t,.355,.607,green)>.35||stripe(px,t,.65,.892,red)>.4)return y;
    }
    return -1;
  }
  // 名前帯が上に隠れ、次の個体も写らないときだけスクロール位置で補う。
  // 上端に濃いレールが続くなら、固定表示された親の名前を付けない。
  function scrolledRole(px,top,end){
    const w=px.width,dark=(r,g,b)=>r<170&&g<160&&b<140;
    let before=0,after=0;
    for(let j=Math.round(w*.012);j<w*.08;j++){
      if(stripe(px,top+j,.958,.974,dark)>.28)before++;
      if(stripe(px,end-j,.958,.974,dark)>.28)after++;
    }
    return before<w*.045?0:after<w*.018?2:1;
  }
  function nameBand(px,bar,parent){
    const w=px.width,x0=Math.round(w*(parent ? .055 : .219));
    const max=Math.round(w*(parent ? .345 : .87));
    let right=x0;
    for(let y=bar.y0+1;y<bar.y1-1;y++){
      for(let x=x0;x<max;x++){
        if(px.data[(y*w+x)*4+1]>177)right=Math.max(right,x);
      }
    }
    return {x0,x1:Math.min(max,Math.max(x0+Math.round(.126*w),right+Math.round(w*.022))),
      y0:bar.y0,y1:bar.y1};
  }
  function number(px,bar){
    // 「1体目」「2体目」の数字だけを見る。モンスター名には含めない。
    const w=px.width,h=bar.y1-bar.y0;
    const x0=Math.round(.128*w),x1=Math.round(.153*w);
    const profile=[];
    for(let y=bar.y0+Math.round(h*.15);y<bar.y1-h*.12;y++){
      const xs=[];
      for(let x=x0;x<x1;x++)if(px.data[(y*w+x)*4+1]>159)xs.push(x);
      if(xs.length)profile.push((xs[xs.length-1]+xs[0])*.5);
    }
    if(profile.length<.28*h)return null;
    // 中央の縦線は「1」ならほぼ垂直、「2」なら左下に伸びる。
    const center=(lo,hi)=>{
      const part=profile.slice(Math.floor(profile.length*lo),Math.ceil(profile.length*hi));
      return part.reduce((a,b)=>a+b,0)/part.length;
    };
    return center(.27,.46)-center(.64,.81)>h*.061 ? 2 : 1;
  }
  function readRows(px,start,end,cols,helpers){
    const {width:cw,pitch,left}=cols, cards=[];
    let clipped=false;
    for(let row=0;row<24;row++){
      const guess=start+row*cw*.436;
      if(guess>=end)break;
      const edge=helpers.rowTop(px,left,guess+cw*.004,cw,.028*cw);
      const y0=Math.round(edge>=0&&Math.abs(edge-guess)<cw*.018?edge:guess);
      const idealEnd=Math.round(y0+cw*.407);
      if(end-y0<cw*.292){
        if(edge>=0&&edge<end)clipped=true;
        break;
      }
      let count=0;
      for(let col=0;col<3;col++){
        const x0=Math.round(left+col*pitch),x1=Math.round(left+col*pitch+cw);
        const visible=helpers.rowTop(px,x0,y0+.012*cw,cw,.025*cw);
        const title=helpers.hasTitle(px,x0,y0,cw);
        if(visible<0&&!title)continue;
        const card={x0,x1,y0,y1:idealEnd,row,col};
        card.stars=detectStars(px.data,px.width,end,card);
        card.y1=Math.min(end,idealEnd);
        const colored=card.stars.some(s=>s==="yellow"||s==="pink");
        card.catKey=classifyCard(px.data,px.width,card);
        if(!colored&&((!title&&card.catKey!=="noble")||visible<0||idealEnd<=end))continue;
        card.starCut=idealEnd>end+cw*.011;
        if(card.starCut)clipped=true;
        cards.push(card);
        count++;
      }
      if(count<3)break;
      if(idealEnd+cw*.085>end)clipped=true;
    }
    return {cards,clipped};
  }
  function portrait(px,fixed=plate(px)){
    if(!fixed)return null;
    const round=f=>Math.round(f*px.width);
    return {x0:round(.016),x1:round(.405),y0:fixed.y1+round(.008),y1:fixed.y1+round(.396)};
  }
  function find(px,bands,helpers){
    const fixed=plate(px);
    if(!fixed)return null;
    const w=px.width,round=f=>Math.round(f*w);
    const end=viewportBottom(px,fixed.top);
    const bars=bands.filter(b=>b.y0>=fixed.top-.01*w&&b.y1<end&&b.y1-b.y0<w*.059);
    const start=statusTop(px,fixed.top,bars[0]?.y0??end);
    const sections=[];
    const parentBar=nameBand(px,fixed,true);
    const photo=portrait(px,fixed);
    function take(bar,top,bottom,role){
      const parent=role===0;
      // タブ内は3体とも同じ幅のグリッド。一覧画面よりも横幅・行間が大きい。
      const measured=helpers.getColumns(px,top-round(.024));
      const reliable=measured&&Math.abs(measured.left/w-.05)<.011&&Math.abs(measured.pitch/w-.29)<.005;
      const pitch=reliable?measured.pitch:.29*w;
      const left=reliable?measured.left:round(.05);
      const width=pitch/1.043;
      const {cards,clipped}=readRows(px,top,bottom,{left,width,pitch},helpers);
      if(!cards.length)return;
      const name=parent?parentBar:bar?nameBand(px,bar,false):null;
      const face=parent?photo:!bar?null:{x0:round(.041),x1:round(.116),y0:Math.max(fixed.top,bar.y0-round(.025)),
        y1:Math.min(end,bar.y0+round(.05))};
      const heading=!name?null:{x0:parent?round(.007):round(.036),x1:name.x1,
        y0:parent?fixed.y0:face.y0,y1:parent?fixed.y1:Math.min(top,bar.y1+round(.017))};
      const bounds={x0:round(.033),x1:round(.929),
        y0:parent||!heading?Math.max(fixed.top,cards[0].y0-round(.012)):heading.y0,
        y1:Math.min(bottom,cards[cards.length-1].y1+round(.006))};
      // 直後に次の名前帯が見えるなら、3列埋まっていてもこれが最終行。
      const cut=clipped&&(bottom===end||cards.some(c=>c.starCut));
      sections.push({detail:true,role,cards,clipped:cut,heading,face,bar:name,bounds,indented:!parent,
        owner:parentBar,partialName:!parent&&(!bar||bar.y1-bar.y0<round(.036)),position:cards[0].y0/w});
    }
    // 「2体目」直前のステータス行は、画面外に名前がある「1体目」のもの。
    // 固定の名前と立ち絵は親の秘伝にだけ使う。
    const first=bars.length>1?1:bars.length?number(px,bars[0]):null;
    if(start>=0){
      const role=first!=null?first-1:scrolledRole(px,fixed.top,end);
      take(null,start,bars[0]?.y0??end,role);
    }
    bars.forEach((bar,i)=>{
      const role=i?i+1:first;
      take(bar,bar.y1+round(.024),bars[i+1]?.y0??end,role);
    });
    return sections;
  }
  return {find,portrait};
})();
