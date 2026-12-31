"use strict";
// 本はホームだけで開く。配布するのは認証付きで暗号化した内容だけ。
// 鍵の生データは URL、ネットワーク、通常の診断履歴に渡さない。
(()=>{
  const book=document.getElementById("book");
  const update=()=>{book.disabled=!app.querySelector(".home");};
  new MutationObserver(update).observe(app,{childList:true});
  update();
  const bytes=s=>new TextEncoder().encode(s);
  let pending=false,gate,active;
  const channel=typeof BroadcastChannel==="function"?new BroadcastChannel("hiden-checker/book"):null;
  if(channel)channel.onmessage=e=>{if(e.data==="lock")active?.end();};

  async function device(action,keys){
    const db=await new Promise((resolve,reject)=>{
      const r=indexedDB.open("hiden-checker.book",1);
      r.onupgradeneeded=()=>r.result.createObjectStore("device");
      r.onerror=r.onblocked=()=>reject(new Error("storage"));
      r.onsuccess=()=>resolve(r.result);
    });
    try{
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction("device",action==="get"?"readonly":"readwrite");
        const s=tx.objectStore("device");
        const op=action==="put"?s.put(keys,"current"):action==="get"?s.get("current"):s.delete("current");
        tx.oncomplete=()=>resolve(op.result);
        tx.onabort=()=>reject(tx.error);
      });
    }finally{db.close();}
  }
  async function importKey(input){
    const value=input.replace(/\s/g,"");
    if(!/^HD1-[a-zA-Z0-9_-]{43}$/.test(value))throw Error("鍵の形式を確認してください。");
    const encoded=value.slice(4).replace(/-/g,"+").replace(/_/g,"/")+"=";
    const raw=atob(encoded);
    if(btoa(raw)!==encoded)throw Error("鍵の形式を確認してください。");
    const base=await crypto.subtle.importKey("raw",Uint8Array.from(raw,c=>c.charCodeAt(0)),"HKDF",false,["deriveKey"]);
    const make=(info,usages)=>crypto.subtle.deriveKey(
      {name:"HKDF",hash:"SHA-256",salt:bytes("hiden-checker/book/v1"),info:bytes(info)},
      base,{name:"AES-GCM",length:256},false,usages);
    return {pages:await make("pages",["decrypt"]),data:await make("data",["encrypt","decrypt"])};
  }
  async function readBook(keys){
    let data;
    try{
      const res=await fetch("assets/folio.pack",{cache:"no-cache",credentials:"omit",redirect:"error"});
      if(!res.ok)throw Error();
      data=new Uint8Array(await res.arrayBuffer());
    }catch{throw Error("本を読み込めません。オンラインでアプリを更新してからお試しください。");}
    let source;
    try{
      source=await crypto.subtle.decrypt({name:"AES-GCM",iv:data.subarray(0,12),additionalData:bytes("pages")},
        keys.pages,data.subarray(12));
    }catch{throw Error("この鍵では開けません。鍵とアプリのバージョンをご確認ください。");}
    const url=URL.createObjectURL(new Blob([source],{type:"text/javascript"}));
    try{return (await import(url)).default;}
    catch{throw Error("本を開けません。アプリを更新してもう一度お試しください。");}
    finally{URL.revokeObjectURL(url);}
  }
  function promptKey(){
    const d=document.createElement("dialog");
    d.id="book-gate";
    d.setAttribute("aria-labelledby","book-title");
    d.innerHTML=`<form method="dialog"><h2 id="book-title" class="gate-title"><img src="assets/book.svg" width="26" height="26" alt="">本を開く</h2><button aria-label="閉じる">×</button></form>
    <div class="gate-body">
      <label for="book-key">専用の鍵を貼り付ける</label>
      <input id="book-key" type="password" placeholder="HD1- から始まる鍵" autocomplete="off" aria-label="鍵" maxlength="128" autocorrect="off" autocapitalize="off" spellcheck="false">
      <div><label><input type="checkbox">この端末で鍵を覚える</label><p class="gate-note">このブラウザを使う人も開けるようになります。自分専用の端末でのみオンにしてください。</p></div>
      <input type="file" hidden accept=".txt,text/plain">
      <button type="button" class="small-btn primary" data-apply>開く</button>
      <button type="button" class="small-btn" data-unseal>鍵ファイルを選ぶ</button>
      <p class="gate-error" role="alert"></p>
    </div>`;
    document.body.appendChild(d);
    const file=d.querySelector("input[type=file]"),text=d.querySelector("input[type=password]");
    const attempt=async value=>{
      if(pending)return;
      const remember=d.querySelector("input[type=checkbox]").checked;
      text.value="";
      await launch(d,()=>importKey(value),remember,false);
    };
    d.querySelector("[data-unseal]").onclick=()=>file.click();
    file.onchange=async()=>{
      const f=file.files[0];
      file.value="";
      if(!f)return;
      if(f.size>512){d.querySelector(".gate-error").textContent="専用の鍵ファイルを選んでください。";return;}
      try{await attempt(await f.text());}
      catch{d.querySelector(".gate-error").textContent="ファイルを読み取れません。";}
    };
    d.querySelector("[data-apply]").onclick=()=>attempt(text.value);
    text.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing)attempt(text.value);};
    d.onclose=()=>{d.remove();if(gate===d)gate=null;};
    d.showModal();
    return d;
  }
  async function launch(d,get,remember,saved){
    pending=true;
    const busy=flag=>{
      for(const el of d.querySelectorAll(".gate-body button,input"))el.disabled=flag;
      d.setAttribute("aria-busy",String(flag));
    };
    const error=d.querySelector(".gate-error");
    busy(true);error.textContent="";
    let keys,open;
    try{
      keys=await get();
      open=await readBook(keys);
      if(!d.open||screen!=="home")return;
      if(!saved&&remember){
        try{await device("put",keys);}
        catch{remember=false;toast("鍵を保存できないため、今回は一時的に開きます。");}
      }
      if(!d.open||screen!=="home")return;
      d.close();
      const controller=new AbortController();
      const end=()=>{
        if(controller.signal.aborted)return;
        controller.abort();active=null;
        renderHome();book.focus({preventScroll:true});
      };
      const lock=async()=>{
        if(remember)await device("delete");
        channel?.postMessage("lock");end();
      };
      active={end};
      screen="book";
      try{await open({key:keys.data,remember,signal:controller.signal,end,lock});}
      catch{end();toast("本を開けません。ブラウザを更新して、もう一度お試しください。");}
    }catch(err){
      if(d.open)error.textContent=err.message||"本を開けません。";
    }finally{pending=false;busy(false);}
  }
  book.addEventListener("click",async()=>{
    if(screen!=="home"||pending||active||gate?.open)return;
    if(!window.isSecureContext||!crypto.subtle){
      toast("本を開くには HTTPS 対応のブラウザが必要です。");return;
    }
    pending=true;
    const keys=await device("get").catch(()=>null);
    pending=false;
    if(screen!=="home")return;
    gate=promptKey();
    if(keys)await launch(gate,()=>keys,true,true);
  });
  window.addEventListener("pagehide",()=>{gate?.close();active?.end();});
})();
