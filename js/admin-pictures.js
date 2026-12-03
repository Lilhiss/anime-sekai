// Admin pictures (2026-12-02): "Scene pictures" in the admin panel, plus picture tools on the Characters screen.
// Moved here from the old Question Generator admin tool (v128) so everything lives in one place.
// NOT loaded for players: js/admin-stub.js loads it after admin.js and admin-shell.js.
// admin-shell.js lists Scene pictures in its sidebar and calls window.pixOpen(section).
(function(){
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const BUCKET='scene-images';
const PUB=SUPABASE_URL+'/storage/v1/object/public/'+BUCKET+'/';
const pubUrl=k=>PUB+k;
const keyOf=u=>u&&u.startsWith(PUB)?u.slice(PUB.length):null;
const TENRAI='https://api.tenrai.org/v1';  // MyAnimeList data (Jikan v4-compatible)
const ANILIST='https://graphql.anilist.co';
const SCENE_Q='Which anime is this scene from?';
const today=()=>new Date().toISOString().slice(0,10);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const slug=s=>String(s||'x').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,48)||'x';
const spin='<span class="pix-spin"></span>';

/* ── styles ── */
const css=`
.pix-wrap{display:flex;flex-direction:column;gap:14px}
.pix-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.pix-sel,.pix-in,.pix-ta{background:#ffffff0a;border:1.5px solid #ffffff1a;border-radius:12px;color:#EEEFF6;font:700 13px 'Nunito',sans-serif;padding:9px 12px;outline:0}
.pix-sel{min-width:220px;border-radius:99px;padding:9px 14px}
.pix-selwrap{position:relative;display:inline-flex;align-items:center}.pix-selwrap .pix-sel{padding-right:58px}
.pix-x{position:absolute;right:30px;top:50%;transform:translateY(-50%);width:22px;height:22px;border:0;border-radius:50%;background:#ffffff14;color:#c3caf0;font-size:15px;line-height:1;cursor:pointer;display:none;align-items:center;justify-content:center;padding:0}
.pix-x:hover{background:#ffffff26;color:#EEEFF6}.pix-sel option{background:#242b5d}
.pix-in{flex:1;min-width:180px}.pix-ta{width:100%;min-height:64px;resize:vertical;line-height:1.5}
.pix-sel:focus,.pix-in:focus,.pix-ta:focus{border-color:#F6C98E80}
.pix-status{font-size:13px;font-weight:700;color:#c3caf0;min-height:18px}
.pix-status b{color:#EEEFF6}.pix-ok{color:#4ade80}.pix-bad{color:#f87171}.pix-warn{color:#fbbf24}
.pix-note{font-size:12px;font-weight:700;color:#c3caf0;line-height:1.55}
.pix-label{font:900 11px 'Nunito',sans-serif;letter-spacing:.06em;color:#c3caf0;margin-bottom:6px}
.pix-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:12px}
.pix-grid.wide{grid-template-columns:repeat(auto-fill,minmax(210px,1fr))}
.pix-card{position:relative;border-radius:14px;overflow:hidden;background:#1f2657;border:2px solid #ffffff14;cursor:pointer;display:flex;flex-direction:column;transition:border-color .15s,transform .15s}
.pix-card:hover{border-color:#F6C98E80;transform:translateY(-2px)}
.pix-card.sel{border-color:#F6C98E}
.pix-card .im{aspect-ratio:2/3;background:#ffffff08;display:block;width:100%;object-fit:cover}
.pix-grid.wide .pix-card .im{aspect-ratio:16/9}
.pix-card .nm{padding:7px 9px;font:800 12px 'Nunito',sans-serif;color:#EEEFF6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pix-card .sub{padding:0 9px 8px;font:700 11px 'Nunito',sans-serif;color:#c3caf0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pix-badge{position:absolute;top:7px;left:7px;padding:3px 8px;border-radius:99px;font:900 10px 'Nunito',sans-serif;color:#1f2657;background:#EEEFF6}
.pix-badge.bad{background:#f87171}.pix-badge.warn{background:#fbbf24}.pix-badge.new{background:#4ade80}.pix-badge.pend{background:#c4b5fd}
.pix-card.broken .im{opacity:.25}
.pix-tick{position:absolute;top:7px;right:7px;width:24px;height:24px;border-radius:8px;background:#1f2657cc;border:2px solid #ffffff40;display:flex;align-items:center;justify-content:center;color:#1f2657;font-size:14px}
.pix-card.sel .pix-tick{background:#F6C98E;border-color:#F6C98E}
.pix-acts{display:flex;gap:4px;padding:0 6px 7px}
.pix-acts button{flex:1;border:0;border-radius:8px;background:#ffffff0d;color:#EEEFF6;font:800 11px 'Nunito',sans-serif;padding:6px 0;cursor:pointer}
.pix-acts button:hover{background:#ffffff1c}.pix-acts button.red{color:#f87171}
.pix-zoombtn{position:absolute;top:7px;right:7px;width:26px;height:26px;border-radius:8px;border:0;background:#1f2657cc;color:#EEEFF6;cursor:pointer;display:flex;align-items:center;justify-content:center}
.pix-sticky{position:sticky;bottom:0;z-index:5;display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:12px 16px;border-radius:16px;background:#2b336b;border:1.5px solid #ffffff1a;box-shadow:0 -6px 24px #0006}
.pix-sticky .grow{flex:1}
.pix-modal{position:fixed;inset:0;z-index:10050;background:#0b0f2bcc;display:flex;align-items:center;justify-content:center;padding:20px}
.pix-box{width:100%;max-width:720px;max-height:90vh;overflow:auto;border-radius:20px;background:#242b5d;border:1.5px solid #ffffff1a;padding:20px;display:flex;flex-direction:column;gap:14px}
.pix-box h3{font:400 20px 'Lilita One',cursive;color:#EEEFF6;display:flex;align-items:center;gap:8px}
.pix-box h3 .x{margin-left:auto;border:0;background:#ffffff0f;color:#EEEFF6;width:32px;height:32px;border-radius:10px;cursor:pointer;font-size:18px}
.pix-pick{display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:10px}
.pix-pick button{border:2px solid #ffffff14;border-radius:12px;overflow:hidden;background:#1f2657;padding:0;cursor:pointer;display:flex;flex-direction:column}
.pix-pick button:hover{border-color:#F6C98E}.pix-pick button.cur{border-color:#4ade80}
.pix-pick img{width:100%;aspect-ratio:2/3;object-fit:cover;display:block}
.pix-pick span{padding:5px 7px;font:800 11px 'Nunito',sans-serif;color:#EEEFF6;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pix-pick em{display:block;padding:0 7px 6px;margin-top:-3px;font:700 10px 'Nunito',sans-serif;font-style:normal;color:#c3caf0;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pix-pick em.ok{color:#4ade80}.pix-pick button.ok{border-color:#4ade8066}
.pix-drop{display:flex;align-items:center;gap:10px;padding:14px;border-radius:14px;border:2px dashed #ffffff26;color:#c3caf0;font:700 12px 'Nunito',sans-serif;cursor:pointer}
.pix-drop.over{border-color:#F6C98E;background:#F6C98E10}.pix-drop i{font-size:22px}
.pix-crop{position:relative;width:300px;height:450px;margin:0 auto;overflow:hidden;border-radius:14px;background:#000;cursor:grab;touch-action:none}
.pix-crop.drag{cursor:grabbing}.pix-crop img{position:absolute;left:0;top:0;max-width:none;user-select:none;pointer-events:none}
.pix-zoomrow{display:flex;align-items:center;gap:10px;justify-content:center;color:#c3caf0}.pix-zoomrow input{width:220px}
.pix-full img{max-width:100%;max-height:78vh;display:block;margin:0 auto;border-radius:12px}
.pix-toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%) translateY(20px);opacity:0;pointer-events:none;z-index:10100;display:flex;align-items:center;gap:12px;padding:12px 18px;border-radius:99px;background:#EEEFF6;color:#1f2657;font:800 13px 'Nunito',sans-serif;box-shadow:0 10px 30px #0008;transition:.2s}
.pix-toast.show{opacity:1;transform:translateX(-50%);pointer-events:auto}.pix-toast.err{background:#f87171}
.pix-toast button{border:0;border-radius:99px;background:#1f2657;color:#EEEFF6;font:900 12px 'Nunito',sans-serif;padding:6px 12px;cursor:pointer}
.pix-spin{display:inline-block;width:12px;height:12px;border:2px solid #ffffff40;border-top-color:#F6C98E;border-radius:50%;animation:pixspin .7s linear infinite;vertical-align:-1px;margin-right:4px}
@keyframes pixspin{to{transform:rotate(360deg)}}
.pix-tgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:12px;width:100%}
.pix-tcard{display:flex;flex-direction:column;border:2px solid #ffffff12;border-radius:14px;overflow:hidden;background:#1f2657;padding:0;cursor:pointer;text-align:left;font-family:inherit;transition:border-color .15s,transform .15s}
.pix-tcard:hover{border-color:#F6C98E80;transform:translateY(-2px)}
.pix-tcard .pt{display:flex;align-items:center;justify-content:center;aspect-ratio:2/3;background:#ffffff08 center/cover no-repeat;color:#c3caf066;font-size:26px}
.pix-tcard .nm{padding:7px 9px 2px;font:800 12px 'Nunito',sans-serif;color:#EEEFF6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pix-tcard .ct{padding:0 9px 8px;font:800 11px 'Nunito',sans-serif;color:#c3caf0}.pix-tcard .ct.zero{color:#f87171}
.admin-filter.on{border-color:#F6C98E!important;color:#F6C98E!important;background:#F6C98E14!important}
.pix-tlabel{font:900 11px 'Nunito',sans-serif;letter-spacing:.06em;color:#c3caf0;margin:4px 0 10px;width:100%}
`;
const st=document.createElement('style');st.textContent=css;document.head.appendChild(st);

/* ── shared helpers ── */
let toastT=null;
function toast(msg,o={}){
  let t=$('pixToast');if(!t){t=document.createElement('div');t.id='pixToast';t.className='pix-toast';document.body.appendChild(t);}
  clearTimeout(toastT);
  t.className='pix-toast show'+(o.err?' err':'');
  t.innerHTML='<span>'+msg+'</span>'+(o.undo?'<button>Undo</button>':'');
  if(o.undo)t.querySelector('button').onclick=async()=>{clearTimeout(toastT);t.innerHTML='<span>Undoing…</span>';try{await o.undo();toast('Undone.');}catch(e){toast('Undo failed: '+esc(e.message||e),{err:1});}};
  toastT=setTimeout(()=>{t.className='pix-toast'+(o.err?' err':'');},o.undo?10000:(o.err?6000:3200));
}
// Admin PIN lock: writes wait until the panel is unlocked (same lock as the rest of the admin panel).
const gate=()=>new Promise(r=>{if(typeof requireAdminUnlock==='function')requireAdminUnlock(()=>r());else r();});
const logAct=(action,target,details)=>{try{sb.rpc('admin_log',{p_action:action,p_target:target||null,p_details:details||null,p_category:'questions',p_undo:null});}catch(e){}};
// Copy rows into questions_backup before changing or deleting them.
async function backup(ids,label){
  if(!ids.length)return;
  for(let i=0;i<ids.length;i+=200){
    const {data,error}=await sb.from('questions').select('*').in('id',ids.slice(i,i+200));
    if(error)throw new Error('Backup failed: '+error.message);
    const rows=(data||[]).map(r=>{const c={...r};delete c.updated_at;c.batch_label=label;return c;});
    if(rows.length){const {error:e2}=await sb.from('questions_backup').insert(rows);if(e2)throw new Error('Backup failed: '+e2.message);}
  }
}
async function fetchRetry(url,opts,tries=3){
  for(let a=0;;a++){
    const r=await fetch(url,opts);
    if(![429,502,503,504].includes(r.status)||a>=tries)return r;
    await sleep(Math.min(8000,600*Math.pow(2,a)));
  }
}
async function getJSON(url){let r;try{r=await fetchRetry(url);}catch(e){throw new Error('Couldn’t reach MyAnimeList. Check your connection, or paste a picture link / upload a file below.');}if(!r.ok)throw new Error('MyAnimeList lookup failed ('+r.status+')');return r.json();}
let topicsCache=null;
async function topics(){
  if(topicsCache)return topicsCache;
  const {data,error}=await sb.from('topics').select('name').eq('type','anime').eq('status','approved');
  if(error)throw new Error(error.message);
  topicsCache=(data||[]).map(r=>r.name).sort((a,b)=>a.localeCompare(b));
  return topicsCache;
}
async function fillTopics(sel,ph){
  const cur=sel.value;const list=await topics();
  sel.innerHTML='<option value="">'+ph+'</option>'+list.map(t=>'<option'+(t===cur?' selected':'')+'>'+esc(t)+'</option>').join('');
}
async function pagedRows(build){let out=[],from=0;while(true){const {data,error}=await build().range(from,from+999);if(error)throw new Error(error.message);out=out.concat(data||[]);if(!data||data.length<1000)break;from+=1000;}return out;}
function closeModal(){const m=$('pixModal');if(m)m.remove();}
function modal(title,icon,body,wide){
  closeModal();
  const m=document.createElement('div');m.id='pixModal';m.className='pix-modal';
  m.innerHTML='<div class="pix-box" style="'+(wide?'max-width:980px':'')+'"><h3><i class="ti '+icon+'"></i> '+title+'<button class="x" data-x>&times;</button></h3>'+body+'</div>';
  m.addEventListener('click',e=>{if(e.target===m||e.target.closest('[data-x]'))closeModal();});
  document.body.appendChild(m);return m.querySelector('.pix-box');
}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('pixModal'))closeModal();});
function zoom(url,label){modal(esc(label||'Picture'),'ti-photo','<div class="pix-full"><img src="'+esc(url)+'" alt=""></div>',true);}
window.pixZoom=zoom;
// The PIN pop-up lives inside the page container (stacked at layer 1), so it fell behind the picker.
// Lift it to the top of the page so it always shows above the admin pop-ups.
(function(){const u=document.getElementById('adminUnlockModal');if(u&&u.parentElement!==document.body)document.body.appendChild(u);})();
const testImg=u=>new Promise(res=>{if(!u)return res(null);const i=new Image();const t=setTimeout(()=>{i.src='';res(null);},12000);i.onload=()=>{clearTimeout(t);res(i.naturalWidth>0?{w:i.naturalWidth,h:i.naturalHeight}:null);};i.onerror=()=>{clearTimeout(t);res(null);};i.referrerPolicy='no-referrer';i.src=u;});

