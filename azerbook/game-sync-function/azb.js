// Shared with the website: reads azerbook saved files and builds the import.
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

export { parseSavedVariables, azbBuildImport };
