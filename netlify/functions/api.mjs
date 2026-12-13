import {createClient} from '@supabase/supabase-js';
const E=new TextEncoder(),J=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{'content-type':'application/json'}});
const D={ad_reward:1,daily_base:10,streak_add:2,spin:'5,10,20,50,100',ref_bonus:50,ref_new:20,coin_bdt:0.03,min_wd:3300,ad_cd:20,ad_cap:100};
const hm=async(k,d)=>new Uint8Array(await crypto.subtle.sign('HMAC',await crypto.subtle.importKey('raw',k,{name:'HMAC',hash:'SHA-256'},false,['sign']),E.encode(d)));
const hex=a=>[...a].map(b=>b.toString(16).padStart(2,'0')).join('');
const bd=o=>new Date(Date.now()+216e5-o).toISOString().slice(0,10);
export const config={path:'/api/*'};

export default async (request)=>{
 if(request.method!=='POST')return J({err:'method'},405);
 const env=process.env,sb=createClient(env.SUPABASE_URL,env.SUPABASE_KEY,{auth:{persistSession:false}});
 const route=new URL(request.url).pathname.replace(/^\/api\/?/,'');
 const p=new URLSearchParams(request.headers.get('x-init')||''),h=p.get('hash');p.delete('hash');
 const dc=[...p].map(([k,v])=>k+'='+v).sort().join('\n');
 const ok=h&&hex(await hm(await hm(E.encode('WebAppData'),E.encode(env.BOT_TOKEN)),dc))===h&&Date.now()/1000-p.get('auth_date')<86400;
 if(!ok)return J({err:'টেলিগ্রাম থেকে অ্যাপ খুলুন'},401);
 const tu=JSON.parse(p.get('user')),id=tu.id,sp=p.get('start_param')||'';
 const b=await request.json().catch(()=>({}));
 const cfg=async()=>{const o={...D};const {data}=await sb.from('settings').select('k,v');(data||[]).forEach(x=>o[x.k]=x.v);return o};
 const c=await cfg(),n=k=>Number(c[k]),day=bd(0);
 const admin=String(id)===String(env.ADMIN_ID);
 const get=async i=>(await sb.from('users').select('*').eq('id',i).maybeSingle()).data;
 let u=await get(id);
 if(!u){
  let r=/^r\d+$/.test(sp)?+sp.slice(1):0;
  if(r===id||!r||!await get(r))r=0;
  await sb.from('users').insert({id,name:(tu.first_name||'User').slice(0,30),coins:r?n('ref_new'):0,ref_by:r||null,created:Date.now()});
  if(r)await sb.rpc('add_coins',{uid:r,amt:n('ref_bonus'),ref_inc:1});
  u=await get(id);
 }
 const give=(x,extra={})=>sb.rpc('add_coins',{uid:id,amt:x,ref_inc:0}).then(()=>Object.keys(extra).length?sb.from('users').update(extra).eq('id',id):0);

 if(route==='ad'){
  const a=u.ads_day===day?u.ads_today:0;
  if(Date.now()-u.last_ad<n('ad_cd')*1000)return J({err:'একটু অপেক্ষা করুন'});
  if(a>=n('ad_cap'))return J({err:'আজকের অ্যাড লিমিট শেষ'});
  await give(n('ad_reward'),{ads_today:a+1,ads_day:day,last_ad:Date.now()});
  return J({msg:`+${n('ad_reward')} কয়েন`});
 }
 if(route==='daily'){
  if(u.last_daily===day)return J({err:'আজকের বোনাস নেওয়া হয়েছে'});
  const st=u.last_daily===bd(864e5)?u.streak+1:1,r=n('daily_base')+n('streak_add')*Math.min(st-1,6);
  await give(r,{streak:st,last_daily:day});
  return J({msg:`+${r} কয়েন (স্ট্রিক ${st})`});
 }
 if(route==='spin'){
  if(u.last_spin===day)return J({err:'আজকের স্পিন শেষ'});
  const pr=String(c.spin).split(',').map(Number).filter(x=>x>=0),L=pr.length?pr:[5],r=L[crypto.getRandomValues(new Uint32Array(1))[0]%L.length];
  await give(r,{last_spin:day});
  return J({msg:`🎉 ${r} কয়েন জিতলেন`});
 }
 if(route==='task'){
  const {data:t}=await sb.from('tasks').select('*').eq('id',b.id).eq('active',1).maybeSingle();
  if(!t)return J({err:'টাস্ক নেই'});
  const {error}=await sb.from('task_done').insert({uid:id,tid:t.id});
  if(error)return J({err:'আগেই করা হয়েছে'});
  await give(t.reward);
  return J({msg:`+${t.reward} কয়েন`});
 }
 if(route==='top'){
  const {data}=await sb.from('users').select('name,coins').order('coins',{ascending:false}).limit(20);
  return J({top:data||[]});
 }
 if(route==='wd'){
  const k=Math.floor(+b.coins),acc=String(b.account||'').trim().slice(0,80);
  if(!['bkash','nagad','usdt'].includes(b.method)||!acc)return J({err:'তথ্য ঠিক নয়'});
  if(!(k>=n('min_wd')))return J({err:`মিনিমাম ${n('min_wd')} কয়েন লাগবে`});
  const {data:okk}=await sb.rpc('take_coins',{uid:id,amt:k});
  if(!okk)return J({err:'পর্যাপ্ত কয়েন নেই'});
  await sb.from('wd').insert({uid:id,method:b.method,account:acc,coins:k,bdt:+(k*n('coin_bdt')).toFixed(2),status:'pending',created:Date.now()});
  return J({msg:'রিকোয়েস্ট পাঠানো হয়েছে'});
 }
 if(route==='admin'){
  if(!admin)return J({err:'অনুমতি নেই'},403);
  if(b.a==='set'&&b.k in D)await sb.from('settings').upsert({k:b.k,v:String(b.v)});
  if(b.a==='pay')await sb.from('wd').update({status:'paid'}).eq('id',b.id).eq('status','pending');
  if(b.a==='rej'){
   const {data:w}=await sb.from('wd').select('*').eq('id',b.id).eq('status','pending').maybeSingle();
   if(w){await sb.from('wd').update({status:'rejected'}).eq('id',w.id);await sb.rpc('add_coins',{uid:w.uid,amt:w.coins,ref_inc:0});}
  }
  if(b.a==='addtask'&&/^https:\/\//.test(b.url))await sb.from('tasks').insert({title:String(b.title).slice(0,60),url:b.url,reward:Math.floor(+b.reward)||0,active:1});
  const {data:w}=await sb.from('wd').select('*').eq('status','pending').order('id');
  const {data:s}=await sb.rpc('stats');
  return J({cfg:await cfg(),wd:w||[],stats:s&&s[0]||{n:0,c:0}});
 }
 const {data:tl}=await sb.from('tasks').select('id,title,url,reward').eq('active',1);
 const {data:dn}=await sb.from('task_done').select('tid').eq('uid',id);
 const done=new Set((dn||[]).map(x=>x.tid));
 const tasks=(tl||[]).map(t=>({...t,done:done.has(t.id)?1:0}));
 const a=u.ads_day===day?u.ads_today:0;
 return J({admin,tasks,
  cfg:{ad_reward:n('ad_reward'),spin:c.spin,ref_bonus:n('ref_bonus'),ref_new:n('ref_new'),coin_bdt:n('coin_bdt'),min_wd:n('min_wd')},
  u:{id,name:u.name,coins:u.coins,refs:u.refs,streak:u.streak,daily_ready:u.last_daily!==day,spin_ready:u.last_spin!==day,ads_left:Math.max(0,n('ad_cap')-a)}});
};
