"use strict";
// 同じ種族の別イラストを見つける。元の図鑑画像や所持フラグは配信しない。
// tools/build_species.py も同じ特徴抽出を使う。
const Species=(()=>{
  // 10×10の小領域を2×2ずつ比較。右上のランク、左上のお気に入り、
  // 下の戦力表示と丸枠をなるべく使わず、明るさの倍率に依存しないようにする。
  const blocks=[];
  for(let y=0;y<10;y+=2)for(let x=0;x<10;x+=2){
    if((x>=6&&y<4)||(x===0&&y===0))continue;
    blocks.push(y*10+x);
  }
  const dims=blocks.length*6, stride=dims+3;

  // 積分画像の境界を線形補間すると、40px程度のアイコンでの
  // 1px未満の位置合わせや、立ち絵からの縮小を同じ計算で扱える。
  function sampler(px,rect){
    const {x0,y0,x1,y1}=rect,w=x1-x0,h=y1-y0,row=(w+1)*3;
    const table=new Float64Array((h+1)*row);
    for(let y=0;y<h;y++){
      let r=0,g=0,b=0;
      for(let x=0,i=((y0+y)*px.width+x0)*4,k=(y+1)*row+3;x<w;x++,i+=4,k+=3){
        table[k]=table[k-row]+(r+=px.data[i]);
        table[k+1]=table[k-row+1]+(g+=px.data[i+1]);
        table[k+2]=table[k-row+2]+(b+=px.data[i+2]);
      }
    }
    const edges=new Float64Array(11*11*3),rgb=new Float64Array(100*3);
    return function sample(cx,cy,scale){
      const cell=.065*scale;
      for(let j=0;j<=10;j++){
        const y=Math.max(0,Math.min(h-1e-6,(cy+(j-5.23)*cell)*h));
        const iy=Math.floor(y),fy=y-iy;
        for(let i=0;i<=10;i++){
          const x=Math.max(0,Math.min(w-1e-6,(cx+(i-5)*cell)*w));
          const ix=Math.floor(x),fx=x-ix;
          for(let ch=0;ch<3;ch++){
            const k=iy*row+3*ix+ch;
            edges[(j*11+i)*3+ch]=
              (1-fy)*((1-fx)*table[k]+fx*table[k+3])+fy*((1-fx)*table[k+row]+fx*table[k+row+3]);
          }
        }
      }
      for(let y=0;y<10;y++)for(let x=0;x<30;x++){
        const k=y*33+x;
        rgb[y*30+x]=(edges[k+36]-edges[k+33]-edges[k+3]+edges[k])/(w*h*cell*cell);
      }
      return rgb;
    };
  }

  // 位置ごとの明暗の変化（2×2のHaar変換）と、色の偏りを別々に正規化する。
  function describe(rgb){
    const v=new Float32Array(stride),luma=new Float32Array(100);
    for(let i=0;i<100;i++)luma[i]=.3*rgb[3*i]+.55*rgb[3*i+1]+.15*rgb[3*i+2];
    let mean=0,red=0,blue=0,k=0;
    for(const i of blocks){
      const a=luma[i],b=luma[i+1],c=luma[i+10],d=luma[i+11],m=(a+b+c+d)/4;
      const r=(rgb[i*3]+rgb[i*3+3]+rgb[i*3+30]+rgb[i*3+33])/4-m;
      const s=(rgb[i*3+2]+rgb[i*3+5]+rgb[i*3+32]+rgb[i*3+35])/4-m;
      mean+=m;red+=r;blue+=s;
      v[k++]=m;
      v[k++]=(a-b+c-d)/4;
      v[k++]=(a+b-c-d)/4;
      v[k++]=(a-b-c+d)/4;
      v[k++]=r;v[k++]=s;
    }
    mean/=blocks.length;red/=blocks.length;blue/=blocks.length;
    let sum=0;
    for(let i=0;i<dims;i+=6){
      v[i]-=mean;
      v[i+4]=(v[i+4]-red)*.68;
      v[i+5]=(v[i+5]-blue)*.68;
      for(let j=i;j<i+6;j++)sum+=v[j]*v[j];
    }
    const contrast=Math.sqrt(sum/blocks.length);
    if(contrast<2||mean<8)return null;
    for(let i=0;i<dims;i++)v[i]/=Math.sqrt(sum);
    v[dims]=red/mean;v[dims+1]=blue/mean;v[dims+2]=contrast/mean;
    return v;
  }
  function pack(px){
    const v=describe(sampler(px,{x0:0,y0:0,x1:px.width,y1:px.height})(.5,.5,1));
    if(!v)throw Error("特徴を抽出できません");
    return Int8Array.from(v,(a,i)=>Math.max(-127,Math.min(127,Math.round(a*(i<dims?210:92)))));
  }
  function unpack(data){
    const bytes=Int8Array.from(atob(data),ch=>ch.charCodeAt(0));
    const refs=[];
    for(let k=0;k+stride<=bytes.length;k+=stride){
      const v=Float32Array.from(bytes.subarray(k,k+stride));
      let sum=0;
      for(let i=0;i<dims;i++)sum+=v[i]*v[i];
      for(let i=0;i<dims;i++)v[i]/=Math.sqrt(sum);
      v[dims]/=92;v[dims+1]/=92;v[dims+2]/=92;
      refs.push(v);
    }
    return refs;
  }
  const names=typeof SPECIES_CATALOG==="undefined"?[]:Object.keys(SPECIES_CATALOG);
  // 正面の立ち絵と斜め向きの図鑑アイコンが大きく異なる場合の追加見本。
  // 立ち絵は同じ構図だけで比較し、縮小探索や祖父母のアイコンには流用しない。
  const poses=new Map();
  if(typeof STANDING_CATALOG!=="undefined"){
    for(const [name,data] of Object.entries(STANDING_CATALOG))poses.set(name,unpack(data));
  }
  let groups;
  function score(px,rect,standing=false){
    if(!groups)groups=names.map(name=>unpack(SPECIES_CATALOG[name]));
    const sample=sampler(px,rect);
    const matches=groups.map((refs,i)=>({name:names[i],score:0,refs}));
    function compare(cx,cy,scale,targets=matches,full=false){
      const q=describe(sample(cx,cy,scale));
      if(!q)return;
      for(const m of targets){
        const refs=full&&poses.has(m.name)?m.refs.concat(poses.get(m.name)):m.refs;
        for(const ref of refs){
          const r=q[dims]-ref[dims],b=q[dims+1]-ref[dims+1],slope=q[dims+2]-ref[dims+2];
          const color=Math.sqrt(r*r+b*b+.6*slope*slope);
          if(color>.46)continue;
          let dot=0;
          for(let i=0;i<dims;i++)dot+=q[i]*ref[i];
          const s=dot-.70*Math.max(0,color-.045);
          if(s>m.score){
            m.score=s;m.x=cx;m.y=cy;m.size=scale;
          }
        }
      }
    }
    const rank=()=>matches.sort((a,b)=>b.score-a.score);
    // 枠の中心と倍率が近いときは、広範囲な探索を省く。
    compare(.5,.5,1,matches,standing);
    rank();
    if(matches[0].score>.95&&matches[0].score-matches[1].score>.12)return matches;
    for(const scale of [1,.91,1.09,.82,1.18,1.24]){
      for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++){
        compare(.5+x*.032,.5+y*.032,scale);
      }
    }
    if(standing){
      for(const scale of [.48,.56,.65,.76,.88]){
        for(let y=0;y<=5;y++)for(let x=-3;x<=3;x++){
          compare(.5+x*scale*.055,scale*(.39+y*.065),scale);
        }
      }
    }
    // 立ち絵とアイコンで違う顔の大きさ・位置を、上位の候補ごとに微調整。
    rank();
    if(matches[0].score<.94){
      for(const m of matches.slice(0,4)){
        if(m.score<.57)continue;
        for(const step of [.07,.035]){
          const {x,y,size}=m;
          for(let k=-1;k<=1;k++)for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
            if(i||j||k)compare(x+size*step*i/3,y+size*step*j/3,size*(1+k*step),[m]);
          }
        }
      }
      rank();
    }
    return matches;
  }
  function identify(px,rect,standing=false){
    if(!names.length)return null;
    const [best,second]=score(px,rect,standing);
    const threshold=standing ? .82 : .78;
    return best.score>=threshold&&best.score-second.score>.07?best.name:null;
  }
  return {identify,names,pack,score};
})();
