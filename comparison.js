"use strict";
// 比較するのは各個体の単体点。親・祖父母の共通秘伝と種族の減点は含めない。
const Comparison=(()=>{
  function summary(item,score,side){
    const {name,role,date,member}=item;
    return `<div class="versus-side side-${side}">
      <div class="versus-name"><span class="j-letter" data-pos="${side}">${"AB"[side]}</span><strong>${esc(name)}</strong></div>
      <span class="versus-date">${role}　${date}</span>
      ${MonsterIcons.img(MonsterIcons.get(item.row,item.index),"versus-art")||`<img class="versus-art" src="assets/${scoreArt(score.total)}.webp" alt="">`}
      <div class="versus-total">${fmt(score.total)}<small> 点</small></div>
      <b class="versus-rank">${rankOf(score.total)}</b>
      ${powerTag(member)}
      <span>秘伝${member.secrets.length}個 ・ 大会${score.tourCount}個</span>
      ${member.secrets.some(s=>s.needCheck)?'<em>要確認の秘伝あり</em>':""}
    </div>`;
  }
  function bar(a,b,cap,idx){
    const v=idx?b:a,win=v>(idx?a:b);
    return `<td class="side-${idx}${win?" j-win":""}">
      ${win?'<span aria-label="高得点">★</span>':""}${fmtPts(v)}
      <i><i style="width:${Math.min(100,100*v/cap)}%"></i></i>
    </td>`;
  }
  function stars(secret){
    if(!secret)return "—";
    if(secret.cat==="road"||secret.cat==="noble"){
      return `☆${secretStrength(secret)}<small>黄${secret.yellow}・桃${secret.pink}</small>`;
    }
    return "★"+secret.star;
  }
  function secrets(items){
    const [a,b]=items.map(({member})=>new Map(effectiveSecrets(member.secrets).map(s=>[s.name,s])));
    const names=new Set([...a.keys(),...b.keys()]);
    const lines=[];
    for(const name of names){
      const left=stars(a.get(name)),right=stars(b.get(name));
      const same=left===right&&a.get(name)?.cat===b.get(name)?.cat&&a.get(name)?.tier===b.get(name)?.tier;
      lines.push(`<tr class="${same?"j-same":""}"><td>${left}</td><th scope="row">${esc(name)}</th><td>${right}</td></tr>`);
    }
    return lines.join("");
  }
  function table(items,body){
    const column=i=>`<th scope="col" class="side-${i}">
      <span class="versus-label">${"AB"[i]}　${esc(items[i].name)}</span>
    </th>`;
    return `<table class="versus-table"><thead><tr>
      ${column(0)}<th scope="col">項目</th>${column(1)}
    </tr></thead><tbody>${body}</tbody></table>`;
  }
  function view(items){
    const [left,right]=items;
    const shared=left.row.rate===right.row.rate;
    const rate=shared?left.row.rate:100;
    const [a,b]=items.map(item=>Records.recalculate({...item.row,rate}).scores[item.index]);
    const diff=shownScore(a.total)-shownScore(b.total);
    const winner=diff>0?0:1;
    const message=diff===0?"総合点は同点":`${"AB"[winner]} が <strong>${fmt(Math.abs(diff))}点</strong> リード`;
    const breakdown=ALLOC.map(([key,label,cap])=>{
      const x=Number(fmtPts(a.cats[key])),y=Number(fmtPts(b.cats[key]));
      return `<tr class="${x===y?"j-same":""}">${bar(x,y,cap,0)}
        <th scope="row">${label}<small>${cap}点満点</small></th>${bar(x,y,cap,1)}</tr>`;
    }).join("");
    const factorCell=sc=>`<td>×${sc.factor}<small>${sc.correction||"補正なし"}</small></td>`;
    const core=a.correction||b.correction?`<tr class="${a.correction===b.correction?"j-same":""}">
        ${factorCell(a)}<th scope="row">個体補正</th>${factorCell(b)}</tr>`:"";
    return `<section class="game-panel versus-top">
      <div class="versus-pair">${summary(left,a,0)}${summary(right,b,1)}
        <button data-j="swap" aria-label="左右を入れ替え"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M3 8h17l-4-4M21 16H4l4 4"/></svg></button>
      </div>
      <div class="versus-message">${message}</div>
      <p>単体点を比較 ・ 発動阻害ペナルティ ${rate}%${shared?"":`<br>保存時の設定が異なるため、両方とも100%で再採点しました。`}</p>
    </section>
    <section class="game-panel j-box versus-body">
      <div class="versus-title"><h2>採点内訳</h2><label><input type="checkbox" id="j-difference">差がある項目だけ</label></div>
      ${table(items,breakdown+core)}
      <p class="j-none-diff">内訳に差はありません。</p>
      <div class="versus-final"><b>${fmt(a.total)}</b>総合点<b>${fmt(b.total)}</b></div>
      <p class="j-note">★は得点が高い側です。各項目は補正前の点数です。親・祖父母の共通秘伝や種族による減点は含みません。</p>
      <h2>秘伝と星の数</h2>
      ${table(items,secrets(items))}
      <p class="j-none-diff">秘伝と星の数は同じです。</p>
    </section><button class="small-btn j-more" data-j="pick">比較する個体を選び直す</button>`;
  }
  return {view};
})();
