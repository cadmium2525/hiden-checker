"use strict";
// 1診断ごとに1レコード。元のスクショ、blob URL、OCRの生テキストは保存しない。
const Records=(()=>{
  const format="hiden-checker.history",version=1;
  const allowed=new Set([...DICT.map(d=>d.cat+"|"+d.tier),...FREE_CATS.map(c=>c[0])]);
  const pending=new Map();
  let connection;

  function database(){
    if(!connection){
      connection=new Promise((resolve,reject)=>{
        const req=indexedDB.open("hiden-checker",1);
        req.onupgradeneeded=()=>req.result.createObjectStore("history",{keyPath:"id"});
        req.onerror=()=>reject(req.error);
        req.onblocked=()=>reject(new Error("blocked"));
        req.onsuccess=()=>{
          const db=req.result;
          db.onversionchange=()=>{db.close();connection=null;};
          db.onclose=()=>{connection=null;};
          resolve(db);
        };
      }).catch(error=>{connection=null;throw error;});
    }
    return connection;
  }
  // 成功はリクエスト単位でなく、書き込みがすべて確定した時点で通知する。
  async function run(access,operation){
    const db=await database();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction("history",access);
      tx.onabort=()=>reject(tx.error||new Error("abort"));
      const result=operation(tx.objectStore("history"));
      tx.oncomplete=()=>resolve(result?.result);
    });
  }
  async function save(row){
    pending.set(row.id,row);
    await run("readwrite",s=>s.put(row));
    if(pending.get(row.id)===row)pending.delete(row.id);
  }
  async function read(){
    let rows=[],failed=false;
    try{rows=await run("readonly",s=>s.getAll());}
    catch{failed=true;}
    const all=new Map(rows.map(row=>[row.id,row]));
    // 容量不足時にも、タブを閉じる前にファイルへ退避できるようにする。
    for(const [key,row] of pending)all.set(key,row);
    return {rows:[...all.values()],failed,unsaved:pending.size};
  }
  async function remove(ids){
    // 確認画面を開いた後に別タブで作成された履歴は削除しない。
    await run("readwrite",store=>{for(const id of ids)store.delete(id);});
    for(const id of ids)pending.delete(id);
  }
  async function merge(rows){
    let added=0;
    // プレビュー後に別のタブで保存されても、既存の履歴を上書きしない。
    await run("readwrite",store=>{
      const req=store.getAllKeys();
      req.onsuccess=()=>{
        const keys=new Set([...req.result,...pending.keys()]);
        for(const row of rows){
          if(keys.has(row.id))continue;
          store.add(row);added++;
        }
      };
    });
    return added;
  }

  function snapshot(result){
    return {
      mode,rate:Math.round(penalty*100),
      members:result.idx.map(i=>({
        name:slots[i].name,
        ...(slots[i].power==null?{}:{power:slots[i].power}),
        ...(slots[i].icon?{icon:slots[i].icon}:{}),
        secrets:slots[i].secrets.map(({name,cat,tier,star,yellow,pink,needCheck,candidates})=>
          ({name,cat,tier,star,yellow,pink,needCheck,candidates:[...candidates]}))
      })),
      family:result.family?.state||null
    };
  }
  function recalculate(row){
    return scoreLineup(row.members.map(member=>({
      secrets:member.secrets.map((s,i)=>({...s,id:i+1}))
    })),row.rate/100,row.family?Family.fromState(row.family):null);
  }
  function backup(rows,withIcons=false){
    const filter=withIcons?null:(key,value)=>key==="icon"?undefined:value;
    return new Blob([JSON.stringify({format,version,exportedAt:Date.now(),records:rows},filter)],
      {type:"application/json"});
  }

  // 信頼できないファイルは全件を検査し、必要なフィールドだけを新しいオブジェクトに移す。
  function check(ok){
    if(!ok)throw new Error("履歴の形式が正しくありません。秘伝診断で保存したJSONファイルを選んでください。");
  }
  function integer(n,low,high){return Number.isInteger(n)&&n>=low&&n<=high;}
  function short(s){return typeof s==="string"&&s.length<=512;}
  function list(a,min,max=min){return Array.isArray(a)&&integer(a.length,min,max);}
  function secret(s){
    check(s&&typeof s==="object");
    const {name,cat,tier,star,yellow,pink,needCheck,candidates}=s;
    check(short(name)&&name.trim()&&short(cat)&&short(tier)&&!cat.includes("|")&&
      allowed.has(cat+"|"+tier)&&integer(star,1,3)&&integer(yellow,0,9)&&integer(pink,0,9)&&
      typeof needCheck==="boolean"&&list(candidates,0,6)&&candidates.every(short));
    return {name,cat,tier,star,yellow,pink,needCheck,candidates};
  }
  function familyData(state){
    check(state&&typeof state==="object");
    const {detected,manual,matches,choices}=state;
    check(list(detected,3)&&list(manual,3)&&[...detected,...manual].every(short)&&
      list(choices,2)&&choices.every(c=>["auto","same","different"].includes(c))&&list(matches,2));
    return {detected,manual,choices,matches:matches.map(m=>{
      check(m&&[true,false,null].includes(m.group)&&typeof m.similar==="boolean");
      return {group:m.group,similar:m.similar};
    })};
  }
  function record(r){
    check(r&&typeof r==="object");
    const {id,mode,rate,score,createdAt,updatedAt,favorite}=r;
    check(typeof id==="string"&&/^[a-f0-9]{32}$/.test(id)&&["single","family"].includes(mode)&&
      integer(createdAt,1,253402300799999)&&integer(updatedAt,createdAt,253402300799999)&&
      typeof favorite==="boolean"&&integer(rate,0,200)&&rate%10===0&&
      typeof score==="number"&&score>=0&&score<=100&&list(r.members,mode==="single"?1:3));
    const members=r.members.map(m=>{
      check(m&&short(m.name)&&list(m.secrets,1,512));
      // 総合力を含まない従来のバックアップも同じ形式で読み込む。
      check(m.power==null||integer(m.power,0,Number.MAX_SAFE_INTEGER));
      check(m.icon==null||typeof m.icon==="string"&&m.icon.length>0);
      return {name:m.name,...(m.power==null?{}:{power:m.power}),
        ...(m.icon?{icon:m.icon}:{}),secrets:m.secrets.map(secret)};
    });
    if(mode==="single")check(r.family===null);
    const family=mode==="family"?familyData(r.family):null;
    return {id,createdAt,updatedAt,favorite,score,mode,rate,members,family};
  }
  async function parse(file){
    if(file.size>32*1024*1024)throw new Error("ファイルが大きすぎます。32MB以下の履歴ファイルを選んでください。");
    let data;
    try{data=JSON.parse(await file.text());}catch{check(false);}
    check(data?.format===format&&Array.isArray(data.records));
    if(data.version!==version)throw new Error("このバージョンのバックアップには対応していません。");
    const rows=data.records.map(record);
    check(new Set(rows.map(r=>r.id)).size===rows.length);
    const icons=new Set(rows.flatMap(r=>r.members.map(m=>m.icon)).filter(Boolean));
    for(const src of icons)check(await MonsterIcons.verify(src));
    return rows;
  }
  function createId(){
    return Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,"0")).join("");
  }
  return {isPending:id=>pending.has(id),save,read,remove,merge,snapshot,recalculate,backup,parse,createId};
})();
