'use strict';

const TableHousehold = (() => {
  const config = window.TABLE_HOUSEHOLD || {};
  const enabled = /^https:\/\/[^/?#]+\/?$/.test(config.url || '') && !!config.publishableKey;
  const sessionKey = 'table.household.session.' + config.url;
  const root = enabled ? config.url.replace(/\/$/, '') : '';
  let session = readSession();
  let refreshPending;
  let generation = 0;

  function readSession() {
    try { return JSON.parse(localStorage.getItem(sessionKey)) || null; }
    catch { return null; }
  }
  function storeSession(value) {
    session = value ? {
      access_token: value.access_token, refresh_token: value.refresh_token,
      expires_at: value.expires_at || Math.floor(Date.now()/1000) + value.expires_in,
      user_id: value.user?.id || value.user_id
    } : null;
    try {
      if (session) localStorage.setItem(sessionKey, JSON.stringify(session));
      else localStorage.removeItem(sessionKey);
    } catch { /* Keep an in-memory session when storage is unavailable. */ }
  }
  async function post(path, body, token) {
    const headers = { apikey: config.publishableKey, 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const response = await fetch(root + path, {
      method: 'POST', headers, body: JSON.stringify(body), cache: 'no-store',
      credentials: 'omit', referrerPolicy: 'no-referrer'
    });
    if (!response.ok) throw Object.assign(new Error('Household request failed'), { status: response.status });
    return response.status === 204 ? null : response.json();
  }
  async function refresh() {
    if (!session) throw Object.assign(new Error('Sign in'), {status:401});
    if (!refreshPending) {
      const start = generation, token = session.refresh_token;
      refreshPending = post('/auth/v1/token?grant_type=refresh_token', {refresh_token:token})
        .then(value => { if (start === generation) storeSession(value); })
        .catch(error => {
          if (start === generation && [400,401,403].includes(error.status)) {
            const newer = readSession();
            if (newer?.refresh_token && newer.refresh_token !== token && newer.user_id === session?.user_id) {
              session = newer;
              return;
            }
            storeSession(null);
          }
          throw error;
        }).finally(() => {refreshPending = null;});
    }
    await refreshPending;
  }
  return {
    enabled, get user() { return session?.user_id; },
    async pair(tokenHash) {
      const value = await post('/auth/v1/verify', {type:'magiclink', token_hash:tokenHash});
      generation++;
      storeSession(value);
    },
    logout() {
      const token=session?.access_token;
      generation++;
      storeSession(null);
      if (token) post('/auth/v1/logout?scope=local', {}, token).catch(()=>{});
    },
    async rpc(name, args) {
      if (!session || session.expires_at < Date.now()/1000 + 60) await refresh();
      return post('/rest/v1/rpc/' + name, args, session?.access_token);
    },
    syncStorage(event) {
      if (event.key !== sessionKey && event.key !== null) return false;
      const old = session?.user_id;
      generation++;
      session = readSession();
      return old !== session?.user_id;
    }
  };
})();

function qatarDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone:'Asia/Qatar',year:'numeric',month:'2-digit',day:'2-digit'
  }).formatToParts(now);
  const get = key => parts.find(p=>p.type===key).value;
  return get('year')+'-'+get('month')+'-'+get('day');
}
function addWeekDays(day, delta) {
  const d = new Date(day+'T12:00:00Z');
  d.setUTCDate(d.getUTCDate()+delta);
  return d.toISOString().slice(0,10);
}
function sundayOf(day) {return addWeekDays(day,-new Date(day+'T12:00:00Z').getUTCDay());}

