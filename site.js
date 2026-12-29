/* Прослойка сайта: вход, данные с сервера, Todoist и установка на телефон. */
(()=>{
const $=i=>document.getElementById(i),C=['posts','stats','config','tasks','days'];
const mem=(k,v)=>{try{if(v===undefined)return localStorage.getItem(k);v===null?localStorage.removeItem(k):localStorage.setItem(k,v)}catch{return null}};
class Err extends Error{constructor(code,message=code){super(message);this.code=code}}

/* GitHub: закрытый репозиторий с данными. Ключ хранится только на этом устройстве. */
const OWNER=location.hostname.endsWith('.github.io')?location.hostname.split('.')[0]:(window.PLAN_OWNER||'owner'),REPO='content-plan-data',API=window.PLAN_API||'https://api.github.com',FILE='plan.json';
let key=mem('cp-key')||'';
const b64=s=>{const u=new TextEncoder().encode(s);let r='';for(let i=0;i<u.length;i+=8192)r+=String.fromCharCode(...u.subarray(i,i+8192));return btoa(r)},un64=s=>new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0)));
async function gh(m,f,body,etag,k=key){let r;try{r=await fetch(`${API}/repos/${OWNER}/${REPO}/${f?'contents/'+f:''}`.replace(/\/$/,''),{method:m,cache:'no-store',headers:{Accept:'application/vnd.github+json',Authorization:'Bearer '+k,...(etag?{'If-None-Match':etag}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout?.(30000)})}catch{throw new Err('unavailable')}
 if(r.status===304)return null;let j=null;try{j=await r.json()}catch{}
 if(r.ok)return{j,etag:r.headers.get('etag')};
 throw Object.assign(new Err(r.status===401?'login':r.status===404?'not_found':r.status===409||r.status===422?'conflict':r.status===429||(r.status===403&&(r.headers.get('x-ratelimit-remaining')==='0'||/rate limit/i.test(j?.message||'')))?'resource_exhausted':r.status===403?'rights':r.status>=500?'unavailable':'server',j?.message||''),{status:r.status})}
const load=async(f,etag)=>{const r=await gh('GET',f,null,etag);return r&&{d:JSON.parse(un64(r.j.content)),sha:r.j.sha,etag:r.etag}};
const save=async(f,d,sha,message)=>{const r=await gh('PUT',f,{message,content:b64(JSON.stringify(d,null,1)),...(sha?{sha}:{})});return r.j.content.sha};

/* данные */
let docs={},remote={},sha=null,etag=null,live=false,started=false,busy=false,L=[],Q=[],pushing=false,last=0;const past=new Set;
const merge=(a,b)=>{const o={...a};for(const k in b)o[k]=b[k]&&typeof b[k]==='object'&&!Array.isArray(b[k])?merge(o[k]&&typeof o[k]==='object'&&!Array.isArray(o[k])?o[k]:{},b[k]):b[k];return o};
const snap=(c,fromCache)=>({metadata:{fromCache},docs:Object.keys(docs).filter(k=>k.startsWith(c+'/')).map(k=>({id:k.slice(c.length+1),exists:true,data:()=>structuredClone(docs[k])}))});
const fire=(cs,cache=false)=>{for(const[c,f]of L)if(cs.includes(c))f(snap(c,cache))};
const pick=(d,c)=>JSON.stringify(Object.keys(d).filter(k=>k.startsWith(c+'/')).sort().map(k=>[k,d[k]]));
function take(d,s,e){if(past.has(s))return;if(sha&&s!==sha)past.add(sha);const old=docs,first=!live;remote=d;sha=s;etag=e;docs=d;live=true;mem('cp-data',JSON.stringify(d));fire(C.filter(c=>first||pick(old,c)!==pick(docs,c)))}
async function poll(){if(busy||pushing||Q.length||!started)return;busy=true;
 try{const r=await load(FILE,etag);if(r&&!pushing&&!Q.length)take(r.d.docs,r.sha,r.etag)}
 catch(e){if(e.code==='login')gate('expired');else if(!live)setTimeout(poll,4000)}
 finally{busy=false}}
setInterval(()=>{if(!document.hidden)poll()},10000);
document.addEventListener('visibilitychange',()=>{document.hidden?push():poll()});addEventListener('online',poll);
/* Правки копятся секунду и уходят одной записью. Если план успели изменить на другом устройстве, правки накладываются на свежую версию. */
const apply=(d,q)=>{const o={...d};for(const x of q){if(x.op==='delete')delete o[x.path];else if(x.op==='set')o[x.path]=x.data;else o[x.path]=merge(o[x.path]||{},x.data)}return o};
function write(path,op,data){return new Promise((ok,no)=>{if(!live)return no(new Err('unavailable'));Q.push({path,op,data:data&&structuredClone(data),ok,no});clearTimeout(write.t);write.t=setTimeout(push,document.hidden?0:Math.max(900,last+2500-Date.now()))})}
async function push(){if(pushing||!Q.length)return;pushing=true;const q=Q;Q=[];
 try{for(let n=0;;n++){const next=apply(remote,q);try{const s=await save(FILE,{docs:next},sha,'Правка плана');past.add(sha);remote=docs=next;sha=s;etag=null;mem('cp-data',JSON.stringify(docs));break}
   catch(e){if(e.code!=='conflict'||n>4)throw e;await new Promise(r=>setTimeout(r,400*(n+1)+Math.random()*400));const r=await load(FILE);remote=r.d.docs;if(sha&&sha!==r.sha)past.add(sha);sha=r.sha}}
  fire(C);q.forEach(x=>x.ok())}
 catch(e){if(e.code==='login')gate('expired');q.forEach(x=>x.no(e.code==='conflict'?new Err('unavailable'):e))}
 finally{last=Date.now();pushing=false;if(Q.length){clearTimeout(write.t);write.t=setTimeout(push,2000)}}}
addEventListener('beforeunload',e=>{if(Q.length||pushing){push();e.preventDefault()}});addEventListener('pagehide',()=>{if(Q.length)push()});
/* Обмен с Todoist ведет одно устройство за раз. */
async function acquire({holder,ttlMs}){let r=null;try{r=await load('lock.json')}catch(e){if(e.code!=='not_found')throw e}
 if(r&&r.d.until>Date.now()&&r.d.holder!==holder)return{acquired:false};
 try{await save('lock.json',{holder,until:Date.now()+ttlMs},r?.sha,'Обмен с Todoist');return{acquired:true}}catch(e){if(e.code==='conflict')return{acquired:false};throw e}}
const db={doc:p=>({set:d=>write(p,'set',d),update:d=>write(p,'update',d),delete:()=>write(p,'delete'),acquire}),
 collection:c=>({onSnapshot(f){L.push([c,f]);if(live)f(snap(c,false));else if(Object.keys(docs).length)f(snap(c,true));return()=>{L=L.filter(x=>x[1]!==f)}}})};

/* Todoist */
let tdKey,tdSha;const TDAPI=window.PLAN_TD||'https://api.todoist.com/api/v1/';
async function tdLoad(){if(tdKey===undefined){try{const r=await load('todoist.json');tdKey=r.d.key||'';tdSha=r.sha}catch(e){if(e.code!=='not_found')throw e;tdKey='';tdSha=null}}return tdKey}
async function td(m,p,q,b,k){k??=await tdLoad().catch(()=>{throw new Err('server_unavailable')});if(!k)throw new Err('server_not_connected');let r;
 try{r=await fetch(TDAPI+p+(q?'?'+new URLSearchParams(q):''),{method:m,cache:'no-store',headers:{Authorization:'Bearer '+k,...(m==='POST'?{'Content-Type':'application/json'}:{})},body:m==='POST'?JSON.stringify(b||{}):undefined,signal:AbortSignal.timeout?.(30000)})}catch{throw new Err('server_unavailable')}
 if(r.status===401||r.status===403){tdKey=undefined;throw new Err('needs_reauth')}if(r.status===429)throw new Err('rate_limited');if(r.status>=500)throw new Err('server_unavailable');
 if(!r.ok)throw new Err('tool_error',r.status+' '+(await r.text().catch(()=>'')).slice(0,120));if(r.status===204)return null;return r.json().catch(()=>null)}
const T=t=>({id:t.id,content:t.content,description:t.description,dueDate:t.due?.date||'',projectId:t.project_id,checked:!!t.checked,completedAt:t.completed_at||null,isDeleted:!!t.is_deleted}),P=p=>({id:p.id,name:p.name,isArchived:!!p.is_archived});
const due=s=>s===undefined?{}:{due_string:s==='remove'?'no date':s,due_lang:'en'};
const HARD=['needs_reauth','server_not_connected','rate_limited','server_unavailable','login'];
async function each(a,f){const ok=[],failures=[];let i=0,stop=null;await Promise.all([0,1,2,3].map(async()=>{while(i<a.length&&!stop){const x=a[i++];try{ok.push([x,await f(x)])}catch(e){if(HARD.includes(e.code))stop=e;failures.push({item:x.id||x.content||x,error:e.message})}}}));if(stop&&!ok.length)throw stop;return{ok,failures}}
const page=(j,k,f)=>({[k]:(j?.results||[]).map(f),nextCursor:j?.next_cursor||undefined});
const tools={
 'find-projects':async i=>page(await td('GET','projects',{limit:200,...(i.cursor?{cursor:i.cursor}:{})}),'projects',P),
 'add-projects':async i=>({projects:[P(await td('POST','projects',null,{name:i.projects[0].name,color:'violet'}))]}),
 'find-tasks':async i=>page(await td('GET','tasks',{project_id:i.projectId,limit:200,...(i.cursor?{cursor:i.cursor}:{})}),'tasks',T),
 'add-tasks':async i=>{const r=await each(i.tasks,x=>td('POST','tasks',null,{content:x.content,description:x.description,project_id:x.projectId,...due(x.dueString)}));return{tasks:r.ok.map(x=>T(x[1])),failures:r.failures}},
 'update-tasks':async i=>{const r=await each(i.tasks,x=>td('POST','tasks/'+x.id,null,{content:x.content,...due(x.dueString)}));return{updatedTaskIds:r.ok.map(x=>x[0].id),failures:r.failures}},
 'complete-tasks':async i=>{const r=await each(i.ids,x=>td('POST','tasks/'+x+'/close'));return{completed:r.ok.map(x=>x[0]),failures:r.failures}},
 'fetch-object':async i=>({object:T(await td('GET','tasks/'+i.id))}),
 'delete-object':async i=>{try{await td('DELETE','tasks/'+i.id)}catch(e){if(!/^404/.test(e.message))throw e}return{success:true}}};
const mcp={callTool:async(_,t,i)=>({structuredContent:await tools[t](i)})};
const downloads={save:async({filename,data})=>{const u=URL.createObjectURL(new Blob([data])),a=document.createElement('a');a.href=u;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000)}};

/* вход */
let entered;const inside=new Promise(r=>entered=r);
const MSG={login:'GitHub не принял ключ. Скопируй его целиком или создай новый.',not_found:'Ключ не видит хранилище '+REPO+'. Проверь, что при создании ключа выбран именно этот репозиторий.',rights:'У ключа нет права на запись. Нужно право Contents: Read and write.',unavailable:'Нет связи с GitHub. Проверь интернет.',resource_exhausted:'GitHub просит подождать. Попробуй через несколько минут.',token:'Это не похоже на ключ. Скопируй его целиком.',needs_reauth:'Todoist не принял этот ключ.',server_unavailable:'Нет связи с Todoist. Попробуй позже.',rate_limited:'Todoist просит подождать. Попробуй через минуту.'};
const msg=e=>MSG[e.code]||'Не получилось: '+(e.message||e.code);
function gate(why){const G=$('gate');if(key&&!why){started=true;entered();poll();return}
 started=false;live=false;etag=null;G.hidden=false;$('g-e').textContent=why==='expired'?'Ключ GitHub больше не работает. Вставь новый.':'';$('g-key').focus()}
document.addEventListener('DOMContentLoaded',()=>{
 if(key)try{docs=JSON.parse(mem('cp-data')||'{}')}catch{}
 $('g-f').onsubmit=async e=>{e.preventDefault();const k=$('g-key').value.trim();if(!/^(github_pat_|ghp_)\w{20,}$/.test(k)){$('g-e').textContent=MSG.token;return}$('g-b').disabled=true;$('g-e').textContent='Проверяю…';
  try{const r=await gh('GET',FILE,null,null,k);const x=await gh('GET','',null,null,k);if(x.j.permissions&&x.j.permissions.push===false)throw new Err('rights');void r;key=k;mem('cp-key',k);$('g-key').value='';$('gate').hidden=true;$('g-e').textContent='';gate()}catch(x){$('g-e').textContent=msg(x)}finally{$('g-b').disabled=false}};
 /* настройки */
 const S=$('set'),say=(i,t,bad)=>{$(i).textContent=t;$(i).className=bad?'bad':''};
 $('gear').onclick=async()=>{S.showModal();for(const i of['s-te','s-pe','s-be'])say(i,'');$('s-ok').hidden=true;$('s-tn').textContent='';
  try{tdKey=undefined;const k=await tdLoad();$('s-tn').textContent=k?'Ключ сохранен и работает на всех устройствах. Чтобы сменить аккаунт, вставь новый.':'Ключ еще не добавлен.';$('s-td').hidden=!k}catch(e){say('s-te',msg(e),1)}};
 $('s-x').onclick=()=>S.close();S.addEventListener('pointerdown',e=>{if(e.target===S)S.close()});
 const keep=async k=>{tdKey=undefined;await tdLoad();tdSha=await save('todoist.json',{key:k},tdSha,'Ключ Todoist');tdKey=k};
 $('s-tf').onsubmit=async e=>{e.preventDefault();const k=$('s-tok').value.trim();if(!/^[\w.-]{20,200}$/.test(k))return say('s-te',MSG.token,1);say('s-te','Проверяю…');try{await td('GET','projects',{limit:1},null,k);await keep(k);$('s-tok').value='';$('s-tn').textContent='Ключ сохранен.';$('s-td').hidden=false;say('s-te','Todoist подключен. Включи отправку на вкладке «Задачи».')}catch(x){say('s-te',msg(x),1)}};
 $('s-td').onclick=async()=>{try{await keep('');$('s-tn').textContent='Ключ удален.';$('s-td').hidden=true;say('s-te','')}catch(x){say('s-te',msg(x),1)}};
 $('s-save').onclick=async()=>{await downloads.save({filename:'content-plan-'+new Date().toLocaleDateString('sv')+'.json',data:JSON.stringify({docs},null,1)});say('s-be','Копия скачана.')};
 let pend=null;$('s-file').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{const j=JSON.parse(await f.text());if(!j.docs||typeof j.docs!=='object'||Object.keys(j.docs).some(k=>!/^(posts|tasks|stats|config|days)\/[\w-]+$/.test(k)))throw 0;pend=j.docs;$('s-ok').hidden=false;say('s-be','Постов в копии: '+Object.keys(j.docs).filter(k=>k.startsWith('posts/')).length+'. Она заменит текущий план.')}catch{say('s-be','Это не копия контент-плана.',1)}};
 $('s-ok').onclick=async()=>{try{const r=await load(FILE);await save(FILE,{docs:pend},r.sha,'План восстановлен из копии');mem('cp-data',JSON.stringify(pend));location.reload()}catch(x){say('s-be',msg(x),1)}};
 $('s-copy').onclick=async()=>{try{await navigator.clipboard.writeText(key);say('s-pe','Ключ скопирован. Не пересылай его другим людям.')}catch{say('s-pe','Не получилось скопировать.',1)}};
 $('s-out').onclick=()=>{if(Q.length||pushing)return say('s-pe','Правки еще сохраняются, подожди пару секунд.',1);mem('cp-key',null);mem('cp-data',null);location.reload()};
 let ip=null;addEventListener('beforeinstallprompt',e=>{e.preventDefault();ip=e;$('s-inst').hidden=false});$('s-inst').onclick=async()=>{await ip?.prompt();$('s-inst').hidden=true};
 if(matchMedia('(display-mode:standalone)').matches||navigator.standalone)$('s-app').hidden=true;
 gate()});
window.claude={use:async n=>{await inside;return{db,mcp,downloads}[n]||null}};
if('serviceWorker'in navigator&&isSecureContext)navigator.serviceWorker.register('sw.js').catch(()=>{});
})();
