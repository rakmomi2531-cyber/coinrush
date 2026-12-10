const E=new TextEncoder(),J=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{'content-type':'application/json'}});
const D={ad_reward:1,daily_base:10,streak_add:2,spin:'5,10,20,50,100',ref_bonus:50,ref_new:20,coin_bdt:0.03,min_wd:3300,ad_cd:20,ad_cap:100};
const hm=async(k,d)=>new Uint8Array(await crypto.subtle.sign('HMAC',await crypto.subtle.importKey('raw',k,{name:'HMAC',hash:'SHA-256'},false,['sign']),E.encode(d)));
const hex=a=>[...a].map(b=>b.toString(16).padStart(2,'0')).join('');
const bd=o=>new Date(Date.now()+216e5-o).toISOString().slice(0,10);
const cfg=async db=>{const o={...D};(await db.prepare('select k,v from settings').all()).results.forEach(x=>o[x.k]=x.v);return o};

export async function onRequestPost({request,env,params}){
 const db=env.DB,route=(params.path||[]).join('/');
 const p=new URLSearchParams(request.headers.get('x-init')||''),h=p.get('hash');p.delete('hash');
 const dc=[...p].map(([k,v])=>k+'='+v).sort().join('\n');
 const ok=h&&hex(await hm(await hm(E.encode('WebAppData'),env.BOT_TOKEN),dc))===h&&Date.now()/1000-p.get('auth_date')<86400;
 if(!ok)return J({err:'টেলিগ্রাম থেকে অ্যাপ খুলুন'},401);
 const tu=JSON.parse(p.get('user')),id=tu.id,sp=p.get('start_param')||'';
 const b=await request.json().catch(()=>({}));
 const c=await cfg(db),n=k=>Number(c[k]),day=bd(0);
 const admin=String(id)===String(env.ADMIN_ID);
 const get=i=>db.prepare('select * from users where id=?').bind(i).first();
 let u=await get(id);
 if(!u){
  let r=/^r\d+$/.test(sp)?+sp.slice(1):0;
  if(r===id||!r||!await get(r))r=0;
  await db.prepare('insert into users(id,name,coins,ref_by,created) values(?,?,?,?,?)').bind(id,(tu.first_name||'User').slice(0,30),r?n('ref_new'):0,r||null,Date.now()).run();
  if(r)await db.prepare('update users set coins=coins+?,refs=refs+1 where id=?').bind(n('ref_bonus'),r).run();
  u=await get(id);
 }
 const give=(x,set='',...v)=>db.prepare(`update users set coins=coins+?${set} where id=?`).bind(x,...v,id).run();

 if(route==='ad'){
  const a=u.ads_day===day?u.ads_today:0;
  if(Date.now()-u.last_ad<n('ad_cd')*1000)return J({err:'একটু অপেক্ষা করুন'});
  if(a>=n('ad_cap'))return J({err:'আজকের অ্যাড লিমিট শেষ'});
  await give(n('ad_reward'),',ads_today=?,ads_day=?,last_ad=?',a+1,day,Date.now());
  return J({msg:`+${n('ad_reward')} কয়েন`});
 }
 if(route==='daily'){
  if(u.last_daily===day)return J({err:'আজকের বোনাস নেওয়া হয়েছে'});
  const st=u.last_daily===bd(864e5)?u.streak+1:1,r=n('daily_base')+n('streak_add')*Math.min(st-1,6);
  await give(r,',streak=?,last_daily=?',st,day);
  return J({msg:`+${r} কয়েন (স্ট্রিক ${st})`});
 }
 if(route==='spin'){
  if(u.last_spin===day)return J({err:'আজকের স্পিন শেষ'});
  const pr=String(c.spin).split(',').map(Number).filter(x=>x>=0),L=pr.length?pr:[5],r=L[crypto.getRandomValues(new Uint32Array(1))[0]%L.length];
  await give(r,',last_spin=?',day);
  return J({msg:`🎉 ${r} কয়েন জিতলেন`});
 }
 if(route==='task'){
  const t=await db.prepare('select * from tasks where id=? and active=1').bind(b.id).first();
  if(!t)return J({err:'টাস্ক নেই'});
  const r=await db.prepare('insert or ignore into task_done(uid,tid) values(?,?)').bind(id,t.id).run();
  if(!r.meta.changes)return J({err:'আগেই করা হয়েছে'});
  await give(t.reward);
  return J({msg:`+${t.reward} কয়েন`});
 }
 if(route==='top'){
  return J({top:(await db.prepare('select name,coins from users order by coins desc limit 20').all()).results});
 }
 if(route==='wd'){
  const k=Math.floor(+b.coins),acc=String(b.account||'').trim().slice(0,80);
  if(!['bkash','nagad','usdt'].includes(b.method)||!acc)return J({err:'তথ্য ঠিক নয়'});
  if(!(k>=n('min_wd')))return J({err:`মিনিমাম ${n('min_wd')} কয়েন লাগবে`});
  const d=await db.prepare('update users set coins=coins-? where id=? and coins>=?').bind(k,id,k).run();
  if(!d.meta.changes)return J({err:'পর্যাপ্ত কয়েন নেই'});
  await db.prepare('insert into wd(uid,method,account,coins,bdt,created) values(?,?,?,?,?,?)').bind(id,b.method,acc,k,+(k*n('coin_bdt')).toFixed(2),Date.now()).run();
  return J({msg:'রিকোয়েস্ট পাঠানো হয়েছে'});
 }
 if(route==='admin'){
  if(!admin)return J({err:'অনুমতি নেই'},403);
  if(b.a==='set'&&b.k in D)await db.prepare('insert or replace into settings values(?,?)').bind(b.k,String(b.v)).run();
  if(b.a==='pay')await db.prepare("update wd set status='paid' where id=? and status='pending'").bind(b.id).run();
  if(b.a==='rej'){
   const w=await db.prepare("select * from wd where id=? and status='pending'").bind(b.id).first();
   if(w)await db.batch([db.prepare("update wd set status='rejected' where id=?").bind(w.id),db.prepare('update users set coins=coins+? where id=?').bind(w.coins,w.uid)]);
  }
  if(b.a==='addtask'&&/^https:\/\//.test(b.url))await db.prepare('insert into tasks(title,url,reward) values(?,?,?)').bind(String(b.title).slice(0,60),b.url,Math.floor(+b.reward)||0).run();
  const w=await db.prepare("select * from wd where status='pending' order by id").all(),s=await db.prepare('select count(*) n,sum(coins) c from users').first();
  return J({cfg:await cfg(db),wd:w.results,stats:s});
 }
 const tasks=(await db.prepare('select t.id,t.title,t.url,t.reward,(select 1 from task_done d where d.uid=? and d.tid=t.id) done from tasks t where active=1').bind(id).all()).results;
 const a=u.ads_day===day?u.ads_today:0;
 return J({admin,tasks,
  cfg:{ad_reward:n('ad_reward'),spin:c.spin,ref_bonus:n('ref_bonus'),ref_new:n('ref_new'),coin_bdt:n('coin_bdt'),min_wd:n('min_wd')},
  u:{id,name:u.name,coins:u.coins,refs:u.refs,streak:u.streak,daily_ready:u.last_daily!==day,spin_ready:u.last_spin!==day,ads_left:Math.max(0,n('ad_cap')-a)}});
}
