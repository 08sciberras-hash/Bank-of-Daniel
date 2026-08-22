(()=>{
const URL="https://yfkbacnbprdmduymjjor.supabase.co";
const KEY="sb_publishable_HRLQSpf6osRgRiGdCC8QnA_ZGzKXknT";
const sb=window.supabase.createClient(URL,KEY);
let user=null,busy=false,pushTimer=null;

const META_KEY="bankCloudMetaV2";
const loadMeta=()=>{try{return JSON.parse(localStorage.getItem(META_KEY)||"{}")}catch{return {}}};
const saveMeta=m=>localStorage.setItem(META_KEY,JSON.stringify(m));
const localState=()=>window.bankExportState?window.bankExportState():null;

function injectUI(){
 const css=document.createElement("style");
 css.textContent=`
 #cloudBtn{border:1px solid #30343c;background:#171a1d;color:#f5f7fa;border-radius:12px;padding:0 13px;min-height:44px;font-size:13px;white-space:nowrap}
 #cloudBtn.ok{border-color:#55d98b;color:#7cf0aa}
 .cloud-panel{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.72);display:none;align-items:flex-end;justify-content:center}
 .cloud-panel.open{display:flex}
 .cloud-sheet{width:min(620px,100%);background:#171a1d;color:#f5f7fa;border-radius:24px 24px 0 0;padding:18px;padding-bottom:max(24px,env(safe-area-inset-bottom));max-height:92%;overflow:auto}
 .cloud-sheet input{display:block;width:100%;max-width:100%;min-width:0;height:50px;min-height:50px;margin:6px 0 12px;background:#101214;border:1px solid #30343c;border-radius:13px;color:#fff;padding:0 14px;font-size:16px;line-height:1.2;outline:none}
 .cloud-sheet input:focus{border-color:#55d98b}
 .cloud-sheet input:focus-visible,.cloud-sheet button:focus-visible{outline:2px solid #7cf0aa;outline-offset:2px}
 .cloud-row{display:flex;gap:8px;flex-wrap:wrap}
 .cloud-sheet button{border:1px solid #30343c;background:#202428;color:#fff;border-radius:12px;padding:0 14px;min-height:44px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;touch-action:manipulation}
 .cloud-sheet button:active{transform:translateY(1px)}
 .cloud-sheet .primary{background:#55d98b;color:#0b1710;border-color:#55d98b}
 .cloud-muted{color:#a7adb7;font-size:13px}
 .cloud-head{display:flex;justify-content:space-between;align-items:center;gap:12px}
 .cloud-head h2{margin:0}
 .cloud-hidden{display:none!important}
 @media(max-width:560px){.cloud-row button{flex:1 1 140px}.cloud-sheet{padding-left:16px;padding-right:16px}}
 @media(hover:hover) and (pointer:fine){.cloud-sheet button:hover,#cloudBtn:hover{filter:brightness(1.08)}}`;
 document.head.appendChild(css);

 const panel=document.createElement("div");
 panel.id="cloudPanel";panel.className="cloud-panel";
 panel.innerHTML=`<div class="cloud-sheet">
   <div class="cloud-head"><h2>Cloud Sync</h2><button id="cloudClose" type="button">Close</button></div>
   <div id="cloudOut">
     <p class="cloud-muted">Use the same account on your iPhone and desktop. This is the same Supabase account system used by The Compendium.</p>
     <input id="cloudEmail" name="bank-cloud-email" type="email" autocomplete="username" inputmode="email" placeholder="Email">
     <input id="cloudPass" name="bank-cloud-password" type="password" autocomplete="current-password" placeholder="Password">
     <div class="cloud-row"><button class="primary" id="cloudSignIn" type="button">Sign in</button><button id="cloudSignUp" type="button">Create account</button></div>
   </div>
   <div id="cloudIn" class="cloud-hidden">
     <p>Signed in as <strong id="cloudWho"></strong></p>
     <p id="cloudStatus" class="cloud-muted">Ready.</p>
     <div class="cloud-row"><button class="primary" id="cloudNow" type="button">Sync now</button><button id="cloudSignOut" type="button">Sign out</button></div>
   </div>
   <p id="cloudAuthStatus" class="cloud-muted"></p>
 </div>`;
 document.body.appendChild(panel);

 cloudBtn.addEventListener("click",()=>panel.classList.add("open"));
 cloudClose.addEventListener("click",()=>panel.classList.remove("open"));
 panel.addEventListener("click",e=>{if(e.target===panel)panel.classList.remove("open")});
 cloudSignIn.addEventListener("click",signIn);
 cloudSignUp.addEventListener("click",signUp);
 cloudSignOut.addEventListener("click",signOut);
 cloudNow.addEventListener("click",sync);
}

async function fetchRemote(){
 const {data,error}=await sb.from("bank_savings").select("payload,updated_at").eq("user_id",user.id).maybeSingle();
 if(error)throw error;
 return data;
}

async function pushCurrent(){
 if(!user||busy||!navigator.onLine)return;
 const state=localState();if(!state)return;
 busy=true;
 try{
   const {data,error}=await sb.from("bank_savings")
     .upsert({user_id:user.id,payload:state},{onConflict:"user_id"})
     .select("updated_at").single();
   if(error)throw error;
   const m=loadMeta();
   m.lastRemoteUpdated=new Date(data.updated_at).getTime();
   m.lastSyncedLocalModified=Number(state.modifiedAt)||0;
   saveMeta(m);
   cloudBtn.classList.add("ok");cloudBtn.textContent="Synced";
   if(window.cloudStatus)cloudStatus.textContent="Synced.";
 }catch(e){
   console.error(e);
   if(window.cloudStatus)cloudStatus.textContent="Sync failed. Your local data is still safe.";
 }finally{busy=false}
}

async function pullRemote(remote){
 if(!remote?.payload||!window.bankImportState)return;
 window.bankImportState(remote.payload);
 const m=loadMeta();
 m.lastRemoteUpdated=new Date(remote.updated_at).getTime();
 m.lastSyncedLocalModified=Number(remote.payload.modifiedAt)||Number(localStorage.getItem("bankModifiedAt")||0);
 saveMeta(m);
 cloudBtn.classList.add("ok");cloudBtn.textContent="Synced";
}

async function sync(){
 if(!user||busy||!navigator.onLine)return;
 busy=true;
 if(window.cloudStatus)cloudStatus.textContent="Syncing…";
 try{
   const remote=await fetchRemote();
   const local=localState();
   const m=loadMeta();
   if(!remote){
     busy=false;
     await pushCurrent();
     return;
   }

   const remoteUpdated=new Date(remote.updated_at).getTime();
   const remoteModified=Number(remote.payload?.modifiedAt)||0;
   const localModified=Number(local?.modifiedAt)||0;
   const lastRemote=Number(m.lastRemoteUpdated)||0;
   const lastLocal=Number(m.lastSyncedLocalModified)||0;

   if(!lastRemote){
     const localHasData=(Number(local?.saved)||0)!==0 || (Number(local?.goal)||10000)!==10000 || (local?.deposits||[]).length>0;
     if(!localHasData || remoteModified>=localModified){
       await pullRemote(remote);
     }else{
       busy=false;await pushCurrent();return;
     }
   }else{
     const remoteChanged=remoteUpdated>lastRemote;
     const localChanged=localModified>lastLocal;
     if(remoteChanged&&localChanged){
       if(remoteModified>localModified)await pullRemote(remote);
       else {busy=false;await pushCurrent();return}
     }else if(remoteChanged){
       await pullRemote(remote);
     }else if(localChanged){
       busy=false;await pushCurrent();return;
     }
   }
   if(window.cloudStatus)cloudStatus.textContent="Synced.";
   cloudBtn.classList.add("ok");cloudBtn.textContent="Synced";
 }catch(e){
   console.error(e);
   if(window.cloudStatus)cloudStatus.textContent="Sync failed. Your local data is still safe.";
 }finally{busy=false}
}

async function authUI(){
 const {data:{session}}=await sb.auth.getSession();
 user=session?.user||null;
 cloudOut.classList.toggle("cloud-hidden",!!user);
 cloudIn.classList.toggle("cloud-hidden",!user);
 if(user){
   cloudWho.textContent=user.email||"";
   cloudBtn.classList.add("ok");
   cloudBtn.textContent="Sync";
   await sync();
 }else{
   cloudBtn.textContent="Sync";
   cloudBtn.classList.remove("ok");
 }
}

async function signIn(){
 cloudAuthStatus.textContent="Signing in…";
 const {error}=await sb.auth.signInWithPassword({email:cloudEmail.value.trim(),password:cloudPass.value});
 cloudAuthStatus.textContent=error?error.message:"";
 if(!error)await authUI();
}
async function signUp(){
 cloudAuthStatus.textContent="Creating account…";
 const {data,error}=await sb.auth.signUp({email:cloudEmail.value.trim(),password:cloudPass.value});
 cloudAuthStatus.textContent=error?error.message:(data.session?"Account created.":"Account created — check your email if confirmation is required.");
 if(!error)await authUI();
}
async function signOut(){
 await sb.auth.signOut();
 user=null;
 await authUI();
}

window.addEventListener("bank-local-change",()=>{
 if(!user)return;
 clearTimeout(pushTimer);
 cloudBtn.textContent="Syncing…";
 cloudBtn.classList.remove("ok");
 pushTimer=setTimeout(()=>pushCurrent(),900);
});

window.addEventListener("load",async()=>{
 injectUI();
 await authUI();
 setInterval(()=>{if(user&&!busy&&document.visibilityState==="visible")sync()},8000);
 document.addEventListener("visibilitychange",()=>{if(user&&document.visibilityState==="visible")sync()});
});
})();