/* ── crop to 2:3 (460 × 690 WebP) ── */
const OUT_W=460,OUT_H=690,FR_W=300,FR_H=450;
function crop(blob,host){
  return new Promise(async resolve=>{
    let bmp;try{bmp=await createImageBitmap(blob);}catch(e){toast('Could not read that image file.',{err:1});return resolve(null);}
    const url=URL.createObjectURL(blob),kids=[...host.children].slice(1);kids.forEach(k=>k.style.display='none');
    const s=document.createElement('div');s.style.cssText='display:flex;flex-direction:column;gap:12px';
    s.innerHTML='<div class="pix-note">Drag to frame the character. Scroll or use the slider to zoom. Saved at '+OUT_W+' × '+OUT_H+'.</div><div class="pix-crop"><img alt="" draggable="false" src="'+url+'"></div><div class="pix-zoomrow"><i class="ti ti-zoom-out"></i><input type="range" min="1" max="4" step="0.01" value="1"><i class="ti ti-zoom-in"></i></div><div class="pix-bar" style="justify-content:flex-end"><button class="adm-btn" data-cc>Cancel</button><button class="adm-btn pri" data-cs><i class="ti ti-crop"></i> Crop &amp; save</button></div>';
    host.appendChild(s);
    const fr=s.querySelector('.pix-crop'),im=fr.querySelector('img'),zr=s.querySelector('input');
    const W=bmp.width,H=bmp.height,base=Math.max(FR_W/W,FR_H/H);
    if(W<OUT_W*.6)s.querySelector('.pix-note').insertAdjacentHTML('beforeend','<br><span class="pix-warn">This picture is only '+W+' × '+H+', so it will look soft.</span>');
    let z=1,x=0,y=0;const sc=()=>base*z;
    const clamp=()=>{const k=sc();x=Math.min(0,Math.max(FR_W-W*k,x));y=Math.min(0,Math.max(FR_H-H*k,y));};
    const paint=()=>{clamp();const k=sc();im.style.width=W*k+'px';im.style.height=H*k+'px';im.style.transform='translate('+x+'px,'+y+'px)';};
    x=(FR_W-W*sc())/2;y=H*sc()>FR_H?0:(FR_H-H*sc())/2;paint();
    const zoomAt=(nz,cx,cy)=>{nz=Math.max(1,Math.min(4,nz));const s0=sc();z=nz;const s1=sc();x=cx-(cx-x)*s1/s0;y=cy-(cy-y)*s1/s0;zr.value=z;paint();};
    zr.addEventListener('input',()=>zoomAt(+zr.value,FR_W/2,FR_H/2));
    fr.addEventListener('wheel',ev=>{ev.preventDefault();const r=fr.getBoundingClientRect();zoomAt(z*(ev.deltaY<0?1.08:1/1.08),ev.clientX-r.left,ev.clientY-r.top);},{passive:false});
    let drag=null;
    fr.addEventListener('pointerdown',ev=>{drag={px:ev.clientX,py:ev.clientY,x,y};fr.setPointerCapture(ev.pointerId);fr.classList.add('drag');});
    fr.addEventListener('pointermove',ev=>{if(!drag)return;x=drag.x+ev.clientX-drag.px;y=drag.y+ev.clientY-drag.py;paint();});
    const end=()=>{drag=null;fr.classList.remove('drag');};fr.addEventListener('pointerup',end);fr.addEventListener('pointercancel',end);
    const done=v=>{s.remove();kids.forEach(k=>k.style.display='');URL.revokeObjectURL(url);resolve(v);};
    s.querySelector('[data-cc]').onclick=ev=>{ev.stopPropagation();done(null);};
    s.querySelector('[data-cs]').onclick=async ev=>{
      ev.stopPropagation();const k=sc();
      const c=document.createElement('canvas');c.width=OUT_W;c.height=OUT_H;const g=c.getContext('2d');g.imageSmoothingQuality='high';
      g.drawImage(bmp,-x/k,-y/k,FR_W/k,FR_H/k,0,0,OUT_W,OUT_H);
      const out=await new Promise(r=>c.toBlob(r,'image/webp',0.84));
      if(!out){toast('Could not convert the image.',{err:1});return;}
      done(out);
    };
  });
}
async function storeCharImage(blob,topic,name){
  const key='characters/'+slug(topic)+'/'+slug(name)+'-'+Date.now().toString(36)+'.webp';
  const {error}=await sb.storage.from(BUCKET).upload(key,blob,{contentType:'image/webp',upsert:false});
  if(error)throw new Error('Upload failed: '+error.message);
  return pubUrl(key);
}

