"use strict";
// ピンチ操作だけを止め、1本指のスクロール、タップ連打と画像プレビューは残す。
for(const event of ["gesturestart","gesturechange"]){
  document.addEventListener(event,e=>e.preventDefault(),{passive:false});
}
document.addEventListener("touchmove",e=>{
  if(e.touches.length>1)e.preventDefault();
},{passive:false});
document.addEventListener("wheel",e=>{
  if(e.ctrlKey)e.preventDefault();
},{passive:false});
document.addEventListener("keydown",e=>{
  if((e.ctrlKey||e.metaKey)&&!e.altKey&&["=","+","-","0","Add","Subtract"].includes(e.key))e.preventDefault();
});

const AppInstall=(()=>{
  let prompt=null,registration=null,ready=false,failed=false,updating=false;
  const standalone=matchMedia("(display-mode: standalone)");
  let installed=!!navigator.standalone;
  const supported=window.isSecureContext&&"serviceWorker" in navigator&&location.protocol!=="file:";
  function refresh(){
    const status=document.getElementById("offline-state");
    if(!status)return;
    const access=status.closest(".app-access");
    access.querySelector("[data-install]").hidden=installed||standalone.matches||!supported;
    const action=access.querySelector("[data-update]");
    action.hidden=!registration?.waiting||!navigator.serviceWorker?.controller;
    action.disabled=updating;
    status.textContent=ready?(navigator.onLine?"オフラインでも使えます":"オフラインで使用中"):
      failed?"オフラインの準備ができませんでした":supported?"オフラインの準備中…":"";
    status.classList.toggle("ready",ready);
  }
  function instructions(){
    const guide=document.getElementById("guide");
    guide.querySelector("h2").textContent="ホーム画面に追加";
    guide.querySelector(".guideBody").innerHTML=`<div class="install-help">
      <img src="assets/apple-touch-icon.png" alt="" width="76" height="76">
      <p><b>iPhone・iPad</b><br>Safariの共有ボタンから「ホーム画面に追加」を選びます。「Webアプリとして開く」があればオンにして「追加」を押します。</p>
      <p><b>Android・パソコン</b><br>Chromeなどのメニューで「ホーム画面に追加」または「アプリをインストール」を選びます。</p>
      <p>初回はネットにつないで「オフラインでも使えます」と表示されるまでお待ちください。画像の読み取りも端末内で動作します。</p>
      <p class="note">ブラウザとホーム画面のアプリで履歴が別になることがあります。追加前に「バックアップ」で履歴を保存しておくと、アプリに復元できます。</p>
    </div>`;
    guide.showModal();guide.scrollTop=0;
  }
  window.addEventListener("beforeinstallprompt",event=>{
    event.preventDefault();prompt=event;refresh();
  });
  window.addEventListener("appinstalled",()=>{installed=true;prompt=null;refresh();});
  for(const type of ["online","offline"])window.addEventListener(type,refresh);
  document.addEventListener("click",async e=>{
    if(e.target.closest("[data-install]")){
      if(!prompt)return instructions();
      const event=prompt;prompt=null;
      try{await event.prompt();await event.userChoice;}
      catch{instructions();}
    }
    // 自動リロードで診断中の入力を消さない。ホームで更新を選んだタブだけ再読み込みする。
    if(e.target.closest("[data-update]")&&registration?.waiting){
      updating=true;refresh();
      registration.waiting.postMessage("activate");
    }
  });
  if(supported){
    const sw=navigator.serviceWorker;
    sw.addEventListener("controllerchange",()=>{
      if(updating&&document.querySelector(".home"))location.reload();
      else{updating=false;refresh();}
    });
    sw.register("./sw.js",{scope:"./",updateViaCache:"none"}).then(reg=>{
      registration=reg;
      function track(){
        const worker=reg.installing;
        worker?.addEventListener("statechange",()=>{
          if(worker.state==="redundant"&&!reg.active)failed=true;
          refresh();
        });
        refresh();
      }
      reg.addEventListener("updatefound",track);
      track();
      return sw.ready;
    }).then(()=>{ready=true;refresh();}).catch(()=>{failed=true;refresh();});
  }
  return {refresh};
})();
