/* azerbook on the web: a social network for WoW: Forever players.
   Needs window.AZB_CONFIG = { url, key } (Supabase project URL and anon key) and supabase-js v2. */
(function(){
"use strict";
const CFG = window.AZB_CONFIG || {};
const BASE = (document.currentScript && document.currentScript.src || '').replace(/[^/]*$/, '');
const sb = window.supabase.createClient(CFG.url, CFG.key, { auth:{ persistSession:true, autoRefreshToken:true } });

/* ---------- constants ---------- */
const CLASS_COLORS = { WARRIOR:'#C69B6D', PALADIN:'#F48CBA', HUNTER:'#AAD372', ROGUE:'#FFF468', PRIEST:'#FFFFFF',
  SHAMAN:'#0070DD', MAGE:'#3FC7EB', WARLOCK:'#8788EE', DRUID:'#FF7C0A' };
const CLASS_NAMES = { WARRIOR:'Warrior', PALADIN:'Paladin', HUNTER:'Hunter', ROGUE:'Rogue', PRIEST:'Priest',
  SHAMAN:'Shaman', MAGE:'Mage', WARLOCK:'Warlock', DRUID:'Druid' };
const ACTIVITIES = [['','Nothing set'],['questing','Questing'],['dungeons','Dungeons'],['raiding','Raiding'],['pvp','PvP'],
  ['crafting','Crafting'],['trading','Trading'],['roleplay','Roleplay'],['chilling','Hanging out']];
const RELATIONSHIPS = ['','Single','In a relationship','Engaged','Married',"It's complicated",'Looking for group'];
const INSTANCES = { mc:'Molten Core', ony:"Onyxia's Lair", bwl:'Blackwing Lair', zg:"Zul'Gurub", aq20:'Ruins of Ahn\'Qiraj', aq40:'Temple of Ahn\'Qiraj', naxx:'Naxxramas' };
const STORY_TTL = 24*3600*1000;
const PAGE = 25;

/* ---------- state ---------- */
const S = { session:null, me:null, friends:new Map(), unread:0, route:'', feedTab:'everyone', feedSort:'new', feedQuery:'', shown:PAGE,
            openComments:new Set(), profileTab:'wall', importFiles:[] };
let root;

/* ---------- small helpers ---------- */
const esc = s => String(s==null?'':s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $ = (sel, el) => (el||root).querySelector(sel);
const $$ = (sel, el) => Array.from((el||root).querySelectorAll(sel));
const slug = n => encodeURIComponent(n||'');
const color = c => CLASS_COLORS[(c||'').toUpperCase()] || '#c8a24a';
function av(p, size){ p = p||{}; const ini = (p.name||'?').trim()[0]||'?';
  return `<span class="azb-av ${size||'m'}" style="background:${color(p.class)}" title="${esc(p.name)}">${esc(ini.toUpperCase())}</span>`; }
function plink(p){ return p ? `<a href="#/profile/${slug(p.name)}">${esc(p.name)}</a>` : 'Someone'; }
function ago(t){ const s = Math.max(0,(Date.now()-new Date(t).getTime())/1000);
  if(s<60) return 'Just now'; if(s<3600) return Math.floor(s/60)+' min'; if(s<86400) return Math.floor(s/3600)+' hr';
  if(s<7*86400) return Math.floor(s/86400)+' d';
  return new Date(t).toLocaleDateString(undefined,{month:'short',day:'numeric',year: new Date(t).getFullYear()===new Date().getFullYear()?undefined:'numeric'}); }
function when(t){ return new Date(t).toLocaleString(undefined,{weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}); }
function countdown(t){ const s=(new Date(t).getTime()-Date.now())/1000; if(s<0) return s>-3*3600?'Happening now':'Over';
  const d=Math.floor(s/86400), h=Math.floor(s%86400/3600), m=Math.floor(s%3600/60); return 'Starts in '+(d?d+'d ':'')+(h?h+'h ':'')+m+'m'; }
function rich(text){ return esc(text).replace(/(^|\s)@([A-Za-z\u00C0-\u00FF'][A-Za-z\u00C0-\u00FF']+(?: [A-Z\u00C0-\u00DE][A-Za-z\u00C0-\u00FF']+)?)/g,
  (m, pre, name) => `${pre}<a class="azb-mention" href="#/profile/${slug(name)}">@${name}</a>`)
  .replace(/https?:\/\/[^\s<]+/g, u => `<a href="${u}" target="_blank" rel="noopener nofollow">${u}</a>`); }
function lvlLine(p){ const bits=[]; if(p.level) bits.push('Level '+p.level); if(p.race) bits.push(esc(p.race)); if(p.class) bits.push(esc(CLASS_NAMES[p.class]||p.class));
  return bits.join(' '); }
function toast(html){ const t=document.createElement('div'); t.className='azb-toast'; t.innerHTML=html; root.appendChild(t); setTimeout(()=>t.remove(), 4500); }
function err(e){ console.error(e); toast('<b style="color:#ff8a80">Something went wrong</b><br><span class="azb-small">'+esc(e && (e.message||e.error_description) || e)+'</span>'); }
async function q(promise){ const r = await promise; if(r.error) throw r.error; return r.data; }
const isFriend = id => S.friends.get(id) && S.friends.get(id).status==='accepted';

/* ---------- data ---------- */
const POST_SELECT = 'id,text,pub,story,ev,game_id,created_at,author:profiles!posts_author_fkey(id,name,class,level,race,guild,owner),'+
  'target:profiles!posts_target_fkey(id,name,class),likes(profile_id,who:profiles(name)),'+
  'comments(id,text,created_at,author:profiles(id,name,class)),rsvps(profile_id,status,role,who:profiles(name,class))';

async function loadMe(){
  S.session = (await sb.auth.getSession()).data.session;
  S.me = null; S.friends = new Map();
  if(!S.session) return;
  S.me = (await q(sb.from('profiles').select('*').eq('owner', S.session.user.id).maybeSingle()));
  if(S.me) await loadFriends();
}
async function loadFriends(){
  const rows = await q(sb.from('friendships').select('a,b,requester,status,created_at').or(`a.eq.${S.me.id},b.eq.${S.me.id}`));
  S.friends = new Map(rows.map(r => [r.a===S.me.id ? r.b : r.a, r]));
}
async function loadUnread(){
  if(!S.me) return;
  const { count } = await sb.from('notifications').select('id',{count:'exact',head:true}).eq('read',false);
  S.unread = count||0; const b=$('#azb-nb'); if(b){ b.textContent=S.unread; b.style.display=S.unread?'':'none'; }
}
async function fetchPosts(opts){
  let qr = sb.from('posts').select(POST_SELECT).order('created_at',{ascending:false});
  if(opts.wallOf) qr = qr.or(`author.eq.${opts.wallOf},target.eq.${opts.wallOf}`);
  if(opts.events) qr = qr.not('ev','is',null);
  if(opts.id) qr = qr.eq('id', opts.id);
  qr = qr.limit(opts.limit||300);
  const rows = await q(qr);
  rows.forEach(p => { (p.comments||[]).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at)); });
  return rows;
}
function popularity(p){ const h=(Date.now()-new Date(p.created_at))/3.6e6; return ((p.likes||[]).length + 2*(p.comments||[]).length + 1)/Math.pow(h+2,1.3); }
function evWhen(p){ return p.ev && p.ev.when ? (typeof p.ev.when==='number' ? p.ev.when*1000 : new Date(p.ev.when).getTime()) : null; }

/* ---------- shell ---------- */
function shell(active, center, right){
  const me=S.me, nav=(r,ico,t,extra)=>`<a href="#/${r}" class="${active===r?'on':''}"><span class="ico">${ico}</span><span class="t">${t}</span>${extra||''}</a>`;
  return `
  <header class="azb-top">
    <a href="#/"><img class="logo" src="${BASE}logo.png" alt="azerbook"></a>
    <div class="search"><input id="azb-search" placeholder="Search azerbook" value="${esc(S.feedQuery)}"></div>
    <nav class="azb-nav">
      ${nav('', '\u2302', 'Home')}${nav('friends','\u260D','Friends', reqCount()?`<span class="azb-badge">${reqCount()}</span>`:'')}
      ${nav('events','\u2726','Events')}${nav('notifications','\u2709','Alerts', `<span class="azb-badge" id="azb-nb" style="${S.unread?'':'display:none'}">${S.unread}</span>`)}
      ${me ? `<a href="#/profile/${slug(me.name)}" class="${active==='me'?'on':''}">${av(me,'s')}<span class="t">${esc(me.name.split(' ')[0])}</span></a>` : `<a href="#/signin">Sign in</a>`}
    </nav>
  </header>
  <div class="azb-wrap">
    <aside class="azb-left">
      ${me ? `<a href="#/profile/${slug(me.name)}">${av(me,'s')} <b>${esc(me.name)}</b></a>` : ''}
      ${nav('', '\u2302', 'News Feed')}${me?nav('journal','\u270E','Journal'):''}${nav('friends','\u260D','Friends')}${nav('people','\u263A','People')}
      ${nav('events','\u2726','Events')}${me?nav('notifications','\u2709','Notifications'):''}${me?nav('import','\u21EA','Import from game'):''}${me?nav('settings','\u2699','Settings'):''}
      <div class="azb-foot">azerbook \u00B7 by SageNoRage<br>Also <a href="https://www.curseforge.com/wow/search?search=azerbook" target="_blank" rel="noopener">in the game</a> as an addon</div>
    </aside>
    <main class="azb-center">${center}</main>
    <aside class="azb-right">${right||''}</aside>
  </div>`;
}
const reqCount = () => S.me ? [...S.friends.values()].filter(f=>f.status==='pending' && f.requester!==S.me.id).length : 0;

async function rightColumn(){
  let html='';
  if(S.me){
    const reqIds=[...S.friends.entries()].filter(([,f])=>f.status==='pending'&&f.requester!==S.me.id).map(([id])=>id);
    if(reqIds.length){
      const ppl=await q(sb.from('profiles').select('id,name,class,level').in('id',reqIds));
      html+=`<div class="azb-card"><h3>Friend requests</h3>${ppl.map(p=>`<div class="azb-person">${av(p,'s')}<div class="azb-spacer">${plink(p)}</div>
        <button class="azb-btn small" data-act="accept" data-id="${p.id}">Confirm</button></div>`).join('')}</div>`;
    }
    const sugg = await suggestions(5);
    if(sugg.length) html+=`<div class="azb-card"><h3>People you may know</h3>${sugg.map(p=>`<div class="azb-person">${av(p,'s')}
      <div class="azb-spacer">${plink(p)}<div class="azb-small azb-faint">${esc(p.guild?'<'+p.guild+'>':lvlLine(p))}</div></div>
      <button class="azb-btn small ghost" data-act="add" data-id="${p.id}">Add</button></div>`).join('')}</div>`;
  }
  const evs=(await fetchPosts({events:true,limit:40})).filter(p=>{const w=evWhen(p); return w && w>Date.now()-3*3600e3;})
    .sort((a,b)=>evWhen(a)-evWhen(b)).slice(0,4);
  html+=`<div class="azb-card"><h3>Upcoming events</h3>${evs.length?evs.map(p=>`<div class="azb-person"><div class="azb-spacer">
    <a href="#/post/${p.id}"><b>${esc(p.ev.title||'Event')}</b></a><div class="azb-small azb-faint">${esc(when(evWhen(p)))}</div></div></div>`).join('')
    :'<div class="azb-faint azb-small">Nothing planned yet.</div>'}</div>`;
  return html;
}
async function suggestions(n){
  if(!S.me) return [];
  const known=new Set([S.me.id,...S.friends.keys()]);
  let ppl=[];
  if(S.me.guild) ppl = await q(sb.from('profiles').select('id,name,class,level,guild,race,owner').eq('guild',S.me.guild).not('owner','is',null).limit(30));
  const more = await q(sb.from('profiles').select('id,name,class,level,guild,race,owner').not('owner','is',null).order('updated_at',{ascending:false}).limit(30));
  const seen=new Set(); return ppl.concat(more).filter(p=>!known.has(p.id)&&!seen.has(p.id)&&seen.add(p.id)).slice(0,n);
}

/* ---------- post rendering ---------- */
function postHTML(p){
  const me=S.me, mine = me && (p.author.id===me.id || (p.target && p.target.id===me.id));
  const liked = me && (p.likes||[]).some(l=>l.profile_id===me.id);
  const others=(p.likes||[]).filter(l=>!me||l.profile_id!==me.id);
  let likeLine='';
  if(liked || others.length){
    const first = others[0] && others[0].who ? others[0].who.name : null;
    if(liked) likeLine = others.length ? `You and ${others.length} other${others.length>1?'s':''} like this` : 'You like this';
    else likeLine = others.length===1 ? `${esc(first)} likes this` : `${esc(first)} and ${others.length-1} other${others.length>2?'s':''} like this`;
  }
  const cm = p.comments||[], openAll = S.openComments.has(p.id), showC = openAll ? cm : cm.slice(-2);
  const story = p.story && (Date.now()-new Date(p.created_at)<STORY_TTL);
  return `<article class="azb-card azb-post" data-post="${p.id}">
    <div class="head">${av(p.author)}<div class="azb-spacer">
      <div class="who">${plink(p.author)}${p.target && p.target.id!==p.author.id ? ' \u25B8 '+plink(p.target):''}
        ${p.story?'<span class="tag">'+(story?'Story':'Milestone')+'</span>':''}${p.ev?'<span class="tag">Event</span>':''}${p.game_id?'<span class="tag">From the game</span>':''}</div>
      <div class="meta"><a href="#/post/${p.id}" class="azb-faint">${esc(ago(p.created_at))}</a> \u00B7 ${p.pub?'Public':'Friends'}</div></div>
      ${mine?`<button class="azb-menu" data-act="delpost" data-id="${p.id}" title="Delete post">\u22EF</button>`:''}</div>
    ${p.ev?eventBox(p):''}
    <div class="body">${rich(p.text)}</div>
    ${likeLine?`<div class="likes">\u2665 ${likeLine}</div>`:''}
    <div class="bar"><button data-act="like" data-id="${p.id}" class="${liked?'on':''}">\u2665 Like</button>
      <button data-act="comment" data-id="${p.id}">\u270E Comment${cm.length?' ('+cm.length+')':''}</button></div>
    <div class="azb-comments">
      ${!openAll && cm.length>2?`<a href="javascript:void 0" data-act="allc" data-id="${p.id}" class="azb-small">View all ${cm.length} comments</a>`:''}
      ${showC.map(c=>`<div class="azb-comment">${av(c.author,'s')}<div><div class="bubble">${plink(c.author)} ${rich(c.text)}</div>
        <div class="x">${esc(ago(c.created_at))}${me && (c.author.id===me.id || p.author.id===me.id)?` \u00B7 <a href="javascript:void 0" data-act="delc" data-id="${c.id}">Delete</a>`:''}</div></div></div>`).join('')}
      ${me?`<form class="azb-comment" data-form="comment" data-id="${p.id}">${av(me,'s')}<input name="t" maxlength="200" placeholder="Write a comment\u2026"></form>`:''}
    </div></article>`;
}
function eventBox(p){
  const ev=p.ev, w=evWhen(p), me=S.me, rs=p.rsvps||[], mineR=me && rs.find(r=>r.profile_id===me.id);
  const going=rs.filter(r=>r.status==='going'), maybe=rs.filter(r=>r.status==='maybe');
  let slots='';
  if(ev.group && ev.group.slots){
    const s=ev.group.slots, c=r=>going.filter(x=>x.role===r).length;
    slots=`<div class="azb-slots"><span>\u{1F6E1} Tank <b>${c('tank')}/${s.tank||0}</b></span><span>\u271A Healer <b>${c('heal')}/${s.heal||0}</b></span><span>\u2694 DPS <b>${c('dps')}/${s.dps||0}</b></span><span class="azb-faint">${going.length}/${ev.group.size||'?'}</span></div>`;
  }
  return `<div class="azb-event"><div class="title">${esc(ev.title||'Event')}</div>
    <div class="azb-small">${w?esc(when(w))+' \u00B7 <b>'+esc(countdown(w))+'</b>':''}${ev.where?' \u00B7 '+esc(ev.where):''}
      ${ev.group&&ev.group.inst?' \u00B7 '+esc(INSTANCES[ev.group.inst]||ev.group.inst):''}${ev.aud?' \u00B7 '+esc(ev.aud==='guild'?'Guild':ev.aud==='friends'?'Friends':'Everyone'):''}</div>
    ${slots}
    <div class="azb-small" style="margin:6px 0">${going.length} going${going.length?': '+going.slice(0,8).map(r=>esc(r.who&&r.who.name)).join(', '):''}${maybe.length?' \u00B7 '+maybe.length+' maybe':''}</div>
    ${me?`<div class="azb-row wrap">
      ${ev.group ? ['tank','heal','dps'].map(r=>`<button class="azb-btn small ${mineR&&mineR.status==='going'&&mineR.role===r?'':'ghost'}" data-act="rsvp" data-id="${p.id}" data-s="going" data-r="${r}">${r==='heal'?'Healer':r==='dps'?'DPS':'Tank'}</button>`).join('')
        : `<button class="azb-btn small ${mineR&&mineR.status==='going'?'':'ghost'}" data-act="rsvp" data-id="${p.id}" data-s="going">Going</button>`}
      <button class="azb-btn small ${mineR&&mineR.status==='maybe'?'':'ghost'}" data-act="rsvp" data-id="${p.id}" data-s="maybe">Maybe</button>
      ${mineR?`<button class="azb-btn small ghost" data-act="unrsvp" data-id="${p.id}">Can't go</button>`:''}</div>`:''}
  </div>`;
}
function composer(target){
  if(!S.me) return '';
  const wall = target && target.id!==S.me.id;
  return `<form class="azb-card" data-form="post" data-target="${target?target.id:''}">
    <div class="azb-row">${av(S.me)}<textarea name="t" maxlength="400" placeholder="${wall?'Write something to '+esc(target.name.split(' ')[0])+'\u2026':"What's on your mind, "+esc(S.me.name.split(' ')[0])+'?'}"></textarea></div>
    <div class="evf" style="display:none">
      <div class="azb-row wrap"><div style="flex:2;min-width:180px"><label>Event name</label><input name="title" maxlength="60"></div>
      <div style="flex:1;min-width:170px"><label>Day and time</label><input name="when" type="datetime-local"></div></div>
      <div class="azb-row wrap"><div style="flex:2;min-width:180px"><label>Where</label><input name="where" maxlength="60"></div>
      <div style="flex:1;min-width:170px"><label>Raid or dungeon sign-ups</label><select name="inst"><option value="">None, just Going / Maybe</option>
        <option value="5">5-player dungeon (1 tank, 1 healer, 3 DPS)</option><option value="10">10-player (2 / 3 / 5)</option>
        <option value="20">20-player (2 / 5 / 13)</option><option value="40">40-player raid (4 / 10 / 26)</option></select></div></div>
      <label>Who can see it</label><select name="aud"><option value="everyone">Everyone</option><option value="friends">Friends</option><option value="guild">Guild</option></select>
    </div>
    <div class="azb-row" style="margin-top:10px">
      ${wall?'':`<button type="button" class="azb-btn ghost small" data-act="evtoggle">\u2726 Event</button>
      <label class="azb-row azb-small" style="margin:0;width:auto"><input type="checkbox" name="story" style="width:auto"> Story (24 hours)</label>`}
      <span class="azb-spacer"></span>
      ${wall?'':`<select name="pub" style="width:auto"><option value="1">Public</option><option value="0">Friends only</option></select>`}
      <button class="azb-btn">Post</button></div></form>`;
}
function bindPosts(scope, refresh){
  scope.onclick = async e => {
    const b = e.target.closest('[data-act]'); if(!b) return;
    const id=b.dataset.id, act=b.dataset.act;
    try{
      if(act==='evtoggle'){ const f=b.closest('form'); const v=$('.evf',f); v.style.display=v.style.display==='none'?'':'none'; return; }
      if(!S.me){ location.hash='#/signin'; return; }
      if(act==='like'){ if(b.classList.contains('on')) await q(sb.from('likes').delete().match({post_id:id,profile_id:S.me.id}));
                        else await q(sb.from('likes').insert({post_id:id,profile_id:S.me.id})); }
      else if(act==='comment'){ const inp=$(`form[data-id="${id}"] input`); if(inp) inp.focus(); return; }
      else if(act==='allc'){ S.openComments.add(id); }
      else if(act==='delpost'){ if(!confirm('Delete this post?')) return; await q(sb.from('posts').delete().eq('id',id)); }
      else if(act==='delc'){ await q(sb.from('comments').delete().eq('id',id)); }
      else if(act==='rsvp'){ await q(sb.from('rsvps').upsert({post_id:id,profile_id:S.me.id,status:b.dataset.s,role:b.dataset.r||null})); }
      else if(act==='unrsvp'){ await q(sb.from('rsvps').delete().match({post_id:id,profile_id:S.me.id})); }
      else if(act==='accept'||act==='add'){ await friendAction(act,id); }
      else return;
      refresh();
    }catch(x){ err(x); }
  };
  scope.onsubmit = async e => {
    const f=e.target; e.preventDefault(); if(!S.me) return;
    try{
      if(f.dataset.form==='comment'){ const t=f.t.value.trim(); if(!t) return; f.t.disabled=true;
        await q(sb.from('comments').insert({post_id:f.dataset.id, author:S.me.id, text:t})); S.openComments.add(f.dataset.id); }
      else if(f.dataset.form==='post'){
        const t=f.t.value.trim(), target=f.dataset.target||null, evOn=$('.evf',f) && $('.evf',f).style.display!=='none';
        if(!t && !(evOn && f.title.value.trim())) return;
        const row={author:S.me.id, text:t||f.title.value.trim(), target: target&&target!==S.me.id?target:null,
                   pub: target&&target!==S.me.id ? false : (!f.pub || f.pub.value==='1'), story: !!(f.story&&f.story.checked)};
        if(evOn){
          if(!f.title.value.trim()||!f.when.value){ toast('An event needs a name and a day and time.'); return; }
          row.ev={title:f.title.value.trim().slice(0,60), when:new Date(f.when.value).toISOString(), where:f.where.value.trim().slice(0,60), aud:f.aud.value};
          const sizes={5:[1,1,3],10:[2,3,5],20:[2,5,13],40:[4,10,26]}[f.inst.value];
          if(sizes) row.ev.group={size:+f.inst.value, slots:{tank:sizes[0],heal:sizes[1],dps:sizes[2]}};
          if(row.ev.aud!=='everyone') row.pub=false;
        }
        f.querySelector('button.azb-btn:not(.ghost)').disabled=true;
        await q(sb.from('posts').insert(row));
      } else return;
      refresh();
    }catch(x){ err(x); refresh(); }
  };
}
async function friendAction(act,id){
  if(act==='add'){ const a=S.me.id<id?S.me.id:id, b=S.me.id<id?id:S.me.id;
    await q(sb.from('friendships').insert({a,b,requester:S.me.id})); toast('Friend request sent.'); }
  if(act==='accept'){ const f=S.friends.get(id); await q(sb.from('friendships').update({status:'accepted'}).match({a:f.a,b:f.b})); }
  if(act==='unfriend'||act==='decline'||act==='cancel'){ const f=S.friends.get(id); await q(sb.from('friendships').delete().match({a:f.a,b:f.b})); }
  await loadFriends();
}

/* ---------- views ---------- */
async function viewFeed(){
  const [posts,right]=await Promise.all([fetchPosts({}), rightColumn()]);
  const now=Date.now(), stories=posts.filter(p=>p.story && now-new Date(p.created_at)<STORY_TTL);
  let list=posts.filter(p=>!p.story || now-new Date(p.created_at)>=STORY_TTL || true);
  if(S.feedTab==='friends' && S.me) list=list.filter(p=>p.author.id===S.me.id || isFriend(p.author.id) || (S.me.guild && p.author.guild===S.me.guild));
  if(S.feedTab==='mine' && S.me) list=list.filter(p=>p.author.id===S.me.id || (p.target&&p.target.id===S.me.id));
  if(S.feedQuery){ const qq=S.feedQuery.toLowerCase(); list=list.filter(p=>(p.text+' '+p.author.name+' '+(p.ev?p.ev.title:'')).toLowerCase().includes(qq)); }
  if(S.feedSort==='popular') list.sort((a,b)=>popularity(b)-popularity(a));
  const tab=(k,t)=>`<button data-tab="${k}" class="${S.feedTab===k?'on':''}">${t}</button>`, srt=(k,t)=>`<button data-sort="${k}" class="${S.feedSort===k?'on':''}">${t}</button>`;
  const center = `
    ${S.me && !S.me.from_game ? '' : ''}
    ${!S.me ? `<div class="azb-card"><h2>Welcome to azerbook</h2><p>The social network for WoW: Forever players, now on the web. Make a profile for your character, post, add friends and plan raids, or bring over everything from the azerbook addon.</p>
      <div class="azb-row"><a class="azb-btn" href="#/signup">Create an account</a><a class="azb-btn ghost" href="#/signin">Sign in</a></div></div>`:''}
    ${stories.length?`<div class="azb-card"><h3>Stories</h3><div class="azb-stories">${stories.map(p=>`<div class="azb-story" data-go="#/post/${p.id}">
      ${av(p.author,'s')}<div class="txt">${esc(p.text)}</div><div class="azb-small"><b>${esc(p.author.name)}</b><br>${esc(ago(p.created_at))}</div></div>`).join('')}</div></div>`:''}
    ${composer(null)}
    <div class="azb-row wrap"><div class="azb-tabs">${tab('everyone','Everyone')}${S.me?tab('friends','Friends & Guild')+tab('mine','Mine'):''}</div>
      <span class="azb-spacer"></span><div class="azb-tabs">${srt('new','Newest')}${srt('popular','Popular')}</div></div>
    ${S.feedQuery?`<div class="azb-small azb-faint" style="margin-bottom:8px">Showing posts matching \u201C${esc(S.feedQuery)}\u201D \u00B7 <a href="javascript:void 0" data-clearq>clear</a></div>`:''}
    <div id="azb-list">${list.slice(0,S.shown).map(postHTML).join('') || '<div class="azb-card azb-empty">No posts yet. Say hello!</div>'}</div>
    ${list.length>S.shown?'<div style="text-align:center"><button class="azb-btn ghost" data-more>Show more</button></div>':''}`;
  render(shell('', center, right));
  const c=$('.azb-center'); bindPosts(root, ()=>route(true));
  c.addEventListener('click', e=>{
    const t=e.target.closest('[data-tab]'); if(t){ S.feedTab=t.dataset.tab; S.shown=PAGE; route(true); }
    const s=e.target.closest('[data-sort]'); if(s){ S.feedSort=s.dataset.sort; route(true); }
    if(e.target.closest('[data-more]')){ S.shown+=PAGE; route(true); }
    if(e.target.closest('[data-clearq]')){ S.feedQuery=''; route(true); }
    const g=e.target.closest('[data-go]'); if(g) location.hash=g.dataset.go;
  });
}
async function viewPost(id){
  const [rows,right]=await Promise.all([fetchPosts({id}), rightColumn()]);
  S.openComments.add(id);
  render(shell('', rows.length?postHTML(rows[0]):'<div class="azb-card azb-empty">That post is gone, or only its author\'s friends can see it.</div>', right));
  bindPosts(root, ()=>route(true));
}
async function viewProfile(name){
  const p = await q(sb.from('profiles').select('*').ilike('name', name.replace(/[%_]/g,'\\$&')).maybeSingle());
  if(!p){ render(shell('', '<div class="azb-card azb-empty">No azerbook profile called '+esc(name)+'.</div>', await rightColumn())); return; }
  const me=S.me, self=me&&p.id===me.id, f=S.friends.get(p.id);
  const [posts, journal, friendRows] = await Promise.all([
    S.profileTab==='wall'?fetchPosts({wallOf:p.id, limit:100}):Promise.resolve([]),
    S.profileTab==='journal'?q(sb.from('journal').select('*').eq('profile_id',p.id).order('t',{ascending:false}).limit(300)):Promise.resolve([]),
    q(sb.from('friendships').select('a,b').eq('status','accepted').or(`a.eq.${p.id},b.eq.${p.id}`))]);
  const fids=friendRows.map(r=>r.a===p.id?r.b:r.a);
  const fl = fids.length ? await q(sb.from('profiles').select('id,name,class,level').in('id',fids.slice(0,12))) : [];
  let btn='';
  if(me && !self && p.owner){
    if(!f) btn=`<button class="azb-btn" data-fa="add">+ Add friend</button>`;
    else if(f.status==='accepted') btn=`<button class="azb-btn ghost" data-fa="unfriend">\u2713 Friends</button>`;
    else if(f.requester===me.id) btn=`<button class="azb-btn ghost" data-fa="cancel">Request sent \u00B7 Cancel</button>`;
    else btn=`<button class="azb-btn" data-fa="accept">Confirm request</button><button class="azb-btn ghost" data-fa="decline">Delete</button>`;
  }
  if(self) btn=`<a class="azb-btn ghost" href="#/settings">Edit profile</a>`;
  const act=ACTIVITIES.find(a=>a[0]===p.activity);
  const about=[ ['Status',p.status],['Guild',p.guild?'<'+p.guild+'>':''],['Zone',p.zone],['Up to',act&&act[0]?act[1]:''],['Relationship',p.rel],['Hometown',p.home],['Mood',p.mood],['',p.lfg?'Looking for group':''] ]
    .filter(r=>r[1]).map(r=>`<div>${r[0]?`<span class="k">${r[0]}</span>`:''}${esc(r[1])}</div>`).join('');
  const tab=(k,t)=>`<button data-ptab="${k}" class="${S.profileTab===k?'on':''}">${t}</button>`;
  const canWall = me && (self || isFriend(p.id));
  const center=`<div class="azb-card">
      <div class="azb-banner" style="background:linear-gradient(135deg, ${color(p.class)}cc, rgba(0,0,0,.85) 75%), url(${BASE}parch.jpg)"></div>
      <div class="azb-phead">${av(p,'l')}<div class="azb-spacer" style="padding-bottom:6px"><h1>${esc(p.name)}</h1>
        <div>${lvlLine(p)}${p.guild?' \u00B7 &lt;'+esc(p.guild)+'&gt;':''}</div>
        ${!p.owner?'<div class="azb-small azb-faint">Seen in the game. This player hasn\'t joined azerbook on the web yet.</div>':''}</div>
        <div class="azb-row" style="padding-bottom:8px">${btn}</div></div>
      ${p.bio?`<p style="margin:14px 6px 0">${esc(p.bio)}</p>`:''}
      <div class="azb-tabs" style="margin:14px 0 0">${tab('wall','Wall')}${tab('journal','Journal')}${tab('about','About')}${tab('friends','Friends ('+fids.length+')')}</div></div>
    ${S.profileTab==='wall' ? (canWall?composer(p):'') + (posts.map(postHTML).join('')||'<div class="azb-card azb-empty">Nothing on this wall yet.</div>') : ''}
    ${S.profileTab==='journal' ? journalHTML(journal, self) : ''}
    ${S.profileTab==='about' ? `<div class="azb-card azb-about"><h2>About</h2>${about||'<div class="azb-faint">Nothing here yet.</div>'}
        <div><span class="k">Joined</span>${esc(new Date(p.created_at).toLocaleDateString())}</div></div>` : ''}
    ${S.profileTab==='friends' ? `<div class="azb-card"><h2>Friends</h2>${fl.length?`<div class="azb-grid">${fl.map(x=>`<div class="azb-tile">${av(x)}<div>${plink(x)}</div><div class="azb-small azb-faint">${lvlLine(x)}</div></div>`).join('')}</div>`:'<div class="azb-faint">No friends yet.</div>'}</div>` : ''}`;
  render(shell(self?'me':'', center, await rightColumn()));
  bindPosts(root, ()=>route(true));
  $('.azb-center').addEventListener('click', async e=>{
    const t=e.target.closest('[data-ptab]'); if(t){ S.profileTab=t.dataset.ptab; route(true); return; }
    const b=e.target.closest('[data-fa]'); if(b){ try{ if(b.dataset.fa==='unfriend' && !confirm('Unfriend '+p.name+'?')) return; await friendAction(b.dataset.fa,p.id); route(true);}catch(x){err(x);} }
    const d=e.target.closest('[data-jdel]'); if(d){ try{ await q(sb.from('journal').delete().eq('id',d.dataset.jdel)); route(true);}catch(x){err(x);} }
  });
  const jf=$('form[data-form="jnote"]'); if(jf) jf.addEventListener('submit', async e=>{ e.preventDefault(); e.stopPropagation(); const t=jf.t.value.trim(); if(!t) return;
    try{ await q(sb.from('journal').insert({profile_id:S.me.id, kind:'note', text:t.slice(0,200), lvl:S.me.level, zone:S.me.zone||null})); route(true);}catch(x){err(x);} }, true);
}
function journalHTML(rows, self){
  const icon={level:'\u2B06',zone:'\u2691',loot:'\u25C6',boss:'\u2620',quests:'!',gold:'\u25CF',death:'\u271D',note:'\u270E',start:'\u2605',ach:'\u2726'};
  return `<div class="azb-card"><h2>Journal</h2>
    ${self?`<form data-form="jnote" class="azb-row" style="margin-bottom:16px"><input name="t" maxlength="200" placeholder="Add a note to your journal\u2026"><button class="azb-btn">Add</button></form>`:''}
    ${rows.length?`<div class="azb-journal">${rows.map(j=>`<div class="azb-jentry"><b>${icon[j.kind]||'\u2022'} ${esc(j.text)}</b>
      <div class="azb-small azb-faint">${esc(new Date(j.t).toLocaleString(undefined,{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'}))}${j.lvl?' \u00B7 Level '+j.lvl:''}${j.zone?' \u00B7 '+esc(j.zone):''}
      ${self?` \u00B7 <a href="javascript:void 0" data-jdel="${j.id}">Delete</a>`:''}</div></div>`).join('')}</div>`
      :`<div class="azb-faint">No journal entries yet.${self?' <a href="#/import">Import your journal from the game.</a>':''}</div>`}</div>`;
}
async function viewJournal(){ if(!S.me) return location.hash='#/signin'; S.profileTab='journal'; location.hash='#/profile/'+slug(S.me.name); }
async function viewFriends(){
  if(!S.me){ location.hash='#/signin'; return; }
  const ids=[...S.friends.keys()];
  const ppl = ids.length ? await q(sb.from('profiles').select('id,name,class,level,race,guild,zone,activity,lfg,updated_at').in('id',ids)) : [];
  const by=id=>ppl.find(p=>p.id===id);
  const inc=[...S.friends.entries()].filter(([,f])=>f.status==='pending'&&f.requester!==S.me.id).map(([i])=>by(i)).filter(Boolean);
  const out=[...S.friends.entries()].filter(([,f])=>f.status==='pending'&&f.requester===S.me.id).map(([i])=>by(i)).filter(Boolean);
  const fr=[...S.friends.entries()].filter(([,f])=>f.status==='accepted').map(([i])=>by(i)).filter(Boolean).sort((a,b)=>a.name.localeCompare(b.name));
  const row=(p,btns)=>`<div class="azb-person">${av(p)}<div class="azb-spacer">${plink(p)}<div class="azb-small azb-faint">${lvlLine(p)}${p.guild?' \u00B7 &lt;'+esc(p.guild)+'&gt;':''}</div></div>${btns}</div>`;
  const center=`
    ${inc.length?`<div class="azb-card"><h2>Friend requests</h2>${inc.map(p=>row(p,`<button class="azb-btn small" data-f="accept" data-id="${p.id}">Confirm</button><button class="azb-btn small ghost" data-f="decline" data-id="${p.id}">Delete</button>`)).join('')}</div>`:''}
    <div class="azb-card"><h2>Friends (${fr.length})</h2>${fr.map(p=>row(p,`<a class="azb-btn small ghost" href="#/profile/${slug(p.name)}">Wall</a><button class="azb-btn small ghost" data-f="unfriend" data-id="${p.id}">Unfriend</button>`)).join('')||'<div class="azb-faint">No friends yet. Find people on the <a href="#/people">People</a> page.</div>'}</div>
    ${out.length?`<div class="azb-card"><h2>Sent requests</h2>${out.map(p=>row(p,`<button class="azb-btn small ghost" data-f="cancel" data-id="${p.id}">Cancel</button>`)).join('')}</div>`:''}`;
  render(shell('friends', center, await rightColumn())); bindPosts(root, ()=>route(true));
  $('.azb-center').addEventListener('click', async e=>{ const b=e.target.closest('[data-f]'); if(!b) return;
    if(b.dataset.f==='unfriend' && !confirm('Unfriend?')) return;
    try{ await friendAction(b.dataset.f,b.dataset.id); route(true);}catch(x){err(x);} });
}
async function viewPeople(){
  const qq=S.peopleQ||'', lfg=!!S.peopleLfg;
  let qr=sb.from('profiles').select('id,name,class,level,race,guild,activity,lfg,owner').not('owner','is',null).order('updated_at',{ascending:false}).limit(120);
  if(qq) qr=qr.ilike('name','%'+qq.replace(/[%_]/g,'\\$&')+'%');
  if(lfg) qr=qr.eq('lfg',true);
  const ppl=await q(qr);
  const center=`<div class="azb-card"><h2>People</h2><div class="azb-row"><input id="azb-pq" placeholder="Search by character name" value="${esc(qq)}">
    <label class="azb-row azb-small" style="margin:0;width:auto;white-space:nowrap"><input type="checkbox" id="azb-lfg" ${lfg?'checked':''} style="width:auto"> Looking for group</label></div></div>
    <div class="azb-grid">${ppl.map(p=>{ const f=S.me&&S.friends.get(p.id), self=S.me&&p.id===S.me.id;
      return `<div class="azb-tile azb-card" style="margin:0">${av(p)}<div style="margin-top:6px">${plink(p)}</div><div class="azb-small azb-faint">${lvlLine(p)}</div>
      ${p.guild?`<div class="azb-small">&lt;${esc(p.guild)}&gt;</div>`:''}${p.lfg?'<div class="azb-small" style="color:var(--green)">Looking for group</div>':''}
      ${S.me&&!self?(!f?`<button class="azb-btn small" style="margin-top:8px" data-act="add" data-id="${p.id}">Add friend</button>`:`<div class="azb-small azb-faint" style="margin-top:8px">${f.status==='accepted'?'Friends':'Request pending'}</div>`):''}</div>`;}).join('')
      || '<div class="azb-empty">Nobody found.</div>'}</div>`;
  render(shell('people', center, await rightColumn())); bindPosts(root, ()=>route(true));
  const pq=$('#azb-pq'); let tm; pq.addEventListener('input',()=>{ clearTimeout(tm); tm=setTimeout(()=>{ S.peopleQ=pq.value.trim(); route(true).then(()=>{ const n=$('#azb-pq'); if(n){n.focus(); n.setSelectionRange(n.value.length,n.value.length);} }); },350); });
  $('#azb-lfg').addEventListener('change',e=>{ S.peopleLfg=e.target.checked; route(true); });
}
async function viewEvents(){
  const posts=await fetchPosts({events:true,limit:200});
  const up=posts.filter(p=>{const w=evWhen(p); return w&&w>Date.now()-3*3600e3;}).sort((a,b)=>evWhen(a)-evWhen(b));
  const past=posts.filter(p=>!up.includes(p)).slice(0,10);
  const center=`<div class="azb-card"><h2>Events</h2><p class="azb-faint">Raids, dungeon runs and get-togethers. Make one from the post box on the News Feed with the \u2726 Event button.</p></div>
    ${up.map(postHTML).join('')||'<div class="azb-card azb-empty">No upcoming events.</div>'}
    ${past.length?`<h2 style="margin:20px 0 10px">Past events</h2>${past.map(postHTML).join('')}`:''}`;
  render(shell('events', center, await rightColumn())); bindPosts(root, ()=>route(true));
}
async function viewNotes(){
  if(!S.me){ location.hash='#/signin'; return; }
  const rows=await q(sb.from('notifications').select('id,kind,read,created_at,post_id,actor:profiles!notifications_actor_fkey(id,name,class)').order('created_at',{ascending:false}).limit(80));
  const txt={like:'liked your post',comment:'commented on your post',wall:'wrote on your wall',mention:'mentioned you',
    friend_request:'sent you a friend request',friend_accept:'accepted your friend request',rsvp:'answered your event'};
  const center=`<div class="azb-card"><div class="azb-row"><h2 style="margin:0">Notifications</h2><span class="azb-spacer"></span>
    ${rows.length?'<button class="azb-btn small ghost" data-clear>Clear all</button>':''}</div>
    ${rows.map(n=>`<a class="azb-note ${n.read?'':'unread'}" href="${n.post_id?'#/post/'+n.post_id:n.kind.startsWith('friend')?'#/friends':'#/profile/'+slug(n.actor&&n.actor.name)}" style="color:inherit">
      ${av(n.actor,'s')}<div><b>${esc(n.actor?n.actor.name:'Someone')}</b> ${txt[n.kind]||n.kind}<div class="azb-small azb-faint">${esc(ago(n.created_at))}</div></div></a>`).join('')
      ||'<div class="azb-empty">No notifications yet.</div>'}</div>`;
  render(shell('notifications', center, await rightColumn())); bindPosts(root, ()=>route(true));
  if(rows.some(r=>!r.read)){ await sb.from('notifications').update({read:true}).eq('read',false); loadUnread(); }
  const c=$('[data-clear]'); if(c) c.onclick=async()=>{ try{ await q(sb.from('notifications').delete().eq('profile_id',S.me.id)); route(true);}catch(x){err(x);} };
}
function profileForm(p, isNew){
  p=p||{};
  const opt=(list,v)=>list.map(o=>{ const [k,t]=Array.isArray(o)?o:[o,o||'Not set']; return `<option value="${esc(k)}" ${k===v?'selected':''}>${esc(t)}</option>`; }).join('');
  return `<form data-form="profile">
    <div class="azb-row wrap"><div style="flex:2;min-width:200px"><label>Character name</label><input name="name" required minlength="2" maxlength="40" value="${esc(p.name)}" ${isNew?'':'disabled'} placeholder="e.g. Sage Norage"></div>
      <div style="flex:1;min-width:120px"><label>Level</label><input name="level" type="number" min="1" max="60" value="${esc(p.level||1)}"></div></div>
    <div class="azb-row wrap"><div style="flex:1;min-width:150px"><label>Class</label><select name="class">${opt(Object.entries(CLASS_NAMES),p.class||'WARRIOR')}</select></div>
      <div style="flex:1;min-width:150px"><label>Race</label><input name="race" maxlength="40" value="${esc(p.race)}"></div>
      <div style="flex:1;min-width:150px"><label>Guild</label><input name="guild" maxlength="40" value="${esc(p.guild)}"></div></div>
    ${isNew?'':`<label>Status</label><input name="status" maxlength="120" value="${esc(p.status)}" placeholder="What are you up to?">
    <label>Bio</label><textarea name="bio" maxlength="300">${esc(p.bio)}</textarea>
    <div class="azb-row wrap"><div style="flex:1;min-width:150px"><label>Up to</label><select name="activity">${opt(ACTIVITIES,p.activity||'')}</select></div>
      <div style="flex:1;min-width:150px"><label>Relationship</label><select name="rel">${opt(RELATIONSHIPS,p.rel||'')}</select></div></div>
    <div class="azb-row wrap"><div style="flex:1;min-width:150px"><label>Hometown</label><input name="home" maxlength="60" value="${esc(p.home)}"></div>
      <div style="flex:1;min-width:150px"><label>Mood</label><input name="mood" maxlength="40" value="${esc(p.mood)}"></div>
      <div style="flex:1;min-width:150px"><label>Zone</label><input name="zone" maxlength="40" value="${esc(p.zone)}"></div></div>
    <label class="azb-row" style="width:auto"><input type="checkbox" name="lfg" ${p.lfg?'checked':''} style="width:auto"> Looking for group</label>`}
    <div style="margin-top:14px"><button class="azb-btn">${isNew?'Create my profile':'Save'}</button> <span class="msg"></span></div></form>`;
}
function readProfileForm(f){
  const v=n=>f[n]?f[n].value.trim():undefined, o={};
  ['class','race','guild','status','bio','activity','rel','home','mood','zone'].forEach(k=>{ if(f[k]) o[k]=v(k); });
  o.level=Math.max(1,Math.min(60,parseInt(v('level'))||1)); if(f.lfg) o.lfg=f.lfg.checked; o.updated_at=new Date().toISOString();
  return o;
}
async function viewSettings(){
  if(!S.me){ location.hash='#/signin'; return; }
  const center=`<div class="azb-card"><h2>Edit profile</h2>${profileForm(S.me,false)}</div>
    <div class="azb-card"><h2>Account</h2><p class="azb-faint">Signed in as ${esc(S.session.user.email)}</p>
      <div class="azb-row wrap"><a class="azb-btn ghost" href="#/import">Import from the game</a><button class="azb-btn ghost" data-out>Sign out</button></div></div>`;
  render(shell('settings', center, await rightColumn())); bindPosts(root, ()=>route(true));
  $('form[data-form="profile"]').addEventListener('submit', async e=>{ e.preventDefault(); e.stopPropagation(); const f=e.target;
    try{ await q(sb.from('profiles').update(readProfileForm(f)).eq('id',S.me.id)); await loadMe(); $('.msg',f).innerHTML='<span class="azb-ok">Saved.</span>'; }catch(x){ err(x); } }, true);
  $('[data-out]').onclick=async()=>{ await sb.auth.signOut(); await loadMe(); location.hash='#/'; };
}
function viewAuth(mode){
  const up=mode==='signup', reset=mode==='reset';
  render(`<div class="azb-auth"><a href="#/"><img class="logo" src="${BASE}logo.png" alt="azerbook"></a><div class="azb-card">
    <h2>${reset?'Reset your password':up?'Create an account':'Sign in'}</h2>
    <form data-form="auth"><label>Email</label><input name="email" type="email" required autocomplete="email">
      ${reset?'':`<label>Password</label><input name="pw" type="password" required minlength="8" autocomplete="${up?'new-password':'current-password'}">`}
      <div style="margin-top:14px"><button class="azb-btn" style="width:100%">${reset?'Send reset link':up?'Sign up':'Sign in'}</button></div><div class="msg"></div></form>
    <p class="azb-small" style="margin-top:14px">${up?'Already have an account? <a href="#/signin">Sign in</a>':reset?'<a href="#/signin">Back to sign in</a>':'New here? <a href="#/signup">Create an account</a> \u00B7 <a href="#/reset">Forgot password?</a>'}</p>
    <p class="azb-small azb-faint">Your email is only used to sign in. Other players see your character, never your email.</p></div>
    <div style="text-align:center"><a href="#/" class="azb-small">Browse the public feed</a></div></div>`);
  $('form').onsubmit=async e=>{ e.preventDefault(); const f=e.target, m=$('.msg',f), b=$('button',f); b.disabled=true; m.innerHTML='';
    try{
      const email=f.email.value.trim();
      if(reset){ await q(sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname+'#/newpw'})); m.innerHTML='<div class="azb-ok">Check your email for a reset link.</div>'; return; }
      if(up){ const d=await q(sb.auth.signUp({email,password:f.pw.value,options:{emailRedirectTo:location.origin+location.pathname}}));
        if(!d.session){ m.innerHTML='<div class="azb-ok">Almost there: check your email and click the link to confirm your account.</div>'; return; } }
      else await q(sb.auth.signInWithPassword({email,password:f.pw.value}));
      await loadMe(); location.hash = S.me ? '#/' : '#/welcome';
    }catch(x){ m.innerHTML='<div class="azb-err">'+esc(x.message)+'</div>'; } finally{ b.disabled=false; } };
}
function viewNewPw(){
  render(`<div class="azb-auth"><div class="azb-card"><h2>Choose a new password</h2><form><input name="pw" type="password" minlength="8" required autocomplete="new-password">
    <div style="margin-top:12px"><button class="azb-btn">Save password</button></div><div class="msg"></div></form></div></div>`);
  $('form').onsubmit=async e=>{ e.preventDefault(); try{ await q(sb.auth.updateUser({password:e.target.pw.value})); location.hash='#/'; }catch(x){ $('.msg').innerHTML='<div class="azb-err">'+esc(x.message)+'</div>'; } };
}
function viewWelcome(){
  render(`<div class="azb-auth" style="max-width:640px"><img class="logo" src="${BASE}logo.png" alt="azerbook"><div class="azb-card">
    <h2>Set up your character</h2><p>Bring your character over from the azerbook addon, or make a profile by hand.</p>
    <a class="azb-btn" href="#/import">\u21EA Import from the game</a></div>
    <div class="azb-card"><h2>Or make one by hand</h2>${profileForm({},true)}</div></div>`);
  $('form').onsubmit=async e=>{ e.preventDefault(); const f=e.target;
    try{ const row=Object.assign(readProfileForm(f),{owner:S.session.user.id,name:f.name.value.trim()});
      const taken=await q(sb.from('profiles').select('id,owner').ilike('name',row.name.replace(/[%_]/g,'\\$&')).maybeSingle());
      if(taken){ $('.msg',f).innerHTML='<span class="azb-err">'+(taken.owner?'That name is taken.':'That character was seen in the game. Use Import from the game to claim it.')+'</span>'; return; }
      await q(sb.from('profiles').insert(row)); await loadMe(); location.hash='#/profile/'+slug(S.me.name);
    }catch(x){ $('.msg',f).innerHTML='<span class="azb-err">'+esc(x.message)+'</span>'; } };
}
async function viewImport(){
  if(!S.session){ location.hash='#/signin'; return; }
  S.importFiles=[];
  const center=`<div class="azb-card"><h2>Import from the game</h2>
    <p>Bring your character, profile, journal, posts and events over from the azerbook addon. Your files stay on your computer; only what's shown below is sent.</p>
    <p class="azb-small">Drop in one or both of these files (from your WoW: Forever folder):</p>
    <code class="azb-path">_forever_\\WTF\\Account\\<i>ACCOUNT</i>\\SavedVariables\\Azerbook.lua</code>
    <code class="azb-path">_forever_\\WTF\\Account\\<i>ACCOUNT</i>\\<i>REALM</i>\\<i>CHARACTER</i>\\SavedVariables\\Azerbook.lua</code>
    <p class="azb-small azb-faint">The first has all your characters, their profiles and journals. The second also has other players' public posts you've seen. Log out of the game first so the files are up to date.</p>
    <div class="azb-drop" id="azb-drop">Drop Azerbook.lua here, or click to choose<input type="file" accept=".lua" multiple style="display:none"></div>
    <div id="azb-imp"></div></div>`;
  render(shell('import', center, '')); bindPosts(root, ()=>route(true));
  const drop=$('#azb-drop'), inp=$('input[type=file]',drop), out=$('#azb-imp');
  drop.onclick=()=>inp.click();
  drop.ondragover=e=>{e.preventDefault(); drop.classList.add('over');}; drop.ondragleave=()=>drop.classList.remove('over');
  drop.ondrop=e=>{e.preventDefault(); drop.classList.remove('over'); take(e.dataTransfer.files);};
  inp.onchange=()=>take(inp.files);
  async function take(files){
    try{
      for(const f of files){ const txt=await f.text(); S.importFiles.push(parseSavedVariables(txt)); }
      const r=azbBuildImport(S.importFiles, S.me&&S.me.name);
      if(r.choose){
        out.innerHTML=`<h3 style="margin-top:16px">Which character is this account for?</h3><p class="azb-small azb-faint">One azerbook account holds one character. Make another account for your other characters.</p>`+
          r.choose.map(c=>`<button class="azb-btn ghost" style="margin:4px" data-pick="${esc(c.name)}">${esc(c.name)} \u00B7 ${c.level?'Level '+c.level+' ':''}${esc(CLASS_NAMES[c.class]||'')}</button>`).join('');
        $$('[data-pick]',out).forEach(b=>b.onclick=()=>preview(azbBuildImport(S.importFiles,b.dataset.pick)));
      } else preview(r);
    }catch(x){ out.innerHTML='<div class="azb-err">'+esc(x.message)+'</div>'; }
  }
  function preview(r){
    const p=r.payload;
    out.innerHTML=`<h3 style="margin-top:16px">Ready to import ${esc(p.char.name)}</h3>
      <div>${lvlLine(p.char)}${p.char.guild?' \u00B7 &lt;'+esc(p.char.guild)+'&gt;':''}</div>
      <ul class="azb-small"><li>${p.journal.length} journal entries</li><li>${p.posts.filter(x=>x.author===p.char.name).length} of your posts and ${p.posts.filter(x=>x.author!==p.char.name).length} public posts by others</li>
      <li>${p.people.length} other players named in those posts (just name, class, level and guild)</li></ul>
      <p class="azb-small azb-faint">Importing again later only adds what's new.</p>
      <button class="azb-btn" id="azb-go">Import</button> <span class="msg"></span>`;
    $('#azb-go').onclick=async()=>{ const b=$('#azb-go'); b.disabled=true; $('.msg',out).textContent='Importing\u2026';
      try{ const res=await q(sb.rpc('import_from_game',{payload:p})); await loadMe();
        $('.msg',out).innerHTML=`<span class="azb-ok">Done: ${res.posts} posts, ${res.journal} journal entries and ${res.comments} comments added.</span> <a href="#/profile/${slug(S.me.name)}">See your profile</a>`;
      }catch(x){ b.disabled=false; $('.msg',out).innerHTML='<span class="azb-err">'+esc(x.message)+'</span>'; } };
  }
}

/* ---------- saved-file parser (WoW SavedVariables are Lua tables) ---------- */
function parseSavedVariables(src){
  let i=0; const n=src.length; const out={};
  const ws=()=>{ for(;;){ while(i<n&&/\s/.test(src[i]))i++; if(src.startsWith('--',i)){ while(i<n&&src[i]!=='\n')i++; } else break; } };
  const str=()=>{ const qch=src[i++]; let s=''; while(i<n&&src[i]!==qch){ let c=src[i++]; if(c==='\\'){ c=src[i++]; if(c==='n')s+='\n'; else if(c==='t')s+='\t'; else if(c==='r')s+='\r';
    else if(/\d/.test(c)){ let d=c; while(d.length<3&&/\d/.test(src[i]))d+=src[i++]; s+=String.fromCharCode(+d);} else s+=c; } else s+=c; } i++; return s; };
  const val=()=>{ ws(); const c=src[i];
    if(c==='"'||c==="'") return str(); if(c==='{') return table();
    if(src.startsWith('true',i)){i+=4;return true;} if(src.startsWith('false',i)){i+=5;return false;} if(src.startsWith('nil',i)){i+=3;return null;}
    const m=/^-?(0x[0-9a-fA-F]+|\d*\.?\d+(e[+-]?\d+)?|inf|nan)/.exec(src.slice(i,i+40)); if(m){ i+=m[0].length; return Number(m[0]); }
    throw new Error("This doesn't look like an azerbook saved file."); };
  const table=()=>{ i++; const arr=[], obj={}; let isArr=true;
    for(;;){ ws(); if(i>=n) throw new Error('The file ends early. Log out of the game and try again.'); if(src[i]==='}'){i++;break;}
      if(src[i]==='['){ i++; const k=val(); ws(); i++; ws(); i++; obj[k]=val(); isArr=false; } else arr.push(val());
      ws(); if(src[i]===','||src[i]===';')i++; }
    if(isArr) return arr; arr.forEach((v,ix)=>{ obj[ix+1]=v; });
    const ks=Object.keys(obj); if(ks.length&&ks.every((k,ix)=>String(ix+1)===k)) return ks.map(k=>obj[k]); return obj; };
  for(;;){ ws(); if(i>=n)break; const m=/^[A-Za-z_]\w*/.exec(src.slice(i,i+200)); if(!m)break; i+=m[0].length; ws(); i++; out[m[0]]=val(); }
  if(!out.AzerbookDB && !out.AzerbookAccount) throw new Error("That isn't azerbook's saved file. Look for Azerbook.lua.");
  return out;
}
// Turns the addon's saved files into an import payload for import_from_game().
// files: array of parsed SavedVariables objects (account file and/or character files).
function azbBuildImport(files, wantName){
  const chars = {};          // name -> {class,race,level,guild,zone,profile,journal,posts}
  const postMap = {};        // game id -> post
  const people = {};         // name -> presence
  const addPosts = (src)=>{ for(const p of Object.values(src||{})){ if(p && p.id && p.text) postMap[p.id] = Object.assign(postMap[p.id]||{}, p); } };
  for(const f of files){
    if(f.AzerbookAccount && f.AzerbookAccount.chars){
      for(const [name,c] of Object.entries(f.AzerbookAccount.chars)){
        chars[name] = Object.assign(chars[name]||{}, c); addPosts(c.posts);
      }
    }
    if(f.AzerbookDB){
      const d=f.AzerbookDB; addPosts(d.posts);
      for(const [n,v] of Object.entries(d.people||{})) people[n]=v;
      const own = Object.values(d.posts||{}).map(p=>p.author);
      const guess = own.sort((a,b)=>own.filter(x=>x===b).length-own.filter(x=>x===a).length)[0];
      const name = d.me || guess;
      if(name){ chars[name] = Object.assign({profile:d.profile, journal:d.journal}, chars[name]||{}); chars[name]._friends = d.friends; }
    }
  }
  const names = Object.keys(chars);
  if(!names.length) throw new Error("That file doesn't have any azerbook characters in it.");
  const name = wantName && chars[wantName] ? wantName : null;
  if(!name) return { choose: names.map(n=>({name:n, level:chars[n].level, class:chars[n].class})) };
  const c = chars[name];
  const posts = Object.values(postMap).filter(p => p.author===name || p.target===name || p.pub);
  const asList = v => Array.isArray(v) ? v : Object.keys(v||{});
  const ref = new Set();
  const outPosts = posts.map(p=>{
    const likes = Array.isArray(p.likes) ? [] : Object.keys(p.likes||{});
    likes.forEach(n=>ref.add(n)); ref.add(p.author); if(p.target) ref.add(p.target);
    const comments = asList(p.comments).length && Array.isArray(p.comments) ? p.comments : Object.values(p.comments||{});
    comments.forEach(x=>x && ref.add(x.author));
    const rsvp = Array.isArray(p.rsvp) ? {} : (p.rsvp||{});
    Object.keys(rsvp).forEach(n=>ref.add(n));
    return { id:p.id, author:p.author, target:p.target||"", time:p.time, text:p.text, pub:!!p.pub, story:!!p.story,
             ev:p.ev||null, likes, comments:comments.filter(Boolean).map(x=>({author:x.author,time:x.time,text:x.text})), rsvp };
  });
  for(const [n,f] of Object.entries(c._friends||{})) if(f && f.state==="friend") ref.add(n);
  ref.delete(name);
  const outPeople = [...ref].filter(Boolean).map(n=>{ const v=people[n]||chars[n]||{}; return {name:n, class:v.class||"", level:v.level||1, guild:v.guild||""}; });
  return { payload: {
    char: { name, class:c.class||"", race:c.race||"", level:c.level||1, guild:c.guild||"", zone:c.zone||"", profile:c.profile||{} },
    people: outPeople,
    journal: (c.journal||[]).map(j=>({t:j.t,k:j.k,x:j.x,lvl:j.lvl,z:j.z})).filter(j=>j.t&&j.x),
    posts: outPosts }, name };
}



/* ---------- router ---------- */
function render(html){ root.innerHTML=html;
  const s=$('#azb-search'); if(s) s.addEventListener('keydown',e=>{ if(e.key==='Enter'){ S.feedQuery=s.value.trim(); S.shown=PAGE; if(location.hash.replace(/^#\/?/,'')==='') route(true); else location.hash='#/'; } }); }
let routing=false, again=false;
async function route(keep){
  if(routing){ again=true; return; } routing=true;
  const y=keep?window.scrollY:0;
  try{
    const h=decodeURIComponent(location.hash.replace(/^#\/?/,'')); const [a,...rest]=h.split('/'); const arg=rest.join('/');
    if(a!=='profile') S.profileTab = a==='journal' ? 'journal' : 'wall';
    if(S.session && !S.me && !['welcome','import','signin','signup','reset','newpw'].includes(a)){ location.hash='#/welcome'; return; }
    if(a==='signin'||a==='signup'||a==='reset') viewAuth(a);
    else if(a==='newpw') viewNewPw();
    else if(a==='welcome') S.session?viewWelcome():viewAuth('signup');
    else if(a==='profile') await viewProfile(arg);
    else if(a==='post') await viewPost(arg);
    else if(a==='journal') await viewJournal();
    else if(a==='friends') await viewFriends();
    else if(a==='people') await viewPeople();
    else if(a==='events') await viewEvents();
    else if(a==='notifications') await viewNotes();
    else if(a==='settings') await viewSettings();
    else if(a==='import') await viewImport();
    else await viewFeed();
    window.scrollTo(0,y);
  }catch(x){ err(x); }
  finally{ routing=false; if(again){ again=false; route(true); } }
}

/* ---------- live updates ---------- */
let liveTimer;
function live(){
  sb.removeAllChannels();
  const ch=sb.channel('azb-live');
  const soft=()=>{ clearTimeout(liveTimer); liveTimer=setTimeout(()=>{
    const a=location.hash.replace(/^#\/?/,'').split('/')[0];
    const typing = document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && document.activeElement.value;
    if(!typing && ['','post','profile','events'].includes(a)) route(true); }, 900); };
  ['posts','comments','likes'].forEach(t=>ch.on('postgres_changes',{event:'*',schema:'public',table:t},soft));
  if(S.me){
    ch.on('postgres_changes',{event:'INSERT',schema:'public',table:'notifications',filter:'profile_id=eq.'+S.me.id},()=>{ loadUnread(); toast('\u2709 You have a new notification. <a href="#/notifications">See it</a>'); });
    ch.on('postgres_changes',{event:'*',schema:'public',table:'friendships'},async()=>{ await loadFriends(); });
  }
  ch.subscribe();
}

/* ---------- start ---------- */
async function start(){
  root=document.getElementById('azb');
  if(!root){ root=document.createElement('div'); root.id='azb'; document.body.appendChild(root); }
  document.body.classList.add('azb-body');
  if(!CFG.url||!CFG.key){ root.innerHTML='<div class="azb-auth"><div class="azb-card"><h2>azerbook is almost ready</h2><p>The site still needs its Supabase project address and public key.</p></div></div>'; return; }
  root.innerHTML='<div class="azb-loading">Loading azerbook\u2026</div>';
  await loadMe(); loadUnread(); live();
  sb.auth.onAuthStateChange(async (ev)=>{ if(ev==='SIGNED_IN'||ev==='SIGNED_OUT'||ev==='USER_UPDATED'){ const had=S.me&&S.me.id; await loadMe(); if((S.me&&S.me.id)!==had){ live(); loadUnread(); route(); } }
    if(ev==='PASSWORD_RECOVERY') location.hash='#/newpw'; });
  window.addEventListener('hashchange',()=>route());
  setInterval(loadUnread, 60000);
  route();
}
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',start); else start();
})();