/* ── MyAnimeList character lookup (inside the show's own cast first) ── */
const nameKey=s=>String(s||'').toLowerCase().normalize('NFKD').replace(/[^a-z0-9\s]/g,' ').split(/\s+/).filter(Boolean).sort().join(' ');
const compact=s=>nameKey(s).replace(/ /g,'');
const malSearchC=new Map(),animeC=new Map(),rosterC=new Map();
async function malSearch(name){if(malSearchC.has(name))return malSearchC.get(name);const l=(await getJSON(TENRAI+'/characters?q='+encodeURIComponent(name)+'&limit=25')).data||[];malSearchC.set(name,l);return l;}
async function animeMalFor(topic){
  if(!topic)return null;if(animeC.has(topic))return animeC.get(topic);
  let id=null;
  try{const l=(await getJSON(TENRAI+'/anime?q='+encodeURIComponent(topic)+'&limit=10&sfw=true')).data||[];const k=nameKey(topic);
    const hit=l.find(a=>[a.title,a.title_english,...(a.titles||[]).map(t=>t.title)].some(t=>nameKey(t)===k))||l.find(a=>a.type==='TV')||l[0];id=hit?hit.mal_id:null;}catch(e){}
  animeC.set(topic,id);return id;
}
async function roster(aid){if(rosterC.has(aid))return rosterC.get(aid);const l=((await getJSON(TENRAI+'/anime/'+aid+'/characters')).data||[]).map(x=>x.character).filter(Boolean);rosterC.set(aid,l);return l;}
function scoreName(c,q){const t=nameKey(q).split(' ').filter(Boolean),ck=nameKey(c.name).split(' '),cq=compact(q),cc=compact(c.name);if(!cq)return 0;let s=t.filter(x=>ck.includes(x)).length*4;if(cc.includes(cq)||cq.includes(cc))s+=5;t.forEach(x=>{if(x.length>=3&&ck.some(y=>y.includes(x)||x.includes(y)))s+=2;});return s;}
const rankRoster=(list,name,n=24)=>list.map(c=>({c,s:scoreName(c,name)})).filter(x=>x.s>0).sort((a,b)=>b.s-a.s).slice(0,n).map(x=>x.c);
async function malIdByName(name,topic){
  const k=nameKey(name);if(!k)return null;
  const aid=await animeMalFor(topic);
  if(aid){try{
    const list=await roster(aid),toks=k.split(' ');
    const exact=list.filter(c=>nameKey(c.name)===k);
    if(exact.length===1)return exact[0].mal_id;if(exact.length>1)return {many:exact,roster:list};
    const part=list.filter(c=>{const ck=nameKey(c.name).split(' ');return toks.every(x=>ck.includes(x))||ck.every(x=>toks.includes(x));});
    if(part.length===1)return part[0].mal_id;if(part.length>1)return {many:part,roster:list};
    return {none:true,cands:rankRoster(list,name),roster:list};
  }catch(e){}}
  const list=await malSearch(name);const exact=list.filter(c=>nameKey(c.name)===k);
  return exact.length===1?exact[0].mal_id:{many:exact.length?exact:list.slice(0,12)};
}
// Which show a MyAnimeList character is from (search results don't say, so it's looked up per character).
const showC=new Map();
function showsOf(id){if(!showC.has(id))showC.set(id,getJSON(TENRAI+'/characters/'+id+'/anime').then(j=>(j.data||[]).filter(x=>x.anime&&x.anime.title).map(x=>({id:x.anime.mal_id,t:x.anime.title,role:x.role}))).catch(()=>null));return showC.get(id);}
function pickShow(list,aid){
  if(!list)return {t:'Show unknown'};if(!list.length)return {t:'No anime listed'};
  const hit=aid&&list.find(x=>x.id===aid);if(hit)return {t:hit.t,ok:true};
  const main=list.filter(x=>!/movie|special|ova|recap|picture drama|music|commercial/i.test(x.t));
  const p=main.find(x=>x.role==='Main')||main[0]||list[0];
  return {t:p.t+(list.length>1?' +'+(list.length-1)+' more':'')};
}
async function labelShows(grid,aid){
  const q=[...grid.querySelectorAll('em[data-show]')].filter(e=>!e.dataset.done);
  const worker=async()=>{while(q.length){const e=q.shift();e.dataset.done=1;const r=pickShow(await showsOf(+e.dataset.show),aid);if(!e.isConnected)continue;e.textContent=r.t;e.title=r.t;if(r.ok){e.classList.add('ok');e.textContent='✓ '+r.t;e.closest('button').classList.add('ok');}}};
  await Promise.all(Array.from({length:3},worker));
}
const thumbOf=c=>(c.images&&((c.images.jpg&&c.images.jpg.image_url)||(c.images.webp&&c.images.webp.image_url)))||'';

