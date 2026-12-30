"use strict";
// 伝授タブの黒帯だけを照合する。文字は等幅。親の桁区切りは数字とは別の幅を取る。
// 名前、ステータス、グレードや別個体の数値は読み取らない。
const PowerReader=(()=>{
  // 0〜9の形。小さな伝授元の数字にも使えるよう、同じ升目で明暗を比較する。
  const rows=[
    "...######... ...#####.... ...######... ..########.. .......###.. .#########.. ..########.. .##########. ..########.. ...######...",
    "..########.. ...#####.... ..#########. .##########. ......####.. .#########.. ..#########. .##########. ..#########. .#########..",
    ".###....###. ...#####.... .##########. .####...###. .....#####.. .########... .###....###. ........###. .###....###. .##########.",
    ".###....###. .....###.... .###....###. .###....###. .....#####.. .###........ .###........ .......###.. .###.....##. .##.....###.",
    ".##......##. .....###.... ..#.....###. ........###. ....##..##.. .########... .########... .......###.. .####...###. .##.....###.",
    ".##......##. .....###.... ......#####. ....######.. ...###..##.. .#########.. .##########. ......###... ..########.. .###....###.",
    ".##......##. .....###.... ...#######.. ....#######. ..###...##.. .#####.####. .####..####. ......###... ..#########. .##########.",
    ".##......##. .....###.... ..#######... ........###. .###....###. ........###. .###.....##. .....###.... .###.....##. ..#########.",
    ".##......##. .....###.... .###........ .##.....###. .########### .###....###. .###.....##. .....###.... .###.....##. ........###.",
    ".###....###. .....###.... .###.#####.. .####..####. .########### .####...###. .#####.####. ....###..... .####...###. .###....###.",
    "..########.. .....###.... .##########. .##########. ........###. .##########. ..#########. ...###...... ..#########. .##########.",
    "...######... .....###.... .##########. ..#######... ........##.. ..#######... ...######... ...###...... ...######... ..########.."
  ];
  const templates=Array.from({length:10},(_,k)=>Float32Array.from(
    rows.map(row=>row.split(" ")[k]).join(""),c=>c==="#"?1:0));
  // 小さな数字は線が1〜2px。黒帯との境界の濃さを16段階で持つ。
  const smallRows=[
    "015abbbba510 004cede92000 026cdeedc841 028bccdcb810 0000004cec40 08ddddddcc50 00489aaa9720 18bccccccc82 007bcdcca830 017bcddca400",
    "15dffeeffd61 005ceffc3000 06dffeeeffa3 1affffffff81 000003cfff60 1affffffff70 03aeefefed82 1aeeeeefffb2 05ffffffffb1 2bfffffffe50",
    "2affa779efb3 0027aefc3000 1bffb88adfc5 4dffa667ffb2 00002cfffe60 0afd99999730 19ffc98aefb4 0477777affb2 0bfe6456dff4 4ffc888befb0",
    "3bfc5214bfc5 00004cfc3000 0adb4114bfc5 4cd91001cfb2 00028fdcfe60 0afb34443100 2bfd64357a62 0011124cfe51 0cfb20017ff4 6ff40002bfd2",
    "5cf720016fd6 00003bfc3000 05964337dfc4 12454446efa1 0017ee67ee60 0afdddedc720 4cfb75578740 0000015dea20 0afe9556cfe3 6ff30001bfd2",
    "5cf610004fd7 00003bfc3000 013579ceffb4 0017eeeffe50 016ee925ef60 1bfffeefff71 5cfedeeeeb60 000003cfc310 03dffeefff71 5ffb5557efd2",
    "6cf610004fd6 00002afb3000 048effffdb52 0016dddeff91 15dea215fe61 2aed9758dfc2 4cfed99cdfa4 000017fe9100 16ffedddffc2 2cfffeefffe3",
    "6cf720005fd6 00002afc3000 17efedcb9421 13343334dfc3 3cfe8658ffb3 16861001afe3 4cfd75469fe7 00005dfb4000 2dfc54448ff5 03bcdddbdfe3",
    "6cf830026fd6 10003bfc4000 2cff86543211 5cc51000bfd4 5dffeeeeffe9 2ac92112bfe3 4cfa30016ff9 0002afe71000 2ff920015ff6 14654434bfd3",
    "5bfe8557dfc5 00004bfc4000 3dffbcdccc73 5efc7447dfd4 4beddddeffe9 2cfea667efd3 3bfd9648bfe8 0028efa20000 2efc8545bff6 4dea4336dfc2",
    "37ffeccdff83 00003aeb4000 3bfeddeeeea4 3cfffeefffa2 24555558ffb4 19ffffffffa1 27efdbbcefc5 014dec410000 19ffeeeeffd3 3dffedefff90",
    "049eeeeee951 000028b83000 29bbbbcbbb83 04beeeeed830 00000004cc60 029ceeeec720 049ffffffc72 027dc8100000 039deeeeea50 15dfffffe920",
  ];
  const mini=Array.from({length:10},(_,k)=>Float32Array.from(
    smallRows.map(row=>row.split(" ")[k]).join(""),c=>parseInt(c,16)/15));
  function sample(px,x,y){
    const a=Math.floor(x),b=Math.floor(y),dx=x-a,dy=y-b;
    const i=(b*px.width+a)*4+1,j=i+px.width*4,d=px.data;
    return (1-dy)*(d[i]*(1-dx)+d[i+4]*dx)+dy*(d[j]*(1-dx)+d[j+4]*dx);
  }
  function digit(px,cx,cy,size,small){
    const patterns=small?mini:templates;
    const costs=new Float32Array(10);
    let k=0;
    for(let y=0;y<12;y++)for(let x=0;x<12;x++,k++){
      const g=sample(px,cx+(x-5.5)*size/12-.5,cy+(y-5.5)*size/12-.5);
      const v=Math.min(1,Math.max(0,(g-62)/166));
      // 左下の3マスは5では途切れ、6では縦線が続く。この部分の違いを重く見る。
      if(!small&&y===7&&x>=1&&x<=3){
        costs[5]+=2*v*v;
        costs[6]+=2*(1-v)**2;
      }
      for(let n=0;n<10;n++)costs[n]+=(patterns[n][k]-v)**2;
    }
    let first=0,next=Infinity;
    for(let i=1;i<10;i++){
      if(costs[i]<costs[first]){next=costs[first];first=i;}
      else if(costs[i]<next)next=costs[i];
    }
    return {n:first,cost:costs[first]/144,gap:(next-costs[first])/144};
  }
  function measure(px,part){
    if(!part?.detail||!part.bar||part.partialName||![0,1,2].includes(part.role))return null;
    const small=part.role!==0,w=px.width;
    const step=w*(small ? .00930:.02562),cx=w*(small ? .07596:.23666);
    const cy=part.bar.y1+w*(small ? .00785:.40535);
    if(step<(small?6.45:11)||cy-step<0||cy+step>=px.height)return null;
    // 伝授元は顔の下の黒い帯、親は左上の立ち絵の下の大きな黒い帯。
    const r=step*(small?2.82:3.28);
    let left=Infinity,right=-1,ink=0;
    for(let y=Math.floor(cy-.45*step);y<cy+.44*step;y++){
      for(let x=Math.round(cx-r);x<cx+r;x++){
        if(px.data[(y*w+x)*4+1]<160)continue;
        left=Math.min(x,left);right=Math.max(x+1,right);ink++;
      }
    }
    if(ink<step*step*.4)return null;
    const count=Math.round((right-left)/step+(small ? .2:-.17));
    if(count<3||count>(small?5:6))return null;
    const space=small||count<4?0:step*.355;
    const centers=Array.from({length:count},(_,i)=>
      cx+(i-(count-1)/2)*step+(i<count-3?-space:space)/2);
    let best=null;
    // 圧縮や縮小による位置ずれを、まず帯全体で補正する。
    for(const dx of [0,-.38,.38])for(const dy of [0,-.35,.35,-.7,.7,-1.05,1.05,-1.4,1.4]){
      const digits=[];
      let cost=0;
      for(const x of centers){
        const d=digit(px,x+dx,cy+dy,step,small);
        cost+=d.cost;
        digits.push(d);
      }
      if(!best||cost<best.cost)best={digits,cost,dx,dy};
    }
    if(small)return best.digits;
    // 親の大きな数字は描画時の丸めで桁ごとに位置が少し異なる。
    // 5の左下の切れ目などを隣の線と取り違えないよう、12マスのうち1マス以内で再照合する。
    return best.digits.map((initial,i)=>{
      const x=centers[i]+best.dx,y=cy+best.dy;
      let match=initial;
      for(const dx of [-.08,-.04,0,.04,.08])for(const dy of [-.02,0,.02]){
        if(!dx&&!dy)continue;
        const d=digit(px,x+dx*step,y+dy*step,step,false);
        if(d.cost<match.cost)match=d;
      }
      return match;
    });
  }
  function read(px,part){
    const digits=measure(px,part);
    if(!digits||!digits[0].n)return null;
    const small=part.role!==0;
    if(digits.some(d=>d.cost>(small ? .055 : .16)||d.gap<(small ? .004 : .015)))return null;
    return Number(digits.map(d=>d.n).join(""));
  }
  return {read};
})();
