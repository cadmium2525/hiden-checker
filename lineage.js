"use strict";
// 「秘伝一覧」用。文字認識に入る前に名前帯と3列のグリッドを切り分ける。
// 座標はすべて画像内。カード幅を単位にして端末解像度・スクロール量の差を吸収する。
const Lineage = (() => {
  function brownBands({data,width:w,height:h}) {
    const bands=[];
    const step=Math.max(1,Math.floor(w/300));
    let start=-1;
    for(let y=0;y<=h;y++){
      let total=0;
      if(y<h)for(let x=0;x<w;x+=step){
        const p=(y*w+x)*4, r=data[p], g=data[p+1], b=data[p+2];
        if(r>43&&r<145&&g>17&&g<93&&b<73&&r-g>16&&g>b+6&&r-b>33)total++;
      }
      if(total*step>w*.46){
        if(start<0)start=y;
      }else if(start>=0){
        if(y-start>w*.022 && y-start<w*.082)bands.push({y0:start,y1:y});
        start=-1;
      }
    }
    return bands;
  }

  // 背景色を横断する列間の隙間から幅と間隔を実測。星が次の行に
  // つながった場合やノラモンの薄黄色が地と似ている場合にも対応する。
  function isPaper(px,x,y) {
    if(x<0||y<0||x>=px.width||y>=px.height)return true;
    const p=(y*px.width+x)*4,d=px.data;
    return d[p]>232&&d[p+1]>226&&d[p+2]>179&&d[p+2]<241&&
           d[p]-d[p+2]>13&&d[p]-d[p+2]<70&&d[p]-d[p+1]<19;
  }
  function getColumns(px,y) {
    const w=px.width, start=Math.round(y+.048*w), end=Math.round(y+.095*w);
    const spans=[];
    let x0=-1;
    for(let x=0;x<=w;x++){
      let n=0;
      for(let j=start;j<end;j++)if(!isPaper(px,x,j))n++;
      if(n>.48*(end-start)){
        if(x0<0)x0=x;
      }else if(x0>=0){
        const prev=spans[spans.length-1];
        if(prev&&x0-prev.x1<w*.005)prev.x1=x;
        else spans.push({x0,x1:x});
        x0=-1;
      }
    }
    const columns=spans.filter(s=>s.x1-s.x0>w*.17 && s.x1-s.x0<w*.34);
    if(columns.length<2)return null;
    const first=columns[0],last=columns[columns.length-1];
    const unit=first.x1-first.x0;
    const count=Math.round((last.x0-first.x0)/(unit*1.06));
    if(![1,2].includes(count))return null;
    const pitch=(last.x0-first.x0)/count;
    if(pitch<unit*.95||pitch>unit*1.19)return null;
    const width=pitch/1.059;
    return {left:first.x0,width,pitch};
  }

  function rowTop(px,x,y,width,range) {
    const begin=Math.round(x+width*.18),end=Math.round(x+width*.85);
    for(let j=Math.max(0,Math.round(y-range));j<=y+range;j++){
      let n=0;
      for(let i=begin;i<end;i+=2)if(!isPaper(px,i,j))n++;
      if(n*2>(end-begin)*.59)return j;
    }
    return -1;
  }

  // 薄黄色のノラモンは圧縮後に背景に溶け込む。枠の代わりに中央の文字も見る。
  function hasTitle(px,x,y,w){
    let ink=0;
    for(let j=y+Math.round(.11*w);j<y+.26*w;j++){
      for(let i=x+Math.round(.2*w);i<x+.8*w;i++){
        const p=(j*px.width+i)*4;
        if(px.data[p]<160&&px.data[p+1]<138&&px.data[p+2]<128)ink++;
      }
    }
    return ink>w*w*.003;
  }
  function grid(px,bar,limit) {
    const cols=getColumns(px,bar.y1);
    if(!cols)return null;
    const {left,width:cw,pitch}=cols;
    const cards=[];
    const expected=bar.y1+cw*.104;
    const first=rowTop(px,left,expected,cw,cw*.055);
    if(first<0)return null;
    const top=Math.abs(first-expected)>.014*cw?expected:first;
    // 伝授元側だけ、カード右端と名前帯右端にも余白がある。
    let barRight=Math.round(left+2*pitch+cw*.91);
    const centerY=Math.round((bar.y0+bar.y1)*.5);
    while(barRight<px.width){
      const p=(centerY*px.width+barRight)*4;
      if(px.data[p]>165||px.data[p+1]>130)break;
      barRight++;
    }
    const indented=barRight-(left+2*pitch+cw)>cw*.046;
    let clipped=false;
    for(let row=0;row<20;row++){
      const ideal=top+row*cw*.418;
      if(ideal>=limit)break;
      const edge=rowTop(px,left,ideal+cw*.012,cw,cw*.032);
      if(edge<0&&!hasTitle(px,left,Math.round(ideal),cw))break;
      // 圧縮で行間が埋まっても、直前の星や下枠に引きずられないようにする。
      const y0=Math.round(Math.abs(edge-ideal)>.013*cw?ideal:edge);
      const y1=Math.round(y0+cw*.402);
      if(y1>limit+cw*.012){clipped=true;break;}
      let count=0;
      for(let col=0;col<3;col++){
        const x0=Math.round(left+col*pitch),x1=Math.round(left+col*pitch+cw);
        if(x1>px.width+1)break;
        // 各カードには少なくとも1つの有色の星がある。見切れた行や
        // 下の「とじる」ボタンをカードとして拾わない。
        const card={x0,y0,x1:Math.min(px.width,x1),y1:Math.min(px.height,y1),row,col};
        card.stars=detectStars(px.data,px.width,px.height,card);
        const colored=card.stars.some(t=>t==="yellow"||t==="pink");
        const present=rowTop(px,x0,y0+cw*.01,cw,cw*.02)>=0;
        if(!colored){
          if(present&&card.stars.includes("unknown"))clipped=true;
          continue;
        }
        if(!present&&!hasTitle(px,x0,y0,cw))continue;
        card.catKey=classifyCard(px.data,px.width,card);
        cards.push(card);
        count++;
      }
      if(count<3)break;
    }
    if(!cards.length)return null;
    const nameBar={
      x0:Math.max(0,Math.round(left+cw*.227)),
      x1:Math.min(px.width,Math.round(left+cw*2.9)),
      y0:bar.y0,y1:bar.y1
    };
    // 名前末尾の余白を切り、スマホの選択画面でも元の文字を読める大きさにする。
    let last=nameBar.x0;
    for(let i=bar.y0+1;i<bar.y1-1;i++)for(let j=nameBar.x0;j<nameBar.x1;j++){
      if(px.data[(i*px.width+j)*4+1]>177)last=Math.max(last,j);
    }
    nameBar.x1=Math.min(nameBar.x1,Math.round(Math.max(last+cw*.13,left+cw*1.12)));
    const bounds={
      x0:Math.max(0,Math.floor(left-cw*.26)),
      x1:Math.min(px.width,Math.ceil(left+2*pitch+cw*1.14)),
      y0:Math.max(0,Math.round(bar.y0-cw*.16)),
      y1:Math.min(limit,cards[cards.length-1].y1+Math.round(cw*.028))
    };
    if(cards.length%3===0 && limit-bounds.y1<cw*.1)clipped=true;
    // スクロールで名前帯の上が切れても、1段目のカード間の距離は変わらない。
    const cx=left+cw*(indented ? .05 : -.012),cy=bar.y0+cw*(indented ? .092 : .055);
    const radius=cw*(indented ? .15 : .195);
    const face={x0:Math.max(0,Math.round(cx-radius)),y0:Math.max(0,Math.round(cy-radius)),
      x1:Math.min(px.width,Math.round(cx+radius)),y1:Math.min(px.height,Math.round(cy+radius))};
    return {cards,bar:nameBar,bounds,face,clipped,indented,position:cards[0].y0/px.width,
      partialName:bar.y1-bar.y0<cw*.153};
  }

  // 正規化した小領域の平均色・インク分布。文字列の一致だけで同一個体と決めない。
  function sample(px,x0,y0,w,h,cols,rows,kind){
    const out=[];
    for(let j=0;j<rows;j++){
      const y=Math.max(0,Math.round(y0+h*j/rows)),bottom=Math.min(px.height,Math.round(y0+h*(j+1)/rows));
      for(let i=0;i<cols;i++){
        const x=Math.max(0,Math.round(x0+w*i/cols)),right=Math.min(px.width,Math.round(x0+w*(i+1)/cols));
        let red=0,green=0,blue=0,n=0;
        for(let r=y;r<bottom;r++)for(let c=x;c<right;c++){
          const p=(r*px.width+c)*4;
          red+=px.data[p];green+=px.data[p+1];blue+=px.data[p+2];n++;
        }
        n=Math.max(1,n);
        if(kind==="rgb")out.push(red/n,green/n,blue/n);
        else if(kind==="name")out.push(Math.max(0,green/n-85));
        else out.push(Math.max(0,194-green/n));
      }
    }
    return out;
  }
  function signature(px,section){
    const {bar,cards}=section, first=cards[0],w=first.x1-first.x0;
    const icon=section.detail?section.face:null;
    const owner=section.indented&&section.owner;
    return {
      // 伝授元の名前が画面外にある場合、同じ親の詳細画面か確認する。
      owner:owner?sample(px,owner.x0,owner.y0,px.width*.285,owner.y1-owner.y0,30,5,"name"):null,
      firstRow:owner&&typeof TitleMatch!=="undefined"?cards.filter(c=>c.row===0)
        .map(c=>TitleMatch.read(px.data,px.width,c)):[],
      // 低解像度やJPEGでは帯の座標が1pxぶれるだけで細い文字がずれる。
      name:bar?[0,-1,1].flatMap(y=>[0,-1,1].map(x=>
        sample(px,bar.x0+x,bar.y0+y,w*2.1,bar.y1-bar.y0,72,7,"name"))):[],
      face:icon?[sample(px,icon.x0,icon.y0,icon.x1-icon.x0,icon.y1-icon.y0,8,8,"rgb")]:
        bar?[0,-.012,.012].flatMap(y=>[0,-.012,.012].map(x=>
        sample(px,bar.x0+(-.30+x)*w,bar.y0+(-.05+y)*w,.23*w,.25*w,8,8,"rgb"))):[],
      marks:cards.map(c=>sample(px,c.x0+w*.12,c.y0+w*.077,w*.76,w*.205,22,6,"ink"))
    };
  }
  function difference(a,b,normalized=true){
    let diff=0,total=0;
    for(let i=0;i<a.length;i++){
      diff+=Math.abs(a[i]-b[i]);
      total+=a[i]+b[i];
    }
    return diff/(normalized?Math.max(1,total):a.length);
  }
  function match(a,b,aligned=false){
    if(!a.sig||!b.sig||a.indented!==b.indented)return false;
    // イラストが同じでも、伝授元の番号が違えば必ず別枠に残す。
    if(a.detail&&b.detail&&a.role!=null&&b.role!=null&&a.role!==b.role)return false;
    // 詳細の伝授元は、親の名前・伝授元の番号と重なるカードが揃えば
    // 名前帯だけの画像と全カードが写った画像を結び付けられる。
    const incomplete=a.partialName||b.partialName;
    const joinHeader=incomplete&&a.detail&&b.detail;
    if(joinHeader){
      if(!a.sig.owner||!b.sig.owner||!a.role||a.role!==b.role||
         difference(a.sig.owner,b.sig.owner)>.35)return false;
      const left=a.sig.firstRow,right=b.sig.firstRow;
      if(left.length!==3||right.length!==3||!left.every((v,i)=>TitleMatch.sameText(v,right[i])))return false;
    }
    const partial=joinHeader||(aligned&&incomplete);
    if(!partial&&(!a.bar||!b.bar))return false;
    const face=partial ? Infinity : Math.min(...a.sig.face.map(t=>difference(t,b.sig.face[0],false)),
                        ...b.sig.face.map(t=>difference(t,a.sig.face[0],false)));
    if(!partial&&face>25)return false;
    const name=partial ? Infinity : Math.min(...a.sig.name.map(t=>difference(t,b.sig.name[0])),
                        ...b.sig.name.map(t=>difference(t,a.sig.name[0])));
    if(!partial&&name>(aligned ? .42 : .32))return false;
    let hits=0,stars=0,n=0,types=0;
    for(let i=0;i<a.cards.length;i++){
      const c=a.cards[i],j=b.cards.findIndex(d=>c.row===d.row&&c.col===d.col);
      if(j<0)continue;
      const d=b.cards[j];
      n++;
      if(c.catKey===d.catKey)types++;
      const mismatch=!c.starCut&&!d.starCut&&c.stars.some((s,k)=>s!=="unknown"&&d.stars[k]!=="unknown"&&s!==d.stars[k]);
      if(!mismatch)stars++;
      if(!mismatch&&difference(a.sig.marks[i],b.sig.marks[j])<.39)hits++;
    }
    if(!n||stars<Math.ceil(n*.85))return false;
    if(partial)return n>=3&&types>=Math.ceil(n*.85)&&
      (joinHeader&&n===3||hits>=Math.ceil(n*.6)||(aligned&&stars===n&&types===n&&hits>0));
    if(n>=3&&hits===n&&name<.25)return true;
    // 同じ2枚の別個体も同じ幅だけスクロールしたときは、低解像度で
    // 名前が潰れても顔・秘伝・星の全一致を手がかりにできる。
    if(aligned&&n>=3&&face<20&&stars===n&&hits>=Math.ceil(n*.5))return true;
    if(name>.32)return false;
    // 小さい画像では数ピクセルのずれで文字の比較が難しい。名前・顔・
    // 全ての星の並びが揃う場合のみ、画数の多い文字の誤差を許容する。
    return (hits>=Math.ceil(n*.8) && (name<.21 || face<16)) ||
           (n>=3&&name<.23&&face<16&&stars===n&&hits>=Math.ceil(n*.25));
  }

  function leading(px,cards,limit,following){
    if(!cards.length)return null;
    const first=cards[0],cw=first.x1-first.x0;
    const row=cards.filter(c=>Math.abs(first.y0-c.y0)<cw*.2);
    if(row.filter(c=>["status","apt","skill"].includes(c.catKey)).length<2)return null;
    // 左端のカードだけが顔アイコンとつながる時は、他の2列の上端を優先。
    const top=row.map(c=>c.y0).sort((a,b)=>a-b)[Math.floor(row.length/2)];
    const y1=Math.max(0,Math.round(top-cw*.1));
    const section=grid(px,{y0:Math.max(0,y1-Math.round(cw*.17)),y1},limit);
    if(!section)return null;
    section.bar=null;
    section.face=null;
    section.partialName=true;
    section.indented=!!following?.indented&&Math.abs(section.cards[0].x0-following.cards[0].x0)<cw*.05;
    section.bounds.y0=Math.max(0,section.cards[0].y0-3);
    section.sig=signature(px,section);
    return section;
  }
  function find(px){
    const bands=brownBands(px);
    const details=Detail.find(px,bands,{getColumns,rowTop,hasTitle});
    if(details){
      for(const section of details)section.sig=signature(px,section);
      return details;
    }
    const sections=[];
    bands.forEach((band,index)=>{
      const section=grid(px,band,bands[index+1]?.y0??px.height);
      if(!section)return;
      section.sig=signature(px,section);
      sections.push(section);
    });
    // 伝授タブやスクロール直後は先頭だけ名前が写らないことがある。
    // ステータス・適性・技のある先頭行を含まない断片は採用しない。
    if(sections.length && sections[0].bounds.y0>px.width*.25){
      const limit=sections[0].bounds.y0;
      const prefix=leading(px,detectCards(px.data,px.width,limit).cards,limit,sections[0]);
      if(prefix)sections.unshift(prefix);
    }
    return sections;
  }

  // 画像の上から下への順序を保ち、同じスクショ内の2体を決して結合しない。
  // 重複時は欠けた末尾を足し合わせず、全体が最もよく見える1件だけを採る。
  function merge(frames){
    const groups=[];
    const source=new Map();
    for(const frame of frames){
      const anchors=[];
      for(const part of frame){
        source.set(part,frame);
        for(const group of groups)for(const prior of group.parts){
          if(match(prior,part))anchors.push({prior,part});
        }
      }
      function same(group,section){
        return group.parts.some(previous=>{
          const aligned=anchors.some(({prior,part})=>previous!==prior&&section!==part&&
            source.get(previous)===source.get(prior)&&
            Math.abs((previous.position-prior.position)-(section.position-part.position))<.018);
          return match(previous,section,aligned);
        });
      }
      const used=new Set();
      let previous=-1;
      for(const section of frame){
        let group=groups.find(g=>!used.has(g)&&same(g,section));
        if(!group){
          group={best:section,parts:[]};
          const next=groups.findIndex((g,i)=>i>previous&&!used.has(g)&&
            frame.some(s=>s!==section&&same(g,s)));
          groups.splice(next<0?groups.length:next,0,group);
        }
        group.parts.push(section);
        used.add(group);
        previous=groups.indexOf(group);
        const best=group.best;
        if(section.cards.length>best.cards.length ||
           (section.cards.length===best.cards.length &&
            (best.partialName&&!section.partialName ||
             best.partialName===section.partialName&&best.clipped&&!section.clipped)))group.best=section;
      }
    }
    for(const group of groups){
      const {best,parts}=group;
      if(!best.detail||!best.partialName)continue;
      const header=parts.find(s=>s.bar&&!s.partialName&&s.role===best.role);
      if(header)group.header=header;
    }
    if(groups.every(g=>g.best.detail&&g.best.role!=null))groups.sort((a,b)=>a.best.role-b.best.role);
    return groups;
  }
  function nameImage(px,bar){
    const w=bar.x1-bar.x0,h=bar.y1-bar.y0;
    const cv=document.createElement("canvas");
    cv.width=w;cv.height=h;
    const ctx=cv.getContext("2d"),pix=ctx.createImageData(w,h);
    let start=w,end=0;
    const cols=new Uint8Array(w);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const p=((bar.y0+y)*px.width+bar.x0+x)*4;
      const v=Math.min(255,Math.max(0,(px.data[p+1]-80)*1.65));
      if(v>125){start=Math.min(start,x);end=Math.max(end,x);cols[x]=1;}
      const i=(y*w+x)*4;
      pix.data[i]=pix.data[i+1]=pix.data[i+2]=255-v;pix.data[i+3]=255;
    }
    if(end<=start)return null;
    // 末尾の細い感嘆符が続くと、縮小画像で「リ」などに読まれる。
    // 縦棒と下の点が分かれたものだけ先に切り分ける。
    let suffix="";
    while(end>start){
      let left=end;
      while(left>start&&cols[left-1])left--;
      if(end-left+1>h*.18||left===start)break;
      const runs=[];
      for(let y=0;y<h;y++){
        let ink=false;
        for(let x=left;x<=end;x++)if(pix.data[(y*w+x)*4]<130)ink=true;
        if(!ink)continue;
        if(!runs.length||runs.at(-1).end!==y)runs.push({start:y,end:y+1});
        else runs.at(-1).end++;
      }
      if(runs.length!==2||runs[0].end-runs[0].start<h*.27||
         runs[1].end-runs[1].start>h*.18||runs[1].start<h*.58)break;
      let prev=left-1;
      while(prev>start&&!cols[prev])prev--;
      if(left-prev<h*.18)break;
      end=prev;suffix+="!";
    }
    ctx.putImageData(pix,0,0);
    const out=document.createElement("canvas");
    out.width=Math.round((end-start+1)*72/h)+60;out.height=112;
    const dst=out.getContext("2d");
    dst.fillStyle="#fff";dst.fillRect(0,0,out.width,out.height);
    dst.drawImage(cv,start,0,end-start+1,h,30,20,out.width-60,72);
    return {image:out,suffix};
  }

  return {find,merge,nameImage};
})();