/* Picture picker: MAL gallery, paste a link, save a copy, or upload + crop. onPick(url) saves it. */
async function picker({name,topic,currentUrl,onPick}){
  const box=modal('Change picture: '+esc(name),'ti-photo-edit',
    '<div class="pix-note" id="pixPkNote">Pictures from this character’s MyAnimeList gallery.</div>'+
    '<div id="pixPkSearch"></div><div class="pix-pick" id="pixPkGrid"><div class="pix-note">'+spin+'Loading pictures…</div></div>'+
    '<div class="pix-bar"><input class="pix-in" id="pixPkUrl" placeholder="…or paste a picture link"><button class="adm-btn" data-url title="Save the link as it is">Use link</button><button class="adm-btn" data-copy title="Download it, crop it and keep a copy in your storage">Save copy</button></div>'+
    '<label class="pix-drop" id="pixPkDrop"><input type="file" accept="image/*" hidden id="pixPkFile"><i class="ti ti-upload"></i><span><b>Upload a file</b> or drop one here. You’ll crop it to the card shape, then it’s saved in your storage.</span></label>'+
    '<div class="pix-status" id="pixPkSt"></div>');
  const stx=t=>{const e=$('pixPkSt');if(e)e.innerHTML=t;};
  const pick=async u=>{if(u===currentUrl){closeModal();return;}stx(spin+'Saving…');try{await onPick(u);closeModal();}catch(e){stx('<span class="pix-bad">'+esc(e.message||e)+'</span>');}};
  const doUpload=async blob=>{try{const c=await crop(blob,box);if(!c){stx('');return;}stx(spin+'Uploading…');const u=await storeCharImage(c,topic,name);await pick(u);}catch(e){stx('<span class="pix-bad">'+esc(e.message||e)+'</span>');}};
  $('pixPkFile').addEventListener('change',ev=>{const f=ev.target.files&&ev.target.files[0];if(f)doUpload(f);});
  const dz=$('pixPkDrop');
  ['dragenter','dragover'].forEach(t=>dz.addEventListener(t,ev=>{ev.preventDefault();dz.classList.add('over');}));
  ['dragleave','drop'].forEach(t=>dz.addEventListener(t,ev=>{ev.preventDefault();dz.classList.remove('over');}));
  dz.addEventListener('drop',ev=>{const f=ev.dataTransfer.files&&ev.dataTransfer.files[0];if(f&&/^image\//.test(f.type))doUpload(f);else stx('<span class="pix-bad">Drop a picture file.</span>');});
  box.addEventListener('click',async e=>{
    if(e.target.closest('[data-copy]')){
      const u=$('pixPkUrl').value.trim();if(!/^https?:\/\//.test(u)){stx('<span class="pix-bad">Paste a full picture link first.</span>');return;}
      stx(spin+'Downloading…');let blob=null;try{const r=await fetch(u,{mode:'cors',referrerPolicy:'no-referrer'});if(r.ok)blob=await r.blob();}catch(err){}
      if(!blob||!/^image\//.test(blob.type)){stx('<span class="pix-warn">That site won’t let the browser download the picture. Save it to your computer, then drop the file below.</span>');return;}
      doUpload(blob);return;
    }
    if(e.target.closest('[data-url]')){const u=$('pixPkUrl').value.trim();if(/^https?:\/\//.test(u))pick(u);else stx('<span class="pix-bad">Paste a full picture link starting with http.</span>');return;}
    const b=e.target.closest('[data-src]');if(b)pick(b.dataset.src);
  });
  const grid=$('pixPkGrid');
  try{
    let mal=await malIdByName(name,topic);
    if(typeof mal!=='number'){
      const m=mal||{};const cands=m.many||m.cands||[];const pool=m.roster||null;
      $('pixPkNote').textContent=m.many?'Several characters share this name. Pick the right one:':'No exact match in '+(topic||'MyAnimeList')+'’s cast. Search by name, or pick below:';
      $('pixPkSearch').innerHTML='<div class="pix-bar"><input class="pix-in" id="pixPkQ" value="'+esc(name)+'" placeholder="Search characters…"><button class="adm-btn" data-all>Search all of MyAnimeList</button></div>';
      const aid=await animeMalFor(topic);
      // fromCast: the list came from this show's own cast, so the show is already known.
      const paint=(l,fromCast)=>{grid.innerHTML=l.length?l.map(c=>'<button data-mal="'+c.mal_id+'"'+(fromCast?' class="ok"':'')+'><img src="'+esc(thumbOf(c))+'" alt="" loading="lazy"><span title="'+esc(c.name)+'">'+esc(c.name)+'</span>'+(fromCast?'<em class="ok">✓ '+esc(topic)+'</em>':'<em data-show="'+c.mal_id+'">Finding show…</em>')+'</button>').join(''):'<div class="pix-note">No characters match. Try part of the name.</div>';if(!fromCast)labelShows(grid,aid);};
      // No close names in the cast: show the whole cast (main characters first) so one can simply be picked.
      const firstList=cands.length||!pool?cands:pool.slice(0,60);
      paint(firstList,!!pool);
      mal=await new Promise(res=>{
        const q=$('pixPkQ');let t=null;
        q.addEventListener('input',()=>{clearTimeout(t);t=setTimeout(()=>{const v=q.value.trim();if(pool&&v)paint(rankRoster(pool,v,48),true);else if(!v)paint(firstList,!!pool);},150);});
        box.querySelector('[data-all]').addEventListener('click',async ev=>{ev.stopPropagation();const v=q.value.trim();if(!v)return;grid.innerHTML='<div class="pix-note">'+spin+'Searching…</div>';try{paint(await malSearch(v),false);}catch(err){grid.innerHTML='<div class="pix-note pix-bad">'+esc(err.message)+'</div>';}});
        grid.addEventListener('click',function f(ev){const b=ev.target.closest('[data-mal]');if(!b)return;ev.stopPropagation();grid.removeEventListener('click',f,true);$('pixPkSearch').innerHTML='';res(+b.dataset.mal);},true);
      });
      $('pixPkNote').textContent='Pictures from this character’s MyAnimeList gallery.';
      grid.innerHTML='<div class="pix-note">'+spin+'Loading pictures…</div>';
    }
    const pics=((await getJSON(TENRAI+'/characters/'+mal+'/pictures')).data||[]).map(p=>(p.jpg&&p.jpg.image_url)||(p.webp&&p.webp.image_url)).filter(Boolean);
    if(!$('pixPkGrid'))return;
    const all=[...new Set([currentUrl,...pics].filter(Boolean))];
    grid.innerHTML=all.length>1?all.map(u=>'<button class="'+(u===currentUrl?'cur':'')+'" data-src="'+esc(u)+'" title="'+(u===currentUrl?'Current picture':'Use this one')+'"><img src="'+esc(u)+'" alt="" loading="lazy" onerror="this.parentNode.remove()"></button>').join(''):'<div class="pix-note">No other pictures in this character’s gallery. Paste a link or upload a file below.</div>';
  }catch(e){if($('pixPkGrid'))grid.innerHTML='<div class="pix-note pix-bad">'+esc(e.message||e)+'</div>';}
}

/* ── Show grid: shown on empty screens so they list every show (poster, name, count); click one to open it ── */
const posterOf=t=>{try{return ((typeof ADMIN_POSTERS!=='undefined'&&ADMIN_POSTERS[t])||[])[0]||'';}catch(e){return '';}};
const countOf=(t,f)=>{try{return typeof ADMIN_TOPIC_COUNTS!=='undefined'&&ADMIN_TOPIC_COUNTS?((ADMIN_TOPIC_COUNTS[t]||{})[f]||0):null;}catch(e){return null;}};
async function showNames(){try{if(typeof ADMIN_ANIME_TOPICS!=='undefined'&&ADMIN_ANIME_TOPICS.length)return ADMIN_ANIME_TOPICS;}catch(e){}return topics();}
async function renderShowGrid(el,fmt,unit,onPick,title){
  if(!el)return;
  let list;try{list=await showNames();}catch(e){el.innerHTML='<div class="pix-note pix-bad">'+esc(e.message)+'</div>';return;}
  el.innerHTML='<div style="grid-column:1/-1;width:100%"><div class="pix-tlabel">'+esc(title||'PICK A SHOW')+' · '+list.length+'</div><div class="pix-tgrid">'+list.map(t=>{const p=posterOf(t),n=countOf(t,fmt);
    return '<button type="button" class="pix-tcard" data-show="'+esc(t)+'" title="'+esc(t)+'">'+(p?'<span class="pt" style="background-image:url(&quot;'+esc(p)+'&quot;)"></span>':'<span class="pt"><i class="ti ti-photo-off"></i></span>')+'<span class="nm">'+esc(t)+'</span>'+(n!=null?'<span class="ct'+(n?'':' zero')+'">'+n.toLocaleString()+' '+unit+'</span>':'')+'</button>';}).join('')+'</div></div>';
  el._pixPick=onPick;
  if(!el._pixHooked){el._pixHooked=true;el.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('.pix-tcard[data-show]');if(b&&el._pixPick){e.stopPropagation();el._pixPick(b.dataset.show);}});}
}

/* ════════ CHARACTERS SCREEN: picture tools ════════
   "Change picture" in the character edit window, and "Check pictures" on the Characters screen. */
window.pixCeChange=function(){
  const name=($('ceAnswer')||{}).value||'',topic=($('ceTopic')||{}).value||'',cur=($('ceMediaUrl')||{}).value||'';
  picker({name:name.trim()||'Character',topic,currentUrl:cur.trim(),onPick:async u=>{
    $('ceMediaUrl').value=u;if(typeof ceImagePreview==='function')ceImagePreview();
    toast('Picture chosen. Press Save to keep it.');
  }});
};
window.pixClCheck=async function(){
  const box=$('adminCharLib');if(!box)return;
  const cards=[...box.querySelectorAll('[id^="charlib-card-"]')];
  if(!cards.length){toast('Pick a show first, then check its pictures.',{err:1});return;}
  const btn=$('pixClCheck');if(btn){btn.disabled=true;btn.style.opacity='.6';}
  let done=0,bad=0,odd=0;const q=[...cards];const flagged=[];
  const worker=async()=>{while(q.length){const c=q.shift();const img=c.querySelector('img.char-lib-img');const u=img?img.getAttribute('src'):'';const d=await testImg(u);
    c.querySelectorAll('.pix-badge').forEach(x=>x.remove());c.style.outline='';
    const wrap=(img&&img.parentElement)||c.firstElementChild||c;if(getComputedStyle(wrap).position==='static')wrap.style.position='relative';
    if(!d){bad++;flagged.push([0,c]);c.style.outline='2px solid #f87171';wrap.insertAdjacentHTML('beforeend','<span class="pix-badge bad" style="z-index:3">'+(u?'Broken':'No picture')+'</span>');}
    else if(Math.abs(d.w/d.h-2/3)>0.04){odd++;flagged.push([1,c]);c.style.outline='2px solid #fbbf24';wrap.insertAdjacentHTML('beforeend','<span class="pix-badge warn" style="z-index:3" title="Not the 2:3 card shape">'+d.w+' × '+d.h+'</span>');}
    done++;if(btn)btn.innerHTML=spin+'Checking '+done+' / '+cards.length;}};
  await Promise.all(Array.from({length:6},worker));
  // Flagged characters move to the top of their grid, broken ones first.
  flagged.sort((a,b)=>a[0]-b[0]).reverse().forEach(([,c])=>c.parentElement&&c.parentElement.prepend(c));
  if(btn){btn.disabled=false;btn.style.opacity='';btn.innerHTML='<i class="ti ti-zoom-check" style="font-size:14px"></i> Check pictures';}
  toast(bad||odd?(bad?bad+' broken':'')+(bad&&odd?', ':'')+(odd?odd+' wrong shape':'')+'. They’re at the top now; click the pencil to change a picture.':'All '+cards.length+' pictures load and are the right shape.',{err:bad>0});
};
// Back up a character's rows before the edit window saves them (it changes every matching row in the show).
function hookCharSave(){
  if(typeof window.saveCharEdit!=='function'||window.saveCharEdit._pix)return;
  const orig=window.saveCharEdit;
  const wrapped=async function(){
    try{if(typeof ceEditId!=='undefined'&&ceEditId&&ceOrig){
      const {data}=await sb.from('questions').select('id').eq('format','char').eq('topic_value',ceOrig.topic_value).eq('answer',ceOrig.answer);
      const ids=[...new Set([ceEditId,...(data||[]).map(r=>r.id)])];await backup(ids,'char-edit-'+today());}}catch(e){toast('Backup failed, nothing saved: '+esc(e.message||e),{err:1});return;}
    return orig.apply(this,arguments);
  };
  wrapped._pix=true;window.saveCharEdit=wrapped;
}
/* Right-click a character card for quick actions (no need to open the edit window). */
function charCardInfo(card){
  const img=card.querySelector('img.char-lib-img');
  return {id:card.id.replace('charlib-card-',''),name:(card.querySelector('.char-lib-name')||{}).textContent||'',topic:card.dataset.topic||(($('charLibTopicInput')||{}).value||'').trim(),url:img?img.getAttribute('src'):'',img};
}
function closeCtx(){const m=$('pixCtx');if(m)m.remove();}
function quickPicture(card){
  const c=charCardInfo(card);
  picker({name:c.name,topic:c.topic,currentUrl:c.url,onPick:async u=>{
    await gate();
    await backup([c.id],'char-picture-swap-'+today());
    const {error}=await sb.from('questions').update({media_url:u}).eq('id',c.id);if(error)throw new Error(error.message);
    logAct('CHANGED PICTURE',c.name+' ('+c.topic+')',null);
    const show=src=>{let img=card.querySelector('img.char-lib-img');if(img){img.src=src;img.style.display='';const ph=img.nextElementSibling;if(ph&&ph.classList.contains('char-lib-no-img'))ph.style.display='none';}card.style.outline='';card.querySelectorAll('.pix-badge').forEach(x=>x.remove());};
    show(u);
    toast('Picture changed for '+esc(c.name)+'.',{undo:async()=>{const {error:e}=await sb.from('questions').update({media_url:c.url||null}).eq('id',c.id);if(e)throw new Error(e.message);show(c.url);}});
  }});
}
// "Change picture" on a character card in Review / Questions: same picker, saves straight away with a backup and undo.
window.pixReviewPicture=function(id){
  const card=$('adminCard_'+id);if(!card)return;
  let q={};try{q=JSON.parse(card.dataset.q||'{}');}catch(e){}
  const old=q.media_url||'';
  const show=src=>{q.media_url=src||null;card.dataset.q=JSON.stringify(q);
    let t=card.querySelector('.admin-q-thumb');
    if(src){if(!t){const body=card.querySelector('.admin-q-body');if(body){body.insertAdjacentHTML('afterbegin','<button type="button" class="admin-q-thumb" title="View full size" onclick="pixZoom(this.dataset.u)"><img alt=""></button>');t=body.firstElementChild;}}
      if(t){t.dataset.u=src;t.style.display='';const img=t.querySelector('img');if(img)img.src=src;}}
    else if(t)t.style.display='none';};
  picker({name:q.answer||'',topic:q.topic_value||'',currentUrl:old,onPick:async u=>{
    await gate();
    await backup([id],'char-picture-swap-'+today());
    const {error}=await sb.from('questions').update({media_url:u}).eq('id',id);if(error)throw new Error(error.message);
    logAct('CHANGED PICTURE',(q.answer||'')+' ('+(q.topic_value||'')+')',null);
    show(u);
    toast('Picture changed for '+esc(q.answer||'this character')+'.',{undo:async()=>{const {error:e}=await sb.from('questions').update({media_url:old||null}).eq('id',id);if(e)throw new Error(e.message);show(old);}});
  }});
};
document.addEventListener('contextmenu',e=>{
  const card=e.target.closest&&e.target.closest('#adminCharLib [id^="charlib-card-"]');
  if(!card)return;
  e.preventDefault();closeCtx();
  const c=charCardInfo(card);
  const m=document.createElement('div');m.id='pixCtx';
  m.style.cssText='position:fixed;z-index:10060;min-width:190px;padding:6px;border-radius:14px;background:#2b336b;border:1.5px solid #ffffff1f;box-shadow:0 12px 32px #0009;font:800 13px Nunito,sans-serif';
  const item=(k,ic,l)=>'<button data-k="'+k+'" style="display:flex;align-items:center;gap:9px;width:100%;padding:9px 11px;border:0;border-radius:9px;background:none;color:#EEEFF6;font:inherit;cursor:pointer;text-align:left" onmouseover="this.style.background=\'#ffffff14\'" onmouseout="this.style.background=\'none\'"><i class="ti '+ic+'" style="font-size:15px"></i>'+l+'</button>';
  m.innerHTML='<div style="padding:6px 11px 7px;font:900 11px Nunito,sans-serif;letter-spacing:.05em;color:#c3caf0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:240px">'+esc(c.name)+'</div>'+item('pic','ti-photo-edit','Change picture')+(c.url?item('zoom','ti-arrows-diagonal','View full size'):'')+item('edit','ti-pencil','Edit details');
  document.body.appendChild(m);
  const r=m.getBoundingClientRect();m.style.left=Math.min(e.clientX,innerWidth-r.width-8)+'px';m.style.top=Math.min(e.clientY,innerHeight-r.height-8)+'px';
  m.addEventListener('click',ev=>{const b=ev.target.closest('[data-k]');if(!b)return;closeCtx();
    if(b.dataset.k==='pic')quickPicture(card);
    else if(b.dataset.k==='zoom')zoom(c.url,c.name);
    else if(b.dataset.k==='edit'&&typeof openCharEdit==='function')openCharEdit(c.id);});
});
document.addEventListener('click',e=>{if(!e.target.closest||!e.target.closest('#pixCtx'))closeCtx();});
document.addEventListener('keydown',e=>{if(e.key==='Escape')closeCtx();});
window.addEventListener('scroll',closeCtx,true);

function hookCharEmpty(){
  if(typeof window.fetchCharLibrary!=='function'||window.fetchCharLibrary._pix)return;
  const orig=window.fetchCharLibrary;
  const w=async function(){
    const topic=(($('charLibTopicInput')||{}).value||'').trim(),name=(($('charLibNameInput')||{}).value||'').trim();
    if(!topic&&!name){const c=$('charLibCount');if(c)c.style.display='none';return renderShowGrid($('charLibGrid'),'char','characters',t=>{if(typeof _charLibPickTopic==='function')_charLibPickTopic(t);},'PICK A SHOW');}
    return orig.apply(this,arguments);
  };
  w._pix=true;window.fetchCharLibrary=w;
}
/* Questions screen: a show grid while nothing is picked or searched, and a "Picture questions" toggle. */
function hookBrowse(){
  if(typeof window.fetchAdminBrowse!=='function'||window.fetchAdminBrowse._pix)return;
  const orig=window.fetchAdminBrowse;
  const w=async function(){
    const v=id=>((($(id)||{}).value)||'').trim();
    if(!v('adminTopicFilter')&&!v('adminSearchInput')&&!v('adminFilterFormat')&&!v('adminFilterDiff')&&!window._admPicOnly){
      const pg=$('adminBrowsePager');if(pg)pg.style.display='none';
      return renderShowGrid($('adminQuestionList'),'total','questions',t=>{const i=$('adminTopicFilter');if(i)i.value=t;if(typeof toggleAdminTopicClear==='function')toggleAdminTopicClear();if(typeof adminBrowsePage!=='undefined')adminBrowsePage=0;const pg2=$('adminBrowsePager');if(pg2)pg2.style.display='';window.fetchAdminBrowse();},'PICK A SHOW, OR SEARCH ALL QUESTIONS ABOVE');
    }
    const pg=$('adminBrowsePager');if(pg)pg.style.display='';
    return orig.apply(this,arguments);
  };
  w._pix=true;window.fetchAdminBrowse=w;
}
window.pixTogglePics=function(){
  window._admPicOnly=!window._admPicOnly;
  const b=$('pixPicToggle');if(b){b.classList.toggle('on',window._admPicOnly);b.innerHTML='<i class="ti ti-photo" style="font-size:14px"></i> Picture questions'+(window._admPicOnly?' ✓':'');}
  if(typeof adminBrowsePage!=='undefined')adminBrowsePage=0;
  window.fetchAdminBrowse();
};
function mountBrowseTools(){
  const bar=$('adminBrowseBar');
  if(bar&&!$('pixPicToggle')){const ref=$('adminFilterDiff');const b=document.createElement('button');b.type='button';b.id='pixPicToggle';b.className='admin-filter';b.style.cssText='display:inline-flex;align-items:center;gap:6px;cursor:pointer;white-space:nowrap';b.title='Show only multiple-choice and typed questions that have a picture';b.innerHTML='<i class="ti ti-photo" style="font-size:14px"></i> Picture questions';b.onclick=()=>pixTogglePics();(ref||bar.lastElementChild).insertAdjacentElement('afterend',b);}
  hookBrowse();
}
function mountCharTools(){
  const url=$('ceMediaUrl');
  if(url&&!$('pixCeBtn'))url.insertAdjacentHTML('afterend','<div style="display:flex;align-items:center;gap:10px;margin-top:8px;flex-wrap:wrap"><button type="button" id="pixCeBtn" class="adm-btn" onclick="pixCeChange()"><i class="ti ti-photo-edit" style="font-size:14px"></i> Change picture</button><span style="font-size:11px;font-weight:700;color:var(--muted)">MyAnimeList gallery, a link, or upload and crop. Press Save to keep it.</span></div>');
  const tg=$('charLibAliasToggle');
  if(tg&&!$('pixClCheck')){const b=document.createElement('button');b.id='pixClCheck';b.className=tg.className;b.style.cssText=tg.style.cssText;b.style.display='inline-flex';b.style.alignItems='center';b.style.gap='6px';b.title='Find broken or wrongly shaped pictures. Tip: right-click any character to change its picture.';b.innerHTML='<i class="ti ti-zoom-check" style="font-size:14px"></i> Check pictures';b.onclick=()=>pixClCheck();tg.insertAdjacentElement('afterend',b);}
  hookCharSave();hookCharEmpty();mountBrowseTools();
}

/* ════════ SCENE PICTURES ════════ */
let scTab='upload';
function scHTML(){return `<div class="pix-wrap">
  <div class="adm-chips" id="pixScTabs"></div>
  <div id="pixScUpload" class="pix-wrap">
    <div class="adm-panel pix-wrap">
      <div class="pix-bar"><span class="pix-selwrap"><select class="pix-sel" id="pixUpTopic" onchange="pixUpTopic()"><option value="">Pick a show…</option></select><button type="button" class="pix-x" id="pixUpX" title="Back to all shows" onclick="pixBackToShows('up')">&times;</button></span>
        <button class="adm-btn pri" id="pixUpPick" onclick="pixUpPick(false)" disabled><i class="ti ti-folder-open"></i> Choose folder</button>
        <button class="adm-btn" id="pixUpOther" onclick="pixUpPick(true)" style="display:none">Pick a different folder</button>
        <input type="file" id="pixUpInput" webkitdirectory multiple hidden onchange="pixUpInput(this)"></div>
      <div id="pixUpMeta" style="display:none" class="pix-wrap">
        <div><div class="pix-label">ANSWER PLAYERS MUST GIVE</div><input class="pix-in" id="pixUpAnswer" style="width:100%" oninput="pixUpHint()"><div class="pix-note" id="pixUpHint" style="margin-top:6px"></div></div>
        <div><div class="pix-label">ALTERNATIVE ANSWERS (comma-separated)</div><textarea class="pix-ta" id="pixUpAliases"></textarea><div class="pix-note" id="pixUpAliasNote" style="margin-top:4px"></div></div>
      </div>
      <div class="pix-bar" id="pixUpFolderRow" style="display:none"><span class="pix-label" style="margin:0">FOLDER</span><select class="pix-sel" id="pixUpGroup" onchange="pixUpGroup()"></select></div>
      <div class="pix-status" id="pixUpSt">Pick a show, then choose the folder its scene pictures are in (for example your picked_scenes folder).</div>
    </div>
    <div class="pix-grid wide" id="pixUpGrid"></div>
    <div class="pix-sticky" id="pixUpBar" style="display:none"><span class="pix-status" id="pixUpSel"></span><span class="grow"></span><button class="adm-btn" onclick="pixUpAll(true)">Select all</button><button class="adm-btn" onclick="pixUpAll(false)">Select none</button><button class="adm-btn pri" id="pixUpGo" onclick="pixUpGo()"><i class="ti ti-upload"></i> Upload</button></div>
  </div>
  <div id="pixScManage" class="pix-wrap" style="display:none">
    <div class="adm-panel pix-wrap">
      <div class="pix-bar"><span class="pix-selwrap"><select class="pix-sel" id="pixMgTopic" onchange="pixMgLoad()"><option value="">Pick a show…</option></select><button type="button" class="pix-x" id="pixMgX" title="Back to all shows" onclick="pixBackToShows('mg')">&times;</button></span></div>
      <div class="pix-status" id="pixMgSt">Pick a show to see the scene pictures that are in the game.</div>
    </div>
    <div class="pix-grid wide" id="pixMgGrid"></div>
    <div class="pix-sticky" id="pixMgBar" style="display:none"><span class="pix-status" id="pixMgSel"></span><span class="grow"></span><button class="adm-btn" onclick="pixMgAll(true)">Select all</button><button class="adm-btn" onclick="pixMgAll(false)">Select none</button><button class="adm-btn" onclick="pixMgAliases()"><i class="ti ti-forms"></i> Alternative answers</button><button class="adm-btn red" onclick="pixMgDelete()"><i class="ti ti-trash"></i> Delete</button></div>
  </div>
  <div id="pixScLeft" class="pix-wrap" style="display:none">
    <div class="adm-panel pix-wrap">
      <div class="pix-note">Finds picture files in storage that no question uses any more (for example after rows were deleted straight in Supabase). Scene and character pictures are both checked.</div>
      <div class="pix-bar"><button class="adm-btn pri" id="pixOfScan" onclick="pixOfScan()"><i class="ti ti-search"></i> Scan storage</button></div>
      <div class="pix-status" id="pixOfSt"></div>
    </div>
    <div class="pix-grid wide" id="pixOfGrid"></div>
    <div class="pix-sticky" id="pixOfBar" style="display:none"><span class="pix-status" id="pixOfSel"></span><span class="grow"></span><button class="adm-btn" onclick="pixOfAll(true)">Select all</button><button class="adm-btn" onclick="pixOfAll(false)">Select none</button><button class="adm-btn red" onclick="pixOfDelete()"><i class="ti ti-trash"></i> Delete files</button></div>
  </div></div>`;}
function scTabs(){
  $('pixScTabs').innerHTML=[['upload','Upload new'],['manage','In the game'],['left','Leftover files']].map(([k,l])=>'<button class="adm-chip'+(scTab===k?' on':'')+'" onclick="pixScTab(\''+k+'\')">'+l+'</button>').join('');
  $('pixScUpload').style.display=scTab==='upload'?'':'none';$('pixScManage').style.display=scTab==='manage'?'':'none';$('pixScLeft').style.display=scTab==='left'?'':'none';
}
window.pixScTab=k=>{scTab=k;scTabs();};
async function scOpen(){scTabs();try{for(const id of ['pixUpTopic','pixMgTopic']){const s=$(id);if(s.options.length<=1)await fillTopics(s,'Pick a show…');}}catch(e){$('pixUpSt').innerHTML='<span class="pix-bad">'+esc(e.message)+'</span>';}
  if(!upTopic)upShowGrid();if(!mgTopic)mgShowGrid();}
const upShowGrid=()=>renderShowGrid($('pixUpGrid'),'scene','scenes',t=>{$('pixUpTopic').value=t;pixUpTopic();},'PICK A SHOW TO UPLOAD TO');
const mgShowGrid=()=>renderShowGrid($('pixMgGrid'),'scene','scenes',t=>{$('pixMgTopic').value=t;pixMgLoad();},'PICK A SHOW');

/* ── upload new ── */
let upFiles=[],upGroups=[],upEntries=[],upSel=new Set(),upTopic='';
const IMG_RE=/\.(jpe?g|png|webp|gif)$/i;
// Remember the chosen root folder between visits (Chrome/Edge only).
const idb=()=>new Promise((ok,no)=>{const r=indexedDB.open('as-admin-pictures',1);r.onupgradeneeded=()=>r.result.createObjectStore('kv');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
const idbGet=async k=>{try{const d=await idb();return await new Promise(ok=>{const q=d.transaction('kv').objectStore('kv').get(k);q.onsuccess=()=>ok(q.result);q.onerror=()=>ok(null);});}catch(e){return null;}};
const idbSet=async(k,v)=>{try{const d=await idb();d.transaction('kv','readwrite').objectStore('kv').put(v,k);}catch(e){}};
async function sceneAliases(topic,answer){
  // Same alternative answers as the show's existing scenes, so a new batch matches the old ones.
  const {data}=await sb.from('questions').select('answer,aliases').eq('format','scene').eq('topic_value',topic).eq('answer',answer).limit(20);
  const seen=(data||[]).find(r=>Array.isArray(r.aliases)&&r.aliases.length);
  if(seen)return {list:seen.aliases,from:'existing'};
  const out=[answer];
  try{const r=await fetchRetry(ANILIST,{method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({query:'query($s:String){Media(search:$s,type:ANIME){title{romaji english}synonyms}}',variables:{s:answer}})});
    // Only the English and Japanese (romaji) titles: AniList's synonyms are mostly foreign-language titles.
    // The romaji title also gets its short spelling (Shippuuden → Shippuden, Kyou → Kyo).
    if(r.ok){const m=(await r.json()).data?.Media;if(m){const ro=m.title?.romaji;const short=ro&&ro.replace(/ou/gi,x=>x[0]).replace(/uu/gi,x=>x[0]);
      [m.title?.english,ro,short].forEach(v=>{if(v&&!out.some(x=>x.toLowerCase()===v.toLowerCase()))out.push(v);});}}}catch(e){}
  return {list:out,from:'anilist'};
}
window.pixBackToShows=function(w){if(w==='up'){$('pixUpTopic').value='';pixUpTopic();}else{$('pixMgTopic').value='';pixMgLoad();}};
window.pixUpTopic=async function(){
  upTopic=$('pixUpTopic').value;$('pixUpX').style.display=upTopic?'flex':'none';$('pixUpPick').disabled=!upTopic;
  $('pixUpMeta').style.display=upTopic?'':'none';
  if(!upTopic){upEntries=[];$('pixUpBar').style.display='none';return upShowGrid();}
  if(!upFiles.length)$('pixUpGrid').innerHTML='';
  $('pixUpAnswer').value=upTopic;pixUpHint();await upLoadAliases();
  if(upFiles.length)upApplyGroups();
};
async function upLoadAliases(){
  const ans=$('pixUpAnswer').value.trim()||upTopic;$('pixUpAliasNote').innerHTML=spin+'Looking up alternative answers…';
  const {list,from}=await sceneAliases(upTopic,ans);
  if(ans.toLowerCase()!==upTopic.toLowerCase()&&!list.some(a=>a.toLowerCase()===upTopic.toLowerCase()))list.push(upTopic);
  $('pixUpAliases').value=list.join(', ');
  $('pixUpAliasNote').textContent=from==='existing'?'Copied from this show’s scenes already in the game. Edit if needed.':'Fetched from AniList. Check them and edit if anything looks wrong.';
}
let hintT=null;
window.pixUpHint=function(){
  const a=$('pixUpAnswer').value.trim();
  $('pixUpHint').textContent=!a||a.toLowerCase()===upTopic.toLowerCase()?'Filed under and graded as “'+upTopic+'”.':'Filed under “'+upTopic+'”, graded as “'+a+'”. “'+upTopic+'” is accepted too.';
  clearTimeout(hintT);if(a)hintT=setTimeout(upLoadAliases,700);
};
async function walk(dir,path,out){for await(const [n,e] of dir.entries()){if(e.kind==='file'&&IMG_RE.test(n))out.push({file:await e.getFile(),dir:path});else if(e.kind==='directory')await walk(e,path?path+'/'+n:n,out);}}
window.pixUpPick=async function(fresh){
  if(!upTopic)return;
  if(!window.showDirectoryPicker){$('pixUpInput').click();return;}
  let h=fresh?null:await idbGet('root');
  try{
    if(h&&(await h.queryPermission({mode:'read'}))!=='granted'&&(await h.requestPermission({mode:'read'}))!=='granted')h=null;
    if(!h){h=await window.showDirectoryPicker({id:'as-scenes',mode:'read'});await idbSet('root',h);}
  }catch(e){if(e.name!=='AbortError')$('pixUpSt').innerHTML='<span class="pix-bad">'+esc(e.message)+'</span>';return;}
  $('pixUpOther').style.display='';
  $('pixUpSt').innerHTML=spin+'Reading “'+esc(h.name)+'”…';
  const out=[];await walk(h,'',out);upFiles=out;upRoot=h.name;upApplyGroups();
};
let upRoot='';
window.pixUpInput=function(inp){
  const fl=[...(inp.files||[])].filter(f=>IMG_RE.test(f.name));
  upRoot=(fl[0]&&fl[0].webkitRelativePath.split('/')[0])||'';
  upFiles=fl.map(f=>{const p=f.webkitRelativePath.split('/');return {file:f,dir:p.slice(1,-1).join('/')};});
  inp.value='';upApplyGroups();
};
function upApplyGroups(){
  const m=new Map();upFiles.forEach(f=>m.set(f.dir,(m.get(f.dir)||0)+1));
  upGroups=[...m.entries()].sort((a,b)=>a[0].localeCompare(b[0]));
  if(!upGroups.length){$('pixUpSt').textContent='No pictures found in that folder.';$('pixUpFolderRow').style.display='none';return;}
  const want=slug(upTopic),norm=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
  const last=d=>d.split('/').pop()||upRoot;
  let pick=upGroups.find(([d])=>slug(last(d))===want)||upGroups.find(([d])=>norm(last(d))===norm(upTopic));
  const sel=$('pixUpGroup');
  sel.innerHTML=upGroups.map(([d,n])=>'<option value="'+esc(d)+'">'+esc(upRoot+(d?'/'+d:''))+' · '+n+'</option>').join('');
  sel.value=pick?pick[0]:upGroups[0][0];
  $('pixUpFolderRow').style.display=upGroups.length>1?'':'none';
  if(upGroups.length>1&&!pick)$('pixUpSt').innerHTML='<span class="pix-warn">No folder is named after '+esc(upTopic)+'. Pick the right one above.</span>';
  pixUpGroup();
}
async function sha(file){const b=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');}
const extOf=n=>(n.match(/\.[a-z0-9]+$/i)||['.jpg'])[0].toLowerCase();
window.pixUpGroup=async function(){
  const d=$('pixUpGroup').value;const files=upFiles.filter(f=>f.dir===d);
  upEntries.forEach(e=>e.thumb&&URL.revokeObjectURL(e.thumb));upEntries=[];upSel.clear();$('pixUpGrid').innerHTML='';$('pixUpBar').style.display='none';
  const ent=[];
  for(let i=0;i<files.length;i++){const f=files[i].file;const key=(await sha(f))+extOf(f.name);ent.push({file:f,name:f.name,key,url:pubUrl(key)});if(i%20===0)$('pixUpSt').innerHTML=spin+'Reading pictures '+(i+1)+' / '+files.length+'…';}
  $('pixUpSt').innerHTML=spin+'Checking which are already in the game…';
  const have=new Set();
  try{for(let i=0;i<ent.length;i+=100){const {data,error}=await sb.from('questions').select('media_url').in('media_url',ent.slice(i,i+100).map(e=>e.url));if(error)throw new Error(error.message);(data||[]).forEach(r=>have.add(r.media_url));}}
  catch(e){$('pixUpSt').innerHTML='<span class="pix-bad">'+esc(e.message)+'</span>';return;}
  const seen=new Set();upEntries=ent.filter(e=>!have.has(e.url)&&!seen.has(e.key)&&seen.add(e.key));
  upEntries.forEach((e,i)=>{e.thumb=URL.createObjectURL(e.file);upSel.add(i);});
  $('pixUpSt').innerHTML='<b>'+ent.length+'</b> pictures in this folder · <b>'+(ent.length-upEntries.length)+'</b> already in the game · <b>'+upEntries.length+'</b> new.';
  upRender();
};
function upRender(){
  $('pixUpGrid').innerHTML=upEntries.map((e,i)=>'<div class="pix-card'+(upSel.has(i)?' sel':'')+'" onclick="pixUpToggle('+i+')"><img class="im" src="'+e.thumb+'" alt="" loading="lazy"><span class="pix-tick"><i class="ti ti-check"></i></span><div class="nm" title="'+esc(e.name)+'">'+esc(e.name)+'</div></div>').join('');
  $('pixUpBar').style.display=upEntries.length?'':'none';
  $('pixUpSel').innerHTML='<b>'+upSel.size+'</b> of '+upEntries.length+' selected';
  $('pixUpGo').innerHTML='<i class="ti ti-upload"></i> Upload '+upSel.size;$('pixUpGo').disabled=!upSel.size;
}
window.pixUpToggle=i=>{upSel.has(i)?upSel.delete(i):upSel.add(i);upRender();};
window.pixUpAll=v=>{upSel=new Set(v?upEntries.map((_,i)=>i):[]);upRender();};
window.pixUpGo=async function(){
  const ans=$('pixUpAnswer').value.trim()||upTopic;
  const aliases=$('pixUpAliases').value.split(',').map(s=>s.trim()).filter(Boolean);
  if(aliases.length&&!aliases.includes(ans))aliases.unshift(ans);
  if(ans.toLowerCase()!==upTopic.toLowerCase()&&!aliases.some(a=>a.toLowerCase()===upTopic.toLowerCase()))aliases.push(upTopic);
  const picked=[...upSel].sort((a,b)=>a-b).map(i=>upEntries[i]);if(!picked.length)return;
  await gate();
  const btn=$('pixUpGo');btn.disabled=true;
  const rows=[],errs=[];
  for(let i=0;i<picked.length;i++){
    const e=picked[i];$('pixUpSt').innerHTML=spin+'Uploading '+(i+1)+' / '+picked.length+'…';
    const {error}=await sb.storage.from(BUCKET).upload(e.key,e.file,{upsert:true,contentType:e.file.type||'image/jpeg'});
    if(error){errs.push(e.name+': '+error.message);continue;}
    rows.push({question:SCENE_Q,options:null,answer:ans,aliases,format:'scene',topic_type:'anime',topic_value:upTopic,media_url:e.url,difficulty:'unset',report_count:0,submitted_by:null,status:'approved'});
  }
  if(rows.length){$('pixUpSt').innerHTML=spin+'Saving…';const {error}=await sb.from('questions').upsert(rows,{onConflict:'media_url',ignoreDuplicates:true});if(error)errs.push('Saving the questions: '+error.message);}
  const ok=errs.some(x=>x.startsWith('Saving'))?0:rows.length;
  if(ok)logAct('UPLOADED SCENES',ok+' scenes ('+upTopic+')',null);
  $('pixUpSt').innerHTML=(ok?'<span class="pix-ok">✓ '+ok+' scene'+(ok===1?'':'s')+' added to '+esc(upTopic)+'.</span>':'')+(errs.length?' <span class="pix-bad">'+errs.length+' problem'+(errs.length===1?'':'s')+':</span><br>'+errs.slice(0,8).map(esc).join('<br>'):'');
  if(ok){const done=new Set(rows.map(r=>r.media_url));upEntries=upEntries.filter(e=>!done.has(e.url));upSel=new Set(upEntries.map((_,i)=>i));upRender();}
  btn.disabled=false;
};

/* ── in the game ── */
let mgRows=[],mgSel=new Set(),mgTopic='';
window.pixMgLoad=async function(){
  mgTopic=$('pixMgTopic').value;$('pixMgX').style.display=mgTopic?'flex':'none';mgRows=[];mgSel.clear();$('pixMgGrid').innerHTML='';$('pixMgBar').style.display='none';
  if(!mgTopic){$('pixMgSt').textContent='Pick a show to see the scene pictures that are in the game.';return mgShowGrid();}
  $('pixMgSt').innerHTML=spin+'Loading…';
  try{mgRows=await pagedRows(()=>sb.from('questions').select('id,answer,aliases,media_url,status,created_at').eq('format','scene').eq('topic_value',mgTopic).order('created_at',{ascending:false}));mgRender();}
  catch(e){$('pixMgSt').innerHTML='<span class="pix-bad">'+esc(e.message)+'</span>';}
};
function mgRender(){
  $('pixMgSt').innerHTML='<b>'+mgRows.length+'</b> scene pictures. Click one to tick it; use the buttons under each picture to view, edit or replace it.';
  $('pixMgGrid').innerHTML=mgRows.length?mgRows.map((r,i)=>'<div class="pix-card'+(mgSel.has(i)?' sel':'')+(r._missing?' broken':'')+'" onclick="pixMgToggle('+i+')"><img class="im" src="'+esc(r.media_url+(r._v?'?v='+r._v:''))+'" alt="" loading="lazy" onerror="pixMgMissing('+i+')">'+(r._missing?'<span class="pix-badge bad">Missing picture</span>':r.status!=='approved'?'<span class="pix-badge pend">'+esc(r.status)+'</span>':'')+'<span class="pix-tick"><i class="ti ti-check"></i></span><div class="sub" title="'+esc((r.aliases||[]).join(', '))+'">'+esc(r.answer)+((r.aliases||[]).length?' · '+(r.aliases.length)+' alt':'')+'</div><div class="pix-acts" onclick="event.stopPropagation()"><button onclick="pixMgView('+i+')" title="View full size"><i class="ti ti-arrows-diagonal"></i></button><button onclick="pixMgEdit('+i+')">Edit</button><button onclick="pixMgReplace('+i+')">Replace</button><button class="red" onclick="pixMgDelete('+i+')" title="Delete"><i class="ti ti-trash"></i></button></div></div>').join(''):'<div class="adm-empty">No scene pictures for this show yet.</div>';
  $('pixMgBar').style.display=mgSel.size?'':'none';$('pixMgSel').innerHTML='<b>'+mgSel.size+'</b> selected';
}
// A scene whose file is gone: flag it so it can be fixed with Replace (pick the same picture to put it back).
window.pixMgMissing=i=>{const r=mgRows[i];if(!r||r._missing)return;r._missing=true;mgRender();const n=mgRows.filter(x=>x._missing).length;$('pixMgSt').innerHTML='<span class="pix-bad"><b>'+n+'</b> scene'+(n===1?' has':'s have')+' a missing picture.</span> Use Replace and pick the original file to put it back.';};
window.pixMgToggle=i=>{mgSel.has(i)?mgSel.delete(i):mgSel.add(i);mgRender();};
window.pixMgAll=v=>{mgSel=new Set(v?mgRows.map((_,i)=>i):[]);mgRender();};
window.pixMgView=i=>{const r=mgRows[i];if(r)zoom(r.media_url,r.answer);};
window.pixMgEdit=function(i){
  const r=mgRows[i];if(!r)return;
  const box=modal('Edit scene','ti-edit','<img src="'+esc(r.media_url)+'" alt="" style="width:100%;border-radius:12px"><div><div class="pix-label">ANSWER</div><input class="pix-in" id="pixEdA" style="width:100%" value="'+esc(r.answer)+'"></div><div><div class="pix-label">ALTERNATIVE ANSWERS (comma-separated)</div><textarea class="pix-ta" id="pixEdL">'+esc((r.aliases||[]).join(', '))+'</textarea></div><div class="pix-bar" style="justify-content:flex-end"><button class="adm-btn" data-x>Cancel</button><button class="adm-btn pri" id="pixEdSave">Save</button></div><div class="pix-status" id="pixEdSt"></div>');
  $('pixEdSave').onclick=async()=>{
    const answer=$('pixEdA').value.trim();if(!answer){$('pixEdSt').innerHTML='<span class="pix-bad">The answer can’t be empty.</span>';return;}
    const aliases=$('pixEdL').value.split(',').map(s=>s.trim()).filter(Boolean);
    await gate();$('pixEdSt').innerHTML=spin+'Saving…';
    try{await backup([r.id],'scene-edit-'+today());const {error}=await sb.from('questions').update({answer,aliases}).eq('id',r.id);if(error)throw new Error(error.message);
      Object.assign(r,{answer,aliases});logAct('EDITED SCENE',mgTopic,null);closeModal();mgRender();toast('Scene saved.');}
    catch(e){$('pixEdSt').innerHTML='<span class="pix-bad">'+esc(e.message)+'</span>';}
  };
};
// Removes storage files that no question points to any more.
async function removeUnused(urls){
  const keys=[...new Set(urls.map(keyOf).filter(Boolean))];if(!keys.length)return 0;
  const used=new Set();
  for(let i=0;i<keys.length;i+=100){const {data}=await sb.from('questions').select('media_url').in('media_url',keys.slice(i,i+100).map(pubUrl));(data||[]).forEach(r=>used.add(keyOf(r.media_url)));}
  const drop=keys.filter(k=>!used.has(k));
  for(let i=0;i<drop.length;i+=100){const {error}=await sb.storage.from(BUCKET).remove(drop.slice(i,i+100));if(error)throw new Error('Could not remove the old file: '+error.message);}
  return drop.length;
}
window.pixMgReplace=function(i){
  const r=mgRows[i];if(!r)return;
  const inp=document.createElement('input');inp.type='file';inp.accept='image/*';
  inp.onchange=async()=>{
    const f=inp.files&&inp.files[0];if(!f)return;
    await gate();$('pixMgSt').innerHTML=spin+'Replacing…';
    try{
      const key=(await sha(f))+extOf(f.name),url=pubUrl(key);
      // Same picture as this scene already points to: its file went missing, so just put the file back.
      if(url===r.media_url){
        const {error:upErr}=await sb.storage.from(BUCKET).upload(key,f,{upsert:true,contentType:f.type||'image/jpeg'});if(upErr)throw new Error(upErr.message);
        r._missing=false;r._v=Date.now();logAct('RESTORED SCENE PICTURE',mgTopic,null);mgRender();toast('Missing picture put back.');return;
      }
      const {data:dup}=await sb.from('questions').select('id').eq('media_url',url).limit(1);
      if(dup&&dup.length)throw new Error('That picture is already used by another scene.');
      const {error:upErr}=await sb.storage.from(BUCKET).upload(key,f,{upsert:true,contentType:f.type||'image/jpeg'});if(upErr)throw new Error(upErr.message);
      await backup([r.id],'scene-replace-'+today());
      const old=r.media_url;
      const {error}=await sb.from('questions').update({media_url:url}).eq('id',r.id);if(error)throw new Error(error.message);
      r.media_url=url;await removeUnused([old]);logAct('REPLACED SCENE',mgTopic,null);mgRender();toast('Picture replaced.');
    }catch(e){$('pixMgSt').innerHTML='<span class="pix-bad">'+esc(e.message)+'</span>';}
  };
  inp.click();
};
window.pixMgDelete=async function(i){
  const idx=typeof i==='number'?[i]:[...mgSel];const rows=idx.map(k=>mgRows[k]).filter(Boolean);if(!rows.length)return;
  if(!confirm('Delete '+(rows.length===1?'this scene':rows.length+' scenes')+' from '+mgTopic+'? The picture files are removed too. A copy of the questions is saved to the backup table first.'))return;
  await gate();$('pixMgSt').innerHTML=spin+'Deleting…';
  try{
    const ids=rows.map(r=>r.id);await backup(ids,'scene-delete-'+today());
    for(let k=0;k<ids.length;k+=200){const {error}=await sb.from('questions').delete().in('id',ids.slice(k,k+200));if(error)throw new Error(error.message);}
    await removeUnused(rows.map(r=>r.media_url));
    logAct('DELETED SCENES',rows.length+' scenes ('+mgTopic+')',null);
    const gone=new Set(ids);mgRows=mgRows.filter(r=>!gone.has(r.id));mgSel.clear();mgRender();toast(rows.length+' deleted.');
  }catch(e){$('pixMgSt').innerHTML='<span class="pix-bad">'+esc(e.message)+'</span>';}
};
window.pixMgAliases=function(){
  const rows=[...mgSel].map(k=>mgRows[k]).filter(Boolean);if(!rows.length)return;
  const cur=(rows[0].aliases||[]).join(', ');
  modal('Alternative answers','ti-forms','<div class="pix-note">Sets the alternative answers for the <b>'+rows.length+'</b> selected scene'+(rows.length===1?'':'s')+' to exactly this list. Leave it empty to clear them.</div><textarea class="pix-ta" id="pixAlL">'+esc(cur)+'</textarea><div class="pix-bar" style="justify-content:flex-end"><button class="adm-btn" data-x>Cancel</button><button class="adm-btn pri" id="pixAlSave">Apply</button></div><div class="pix-status" id="pixAlSt"></div>');
  $('pixAlSave').onclick=async()=>{
    const aliases=$('pixAlL').value.split(',').map(s=>s.trim()).filter(Boolean);
    await gate();$('pixAlSt').innerHTML=spin+'Saving…';
    try{const ids=rows.map(r=>r.id);await backup(ids,'scene-aliases-'+today());
      for(let k=0;k<ids.length;k+=200){const {error}=await sb.from('questions').update({aliases}).in('id',ids.slice(k,k+200));if(error)throw new Error(error.message);}
      rows.forEach(r=>r.aliases=aliases);logAct('SET SCENE ALIASES',rows.length+' scenes ('+mgTopic+')',aliases.join(', '));closeModal();mgRender();toast('Alternative answers saved.');}
    catch(e){$('pixAlSt').innerHTML='<span class="pix-bad">'+esc(e.message)+'</span>';}
  };
};

/* ── leftover files ── */
let ofList=[],ofSel=new Set();
async function listBucket(){
  const out=[];
  const go=async(prefix,depth)=>{let offset=0;while(true){
    const {data,error}=await sb.storage.from(BUCKET).list(prefix,{limit:1000,offset,sortBy:{column:'name',order:'asc'}});
    if(error)throw new Error(error.message);if(!data||!data.length)break;
    for(const f of data){if(!f.name||f.name==='.emptyFolderPlaceholder')continue;const p=prefix?prefix+'/'+f.name:f.name;if(f.id)out.push(p);else if(depth<4)await go(p,depth+1);}
    if(data.length<1000)break;offset+=1000;}};
  await go('',0);return out;
}
window.pixOfScan=async function(){
  const b=$('pixOfScan');b.disabled=true;ofList=[];ofSel.clear();$('pixOfGrid').innerHTML='';$('pixOfBar').style.display='none';
  try{
    $('pixOfSt').innerHTML=spin+'Listing files in storage…';const files=await listBucket();
    $('pixOfSt').innerHTML=spin+'Checking '+files.length+' files against the questions…';
    const rows=await pagedRows(()=>sb.from('questions').select('media_url').like('media_url',PUB+'%'));
    const used=new Set(rows.map(r=>keyOf(r.media_url)).filter(Boolean));
    ofList=files.filter(k=>!used.has(k));
    $('pixOfSt').innerHTML=ofList.length?'<b>'+files.length+'</b> files · <span class="pix-warn"><b>'+ofList.length+'</b> not used by any question</span>':'<span class="pix-ok">✓ All '+files.length+' files are used by a question.</span>';
    ofRender();
  }catch(e){$('pixOfSt').innerHTML='<span class="pix-bad">'+esc(e.message)+'</span>';}
  b.disabled=false;
};
function ofRender(){
  $('pixOfGrid').innerHTML=ofList.map((k,i)=>'<div class="pix-card'+(ofSel.has(i)?' sel':'')+'" onclick="pixOfToggle('+i+')"><img class="im" src="'+esc(pubUrl(k))+'" alt="" loading="lazy"><span class="pix-tick"><i class="ti ti-check"></i></span><div class="sub" title="'+esc(k)+'">'+esc(k)+'</div></div>').join('');
  $('pixOfBar').style.display=ofList.length?'':'none';$('pixOfSel').innerHTML='<b>'+ofSel.size+'</b> of '+ofList.length+' selected';
}
window.pixOfToggle=i=>{ofSel.has(i)?ofSel.delete(i):ofSel.add(i);ofRender();};
window.pixOfAll=v=>{ofSel=new Set(v?ofList.map((_,i)=>i):[]);ofRender();};
window.pixOfDelete=async function(){
  const keys=[...ofSel].map(i=>ofList[i]);if(!keys.length)return;
  if(!confirm('Delete '+keys.length+' file'+(keys.length===1?'':'s')+' from storage? No question uses them, but this can’t be undone.'))return;
  await gate();$('pixOfSt').innerHTML=spin+'Deleting…';
  try{
    // Check again right before deleting, in case a question started using one meanwhile.
    const used=new Set();for(let i=0;i<keys.length;i+=100){const {data}=await sb.from('questions').select('media_url').in('media_url',keys.slice(i,i+100).map(pubUrl));(data||[]).forEach(r=>used.add(keyOf(r.media_url)));}
    const drop=keys.filter(k=>!used.has(k));
    for(let i=0;i<drop.length;i+=100){const {error}=await sb.storage.from(BUCKET).remove(drop.slice(i,i+100));if(error)throw new Error(error.message);}
    logAct('DELETED FILES',drop.length+' leftover pictures',null);
    const gone=new Set(drop);ofList=ofList.filter(k=>!gone.has(k));ofSel.clear();ofRender();
    $('pixOfSt').innerHTML='<span class="pix-ok">✓ '+drop.length+' deleted.</span>'+(used.size?' '+used.size+' skipped because a question uses them now.':'');
  }catch(e){$('pixOfSt').innerHTML='<span class="pix-bad">'+esc(e.message)+'</span>';}
};

/* ── mount ── */
function mount(){
  const main=$('admMain');if(!main||$('adm-scenes'))return;
  const legacy=$('admLegacy');
  const b=document.createElement('div');b.id='adm-scenes';b.style.display='none';b.innerHTML=scHTML();
  main.insertBefore(b,legacy&&legacy.parentNode===main?legacy:null);
}
window.pixOpen=function(k){mount();mountCharTools();if(k==='scenes')return scOpen();};
const boot=()=>{mount();mountCharTools();};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();
