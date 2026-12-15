/* azerbook on the web: a social network for WoW: Forever players.
   Needs window.AZB_CONFIG = { url, key } (Supabase project URL and publishable key) and supabase-js v2. */
(function(){
"use strict";
const CFG = window.AZB_CONFIG || {};
const BASE = (document.currentScript && document.currentScript.src || '').replace(/[^/]*$/, '');
const sb = window.supabase.createClient(CFG.url, CFG.key, { auth:{ persistSession:true, autoRefreshToken:true } });

/* ---------- constants (match the addon) ---------- */
const CLASS_COLORS = { WARRIOR:'#C69B6D', PALADIN:'#F48CBA', HUNTER:'#AAD372', ROGUE:'#FFF468', PRIEST:'#FFFFFF',
  SHAMAN:'#0070DD', MAGE:'#3FC7EB', WARLOCK:'#8788EE', DRUID:'#FF7C0A' };
const CLASS_NAMES = { WARRIOR:'Warrior', PALADIN:'Paladin', HUNTER:'Hunter', ROGUE:'Rogue', PRIEST:'Priest',
  SHAMAN:'Shaman', MAGE:'Mage', WARLOCK:'Warlock', DRUID:'Druid' };
const ACTIVITIES = [['','Nothing set'],['questing','Questing'],['dungeons','Dungeons'],['raiding','Raiding'],['pvp','PvP'],
  ['crafting','Crafting'],['trading','Trading'],['roleplay','Roleplay'],['chilling','Hanging out']];
const RELATIONSHIPS = ['','Single','In a relationship','Engaged','Married',"It's complicated",'Looking for group'];
// key, name, size, kind, attunement needed
const INSTANCE_LIST = [
  ['rfc','Ragefire Chasm',5],['wc','Wailing Caverns',5],['dm','The Deadmines',5],['sfk','Shadowfang Keep',5],['bfd','Blackfathom Deeps',5],
  ['stocks','The Stockade',5],['gnomer','Gnomeregan',5],['rfk','Razorfen Kraul',5],['sm','Scarlet Monastery',5],['rfd','Razorfen Downs',5],
  ['ulda','Uldaman',5],['zf',"Zul'Farrak",5],['mara','Maraudon',5],['st','Sunken Temple',5],['brd','Blackrock Depths',5],
  ['lbrs','Lower Blackrock Spire',5],['dme','Dire Maul',5],['strat','Stratholme',5],['scholo','Scholomance',5,'scholo'],
  ['ubrs','Upper Blackrock Spire',10,'ubrs'],['zg',"Zul'Gurub",20],['aq20',"Ruins of Ahn'Qiraj",20],['mc','Molten Core',40,'mc'],
  ['ony',"Onyxia's Lair",40,'ony'],['bwl','Blackwing Lair',40,'bwl'],['aq40',"Temple of Ahn'Qiraj",40],['naxx','Naxxramas',40,'naxx']];
const INST = Object.fromEntries(INSTANCE_LIST.map(i=>[i[0],{key:i[0],name:i[1],size:i[2],att:i[3]}]));
const ATTUNEMENTS = [['mc','MC','Molten Core'],['ony','Ony',"Onyxia's Lair"],['bwl','BWL','Blackwing Lair'],['naxx','Naxx','Naxxramas'],
  ['ubrs','UBRS','Upper Blackrock Spire'],['scholo','Scholo','Scholomance key']];
const defaultSlots = n => n<=5?{tank:1,heal:1,dps:3}:n<=10?{tank:2,heal:2,dps:6}:n<=20?{tank:2,heal:4,dps:14}:{tank:4,heal:10,dps:26};
const RANKS = { gm:'Guild Master', officer:'Officer', member:'Member', pending:'Asked to join', invited:'Invited' };
const STORY_TTL = 24*3600*1000, ANN_TTL = 14*86400*1000, ONLINE = 10*60*1000, PAGE = 25;

/* ---------- state ---------- */
const S = { session:null, me:null, friends:new Map(), guild:null, blocks:new Set(), unread:0, unreadMsg:0,
            feedTab:'everyone', feedSort:'new', feedQuery:'', shown:PAGE, openComments:new Set(), profileTab:'wall',
            guildTab:'posts', liveTab:'all', importFiles:[], hidden:new Set() };
try{ S.hidden = new Set(JSON.parse(localStorage.getItem('azb-hidden')||'[]')); }catch(e){}
let root;

/* ---------- small helpers ---------- */
const esc = s => String(s==null?'':s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $ = (sel, el) => (el||root).querySelector(sel);
const $$ = (sel, el) => Array.from((el||root).querySelectorAll(sel));
const slug = n => encodeURIComponent(n||'');
const like = s => String(s).replace(/[%_\\]/g, '\\$&');
const color = c => CLASS_COLORS[(c||'').toUpperCase()] || '#c8a24a';
const online = p => p && p.last_seen && (Date.now()-new Date(p.last_seen) < ONLINE);
function av(p, size){ p = p||{}; const ini = (p.name||'?').trim()[0]||'?';
  return `<span class="azb-av ${size||'m'}" style="background:${color(p.class)}" title="${esc(p.name)}">${esc(ini.toUpperCase())}${online(p)?'<i class="azb-on"></i>':''}</span>`; }
function plink(p){ return p ? `<a href="#/profile/${slug(p.name)}">${esc(p.name)}</a>` : 'Someone'; }
function glink(name){ return name ? `<a href="#/guild/${slug(name)}">&lt;${esc(name)}&gt;</a>` : ''; }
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
const attSet = s => new Set(String(s||'').split(',').filter(Boolean));
function attBadges(s){ const a=attSet(s); return ATTUNEMENTS.filter(x=>a.has(x[0])).map(x=>`<span class="azb-att" title="Attuned to ${esc(x[2])}">${x[1]}</span>`).join(''); }
function toast(html){ const t=document.createElement('div'); t.className='azb-toast'; t.innerHTML=html; root.appendChild(t); setTimeout(()=>t.remove(), 4500); }
function err(e){ console.error(e); toast('<b style="color:#ff8a80">Something went wrong</b><br><span class="azb-small">'+esc(e && (e.message||e.error_description) || e)+'</span>'); }
async function q(promise){ const r = await promise; if(r.error) throw r.error; return r.data; }
const isFriend = id => S.friends.get(id) && S.friends.get(id).status==='accepted';
const inGuild = () => S.guild && ['gm','officer','member'].includes(S.guild.rank);
const isOfficer = gid => S.guild && S.guild.guild_id===gid && ['gm','officer'].includes(S.guild.rank);
function saveHidden(){ try{ localStorage.setItem('azb-hidden', JSON.stringify([...S.hidden].slice(-500))); }catch(e){} }

/* ---------- data ---------- */
const PROF = 'id,name,class,level,race,guild,owner,last_seen,att';
const POST_SELECT = `id,text,pub,story,ev,ann,guild_id,game_id,created_at,author:profiles!posts_author_fkey(${PROF}),`+
  'target:profiles!posts_target_fkey(id,name,class),guild:guilds(id,name),likes(profile_id,who:profiles(name)),'+
  'comments(id,text,created_at,author:profiles(id,name,class)),rsvps(profile_id,status,role,who:profiles(name,class,level,att))';

async function loadMe(){
  S.session = (await sb.auth.getSession()).data.session;
  S.me = null; S.friends = new Map(); S.guild = null; S.blocks = new Set();
  if(!S.session) return;
  S.me = await q(sb.from('profiles').select('*').eq('owner', S.session.user.id).maybeSingle());
  if(S.me) await Promise.all([loadFriends(), loadGuild(), loadBlocks()]);
}
async function loadFriends(){
  const rows = await q(sb.from('friendships').select('a,b,requester,status,created_at').or(`a.eq.${S.me.id},b.eq.${S.me.id}`));
  S.friends = new Map(rows.map(r => [r.a===S.me.id ? r.b : r.a, r]));
}
async function loadGuild(){
  const rows = await q(sb.from('guild_members').select('guild_id,rank,guild:guilds(id,name,motd)').eq('profile_id', S.me.id));
  S.guild = rows.find(r=>['gm','officer','member'].includes(r.rank)) || null;
  S.guildInvites = rows.filter(r=>r.rank==='invited'); S.guildPending = rows.filter(r=>r.rank==='pending');
}
async function loadBlocks(){ const rows = await q(sb.from('blocks').select('blocked')); S.blocks = new Set(rows.map(r=>r.blocked)); }
async function loadUnread(){
  if(!S.me) return;
  const [n, m] = await Promise.all([
    sb.from('notifications').select('id',{count:'exact',head:true}).eq('read',false),
    sb.from('messages').select('id',{count:'exact',head:true}).eq('recipient',S.me.id).eq('read',false)]);
  S.unread = n.count||0; S.unreadMsg = m.count||0;
  [['#azb-nb',S.unread],['#azb-mb',S.unreadMsg]].forEach(([id,v])=>{ const b=$(id); if(b){ b.textContent=v; b.style.display=v?'':'none'; } });
}
async function fetchPosts(opts){
  let qr = sb.from('posts').select(POST_SELECT).order('created_at',{ascending:false});
  if(opts.wallOf) qr = qr.or(`author.eq.${opts.wallOf},target.eq.${opts.wallOf}`).is('guild_id',null);
  if(opts.guild) qr = qr.eq('guild_id', opts.guild);
  if(opts.events) qr = qr.not('ev','is',null);
  if(opts.id) qr = qr.eq('id', opts.id);
  qr = qr.limit(opts.limit||300);
  const rows = await q(qr);
  rows.forEach(p => { (p.comments||[]).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at)); });
  return rows.filter(p => opts.id || (!S.hidden.has(p.id) && !S.blocks.has(p.author.id)));
}
function popularity(p){ const h=(Date.now()-new Date(p.created_at))/3.6e6; return ((p.likes||[]).length + 2*(p.comments||[]).length + 1)/Math.pow(h+2,1.3); }
function evWhen(p){ return p.ev && p.ev.when ? (typeof p.ev.when==='number' ? p.ev.when*1000 : new Date(p.ev.when).getTime()) : null; }
const upcoming = p => { const w=evWhen(p); return w && w>Date.now()-3*3600e3; };

/* ---------- shell ---------- */
function shell(active, center, right){
  const me=S.me, nav=(r,ico,t,extra)=>`<a href="#/${r}" class="${active===r?'on':''}"><span class="ico">${ico}</span><span class="t">${t}</span>${extra||''}</a>`;
  const gname = S.guild && S.guild.guild ? S.guild.guild.name : null;
  return `
  <header class="azb-top">
    <a href="#/"><img class="logo" src="${BASE}logo.png" alt="azerbook"></a>
    <div class="search"><input id="azb-search" placeholder="Search azerbook" value="${esc(S.feedQuery)}"></div>
    <nav class="azb-nav">
      ${nav('', '\u2302', 'Home')}${nav('live','\u25C9','Live')}${nav('friends','\u260D','Friends', reqCount()?`<span class="azb-badge">${reqCount()}</span>`:'')}
      ${me?nav('messages','\u2709','Messages',`<span class="azb-badge" id="azb-mb" style="${S.unreadMsg?'':'display:none'}">${S.unreadMsg}</span>`):''}
      ${me?nav('notifications','\u2691','Alerts',`<span class="azb-badge" id="azb-nb" style="${S.unread?'':'display:none'}">${S.unread}</span>`):''}
      ${me ? `<a href="#/profile/${slug(me.name)}" class="${active==='me'?'on':''}">${av(me,'s')}<span class="t">${esc(me.name.split(' ')[0])}</span></a>` : `<a href="#/signin">Sign in</a>`}
    </nav>
  </header>
  <div class="azb-wrap">
    <aside class="azb-left">
      ${me ? `<a href="#/profile/${slug(me.name)}">${av(me,'s')} <b>${esc(me.name)}</b></a>` : ''}
      ${nav('', '\u2302', 'News Feed')}${nav('live','\u25C9','Live')}${me?nav('journal','\u270E','Journal'):''}
      ${gname?`<a href="#/guild/${slug(gname)}" class="${active==='guild'?'on':''}"><span class="ico">\u269C</span><span class="t">${esc(gname)}</span></a>`:''}
      ${nav('guilds','\u269C','Guilds')}${nav('friends','\u260D','Friends')}${nav('people','\u263A','People')}${nav('events','\u2726','Events')}
      ${me?nav('messages','\u2709','Messages'):''}${me?nav('notifications','\u2691','Notifications'):''}
      ${me?nav('import','\u21EA','Import from game'):''}${me?nav('settings','\u2699','Settings'):''}
      <div class="azb-foot">azerbook \u00B7 by SageNoRage<br>Also <a href="https://www.curseforge.com/wow/search?search=azerbook" target="_blank" rel="noopener">in the game</a> as an addon</div>
    </aside>
    <main class="azb-center">${center}</main>
    <aside class="azb-right">${right||''}</aside>
  </div>`;
}
const reqCount = () => S.me ? [...S.friends.values()].filter(f=>f.status==='pending' && f.requester!==S.me.id).length : 0;

async function rightColumn(opt){
  opt=opt||{}; let html='';
  if(S.me && S.guildInvites && S.guildInvites.length){
    html+=`<div class="azb-card"><h3>Guild invites</h3>${S.guildInvites.map(g=>`<div class="azb-person"><div class="azb-spacer">${glink(g.guild&&g.guild.name)}</div>
      <button class="azb-btn small" data-act="gaccept" data-id="${g.guild_id}">Join</button><button class="azb-btn small ghost" data-act="gdecline" data-id="${g.guild_id}">No</button></div>`).join('')}</div>`;
  }
  if(S.me && inGuild() && S.guild.guild.motd && !opt.noMotd){
    html+=`<div class="azb-card"><h3>${glink(S.guild.guild.name)}</h3><div class="azb-motd">${esc(S.guild.guild.motd)}</div></div>`;
  }
  if(S.me){
    const reqIds=[...S.friends.entries()].filter(([,f])=>f.status==='pending'&&f.requester!==S.me.id).map(([id])=>id);
    if(reqIds.length){
      const ppl=await q(sb.from('profiles').select(PROF).in('id',reqIds));
      html+=`<div class="azb-card"><h3>Friend requests</h3>${ppl.map(p=>`<div class="azb-person">${av(p,'s')}<div class="azb-spacer">${plink(p)}</div>
        <button class="azb-btn small" data-act="accept" data-id="${p.id}">Confirm</button></div>`).join('')}</div>`;
    }
  }
  const on = await q(sb.from('profiles').select(PROF).gt('last_seen', new Date(Date.now()-ONLINE).toISOString()).order('last_seen',{ascending:false}).limit(8));
  html+=`<div class="azb-card"><h3>Online now <span class="azb-faint azb-small">(${on.length})</span></h3>${on.length?on.map(p=>`<div class="azb-person">${av(p,'s')}<div class="azb-spacer">${plink(p)}<div class="azb-small azb-faint">${lvlLine(p)}</div></div></div>`).join('')
    :'<div class="azb-faint azb-small">Nobody right now.</div>'}<a class="azb-small" href="#/live">See everyone on Live</a></div>`;
  if(S.me){
    const sugg = await suggestions(4);
    if(sugg.length) html+=`<div class="azb-card"><h3>People you may know</h3>${sugg.map(p=>`<div class="azb-person">${av(p,'s')}
      <div class="azb-spacer">${plink(p)}<div class="azb-small azb-faint">${p.guild?'&lt;'+esc(p.guild)+'&gt;':lvlLine(p)}</div></div>
      <button class="azb-btn small ghost" data-act="add" data-id="${p.id}">Add</button></div>`).join('')}</div>`;
  }
  const evs=(await fetchPosts({events:true,limit:40})).filter(upcoming).sort((a,b)=>evWhen(a)-evWhen(b)).slice(0,4);
  html+=`<div class="azb-card"><h3>Upcoming events</h3>${evs.length?evs.map(p=>`<div class="azb-person"><div class="azb-spacer">
    <a href="#/post/${p.id}"><b>${esc(p.ev.title||'Event')}</b></a><div class="azb-small azb-faint">${esc(when(evWhen(p)))}${p.guild_id?' \u00B7 Guild':''}</div></div></div>`).join('')
    :'<div class="azb-faint azb-small">Nothing planned yet.</div>'}</div>`;
  return html;
}
async function suggestions(n){
  if(!S.me) return [];
  const known=new Set([S.me.id,...S.friends.keys(),...S.blocks]);
  let ppl=[];
  if(S.me.guild) ppl = await q(sb.from('profiles').select(PROF).eq('guild',S.me.guild).not('owner','is',null).limit(30));
  const more = await q(sb.from('profiles').select(PROF).not('owner','is',null).order('updated_at',{ascending:false}).limit(30));
  const seen=new Set(); return ppl.concat(more).filter(p=>!known.has(p.id)&&!seen.has(p.id)&&seen.add(p.id)).slice(0,n);
}

/* ---------- post rendering ---------- */
function postHTML(p){
  const me=S.me, canDelete = me && (p.author.id===me.id || (p.target && p.target.id===me.id) || (p.guild_id && isOfficer(p.guild_id)));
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
  const where = p.guild ? (p.ann?'Announcement in ':'')+glink(p.guild.name) : (p.pub?'Public':'Friends');
  return `<article class="azb-card azb-post${p.ann?' ann':''}" data-post="${p.id}">
    <div class="head">${av(p.author)}<div class="azb-spacer">
      <div class="who">${plink(p.author)}${p.target && p.target.id!==p.author.id ? ' \u25B8 '+plink(p.target):''}
        ${p.ann?'<span class="tag">\u{1F4CC} Pinned</span>':''}${p.story?'<span class="tag">'+(story?'Story':'Milestone')+'</span>':''}${p.ev?'<span class="tag">Event</span>':''}${p.game_id?'<span class="tag">From the game</span>':''}</div>
      <div class="meta"><a href="#/post/${p.id}" class="azb-faint">${esc(ago(p.created_at))}</a> \u00B7 ${where}</div></div>
      ${me?`<div class="azb-menuwrap"><button class="azb-menu" data-act="menu" title="More">\u22EF</button><div class="azb-pop" hidden>
        <button data-act="hide" data-id="${p.id}">Hide this post</button>
        ${p.author.id!==me.id?`<button data-act="block" data-id="${p.author.id}" data-name="${esc(p.author.name)}">Block ${esc(p.author.name)}</button>`:''}
        ${canDelete?`<button data-act="delpost" data-id="${p.id}">Delete post</button>`:''}</div></div>`:''}</div>
    ${p.ev?eventBox(p):''}
    <div class="body">${rich(p.text)}</div>
    ${likeLine?`<div class="likes">\u2665 ${likeLine}</div>`:''}
    <div class="bar"><button data-act="like" data-id="${p.id}" class="${liked?'on':''}">\u2665 Like</button>
      <button data-act="comment" data-id="${p.id}">\u270E Comment${cm.length?' ('+cm.length+')':''}</button></div>
    <div class="azb-comments">
      ${!openAll && cm.length>2?`<a href="javascript:void 0" data-act="allc" data-id="${p.id}" class="azb-small">View all ${cm.length} comments</a>`:''}
      ${showC.filter(c=>!S.blocks.has(c.author.id)).map(c=>`<div class="azb-comment">${av(c.author,'s')}<div><div class="bubble">${plink(c.author)} ${rich(c.text)}</div>
        <div class="x">${esc(ago(c.created_at))}${me && (c.author.id===me.id || p.author.id===me.id)?` \u00B7 <a href="javascript:void 0" data-act="delc" data-id="${c.id}">Delete</a>`:''}</div></div></div>`).join('')}
      ${me?`<form class="azb-comment" data-form="comment" data-id="${p.id}">${av(me,'s')}<input name="t" maxlength="200" placeholder="Write a comment\u2026"></form>`:''}
    </div></article>`;
}
function eventBox(p){
  const ev=p.ev, w=evWhen(p), me=S.me, rs=p.rsvps||[], mineR=me && rs.find(r=>r.profile_id===me.id);
  const going=rs.filter(r=>r.status==='going'), maybe=rs.filter(r=>r.status==='maybe');
  const inst = ev.group && INST[ev.group.inst];
  let slots='', roster='';
  if(ev.group){
    const s=ev.group.slots||defaultSlots(ev.group.size||40), by=r=>going.filter(x=>x.role===r);
    slots=`<div class="azb-slots">${[['tank','\u{1F6E1} Tanks'],['heal','\u271A Healers'],['dps','\u2694 DPS']].map(([r,t])=>`<span>${t} <b>${Math.min(by(r).length,s[r]||0)}/${s[r]||0}</b>${by(r).length>(s[r]||0)?` <span class="azb-faint">+${by(r).length-s[r]} standby</span>`:''}</span>`).join('')}
      <span class="azb-faint">${Math.min(going.length, ev.group.size||going.length)}/${ev.group.size||'?'}</span></div>`;
    if(going.length) roster=`<div class="azb-roster">${['tank','heal','dps'].map(r=>by(r).length?`<div><b>${r==='heal'?'Healers':r==='dps'?'DPS':'Tanks'}:</b> ${by(r).map(x=>{
      const att = inst&&inst.att ? (attSet(x.who&&x.who.att).has(inst.att)?' \u2713':' <span class="azb-faint" title="Not attuned">\u2717</span>') : '';
      return `<span style="color:${color(x.who&&x.who.class)}">${esc(x.who&&x.who.name)}</span>${att}`; }).join(', ')}</div>`:'').join('')}</div>`;
  }
  const audLabel = p.guild ? 'Guild' : ev.aud==='friends' ? 'Friends' : 'Everyone';
  return `<div class="azb-event"><div class="title">${esc(ev.title||'Event')}</div>
    <div class="azb-small">${w?esc(when(w))+' \u00B7 <b>'+esc(countdown(w))+'</b>':''}${ev.where?' \u00B7 '+esc(ev.where):''}
      ${inst?' \u00B7 '+esc(inst.name):''} \u00B7 ${audLabel}</div>
    ${slots}${roster}
    ${!ev.group?`<div class="azb-small" style="margin:6px 0">${going.length} going${going.length?': '+going.slice(0,8).map(r=>esc(r.who&&r.who.name)).join(', '):''}${maybe.length?' \u00B7 '+maybe.length+' maybe':''}</div>`
      : maybe.length?`<div class="azb-small azb-faint">${maybe.length} maybe</div>`:''}
    ${inst&&inst.att&&me&&!attSet(me.att).has(inst.att)?`<div class="azb-small" style="color:#ffb74d">You aren't marked as attuned to ${esc(inst.name)}. <a href="#/settings">Update attunements</a></div>`:''}
    ${me?`<div class="azb-row wrap" style="margin-top:6px">
      ${ev.group ? ['tank','heal','dps'].map(r=>`<button class="azb-btn small ${mineR&&mineR.status==='going'&&mineR.role===r?'':'ghost'}" data-act="rsvp" data-id="${p.id}" data-s="going" data-r="${r}">${r==='heal'?'Healer':r==='dps'?'DPS':'Tank'}</button>`).join('')
        : `<button class="azb-btn small ${mineR&&mineR.status==='going'?'':'ghost'}" data-act="rsvp" data-id="${p.id}" data-s="going">Going</button>`}
      <button class="azb-btn small ${mineR&&mineR.status==='maybe'?'':'ghost'}" data-act="rsvp" data-id="${p.id}" data-s="maybe">Maybe</button>
      ${mineR?`<button class="azb-btn small ghost" data-act="unrsvp" data-id="${p.id}">Can't go</button>`:''}</div>`:''}
  </div>`;
}
function composer(opts){
  opts=opts||{}; if(!S.me) return '';
  const target=opts.target, wall = target && target.id!==S.me.id, gid=opts.guild;
  const placeholder = wall ? 'Write something to '+esc(target.name.split(' ')[0])+'\u2026' : gid ? 'Write something to the guild\u2026' : "What's on your mind, "+esc(S.me.name.split(' ')[0])+'?';
  return `<form class="azb-card" data-form="post" data-target="${wall?target.id:''}" data-guild="${gid||''}">
    <div class="azb-row">${av(S.me)}<textarea name="t" maxlength="400" placeholder="${placeholder}"></textarea></div>
    <div class="evf" style="display:none">
      <div class="azb-row wrap"><div style="flex:2;min-width:180px"><label>Event name</label><input name="title" maxlength="60"></div>
      <div style="flex:1;min-width:170px"><label>Day and time</label><input name="when" type="datetime-local"></div></div>
      <div class="azb-row wrap"><div style="flex:2;min-width:180px"><label>Where</label><input name="where" maxlength="60"></div>
      <div style="flex:1;min-width:170px"><label>Raid or dungeon sign-ups</label><select name="inst"><option value="">None, just Going / Maybe</option>
        <optgroup label="Raids">${INSTANCE_LIST.filter(i=>i[2]>5).map(i=>`<option value="${i[0]}">${esc(i[1])} (${i[2]})</option>`).join('')}</optgroup>
        <optgroup label="Dungeons">${INSTANCE_LIST.filter(i=>i[2]===5).map(i=>`<option value="${i[0]}">${esc(i[1])}</option>`).join('')}</optgroup></select></div></div>
      ${gid?'':`<label>Who can see it</label><select name="aud"><option value="everyone">Everyone</option><option value="friends">Friends</option>${inGuild()?`<option value="guild">My guild (${esc(S.guild.guild.name)})</option>`:''}</select>`}
    </div>
    <div class="azb-row wrap" style="margin-top:10px">
      ${wall?'':`<button type="button" class="azb-btn ghost small" data-act="evtoggle">\u2726 Event</button>`}
      ${wall||gid?'':`<label class="azb-row azb-small" style="margin:0;width:auto"><input type="checkbox" name="story" style="width:auto"> Story (24 hours)</label>`}
      ${gid&&isOfficer(gid)?`<label class="azb-row azb-small" style="margin:0;width:auto"><input type="checkbox" name="ann" style="width:auto"> \u{1F4CC} Pin as announcement (2 weeks)</label>`:''}
      <span class="azb-spacer"></span>
      ${wall||gid?'':`<select name="pub" style="width:auto"><option value="1">Public</option><option value="0">Friends only</option>${inGuild()?'<option value="g">Guild only</option>':''}</select>`}
      <button class="azb-btn">Post</button></div></form>`;
}
function bindPosts(scope, refresh){
  scope.onclick = async e => {
    const b = e.target.closest('[data-act]');
    if(!b){ $$('.azb-pop').forEach(p=>p.hidden=true); return; }
    const id=b.dataset.id, act=b.dataset.act;
    try{
      if(act==='evtoggle'){ const f=b.closest('form'); const v=$('.evf',f); v.style.display=v.style.display==='none'?'':'none'; return; }
      if(act==='menu'){ const pop=b.nextElementSibling; const was=pop.hidden; $$('.azb-pop').forEach(p=>p.hidden=true); pop.hidden=!was; return; }
      if(!S.me){ location.hash='#/signin'; return; }
      if(act==='like'){ if(b.classList.contains('on')) await q(sb.from('likes').delete().match({post_id:id,profile_id:S.me.id}));
                        else await q(sb.from('likes').insert({post_id:id,profile_id:S.me.id})); }
      else if(act==='comment'){ const inp=$(`form[data-id="${id}"] input`); if(inp) inp.focus(); return; }
      else if(act==='allc'){ S.openComments.add(id); }
      else if(act==='hide'){ S.hidden.add(id); saveHidden(); toast('Post hidden. It stays hidden in this browser.'); }
      else if(act==='block'){ if(!confirm('Block '+b.dataset.name+'? You won\'t see their posts or comments, and they can\'t message you or send friend requests.')) return;
        await q(sb.from('blocks').insert({blocker:S.me.id, blocked:id})); await loadBlocks(); toast('Blocked. Unblock in Settings.'); }
      else if(act==='delpost'){ if(!confirm('Delete this post?')) return; await q(sb.from('posts').delete().eq('id',id)); }
      else if(act==='delc'){ await q(sb.from('comments').delete().eq('id',id)); }
      else if(act==='rsvp'){ await q(sb.from('rsvps').upsert({post_id:id,profile_id:S.me.id,status:b.dataset.s,role:b.dataset.r||null})); }
      else if(act==='unrsvp'){ await q(sb.from('rsvps').delete().match({post_id:id,profile_id:S.me.id})); }
      else if(act==='accept'||act==='add'){ await friendAction(act,id); }
      else if(act==='gaccept'){ await q(sb.rpc('guild_request',{gid:id})); await loadGuild(); await loadMe(); toast('Welcome to the guild!'); }
      else if(act==='gdecline'){ await q(sb.rpc('guild_leave',{gid:id})); await loadGuild(); }
      else return;
      refresh();
    }catch(x){ err(x); }
  };
  scope.onsubmit = async e => {
    const f=e.target; if(!f.dataset || !f.dataset.form || !['comment','post'].includes(f.dataset.form)) return;
    e.preventDefault(); if(!S.me) return;
    try{
      if(f.dataset.form==='comment'){ const t=f.t.value.trim(); if(!t) return; f.t.disabled=true;
        await q(sb.from('comments').insert({post_id:f.dataset.id, author:S.me.id, text:t})); S.openComments.add(f.dataset.id); }
      else {
        const t=f.t.value.trim(), target=f.dataset.target||null, evOn=$('.evf',f) && $('.evf',f).style.display!=='none';
        if(!t && !(evOn && f.title.value.trim())) return;
        let gid=f.dataset.guild||null;
        const pubSel = f.pub ? f.pub.value : null;
        if(pubSel==='g' && inGuild()) gid=S.guild.guild_id;
        const row={author:S.me.id, text:t||f.title.value.trim(), target: target||null,
                   pub: !target && !gid && (pubSel===null || pubSel==='1'), story: !!(f.story&&f.story.checked),
                   guild_id: gid, ann: !!(f.ann&&f.ann.checked)};
        if(evOn){
          if(!f.title.value.trim()||!f.when.value){ toast('An event needs a name and a day and time.'); return; }
          const aud = gid ? 'guild' : f.aud ? f.aud.value : 'everyone';
          row.ev={title:f.title.value.trim().slice(0,60), when:new Date(f.when.value).toISOString(), where:f.where.value.trim().slice(0,60), aud};
          if(f.inst.value){ const i=INST[f.inst.value]; row.ev.group={inst:i.key,size:i.size,slots:defaultSlots(i.size)}; if(!row.ev.where) row.ev.where=i.name; }
          if(aud==='guild' && inGuild()){ row.guild_id=S.guild.guild_id; row.pub=false; }
          if(aud==='friends') row.pub=false;
        }
        f.querySelector('button.azb-btn:not(.ghost)').disabled=true;
        await q(sb.from('posts').insert(row));
      }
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
  const pinned = posts.filter(p=>p.ann && now-new Date(p.created_at)<ANN_TTL);
  let list=posts.filter(p=>!(p.ann && now-new Date(p.created_at)<ANN_TTL));
  if(S.feedTab==='friends' && S.me) list=list.filter(p=>p.author.id===S.me.id || isFriend(p.author.id) || p.guild_id || (S.me.guild && p.author.guild===S.me.guild));
  if(S.feedTab==='mine' && S.me) list=list.filter(p=>p.author.id===S.me.id || (p.target&&p.target.id===S.me.id));
  if(S.feedQuery){ const qq=S.feedQuery.toLowerCase(); list=list.filter(p=>(p.text+' '+p.author.name+' '+(p.ev?p.ev.title:'')).toLowerCase().includes(qq)); }
  if(S.feedSort==='popular') list.sort((a,b)=>popularity(b)-popularity(a));
  const tab=(k,t)=>`<button data-tab="${k}" class="${S.feedTab===k?'on':''}">${t}</button>`, srt=(k,t)=>`<button data-sort="${k}" class="${S.feedSort===k?'on':''}">${t}</button>`;
  const center = `
    ${!S.me ? `<div class="azb-card"><h2>Welcome to azerbook</h2><p>The social network for WoW: Forever players, now on the web. Make a profile for your character, post, add friends, run your guild and plan raids, or bring over everything from the azerbook addon.</p>
      <div class="azb-row"><a class="azb-btn" href="#/signup">Create an account</a><a class="azb-btn ghost" href="#/signin">Sign in</a></div></div>`:''}
    ${pinned.length?pinned.map(postHTML).join(''):''}
    ${stories.length?`<div class="azb-card"><h3>Stories</h3><div class="azb-stories">${stories.map(p=>`<div class="azb-story" data-go="#/post/${p.id}">
      ${av(p.author,'s')}<div class="txt">${esc(p.text)}</div><div class="azb-small"><b>${esc(p.author.name)}</b><br>${esc(ago(p.created_at))}</div></div>`).join('')}</div></div>`:''}
    ${composer()}
    <div class="azb-row wrap"><div class="azb-tabs">${tab('everyone','Everyone')}${S.me?tab('friends','Friends & Guild')+tab('mine','Mine'):''}</div>
      <span class="azb-spacer"></span><div class="azb-tabs">${srt('new','Newest')}${srt('popular','Popular')}</div></div>
    ${S.feedQuery?`<div class="azb-small azb-faint" style="margin-bottom:8px">Showing posts matching \u201C${esc(S.feedQuery)}\u201D \u00B7 <a href="javascript:void 0" data-clearq>clear</a></div>`:''}
    <div id="azb-list">${list.slice(0,S.shown).map(postHTML).join('') || '<div class="azb-card azb-empty">No posts yet. Say hello!</div>'}</div>
    ${list.length>S.shown?'<div style="text-align:center"><button class="azb-btn ghost" data-more>Show more</button></div>':''}`;
  render(shell('', center, right));
  bindPosts(root, ()=>route(true));
  $('.azb-center').addEventListener('click', e=>{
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
  render(shell('', rows.length?postHTML(rows[0]):'<div class="azb-card azb-empty">That post is gone, or you can\'t see it.</div>', right));
  bindPosts(root, ()=>route(true));
}
async function viewProfile(name){
  const p = await q(sb.from('profiles').select('*').ilike('name', like(name)).maybeSingle());
  if(!p){ render(shell('', '<div class="azb-card azb-empty">No azerbook profile called '+esc(name)+'.</div>', await rightColumn())); return; }
  const me=S.me, self=me&&p.id===me.id, f=S.friends.get(p.id);
  const [posts, journal, friendRows, gm] = await Promise.all([
    S.profileTab==='wall'?fetchPosts({wallOf:p.id, limit:100}):Promise.resolve([]),
    S.profileTab==='journal'?q(sb.from('journal').select('*').eq('profile_id',p.id).order('t',{ascending:false}).limit(300)):Promise.resolve([]),
    q(sb.from('friendships').select('a,b').eq('status','accepted').or(`a.eq.${p.id},b.eq.${p.id}`)),
    q(sb.from('guild_members').select('rank,guild:guilds(id,name)').eq('profile_id',p.id).in('rank',['gm','officer','member']).maybeSingle())]);
  const fids=friendRows.map(r=>r.a===p.id?r.b:r.a);
  const fl = fids.length ? await q(sb.from('profiles').select(PROF).in('id',fids.slice(0,24))) : [];
  let btn='';
  if(me && !self && p.owner){
    if(S.blocks.has(p.id)) btn=`<button class="azb-btn ghost" data-fa="unblock">Unblock</button>`;
    else if(!f) btn=`<button class="azb-btn" data-fa="add">+ Add friend</button>`;
    else if(f.status==='accepted') btn=`<a class="azb-btn" href="#/messages/${slug(p.name)}">\u2709 Message</a><button class="azb-btn ghost" data-fa="unfriend">\u2713 Friends</button>`;
    else if(f.requester===me.id) btn=`<button class="azb-btn ghost" data-fa="cancel">Request sent \u00B7 Cancel</button>`;
    else btn=`<button class="azb-btn" data-fa="accept">Confirm request</button><button class="azb-btn ghost" data-fa="decline">Delete</button>`;
    if(inGuild() && isOfficer(S.guild.guild_id) && !gm) btn+=`<button class="azb-btn ghost" data-fa="ginvite">\u269C Invite to guild</button>`;
  }
  if(self) btn=`<a class="azb-btn ghost" href="#/settings">Edit profile</a>`;
  const act=ACTIVITIES.find(a=>a[0]===p.activity);
  const guildHTML = gm && gm.guild ? glink(gm.guild.name)+(gm.rank!=='member'?' <span class="azb-faint">('+RANKS[gm.rank]+')</span>':'') : (p.guild?'&lt;'+esc(p.guild)+'&gt;':'');
  const about=[ ['Status',esc(p.status)],['Guild',guildHTML],['Zone',esc(p.zone)],['Up to',act&&act[0]?act[1]:''],['Relationship',esc(p.rel)],['Hometown',esc(p.home)],['Mood',esc(p.mood)],
    ['Attuned',attBadges(p.att)],['',p.lfg?'Looking for group':''],['Last seen',p.last_seen?(online(p)?'Online now':ago(p.last_seen)+' ago'):''] ]
    .filter(r=>r[1]).map(r=>`<div>${r[0]?`<span class="k">${r[0]}</span>`:''}${r[1]}</div>`).join('');
  const tab=(k,t)=>`<button data-ptab="${k}" class="${S.profileTab===k?'on':''}">${t}</button>`;
  const canWall = me && (self || isFriend(p.id));
  const center=`<div class="azb-card">
      <div class="azb-banner" style="background:linear-gradient(135deg, ${color(p.class)}cc, rgba(0,0,0,.85) 75%), url(${BASE}parch.jpg)"></div>
      <div class="azb-phead">${av(p,'l')}<div class="azb-spacer" style="padding-bottom:6px"><h1>${esc(p.name)}</h1>
        <div>${lvlLine(p)}${guildHTML?' \u00B7 '+guildHTML:''}</div><div style="margin-top:4px">${attBadges(p.att)}</div>
        ${!p.owner?'<div class="azb-small azb-faint">Seen in the game. This player hasn\'t joined azerbook on the web yet.</div>':''}</div></div>
      <div class="azb-row wrap" style="justify-content:flex-end;margin-top:10px">${btn}</div>
      ${p.status?`<p style="margin:10px 6px 0"><i>\u201C${esc(p.status)}\u201D</i></p>`:''}
      ${p.bio?`<p style="margin:10px 6px 0">${esc(p.bio)}</p>`:''}
      <div class="azb-tabs" style="margin:14px 0 0">${tab('wall','Wall')}${tab('journal','Journal')}${tab('about','About')}${tab('friends','Friends ('+fids.length+')')}</div></div>
    ${S.profileTab==='wall' ? (canWall?composer({target:p}):'') + (posts.map(postHTML).join('')||'<div class="azb-card azb-empty">Nothing on this wall yet.</div>') : ''}
    ${S.profileTab==='journal' ? journalHTML(journal, self) : ''}
    ${S.profileTab==='about' ? `<div class="azb-card azb-about"><h2>About</h2>${about||'<div class="azb-faint">Nothing here yet.</div>'}
        <div><span class="k">Joined</span>${esc(new Date(p.created_at).toLocaleDateString())}</div></div>` : ''}
    ${S.profileTab==='friends' ? `<div class="azb-card"><h2>Friends</h2>${fl.length?`<div class="azb-grid">${fl.map(x=>`<div class="azb-tile">${av(x)}<div>${plink(x)}</div><div class="azb-small azb-faint">${lvlLine(x)}</div></div>`).join('')}</div>`:'<div class="azb-faint">No friends yet.</div>'}</div>` : ''}`;
  render(shell(self?'me':'', center, await rightColumn()));
  bindPosts(root, ()=>route(true));
  $('.azb-center').addEventListener('click', async e=>{
    const t=e.target.closest('[data-ptab]'); if(t){ S.profileTab=t.dataset.ptab; route(true); return; }
    const b=e.target.closest('[data-fa]'); if(b){ try{
      const a=b.dataset.fa;
      if(a==='unfriend' && !confirm('Unfriend '+p.name+'?')) return;
      if(a==='unblock'){ await q(sb.from('blocks').delete().match({blocker:me.id,blocked:p.id})); await loadBlocks(); }
      else if(a==='ginvite'){ await q(sb.rpc('guild_manage',{gid:S.guild.guild_id, who:p.id, action:'invite'})); toast('Guild invite sent.'); }
      else await friendAction(a,p.id);
      route(true);}catch(x){err(x);} }
    const d=e.target.closest('[data-jdel]'); if(d){ try{ await q(sb.from('journal').delete().eq('id',d.dataset.jdel)); route(true);}catch(x){err(x);} }
  });
  const jf=$('form[data-form="jnote"]'); if(jf) jf.addEventListener('submit', async e=>{ e.preventDefault(); e.stopPropagation(); const t=jf.t.value.trim(); if(!t) return;
    try{ await q(sb.from('journal').insert({profile_id:S.me.id, kind:'note', text:t.slice(0,200), lvl:S.me.level, zone:S.me.zone||null})); route(true);}catch(x){err(x);} }, true);
}
function journalHTML(rows, self){
  const icon={level:'\u2B06',zone:'\u2691',loot:'\u25C6',boss:'\u2620',quests:'!',gold:'\u25CF',death:'\u271D',note:'\u270E',start:'\u2605',ach:'\u2726',attune:'\u26BF'};
  return `<div class="azb-card"><h2>Journal</h2>
    ${self?`<form data-form="jnote" class="azb-row" style="margin-bottom:16px"><input name="t" maxlength="200" placeholder="Add a note to your journal\u2026"><button class="azb-btn">Add</button></form>`:''}
    ${rows.length?`<div class="azb-journal">${rows.map(j=>`<div class="azb-jentry"><b>${icon[j.kind]||'\u2022'} ${esc(j.text)}</b>
      <div class="azb-small azb-faint">${esc(new Date(j.t).toLocaleString(undefined,{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'}))}${j.lvl?' \u00B7 Level '+j.lvl:''}${j.zone?' \u00B7 '+esc(j.zone):''}
      ${self?` \u00B7 <a href="javascript:void 0" data-jdel="${j.id}">Delete</a>`:''}</div></div>`).join('')}</div>`
      :`<div class="azb-faint">No journal entries yet.${self?' <a href="#/import">Import your journal from the game.</a>':''}</div>`}</div>`;
}
async function viewJournal(){ if(!S.me) return location.hash='#/signin'; S.profileTab='journal'; location.hash='#/profile/'+slug(S.me.name); }

/* ----- guilds ----- */
async function viewGuilds(){
  const [gs, mem] = await Promise.all([q(sb.from('guilds').select('id,name,motd,about,created_at').order('created_at',{ascending:false}).limit(200)),
    q(sb.from('guild_members').select('guild_id,rank').in('rank',['gm','officer','member']))]);
  const count = id => mem.filter(m=>m.guild_id===id).length;
  const qq=(S.guildQ||'').toLowerCase(), list=gs.filter(g=>!qq||g.name.toLowerCase().includes(qq)).sort((a,b)=>count(b.id)-count(a.id));
  const myText = S.me && S.me.guild && !gs.some(g=>g.name.toLowerCase()===S.me.guild.toLowerCase()) ? S.me.guild : '';
  const center=`<div class="azb-card"><h2>Guilds</h2><p class="azb-faint">Every guild gets a hub: message of the day, pinned officer announcements, guild-only posts and events, a roster with ranks, and an attunement grid.</p>
    <input id="azb-gq" placeholder="Search guilds" value="${esc(S.guildQ||'')}"></div>
    ${S.me && !inGuild() ? `<div class="azb-card"><h3>Start your guild's page</h3><p class="azb-small azb-faint">You'll be its Guild Master here. Guildmates ask to join and you or your officers approve them.</p>
      <form data-form="gcreate" class="azb-row"><input name="n" maxlength="40" required placeholder="Guild name" value="${esc(myText)}"><button class="azb-btn">Create</button></form></div>`:''}
    <div class="azb-grid">${list.map(g=>`<a class="azb-tile azb-card" style="margin:0;display:block;color:inherit" href="#/guild/${slug(g.name)}"><div class="azb-crest">\u269C</div>
      <b style="color:var(--gold)">${esc(g.name)}</b><div class="azb-small azb-faint">${count(g.id)} member${count(g.id)===1?'':'s'}</div>
      ${g.motd?`<div class="azb-small" style="margin-top:6px">${esc(g.motd.slice(0,80))}</div>`:''}</a>`).join('')||'<div class="azb-empty">No guilds yet.</div>'}</div>`;
  render(shell('guilds', center, await rightColumn())); bindPosts(root, ()=>route(true));
  const gq=$('#azb-gq'); let tm; gq.addEventListener('input',()=>{ clearTimeout(tm); tm=setTimeout(()=>{ S.guildQ=gq.value; route(true).then(()=>{ const n=$('#azb-gq'); if(n){n.focus(); n.setSelectionRange(n.value.length,n.value.length);} }); },300); });
  const f=$('form[data-form="gcreate"]'); if(f) f.addEventListener('submit', async e=>{ e.preventDefault(); e.stopPropagation();
    try{ await q(sb.rpc('guild_create',{gname:f.n.value.trim()})); await loadMe(); location.hash='#/guild/'+slug(f.n.value.trim()); }catch(x){ err(x); } }, true);
}
async function viewGuild(name){
  const g = await q(sb.from('guilds').select('*').ilike('name', like(name)).maybeSingle());
  if(!g){ render(shell('guild', `<div class="azb-card azb-empty">There's no azerbook page for &lt;${esc(name)}&gt; yet.${S.me&&!inGuild()?` <a href="#/guilds">Start one</a>.`:''}</div>`, await rightColumn())); return; }
  const rows = await q(sb.from('guild_members').select(`rank,created_at,profile:profiles(${PROF},activity,lfg)`).eq('guild_id',g.id));
  const members = rows.filter(r=>['gm','officer','member'].includes(r.rank));
  const pend = rows.filter(r=>r.rank==='pending'), inv = rows.filter(r=>r.rank==='invited');
  const myRow = S.me && rows.find(r=>r.profile.id===S.me.id), my = myRow && myRow.rank;
  const member = ['gm','officer','member'].includes(my), officer = ['gm','officer'].includes(my);
  const order={gm:0,officer:1,member:2};
  members.sort((a,b)=>(online(b.profile)-online(a.profile)) || (order[a.rank]-order[b.rank]) || a.profile.name.localeCompare(b.profile.name));
  const onlineN = members.filter(m=>online(m.profile)).length;
  let btn='';
  if(S.me){
    if(member) btn=`<button class="azb-btn ghost" data-g="leave">Leave guild</button>`;
    else if(my==='invited') btn=`<button class="azb-btn" data-g="join">Accept invite</button>`;
    else if(my==='pending') btn=`<span class="azb-faint">Request sent</span> <button class="azb-btn ghost small" data-g="cancel">Cancel</button>`;
    else if(!inGuild()) btn=`<button class="azb-btn" data-g="join">Ask to join</button>`;
  }
  const tabs=[['posts','Posts'],['members',`Members (${members.length})`],['events','Events'],['att','Attunements']].concat(officer?[['requests',`Requests${pend.length?' ('+pend.length+')':''}`]]:[]);
  if(!tabs.some(t=>t[0]===S.guildTab)) S.guildTab='posts';
  let body='';
  if(S.guildTab==='posts'||S.guildTab==='events'){
    if(!member) body='<div class="azb-card azb-empty">Guild posts and events are for members only.</div>';
    else {
      const posts = await fetchPosts({guild:g.id, limit:200});
      const now=Date.now();
      if(S.guildTab==='posts'){
        const pins=posts.filter(p=>p.ann && now-new Date(p.created_at)<ANN_TTL), rest=posts.filter(p=>!pins.includes(p) && !p.ev);
        body = composer({guild:g.id}) + pins.map(postHTML).join('') + (rest.map(postHTML).join('')||'<div class="azb-card azb-empty">No guild posts yet.</div>');
      } else {
        const evs=posts.filter(p=>p.ev), up=evs.filter(upcoming).sort((a,b)=>evWhen(a)-evWhen(b)), past=evs.filter(p=>!up.includes(p)).slice(0,10);
        body = `<div class="azb-card azb-small azb-faint">Make a guild event from the Posts tab with \u2726 Event. Raid sign-ups show who's attuned.</div>`
          + (up.map(postHTML).join('')||'<div class="azb-card azb-empty">No upcoming guild events.</div>')
          + (past.length?'<h3 style="margin:18px 0 8px">Past</h3>'+past.map(postHTML).join(''):'');
      }
    }
  } else if(S.guildTab==='members'){
    body=`<div class="azb-card">${members.map(m=>{ const p=m.profile, canKick = officer && p.id!==S.me.id && (m.rank==='member' || (m.rank==='officer' && my==='gm'));
      return `<div class="azb-person">${av(p)}<div class="azb-spacer">${plink(p)} ${m.rank!=='member'?`<span class="tag">${RANKS[m.rank]}</span>`:''}
        <div class="azb-small azb-faint">${lvlLine(p)} ${attBadges(p.att)}${p.lfg?' \u00B7 <span style="color:var(--green)">LFG</span>':''} \u00B7 ${online(p)?'<span style="color:var(--green)">Online</span>':p.last_seen?'Seen '+ago(p.last_seen)+' ago':'Not seen yet'}</div></div>
        ${my==='gm'&&p.id!==S.me.id?(m.rank==='member'?`<button class="azb-btn small ghost" data-gm="promote" data-id="${p.id}">Make officer</button>`:`<button class="azb-btn small ghost" data-gm="demote" data-id="${p.id}">Make member</button><button class="azb-btn small ghost" data-gm="make_gm" data-id="${p.id}">Make GM</button>`):''}
        ${canKick?`<button class="azb-btn small ghost" data-gm="kick" data-id="${p.id}">Remove</button>`:''}</div>`; }).join('')}</div>`;
  } else if(S.guildTab==='att'){
    body=`<div class="azb-card" style="overflow-x:auto"><table class="azb-table"><tr><th>Member</th>${ATTUNEMENTS.map(a=>`<th title="${esc(a[2])}">${a[1]}</th>`).join('')}</tr>
      ${members.map(m=>{ const s=attSet(m.profile.att); return `<tr><td>${plink(m.profile)}</td>${ATTUNEMENTS.map(a=>`<td>${s.has(a[0])?'<span class="azb-yes">\u2713</span>':'<span class="azb-faint">\u2013</span>'}</td>`).join('')}</tr>`; }).join('')}
      <tr class="azb-total"><td>Attuned</td>${ATTUNEMENTS.map(a=>`<td>${members.filter(m=>attSet(m.profile.att).has(a[0])).length}</td>`).join('')}</tr></table>
      <div class="azb-small azb-faint" style="margin-top:8px">Members set their attunements in Settings, or import them from the addon.</div></div>`;
  } else if(S.guildTab==='requests'){
    body=`<div class="azb-card"><h3>Asking to join</h3>${pend.map(m=>`<div class="azb-person">${av(m.profile)}<div class="azb-spacer">${plink(m.profile)}<div class="azb-small azb-faint">${lvlLine(m.profile)} \u00B7 ${ago(m.created_at)} ago</div></div>
      <button class="azb-btn small" data-gm="approve" data-id="${m.profile.id}">Approve</button><button class="azb-btn small ghost" data-gm="decline" data-id="${m.profile.id}">Decline</button></div>`).join('')||'<div class="azb-faint">No requests.</div>'}</div>
      <div class="azb-card"><h3>Invite a player</h3><form data-form="ginv" class="azb-row"><input name="n" placeholder="Character name" maxlength="40"><button class="azb-btn">Invite</button></form>
      ${inv.length?`<div class="azb-small azb-faint" style="margin-top:10px">Invited: ${inv.map(m=>`${plink(m.profile)} (<a href="javascript:void 0" data-gm="decline" data-id="${m.profile.id}">cancel</a>)`).join(', ')}</div>`:''}</div>`;
  }
  const center=`<div class="azb-card azb-guildhead">
      <div class="azb-row wrap"><div class="azb-crest big">\u269C</div><div class="azb-spacer"><h1 style="margin:0">&lt;${esc(g.name)}&gt;</h1>
        <div class="azb-faint">${members.length} member${members.length===1?'':'s'} \u00B7 <span style="color:var(--green)">${onlineN} online</span> \u00B7 since ${esc(new Date(g.created_at).toLocaleDateString())}</div></div><div>${btn}</div></div>
      <div class="azb-motdbox"><div class="azb-small azb-faint">Message of the day</div><div class="azb-motd">${g.motd?esc(g.motd):'<span class="azb-faint">None set.</span>'}</div></div>
      ${g.about?`<p>${esc(g.about)}</p>`:''}
      ${officer?`<details><summary class="azb-small">Edit message of the day and description</summary><form data-form="gedit">
        <label>Message of the day</label><input name="motd" maxlength="200" value="${esc(g.motd)}"><label>About the guild</label><textarea name="about" maxlength="400">${esc(g.about)}</textarea>
        <div style="margin-top:8px"><button class="azb-btn small">Save</button></div></form></details>`:''}
      <div class="azb-tabs" style="margin:14px 0 0">${tabs.map(t=>`<button data-gtab="${t[0]}" class="${S.guildTab===t[0]?'on':''}">${t[1]}</button>`).join('')}</div></div>
    ${body}`;
  const right = `<div class="azb-card"><h3>Online in the guild</h3>${members.filter(m=>online(m.profile)).map(m=>`<div class="azb-person">${av(m.profile,'s')}<div class="azb-spacer">${plink(m.profile)}<div class="azb-small azb-faint">${esc((ACTIVITIES.find(a=>a[0]===m.profile.activity)||['',''])[1])}</div></div></div>`).join('')||'<div class="azb-faint azb-small">Nobody right now.</div>'}</div>` + await rightColumn({noMotd:true});
  render(shell('guild', center, right)); bindPosts(root, ()=>route(true));
  const c=$('.azb-center');
  c.addEventListener('click', async e=>{
    const t=e.target.closest('[data-gtab]'); if(t){ S.guildTab=t.dataset.gtab; route(true); return; }
    const b=e.target.closest('[data-g]'); if(b){ try{
      const a=b.dataset.g;
      if(a==='join'){ const r=await q(sb.rpc('guild_request',{gid:g.id})); toast(r==='member'?'Welcome to the guild!':'Request sent. An officer will approve it.'); }
      if(a==='leave'){ if(!confirm('Leave <'+g.name+'>?'+(my==='gm'?' An officer (or the longest member) becomes Guild Master; if you\'re the only member the page is deleted.':''))) return; await q(sb.rpc('guild_leave',{gid:g.id})); }
      if(a==='cancel'){ await q(sb.rpc('guild_leave',{gid:g.id})); }
      await loadMe(); route(true);}catch(x){err(x);} }
    const m=e.target.closest('[data-gm]'); if(m){ try{
      const a=m.dataset.gm;
      if(a==='kick' && !confirm('Remove this member from the guild?')) return;
      if(a==='make_gm' && !confirm('Make them Guild Master? You become an officer.')) return;
      await q(sb.rpc('guild_manage',{gid:g.id, who:m.dataset.id, action:a})); await loadGuild(); route(true);}catch(x){err(x);} }
  });
  const ge=$('form[data-form="gedit"]'); if(ge) ge.addEventListener('submit', async e=>{ e.preventDefault(); e.stopPropagation();
    try{ await q(sb.rpc('guild_update',{gid:g.id,new_motd:ge.motd.value.trim(),new_about:ge.about.value.trim()})); await loadGuild(); route(true);}catch(x){err(x);} }, true);
  const gi=$('form[data-form="ginv"]'); if(gi) gi.addEventListener('submit', async e=>{ e.preventDefault(); e.stopPropagation();
    try{ const p=await q(sb.from('profiles').select('id,owner').ilike('name',like(gi.n.value.trim())).maybeSingle());
      if(!p){ toast('No azerbook player by that name.'); return; }
      await q(sb.rpc('guild_manage',{gid:g.id, who:p.id, action:'invite'})); toast('Invite sent.'); route(true);}catch(x){err(x);} }, true);
}

/* ----- live (who's on, what they're up to) ----- */
async function viewLive(){
  let qr=sb.from('profiles').select(PROF+',activity,lfg,status,zone').not('owner','is',null).gt('last_seen', new Date(Date.now()-ONLINE).toISOString()).order('last_seen',{ascending:false}).limit(200);
  if(S.liveTab==='lfg') qr=qr.eq('lfg',true);
  let ppl = await q(qr);
  if(S.liveTab==='friends' && S.me) ppl=ppl.filter(p=>isFriend(p.id));
  if(S.liveTab==='guild' && S.me) ppl=ppl.filter(p=>S.me.guild && p.guild===S.me.guild);
  ppl=ppl.filter(p=>!S.blocks.has(p.id));
  const tab=(k,t)=>`<button data-lt="${k}" class="${S.liveTab===k?'on':''}">${t}</button>`;
  const me=S.me, opt=(list,v)=>list.map(([k,t])=>`<option value="${esc(k)}" ${k===v?'selected':''}>${esc(t)}</option>`).join('');
  const center=`
    ${me?`<div class="azb-card"><h2>What are you up to?</h2><form data-form="live" class="azb-row wrap">
      <select name="activity" style="flex:1;min-width:150px">${opt(ACTIVITIES,me.activity||'')}</select>
      <input name="status" maxlength="120" placeholder="Status (optional)" value="${esc(me.status)}" style="flex:2;min-width:200px">
      <label class="azb-row" style="margin:0;width:auto;white-space:nowrap"><input type="checkbox" name="lfg" ${me.lfg?'checked':''} style="width:auto"> Looking for group</label>
      <button class="azb-btn">Update</button></form></div>`:''}
    <div class="azb-card"><div class="azb-row wrap"><h2 style="margin:0">Online now</h2><span class="azb-spacer"></span>
      <div class="azb-tabs" style="margin:0">${tab('all','Everyone')}${tab('lfg','Looking for group')}${me?tab('friends','Friends')+tab('guild','Guild'):''}</div></div>
      <p class="azb-small azb-faint">Players with azerbook open in the last 10 minutes.</p>
      ${ppl.map(p=>{ const a=ACTIVITIES.find(x=>x[0]===p.activity), self=me&&me.id===p.id, f=me&&S.friends.get(p.id);
        return `<div class="azb-person">${av(p)}<div class="azb-spacer">${plink(p)} ${p.lfg?'<span class="tag" style="color:var(--green)">LFG</span>':''}
          <div class="azb-small azb-faint">${lvlLine(p)}${p.guild?' \u00B7 '+glink(p.guild):''}${a&&a[0]?' \u00B7 '+a[1]:''}${p.zone?' \u00B7 '+esc(p.zone):''}</div>
          ${p.status?`<div class="azb-small">\u201C${esc(p.status)}\u201D</div>`:''}</div>
          ${me&&!self?(isFriend(p.id)?`<a class="azb-btn small ghost" href="#/messages/${slug(p.name)}">\u2709 Message</a>`:!f?`<button class="azb-btn small ghost" data-act="add" data-id="${p.id}">Add friend</button>`:''):''}
          ${me&&!self&&isOfficer(S.guild&&S.guild.guild_id)&&!p.guild?`<button class="azb-btn small ghost" data-inv="${p.id}">\u269C Invite</button>`:''}</div>`; }).join('')
        || '<div class="azb-empty">Nobody here right now.</div>'}</div>`;
  render(shell('live', center, await rightColumn())); bindPosts(root, ()=>route(true));
  $('.azb-center').addEventListener('click', async e=>{
    const t=e.target.closest('[data-lt]'); if(t){ S.liveTab=t.dataset.lt; route(true); }
    const i=e.target.closest('[data-inv]'); if(i){ try{ await q(sb.rpc('guild_manage',{gid:S.guild.guild_id, who:i.dataset.inv, action:'invite'})); toast('Guild invite sent.'); }catch(x){err(x);} }
  });
  const f=$('form[data-form="live"]'); if(f) f.addEventListener('submit', async e=>{ e.preventDefault(); e.stopPropagation();
    try{ await q(sb.from('profiles').update({activity:f.activity.value, status:f.status.value.trim(), lfg:f.lfg.checked, updated_at:new Date().toISOString()}).eq('id',me.id));
      await loadMe(); toast('Updated.'); route(true); }catch(x){err(x);} }, true);
}

/* ----- messages ----- */
async function viewMessages(name){
  if(!S.me){ location.hash='#/signin'; return; }
  const rows = await q(sb.from('messages').select('id,sender,recipient,text,read,created_at').or(`sender.eq.${S.me.id},recipient.eq.${S.me.id}`).order('created_at',{ascending:false}).limit(500));
  const otherIds=[...new Set(rows.map(m=>m.sender===S.me.id?m.recipient:m.sender))];
  const friendIds=[...S.friends.entries()].filter(([,f])=>f.status==='accepted').map(([id])=>id);
  const ids=[...new Set(otherIds.concat(friendIds))];
  const ppl = ids.length ? await q(sb.from('profiles').select(PROF).in('id',ids)) : [];
  const by=id=>ppl.find(p=>p.id===id);
  let other = name ? ppl.find(p=>p.name.toLowerCase()===name.toLowerCase()) : null;
  if(name && !other) other = await q(sb.from('profiles').select(PROF).ilike('name',like(name)).maybeSingle());
  const convo = otherIds.map(id=>{ const last=rows.find(m=>m.sender===id||m.recipient===id); return {p:by(id), last, unread:rows.filter(m=>m.sender===id&&!m.read).length}; }).filter(c=>c.p);
  const startable = friendIds.filter(id=>!otherIds.includes(id)).map(by).filter(Boolean);
  let thread='';
  if(other){
    const msgs=rows.filter(m=>m.sender===other.id||m.recipient===other.id).reverse();
    const canSend = isFriend(other.id) && !S.blocks.has(other.id);
    thread=`<div class="azb-card azb-thread"><div class="azb-row">${av(other)}<div class="azb-spacer">${plink(other)}<div class="azb-small azb-faint">${online(other)?'Online now':other.last_seen?'Seen '+ago(other.last_seen)+' ago':''}</div></div></div>
      <div class="azb-msgs" id="azb-msgs">${msgs.map(m=>`<div class="azb-msg ${m.sender===S.me.id?'mine':''}"><div>${rich(m.text)}</div><span>${esc(ago(m.created_at))}</span></div>`).join('')||'<div class="azb-empty">Say hello!</div>'}</div>
      ${canSend?`<form data-form="msg" class="azb-row"><input name="t" maxlength="500" placeholder="Write a message\u2026" autocomplete="off"><button class="azb-btn">Send</button></form>`
        :'<div class="azb-small azb-faint">You can message friends only.</div>'}</div>`;
  }
  const center=`<div class="azb-msgwrap"><div class="azb-card azb-convos"><h2>Messages</h2>
      ${convo.map(c=>`<a class="azb-person azb-convo ${other&&other.id===c.p.id?'on':''}" href="#/messages/${slug(c.p.name)}" style="color:inherit">${av(c.p,'s')}<div class="azb-spacer"><b>${esc(c.p.name)}</b>
        <div class="azb-small azb-faint">${c.last.sender===S.me.id?'You: ':''}${esc(c.last.text.slice(0,40))}</div></div>${c.unread?`<span class="azb-badge" style="position:static">${c.unread}</span>`:''}</a>`).join('')||'<div class="azb-faint azb-small">No conversations yet.</div>'}
      ${startable.length?`<h3 style="margin-top:14px">Start a chat</h3>${startable.map(p=>`<a class="azb-person" href="#/messages/${slug(p.name)}">${av(p,'s')} ${esc(p.name)}</a>`).join('')}`:''}</div>
    ${thread||'<div class="azb-card azb-empty">Pick a conversation.</div>'}</div>`;
  render(shell('messages', center, '')); bindPosts(root, ()=>route(true));
  const box=$('#azb-msgs'); if(box) box.scrollTop=box.scrollHeight;
  if(other && rows.some(m=>m.sender===other.id&&!m.read)){ await sb.from('messages').update({read:true}).eq('sender',other.id).eq('recipient',S.me.id).eq('read',false); loadUnread(); }
  const f=$('form[data-form="msg"]'); if(f){ f.t.focus(); f.addEventListener('submit', async e=>{ e.preventDefault(); e.stopPropagation(); const t=f.t.value.trim(); if(!t) return;
    f.t.value=''; try{ await q(sb.from('messages').insert({sender:S.me.id, recipient:other.id, text:t})); route(true);}catch(x){err(x);} }, true); }
}

async function viewFriends(){
  if(!S.me){ location.hash='#/signin'; return; }
  const ids=[...S.friends.keys()];
  const ppl = ids.length ? await q(sb.from('profiles').select(PROF+',zone,activity,lfg,updated_at').in('id',ids)) : [];
  const by=id=>ppl.find(p=>p.id===id);
  const inc=[...S.friends.entries()].filter(([,f])=>f.status==='pending'&&f.requester!==S.me.id).map(([i])=>by(i)).filter(Boolean);
  const out=[...S.friends.entries()].filter(([,f])=>f.status==='pending'&&f.requester===S.me.id).map(([i])=>by(i)).filter(Boolean);
  const fr=[...S.friends.entries()].filter(([,f])=>f.status==='accepted').map(([i])=>by(i)).filter(Boolean).sort((a,b)=>(online(b)-online(a))||a.name.localeCompare(b.name));
  const row=(p,btns)=>`<div class="azb-person">${av(p)}<div class="azb-spacer">${plink(p)}<div class="azb-small azb-faint">${lvlLine(p)}${p.guild?' \u00B7 '+glink(p.guild):''}${online(p)?' \u00B7 <span style="color:var(--green)">Online</span>':''}</div></div>${btns}</div>`;
  const center=`
    ${inc.length?`<div class="azb-card"><h2>Friend requests</h2>${inc.map(p=>row(p,`<button class="azb-btn small" data-f="accept" data-id="${p.id}">Confirm</button><button class="azb-btn small ghost" data-f="decline" data-id="${p.id}">Delete</button>`)).join('')}</div>`:''}
    <div class="azb-card"><h2>Friends (${fr.length}) <span class="azb-small azb-faint">${fr.filter(online).length} online</span></h2>${fr.map(p=>row(p,`<a class="azb-btn small ghost" href="#/messages/${slug(p.name)}">\u2709</a><a class="azb-btn small ghost" href="#/profile/${slug(p.name)}">Wall</a><button class="azb-btn small ghost" data-f="unfriend" data-id="${p.id}">Unfriend</button>`)).join('')||'<div class="azb-faint">No friends yet. Find people on the <a href="#/people">People</a> page.</div>'}</div>
    ${out.length?`<div class="azb-card"><h2>Sent requests</h2>${out.map(p=>row(p,`<button class="azb-btn small ghost" data-f="cancel" data-id="${p.id}">Cancel</button>`)).join('')}</div>`:''}`;
  render(shell('friends', center, await rightColumn())); bindPosts(root, ()=>route(true));
  $('.azb-center').addEventListener('click', async e=>{ const b=e.target.closest('[data-f]'); if(!b) return;
    if(b.dataset.f==='unfriend' && !confirm('Unfriend?')) return;
    try{ await friendAction(b.dataset.f,b.dataset.id); route(true);}catch(x){err(x);} });
}
async function viewPeople(){
  const qq=S.peopleQ||'', lfg=!!S.peopleLfg;
  let qr=sb.from('profiles').select(PROF+',activity,lfg').not('owner','is',null).order('updated_at',{ascending:false}).limit(120);
  if(qq) qr=qr.ilike('name','%'+like(qq)+'%');
  if(lfg) qr=qr.eq('lfg',true);
  const ppl=(await q(qr)).filter(p=>!S.blocks.has(p.id));
  const center=`<div class="azb-card"><h2>People</h2><div class="azb-row"><input id="azb-pq" placeholder="Search by character name" value="${esc(qq)}">
    <label class="azb-row azb-small" style="margin:0;width:auto;white-space:nowrap"><input type="checkbox" id="azb-lfg" ${lfg?'checked':''} style="width:auto"> Looking for group</label></div></div>
    <div class="azb-grid">${ppl.map(p=>{ const f=S.me&&S.friends.get(p.id), self=S.me&&p.id===S.me.id;
      return `<div class="azb-tile azb-card" style="margin:0">${av(p)}<div style="margin-top:6px">${plink(p)}</div><div class="azb-small azb-faint">${lvlLine(p)}</div>
      ${p.guild?`<div class="azb-small">${glink(p.guild)}</div>`:''}<div>${attBadges(p.att)}</div>${p.lfg?'<div class="azb-small" style="color:var(--green)">Looking for group</div>':''}
      ${S.me&&!self?(!f?`<button class="azb-btn small" style="margin-top:8px" data-act="add" data-id="${p.id}">Add friend</button>`:`<div class="azb-small azb-faint" style="margin-top:8px">${f.status==='accepted'?'Friends':'Request pending'}</div>`):''}</div>`;}).join('')
      || '<div class="azb-empty">Nobody found.</div>'}</div>`;
  render(shell('people', center, await rightColumn())); bindPosts(root, ()=>route(true));
  const pq=$('#azb-pq'); let tm; pq.addEventListener('input',()=>{ clearTimeout(tm); tm=setTimeout(()=>{ S.peopleQ=pq.value.trim(); route(true).then(()=>{ const n=$('#azb-pq'); if(n){n.focus(); n.setSelectionRange(n.value.length,n.value.length);} }); },350); });
  $('#azb-lfg').addEventListener('change',e=>{ S.peopleLfg=e.target.checked; route(true); });
}
async function viewEvents(){
  const posts=await fetchPosts({events:true,limit:200});
  const up=posts.filter(upcoming).sort((a,b)=>evWhen(a)-evWhen(b));
  const past=posts.filter(p=>!up.includes(p)).slice(0,10);
  const center=`<div class="azb-card"><h2>Events</h2><p class="azb-faint">Raids, dungeon runs and get-togethers you can see. Make one from the post box on the News Feed or your guild page with \u2726 Event.</p></div>
    ${up.map(postHTML).join('')||'<div class="azb-card azb-empty">No upcoming events.</div>'}
    ${past.length?`<h2 style="margin:20px 0 10px">Past events</h2>${past.map(postHTML).join('')}`:''}`;
  render(shell('events', center, await rightColumn())); bindPosts(root, ()=>route(true));
}
async function viewNotes(){
  if(!S.me){ location.hash='#/signin'; return; }
  const rows=await q(sb.from('notifications').select('id,kind,read,created_at,post_id,guild:guilds(name),actor:profiles!notifications_actor_fkey(id,name,class)').order('created_at',{ascending:false}).limit(80));
  const txt={like:'liked your post',comment:'commented on your post',wall:'wrote on your wall',mention:'mentioned you',
    friend_request:'sent you a friend request',friend_accept:'accepted your friend request',rsvp:'answered your event',
    guild_request:'asked to join your guild',guild_joined:'joined your guild',guild_invite:'invited you to their guild',guild_accepted:'approved you into the guild'};
  const href=n=> n.post_id?'#/post/'+n.post_id : n.kind.startsWith('friend')?'#/friends' : n.guild?'#/guild/'+slug(n.guild.name) : '#/profile/'+slug(n.actor&&n.actor.name);
  const center=`<div class="azb-card"><div class="azb-row"><h2 style="margin:0">Notifications</h2><span class="azb-spacer"></span>
    ${rows.length?'<button class="azb-btn small ghost" data-clear>Clear all</button>':''}</div>
    ${rows.map(n=>`<a class="azb-note ${n.read?'':'unread'}" href="${href(n)}" style="color:inherit">
      ${av(n.actor,'s')}<div><b>${esc(n.actor?n.actor.name:'Someone')}</b> ${txt[n.kind]||n.kind}${n.guild?' '+esc('<'+n.guild.name+'>'):''}<div class="azb-small azb-faint">${esc(ago(n.created_at))}</div></div></a>`).join('')
      ||'<div class="azb-empty">No notifications yet.</div>'}</div>`;
  render(shell('notifications', center, await rightColumn())); bindPosts(root, ()=>route(true));
  if(rows.some(r=>!r.read)){ await sb.from('notifications').update({read:true}).eq('read',false); loadUnread(); }
  const c=$('[data-clear]'); if(c) c.onclick=async()=>{ try{ await q(sb.from('notifications').delete().eq('profile_id',S.me.id)); route(true);}catch(x){err(x);} };
}
function profileForm(p, isNew){
  p=p||{};
  const opt=(list,v)=>list.map(o=>{ const [k,t]=Array.isArray(o)?o:[o,o||'Not set']; return `<option value="${esc(k)}" ${k===v?'selected':''}>${esc(t)}</option>`; }).join('');
  const att=attSet(p.att), guildLocked = !isNew && inGuild();
  return `<form data-form="profile">
    <div class="azb-row wrap"><div style="flex:2;min-width:200px"><label>Character name</label><input name="name" required minlength="2" maxlength="40" value="${esc(p.name)}" ${isNew?'':'disabled'} placeholder="e.g. Sage Norage"></div>
      <div style="flex:1;min-width:120px"><label>Level</label><input name="level" type="number" min="1" max="60" value="${esc(p.level||1)}"></div></div>
    <div class="azb-row wrap"><div style="flex:1;min-width:150px"><label>Class</label><select name="class">${opt(Object.entries(CLASS_NAMES),p.class||'WARRIOR')}</select></div>
      <div style="flex:1;min-width:150px"><label>Race</label><input name="race" maxlength="40" value="${esc(p.race)}"></div>
      <div style="flex:1;min-width:150px"><label>Guild${guildLocked?' (change it from your guild page)':''}</label><input name="guild" maxlength="40" value="${esc(p.guild)}" ${guildLocked?'disabled':''}></div></div>
    ${isNew?'':`<label>Status</label><input name="status" maxlength="120" value="${esc(p.status)}" placeholder="What are you up to?">
    <label>Bio</label><textarea name="bio" maxlength="300">${esc(p.bio)}</textarea>
    <div class="azb-row wrap"><div style="flex:1;min-width:150px"><label>Up to</label><select name="activity">${opt(ACTIVITIES,p.activity||'')}</select></div>
      <div style="flex:1;min-width:150px"><label>Relationship</label><select name="rel">${opt(RELATIONSHIPS,p.rel||'')}</select></div></div>
    <div class="azb-row wrap"><div style="flex:1;min-width:150px"><label>Hometown</label><input name="home" maxlength="60" value="${esc(p.home)}"></div>
      <div style="flex:1;min-width:150px"><label>Mood</label><input name="mood" maxlength="40" value="${esc(p.mood)}"></div>
      <div style="flex:1;min-width:150px"><label>Zone</label><input name="zone" maxlength="40" value="${esc(p.zone)}"></div></div>
    <label>Attunements</label><div class="azb-row wrap">${ATTUNEMENTS.map(a=>`<label class="azb-row" style="margin:0;width:auto"><input type="checkbox" name="att" value="${a[0]}" ${att.has(a[0])?'checked':''} style="width:auto"> ${esc(a[2])}</label>`).join('')}</div>
    <label class="azb-row" style="width:auto"><input type="checkbox" name="lfg" ${p.lfg?'checked':''} style="width:auto"> Looking for group</label>`}
    <div style="margin-top:14px"><button class="azb-btn">${isNew?'Create my profile':'Save'}</button> <span class="msg"></span></div></form>`;
}
function readProfileForm(f){
  const v=n=>f[n]&&!f[n].disabled?f[n].value.trim():undefined, o={};
  ['class','race','guild','status','bio','activity','rel','home','mood','zone'].forEach(k=>{ const x=v(k); if(x!==undefined) o[k]=x; });
  o.level=Math.max(1,Math.min(60,parseInt(v('level'))||1)); if(f.lfg) o.lfg=f.lfg.checked; o.updated_at=new Date().toISOString();
  const atts=$$('input[name="att"]',f); if(atts.length) o.att=atts.filter(x=>x.checked).map(x=>x.value).join(',');
  return o;
}
async function viewSettings(){
  if(!S.me){ location.hash='#/signin'; return; }
  const bl = S.blocks.size ? await q(sb.from('profiles').select('id,name,class').in('id',[...S.blocks])) : [];
  const keys = await q(sb.from('sync_keys').select('id,hint,created_at,last_used,last_result').order('created_at'));
  const center=`<div class="azb-card" id="azb-sync"><h2>Game sync</h2>
      <p>Send what ${esc(S.me.name)} posts in the azerbook addon to this website automatically. Run the small Azerbook Sync program on your PC while you play.
      Posts appear here as soon as the game saves them: when you type <b>/reload</b>, log out, switch characters or quit. (WoW addons can't go online by themselves, so the game has to save first.)</p>
      <ol class="azb-small"><li><a href="${BASE}Azerbook-Sync.zip">Download Azerbook Sync</a> and unzip it anywhere.</li>
        <li>Make a sync key below and copy it.</li><li>Double-click <b>Start Azerbook Sync.bat</b> and paste the key. Leave the window open while you play.</li></ol>
      <div id="azb-newkey"></div>
      ${keys.map(k=>{ const r=k.last_result||{}; return `<div class="azb-person"><div class="azb-spacer"><b>Key ending \u2026${esc(k.hint)}</b>
        <div class="azb-small azb-faint">Made ${esc(ago(k.created_at))} ago \u00B7 ${k.last_used?'Last sync '+esc(ago(k.last_used))+' ago':'Not used yet'}
        ${k.last_used?(r.ok?` \u00B7 <span style="color:var(--green)">OK${r.posts?', '+r.posts+' new posts':''}</span>`:` \u00B7 <span style="color:#ff8a80">${esc(r.error||'Failed')}</span>`):''}</div></div>
        <button class="azb-btn small ghost" data-delkey="${k.id}">Remove</button></div>`; }).join('')}
      <button class="azb-btn" data-newkey style="margin-top:10px">Make a sync key</button></div>
    <div class="azb-card"><h2>Edit profile</h2>${profileForm(S.me,false)}</div>
    <div class="azb-card"><h2>Blocked</h2>${bl.map(p=>`<div class="azb-person">${av(p,'s')}<div class="azb-spacer">${esc(p.name)}</div><button class="azb-btn small ghost" data-unblock="${p.id}">Unblock</button></div>`).join('')||'<div class="azb-faint azb-small">Nobody.</div>'}
      ${S.hidden.size?`<div class="azb-small" style="margin-top:10px">${S.hidden.size} hidden post${S.hidden.size>1?'s':''} in this browser \u00B7 <a href="javascript:void 0" data-unhide>Show them again</a></div>`:''}</div>
    <div class="azb-card"><h2>Account</h2><p class="azb-faint">Signed in as ${esc(S.session.user.email)}</p>
      <div class="azb-row wrap"><a class="azb-btn ghost" href="#/import">Import from the game</a><button class="azb-btn ghost" data-out>Sign out</button></div></div>`;
  render(shell('settings', center, await rightColumn())); bindPosts(root, ()=>route(true));
  $('form[data-form="profile"]').addEventListener('submit', async e=>{ e.preventDefault(); e.stopPropagation(); const f=e.target;
    try{ await q(sb.from('profiles').update(readProfileForm(f)).eq('id',S.me.id)); await loadMe(); $('.msg',f).innerHTML='<span class="azb-ok">Saved.</span>'; }catch(x){ err(x); } }, true);
  $('[data-out]').onclick=async()=>{ await sb.auth.signOut(); await loadMe(); location.hash='#/'; };
  $('.azb-center').addEventListener('click', async e=>{
    const u=e.target.closest('[data-unblock]'); if(u){ try{ await q(sb.from('blocks').delete().match({blocker:S.me.id,blocked:u.dataset.unblock})); await loadBlocks(); route(true);}catch(x){err(x);} }
    if(e.target.closest('[data-unhide]')){ S.hidden.clear(); saveHidden(); route(true); }
    if(e.target.closest('[data-newkey]')){ try{ const k=await q(sb.rpc('sync_key_create'));
      $('#azb-newkey').innerHTML=`<div class="azb-card" style="border-color:var(--gold2)"><b>Your new sync key</b> (copy it now, it won't be shown again):
        <div class="azb-row" style="margin-top:8px"><input readonly value="${esc(k)}" id="azb-keyv"><button class="azb-btn small" data-copykey>Copy</button></div>
        <div class="azb-small azb-faint" style="margin-top:6px">Keep it private. Anyone with it can send ${esc(S.me.name)}'s game posts here.</div></div>`;
      $('[data-newkey]').style.display='none'; }catch(x){err(x);} }
    if(e.target.closest('[data-copykey]')){ const v=$('#azb-keyv'); v.select(); try{ await navigator.clipboard.writeText(v.value); toast('Copied.'); }catch(x){ document.execCommand('copy'); toast('Copied.'); } }
    const dk=e.target.closest('[data-delkey]'); if(dk){ if(!confirm('Remove this sync key? The sync program using it will stop working.')) return;
      try{ await q(sb.from('sync_keys').delete().eq('id',dk.dataset.delkey)); route(true);}catch(x){err(x);} }
  });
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
      const taken=await q(sb.from('profiles').select('id,owner').ilike('name',like(row.name)).maybeSingle());
      if(taken){ $('.msg',f).innerHTML='<span class="azb-err">'+(taken.owner?'That name is taken.':'That character was seen in the game. Use Import from the game to claim it.')+'</span>'; return; }
      const g=row.guild; if(g){ const page=await q(sb.from('guilds').select('id').ilike('name',like(g)).maybeSingle()); if(page) row.guild=''; }
      await q(sb.from('profiles').insert(row)); await loadMe(); location.hash='#/profile/'+slug(S.me.name);
    }catch(x){ $('.msg',f).innerHTML='<span class="azb-err">'+esc(x.message)+'</span>'; } };
}
async function viewImport(){
  if(!S.session){ location.hash='#/signin'; return; }
  S.importFiles=[];
  const center=`<div class="azb-card"><h2>Import from the game</h2>
    <p>Bring your character, profile, attunements, journal, posts and events over from the azerbook addon. Your files stay on your computer; only what's shown below is sent.</p>
    <p class="azb-small">Drop in one or both of these files (from your WoW: Forever folder):</p>
    <code class="azb-path">_forever_\\WTF\\Account\\<i>ACCOUNT</i>\\SavedVariables\\Azerbook.lua</code>
    <code class="azb-path">_forever_\\WTF\\Account\\<i>ACCOUNT</i>\\<i>REALM</i>\\<i>CHARACTER</i>\\SavedVariables\\Azerbook.lua</code>
    <p class="azb-small azb-faint">The first has all your characters, their profiles and journals. The second also has other players' public posts and your guild's announcements and events. Guild-only posts come over only if you're in that guild's azerbook page, so join it first. Log out of the game before importing so the files are up to date.</p>
    <p class="azb-small">Want this to happen automatically while you play? Set up <a href="#/settings">Game sync</a>.</p>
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
    const p=r.payload, own=p.posts.filter(x=>x.author===p.char.name).length, guildN=p.posts.filter(x=>!x.pub&&(x.ann||(x.ev&&x.ev.aud==='guild'))).length;
    out.innerHTML=`<h3 style="margin-top:16px">Ready to import ${esc(p.char.name)}</h3>
      <div>${lvlLine(p.char)}${p.char.guild?' \u00B7 &lt;'+esc(p.char.guild)+'&gt;':''} ${attBadges(p.char.att)}</div>
      <ul class="azb-small"><li>${p.journal.length} journal entries</li><li>${own} of your posts and ${p.posts.length-own} posts by others (public, on your wall, or for your guild${guildN?': '+guildN+' guild-only':''})</li>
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
function azbBuildImport(files, wantName){
  const chars = {}, postMap = {}, people = {};
  const seenBy = {};   // which characters' files each post came from
  const addPosts = (src, owner)=>{ for(const p of Object.values(src||{})){ if(p && p.id && p.text){ postMap[p.id] = Object.assign(postMap[p.id]||{}, p);
    if(owner){ (seenBy[p.id] = seenBy[p.id] || new Set()).add(owner); } } } };
  for(const f of files){
    if(f.AzerbookAccount && f.AzerbookAccount.chars){
      for(const [name,c] of Object.entries(f.AzerbookAccount.chars)){ chars[name] = Object.assign(chars[name]||{}, c); addPosts(c.posts, name); }
    }
    if(f.AzerbookDB){
      const d=f.AzerbookDB;
      for(const [nm,v] of Object.entries(d.people||{})) people[nm]=v;
      const own = Object.values(d.posts||{}).map(p=>p.author);
      const guess = own.sort((a,b)=>own.filter(x=>x===b).length-own.filter(x=>x===a).length)[0];
      const name = d.me || guess;
      addPosts(d.posts, name);
      if(name){ chars[name] = Object.assign({profile:d.profile, journal:d.journal}, chars[name]||{}); chars[name]._friends = d.friends; }
    }
  }
  const names = Object.keys(chars);
  if(!names.length) throw new Error("That file doesn't have any azerbook characters in it.");
  const name = wantName && chars[wantName] ? wantName : (names.length===1 && !wantName ? names[0] : null);
  if(!name) return { choose: names.map(nm=>({name:nm, level:chars[nm].level, class:chars[nm].class})) };
  const c = chars[name];
  const isGuildPost = p => !p.pub && (p.ann || (p.ev && p.ev.aud==='guild'));
  const guildOf = nm => ((chars[nm]&&chars[nm].guild) || (people[nm]&&people[nm].guild) || '').toLowerCase();
  const myGuild = (c.guild||'').toLowerCase();
  // guild-only posts: only from this character's own files, and only by members of this character's guild
  const posts = Object.values(postMap).filter(p => isGuildPost(p)
    ? (seenBy[p.id] && seenBy[p.id].has(name) && myGuild && guildOf(p.author)===myGuild)
    : (p.author===name || p.target===name || p.pub));
  const ref = new Set();
  const outPosts = posts.map(p=>{
    const likes = Array.isArray(p.likes) ? [] : Object.keys(p.likes||{});
    likes.forEach(nm=>ref.add(nm)); ref.add(p.author); if(p.target) ref.add(p.target);
    const comments = (Array.isArray(p.comments) ? p.comments : Object.values(p.comments||{})).filter(Boolean);
    comments.forEach(x=>ref.add(x.author));
    const rsvp = Array.isArray(p.rsvp) ? {} : (p.rsvp||{});
    Object.keys(rsvp).forEach(nm=>ref.add(nm));
    return { id:p.id, author:p.author, target:p.target||"", time:p.time, text:p.text, pub:!!p.pub, story:!!p.story, ann:!!p.ann,
             ev:p.ev||null, likes, comments:comments.map(x=>({author:x.author,time:x.time,text:x.text})), rsvp };
  });
  for(const [nm,f] of Object.entries(c._friends||{})) if(f && f.state==="friend") ref.add(nm);
  ref.delete(name);
  const outPeople = [...ref].filter(Boolean).map(nm=>{ const v=people[nm]||chars[nm]||{}; return {name:nm, class:v.class||"", level:v.level||1, guild:v.guild||""}; });
  const prof = c.profile||{};
  return { payload: {
    char: { name, class:c.class||"", race:c.race||"", level:c.level||1, guild:c.guild||"", zone:c.zone||"", att:c.att||prof.att||"", profile:prof },
    people: outPeople,
    journal: (c.journal||[]).map(j=>({t:j.t,k:j.k,x:j.x,lvl:j.lvl,z:j.z})).filter(j=>j.t&&j.x),
    posts: outPosts }, name };
}
window.__azbTest = { parseSavedVariables, azbBuildImport };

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
    if(a!=='guild') S.guildTab='posts';
    if(S.session && !S.me && !['welcome','import','signin','signup','reset','newpw'].includes(a)){ location.hash='#/welcome'; return; }
    if(a==='signin'||a==='signup'||a==='reset') viewAuth(a);
    else if(a==='newpw') viewNewPw();
    else if(a==='welcome') S.session?viewWelcome():viewAuth('signup');
    else if(a==='profile') await viewProfile(arg);
    else if(a==='post') await viewPost(arg);
    else if(a==='journal') await viewJournal();
    else if(a==='guilds') await viewGuilds();
    else if(a==='guild') await viewGuild(arg);
    else if(a==='live') await viewLive();
    else if(a==='messages') await viewMessages(arg);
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
  const soft=(pages)=>()=>{ clearTimeout(liveTimer); liveTimer=setTimeout(()=>{
    const a=location.hash.replace(/^#\/?/,'').split('/')[0];
    const typing = document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && document.activeElement.value;
    if(!typing && pages.includes(a)) route(true); }, 900); };
  ['posts','comments','likes'].forEach(t=>ch.on('postgres_changes',{event:'*',schema:'public',table:t},soft(['','post','profile','events','guild'])));
  ch.on('postgres_changes',{event:'*',schema:'public',table:'guild_members'},async()=>{ if(S.me){ await loadGuild(); } soft(['guild','guilds'])(); });
  if(S.me){
    ch.on('postgres_changes',{event:'INSERT',schema:'public',table:'notifications',filter:'profile_id=eq.'+S.me.id},()=>{ loadUnread(); toast('\u2691 New notification. <a href="#/notifications">See it</a>'); });
    ch.on('postgres_changes',{event:'INSERT',schema:'public',table:'messages',filter:'recipient=eq.'+S.me.id},()=>{
      loadUnread(); if(location.hash.startsWith('#/messages')) route(true); else toast('\u2709 New message. <a href="#/messages">Read it</a>'); });
    ch.on('postgres_changes',{event:'*',schema:'public',table:'friendships'},async()=>{ await loadFriends(); });
  }
  ch.subscribe();
}
async function ping(){ if(S.me && document.visibilityState!=='hidden'){ try{ await sb.rpc('ping'); }catch(e){} } }

/* ---------- start ---------- */
async function start(){
  root=document.getElementById('azb');
  if(!root){ root=document.createElement('div'); root.id='azb'; document.body.appendChild(root); }
  document.body.classList.add('azb-body');
  if(!CFG.url||!CFG.key){ root.innerHTML='<div class="azb-auth"><div class="azb-card"><h2>azerbook is almost ready</h2><p>The site still needs its Supabase project address and public key.</p></div></div>'; return; }
  root.innerHTML='<div class="azb-loading">Loading azerbook\u2026</div>';
  await loadMe(); loadUnread(); live(); ping();
  sb.auth.onAuthStateChange(async (ev)=>{ if(ev==='SIGNED_IN'||ev==='SIGNED_OUT'||ev==='USER_UPDATED'){ const had=S.me&&S.me.id; await loadMe(); if((S.me&&S.me.id)!==had){ live(); loadUnread(); ping(); route(); } }
    if(ev==='PASSWORD_RECOVERY') location.hash='#/newpw'; });
  window.addEventListener('hashchange',()=>route());
  document.addEventListener('visibilitychange', ping);
  setInterval(loadUnread, 60000); setInterval(ping, 60000);
  route();
}
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',start); else start();
})();