const WeekScreen = (() => {
  const tr = (en,tl) => store.lang === 'tl' ? tl : en;
  let start = sundayOf(qatarDate()), week = null, editor = null, busy = false, banner = '', requestId = 0;
  let feedbackDraft = null;
  // Tab-scoped drafts withstand a reload and stay tied to the signed-in account.
  const draftKey = 'table.week.draft.' + (window.TABLE_HOUSEHOLD?.url || '');
  function persistDraft() {
    try {
      if ((!editor && !feedbackDraft) || !TableHousehold.user) sessionStorage.removeItem(draftKey);
      else sessionStorage.setItem(draftKey,JSON.stringify({
        user:TableHousehold.user,start, feedbackDraft,
        editor:editor ? {...editor,touched:[...editor.touched],upgrade:[...editor.upgrade]} : null
      }));
    } catch { /* Private-browsing storage may be disabled. */ }
  }
  function savedDraft() {
    try {
      const value=JSON.parse(sessionStorage.getItem(draftKey));
      return value?.user===TableHousehold.user && /^\d{4}-\d{2}-\d{2}$/.test(value.start) ? value : null;
    } catch { return null; }
  }
  let restoreDraft=savedDraft();
  if (restoreDraft) start=restoreDraft.start;

  const dateLabel = (day,format) => new Intl.DateTimeFormat(store.lang==='tl'?'fil-PH':'en-GB',
    {...format,timeZone:'UTC'}).format(new Date(day+'T12:00:00Z'));
  const mealOn = day => week?.meals.find(m=>m.day===day);
  const rec = id => DATA.find(r=>r.id===id);
  const isHere = () => !!document.querySelector('#householdWeek');
  const canWrite = () => ['owner','cook'].includes(week?.role);
  const blocked = () => busy ? 'disabled' : '';
  function clearPrivate() {
    requestId++;
    week=null;editor=null;feedbackDraft=null;restoreDraft=null;busy=false;banner='';persistDraft();
  }
  function status(error) {
    if (error.status===403) return tr('This account has no household access.','Walang access sa sambahayan ang account na ito.');
    if (error.status===401) return tr('Sign in again to open your week.','Mag-sign in muli para makita ang linggo.');
    if (error.status===409) return tr('The dinner changed on another device. Review the updated week and try again.','Nagbago ang hapunan sa ibang device. Suriin ang linggo at subukang muli.');
    return tr('Could not sync. Check your connection and try again.','Hindi makapag-sync. Tingnan ang koneksyon at subukang muli.');
  }
  function row(day) {
    const meal=mealOn(day), recipe=meal && rec(meal.recipe_id);
    const title=recipe?.title || meal?.recipe_id;
    const today=day===qatarDate();
    const label=dateLabel(day,{weekday:'long',day:'numeric',month:'short'});
    const dateTag='<div class="week-date">'+esc(label)+(today?' <strong>'+tr('Today','Ngayon')+'</strong>':'')+'</div>';
    if (editor) {
      const value=editor.choices[day] || '';
      const missing=value && !rec(value) ? '<option selected value="'+esc(value)+'">'+esc(value)+'</option>' : '';
      return '<section class="week-row">'+dateTag+'<select aria-label="'+esc(label)+'" data-day="'+day+'" '+blocked()+'><option value="">'+tr('No dinner planned','Walang nakaplanong hapunan')+'</option>'+missing+
       DATA.map(r=>'<option value="'+esc(r.id)+'" '+(value===r.id?'selected':'')+'>'+esc(r.title)+'</option>').join('')+'</select>'+upgradeHTML(day,value)+'</section>';
    }
    if (!meal) return '<section class="week-row vacant">'+dateTag+'<p>'+tr('No dinner planned','Walang nakaplanong hapunan')+'</p></section>';
    const feedback=meal.feedback.map(item=>'<li><strong>'+esc(item.author==='cook'?tr('Cook','Tagaluto'):tr('Planner','Tagaplano'))+'</strong> '+esc(item.note)+'</li>').join('');
    const editNote=feedbackDraft?.day===day && feedbackDraft.recipe_id===meal.recipe_id && feedbackDraft.revision===meal.revision;
    // Links carry the planned version, so a recipe published mid-week never changes tonight's instructions.
    const planned=encodeURIComponent(meal.recipe_id)+(/^v-[0-9a-f]{16}$/.test(meal.revision)?'@'+meal.revision:'');
    const viewable=!!recipe || /^v-[0-9a-f]{16}$/.test(meal.revision);
    const mealTitle=viewable ? '<a data-view="opened_recipe" data-day="'+day+'" href="#/r/'+planned+'">'+esc(title)+'</a>' : esc(title);
    const actions=[];
    const newer=!!recipe && VERSIONS[meal.recipe_id] && meal.revision!==VERSIONS[meal.recipe_id];
    const revisionHint=newer ? '<p class="week-version">'+tr('A newer version of this recipe is published. This dinner keeps the planned version.','May mas bagong bersyon ang recipe. Ang nakaplanong bersyon pa rin ang gagamitin dito.')+'</p>' : '';
    if (viewable) actions.push('<a data-view="opened_cook_mode" data-day="'+day+'" href="#/cook/'+planned+'">'+tr('Cook Mode','Paraan ng pagluluto')+'</a>');
    if (canWrite() && !meal.cooked) actions.push('<button data-cooked="'+day+'" '+blocked()+'>'+tr('Mark cooked','Markahang naluto')+'</button>');
    if (canWrite() && meal.cooked) actions.push('<button data-undo="'+day+'" '+blocked()+'>'+tr('Undo cooked','Bawiin ang naluto')+'</button>');
    if (canWrite() && !editNote && !editor) actions.push('<button data-note="'+day+'" '+blocked()+'>'+tr('Leave feedback','Magbigay ng puna')+'</button>');
    const cookedOn=meal.cooked_on ? dateLabel(meal.cooked_on,{weekday:'short',day:'numeric',month:'short'}) : '';
    const cooked=!meal.cooked ? '' : canWrite()
      ? '<label class="week-cooked">'+tr('Cooked on','Naluto noong')+' <input type="date" data-cooked-on="'+day+'" value="'+esc(meal.cooked_on||'')+'" max="'+qatarDate()+'" min="'+addWeekDays(day,-14)+'" '+blocked()+'></label>'
      : '<span>'+tr('Cooked','Naluto')+(cookedOn?' · '+esc(cookedOn):'')+'</span>';
    return '<section class="week-row'+(today?' today':'')+'">'+dateTag+'<div class="week-meal"><h2>'+mealTitle+'</h2>'+
      cooked+'</div>'+
      revisionHint+(editor?'':'<div class="week-actions">'+actions.join('')+'</div>')+
      (feedback?'<ul class="week-comments">'+feedback+'</ul>':'')+
      (editNote?'<form id="week-note"><label>'+tr('Meal feedback','Puna tungkol sa hapunan')+'<textarea maxlength="2000" required '+blocked()+'>'+esc(feedbackDraft.text)+'</textarea></label><button class="primary-action" '+blocked()+'>'+tr('Save feedback','I-save ang puna')+'</button> <button type="button" data-cancel-note '+blocked()+'>'+tr('Cancel','Kanselahin')+'</button></form>':'')+'</section>';
  }
  function upgradeHTML(day,value) {
    const m=mealOn(day);
    if(!m || m.cooked || m.recipe_id!==value || !VERSIONS[value] || VERSIONS[value]===m.revision) return '';
    return '<label class="week-upgrade"><input type="checkbox" data-upgrade="'+day+'" '+(editor.upgrade.has(day)?'checked':'')+' '+blocked()+'> '+
      tr('Use the newest version of this recipe','Gamitin ang pinakabagong bersyon ng recipe')+'</label>';
  }
  let setupToken = '';
  function captureSetupLink() {
    const match = /^#\/setup\/([a-zA-Z0-9_-]{32,160})$/.exec(location.hash);
    if (!match) return;
    setupToken = match[1];
    history.replaceState(null, '', location.pathname + location.search + '#/week');
  }
  // iPhone Home Screen apps keep storage apart from Safari, so the app can connect itself from a pasted link.
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const tokenFrom = text => (/(?:#\/setup\/)?([a-zA-Z0-9_-]{32,160})\s*$/.exec(String(text||'').trim()) || [])[1] || '';
  function loginHTML() {
    if (setupToken) return '<button id="week-connect" class="primary-action" '+blocked()+'>'+tr('Connect this device','Ikonekta ang device na ito')+'</button>'+
      (standalone() ? '' : '<p class="week-setup-tip">'+tr('Using Table from the Home Screen? Copy the link instead, then paste it in the Home Screen app.','Gagamitin ang Table mula sa Home Screen? Kopyahin ang link, saka i-paste sa app sa Home Screen.')+'</p>'+
        '<button id="week-copy-link" '+blocked()+'>'+tr('Copy link for the Home Screen app','Kopyahin ang link para sa app sa Home Screen')+'</button>');
    return '<p id="week-invite-help">'+tr('Open your private setup link on this device to see the household week.','Buksan ang pribadong setup link sa device na ito para makita ang plano ng linggo.')+'</p>'+
      '<form id="week-paste"><label>'+tr('Or paste your setup link','O i-paste ang setup link')+'<input type="text" autocomplete="off" autocapitalize="off" spellcheck="false" inputmode="url" '+blocked()+'></label>'+
      '<button class="primary-action" '+blocked()+'>'+tr('Connect this device','Ikonekta ang device na ito')+'</button></form>';
  }
  function weekHTML() {
    const inEdit=!!editor, disabled=busy||inEdit||!!feedbackDraft?'disabled':'';
    return '<div class="week-range"><button data-shift="-7" '+disabled+' aria-label="'+tr('Previous week','Nakaraang linggo')+'">‹</button><strong>'+
      esc(dateLabel(start,{month:'short',day:'numeric'})+' – '+dateLabel(addWeekDays(start,6),{month:'short',day:'numeric',year:'numeric'}))+'</strong><button data-shift="7" '+disabled+' aria-label="'+tr('Next week','Susunod na linggo')+'">›</button></div>'+
      (week.role==='owner'&&!inEdit?'<button id="week-edit" class="primary-action" '+(busy||feedbackDraft?'disabled':'')+'>'+tr('Plan the week','Planuhin ang linggo')+'</button>':'')+
      '<div class="week-list">'+Array.from({length:7},(_,i)=>row(addWeekDays(start,i))).join('')+'</div>'+
      (inEdit?'<div class="week-save"><button id="week-save" class="primary-action" '+blocked()+'>'+tr('Save week','I-save ang linggo')+'</button><button id="week-cancel" '+blocked()+'>'+tr('Cancel','Kanselahin')+'</button></div>':'');
  }
  function draw() {
    const title=tr('This Week','Ngayong Linggo');
    let content='';
    if (!TableHousehold.enabled) content='<p>'+tr('Household sync hasn’t been connected yet.','Hindi pa nakakonekta ang sambahayan.')+'</p><a href="#/recipes">'+tr('Browse recipes','Tingnan ang mga recipe')+'</a>';
    else if (setupToken || !TableHousehold.user) content=loginHTML();
    else content=(week?weekHTML():busy?'<p>'+tr('Loading your week…','Kinukuha ang linggo…')+'</p>':'<button id="week-retry">'+tr('Refresh week','I-refresh ang linggo')+'</button>')+
      '<button id="week-logout" class="text-action" '+blocked()+'>'+tr('Sign out','Mag-sign out')+'</button>';
    app.innerHTML=header()+'<main id="householdWeek" class="week-page"><div class="browse-heading"><h1>'+title+'</h1></div><p class="week-status" role="status">'+esc(banner)+'</p>'+content+'</main>'+bottomNav('week');
    bindLang(app);wire();
  }
  function redraw() {if (isHere()) draw();}
  // Ignore stale loads when browsing another week, changing users, or submitting an edit.
  async function load(quiet=false) {
    if (setupToken || !TableHousehold.user || busy || editor || feedbackDraft) return;
    const seq=++requestId, user=TableHousehold.user;
    if (!quiet) {busy=true;redraw();}
    try {
      const next=await TableHousehold.rpc('table_week',{p_start:start});
      if (seq!==requestId || user!==TableHousehold.user || editor || feedbackDraft) return;
      if (!quiet || banner || JSON.stringify(week)!==JSON.stringify(next)) {
        week=next;banner='';
        if (restoreDraft) {
          if(restoreDraft.editor && week.role==='owner') editor={...restoreDraft.editor,touched:new Set(restoreDraft.editor.touched),upgrade:new Set(restoreDraft.editor.upgrade||[])};
          if(restoreDraft.feedbackDraft && canWrite()) {
            feedbackDraft=restoreDraft.feedbackDraft;
            const m=mealOn(feedbackDraft.day);
            if(!m || m.recipe_id!==feedbackDraft.recipe_id || m.revision!==feedbackDraft.revision) feedbackDraft.detached=true;
          }
          restoreDraft=null;
          persistDraft();
        }
        redraw();
      }
    } catch(error) {
      if(seq===requestId && !editor && !feedbackDraft) {
        if (!TableHousehold.user || error.status===403) week=null;
        banner=status(error);redraw();
      }
    } finally {if (seq===requestId && !quiet) {busy=false;redraw();}}
  }
  // Activity logging is best-effort: a failed log never blocks cooking.
  function record(action,meal={}) {
    TableHousehold.rpc('table_record_view',{p_action:action,...meal}).catch(()=>{});
  }
  function open() {
    captureSetupLink();wantWake=false;releaseWake();draw();
    if (!setupToken && !changingLanguage && TableHousehold.enabled && TableHousehold.user) {
      load(!!week);
      if (week?.role!=='reader') record('opened_week');
    }
  }
  async function mutate(name,args) {
    if (busy) return;
    const seq=++requestId;
    busy=true;banner='';draw();
    try {
      const next=await TableHousehold.rpc(name,args);
      if (seq!==requestId) return;
      week=next;editor=null;feedbackDraft=null;persistDraft();
      banner=tr('Saved to your household.','Nai-save sa sambahayan.');
    } catch(error) {
      if(seq!==requestId) return;
      banner=status(error);
      if (error.status===409) {
        try {
          const latest=await TableHousehold.rpc('table_week',{p_start:start});
          if(seq!==requestId) return;
          if(editor) {
            // Reapply only explicitly edited days, keeping other devices' choices.
            for(let i=0;i<7;i++) {
              const day=addWeekDays(start,i), other=latest.meals.find(m=>m.day===day);
              if(!editor.touched.has(day)) editor.choices[day]=other?.recipe_id || '';
            }
            editor.version=latest.version;persistDraft();
          }
          week=latest;
          if(feedbackDraft && !latest.meals.some(m=>m.day===feedbackDraft.day && m.recipe_id===feedbackDraft.recipe_id && m.revision===feedbackDraft.revision)) {
            banner+=' '+tr('Copy your unsent note before closing it.','Kopyahin ang hindi naipadalang puna bago isara.');
            feedbackDraft.detached=true;
          }
        } catch { /* Keep original draft and conflict message. */ }
      }
    } finally {if(seq===requestId){busy=false;redraw();}}
  }
  function wire() {
    const find=sel=>app.querySelector(sel);
    const on=(sel,type,fn)=>find(sel)?.addEventListener(type,fn);
    on('#week-connect','click',async ()=>{
      if(busy || !setupToken)return;
      busy=true;draw();
      try {
        await TableHousehold.pair(setupToken);
        setupToken='';clearPrivate();draw();record('device_connected');await load();
      } catch(error) {
        busy=false;
        banner=[400,401,403,422].includes(error.status)
          ? tr('This link has expired or was already used. Request a fresh setup link.','Paso na o nagamit na ang link. Humingi ng bagong setup link.')
          : status(error);
        redraw();
      }
    });
    on('#week-copy-link','click',async ()=>{
      const link=location.origin+location.pathname+'#/setup/'+setupToken;
      try { await navigator.clipboard.writeText(link); banner=tr('Link copied. Open Table from your Home Screen and paste it there.','Nakopya ang link. Buksan ang Table mula sa Home Screen at i-paste doon.'); }
      catch { banner=tr('Could not copy. Press and hold the address bar to copy the link instead.','Hindi makopya. Pindutin nang matagal ang address bar para kopyahin ang link.'); }
      redraw();
    });
    on('#week-paste','submit',e=>{
      e.preventDefault();
      const token=tokenFrom(find('#week-paste input').value);
      if(!token){banner=tr('That does not look like a setup link.','Hindi ito mukhang setup link.');redraw();return;}
      setupToken=token;banner='';draw();find('#week-connect')?.click();
    });
    on('#week-logout','click',()=>{clearPrivate();TableHousehold.logout();draw();});
    on('#week-retry','click',()=>load());
    app.querySelectorAll('[data-shift]').forEach(b=>b.onclick=()=>{start=addWeekDays(start,Number(b.dataset.shift));week=null;banner='';load();});
    on('#week-edit','click',()=>{
      requestId++;banner='';editor={version:week.version,touched:new Set(),upgrade:new Set(),choices:Object.fromEntries(week.meals.map(m=>[m.day,m.recipe_id]))};draw();
    });
    app.querySelectorAll('select[data-day]').forEach(s=>s.onchange=()=>{editor.choices[s.dataset.day]=s.value;editor.touched.add(s.dataset.day);persistDraft();draw();});
    app.querySelectorAll('[data-upgrade]').forEach(c=>c.onchange=()=>{const d=c.dataset.upgrade;if(c.checked)editor.upgrade.add(d);else editor.upgrade.delete(d);editor.touched.add(d);persistDraft();});
    on('#week-cancel','click',()=>{editor=null;persistDraft();banner='';draw();load(true);});
    on('#week-save','click',()=>{
      // An unchanged day keeps the version already planned; a newly chosen dinner gets the current one.
      const meals=Object.entries(editor.choices).filter(([,id])=>id).map(([day,id])=>{
        const existing=mealOn(day);
        const keep=existing?.recipe_id===id && !(editor.upgrade.has(day) && !existing.cooked);
        const revision=keep ? existing.revision : VERSIONS[id];
        return {day,recipe_id:id,revision};
      });
      if(meals.some(m=>!m.revision)){
        banner=tr('Recipe versions are still loading. Check your connection and save again.','Kinukuha pa ang mga bersyon ng recipe. Tingnan ang koneksyon at i-save muli.');
        draw();return;
      }
      mutate('table_save_week',{p_start:start,p_version:editor.version,p_meals:meals});
    });
    const ref=m=>({p_day:m.day,p_recipe_id:m.recipe_id,p_revision:m.revision});
    app.querySelectorAll('[data-cooked]').forEach(b=>b.onclick=()=>mutate('table_mark_cooked',ref(mealOn(b.dataset.cooked))));
    app.querySelectorAll('[data-undo]').forEach(b=>b.onclick=()=>mutate('table_undo_cooked',ref(mealOn(b.dataset.undo))));
    app.querySelectorAll('[data-cooked-on]').forEach(input=>input.onchange=()=>{
      const m=mealOn(input.dataset.cookedOn);
      if(!input.value){input.value=m.cooked_on||'';return;}
      mutate('table_mark_cooked',{...ref(m),p_cooked_on:input.value});
    });
    app.querySelectorAll('[data-view]').forEach(a=>a.addEventListener('click',()=>{
      const m=mealOn(a.dataset.day);
      if(m && canWrite()) record(a.dataset.view,ref(m));
    }));
    app.querySelectorAll('[data-note]').forEach(b=>b.onclick=()=>{
      if(feedbackDraft && feedbackDraft.text.trim() && !confirm(tr('Discard your unsent feedback?','Itapon ang hindi naipadalang puna?')))return;
      const m=mealOn(b.dataset.note);requestId++;banner='';feedbackDraft={day:m.day,recipe_id:m.recipe_id,revision:m.revision,text:'',id:crypto.randomUUID()};draw();find('#week-note textarea').focus();
    });
    on('#week-note textarea','input',e=>{feedbackDraft.text=e.target.value;persistDraft();});
    on('[data-cancel-note]','click',()=>{feedbackDraft=null;persistDraft();banner='';draw();load(true);});
    on('#week-note','submit',e=>{
      e.preventDefault();const d=feedbackDraft;
      if(!d.text.trim())return;
      mutate('table_add_feedback',{p_id:d.id,p_day:d.day,p_recipe_id:d.recipe_id,p_revision:d.revision,p_note:d.text.trim()});
    });
    if (feedbackDraft?.detached) {
      const box=document.createElement('section'),note=document.createElement('textarea'),close=document.createElement('button');
      note.value=feedbackDraft.text;note.readOnly=true;note.setAttribute('aria-label',tr('Unsent note','Hindi naipadalang puna'));
      close.textContent=tr('Close draft','Isara ang draft');close.onclick=()=>{feedbackDraft=null;persistDraft();banner='';draw();};
      box.append(note,close);find('#householdWeek').append(box);
    }
  }
  setInterval(()=>{if(isHere() && !document.hidden)load(true);},15000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden && isHere())load(true);});
  window.addEventListener('online',()=>{if(isHere())load(true);});
  window.addEventListener('storage',e=>{if(TableHousehold.syncStorage(e)){clearPrivate();if(isHere())open();}});
  return {open};
})();
