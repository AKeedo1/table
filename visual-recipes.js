'use strict';
// Visual recipes are additive. Legacy recipe IDs, check keys and notes stay intact.
function vtxt(en,tl){return store.lang==='tl'?tl:en;}
function visualContent(r){return store.lang==='tl'&&r.visual.tl?{...r.visual,...r.visual.tl}:r.visual;}
function photoHTML(p,cls=''){
  if(!p)return '';
  return `<figure class="recipe-photo ${cls}"><button type="button" data-photo="${esc(p.src)}" data-caption="${esc(p.caption)}" aria-label="${vtxt('Enlarge photo','Palakihin ang larawan')}: ${esc(p.alt)}"><img src="${esc(p.src)}" alt="${esc(p.alt)}" width="1536" height="1024" loading="${cls==='meal-hero'?'eager':'lazy'}"><span aria-hidden="true">↗</span></button><figcaption><span class="photo-origin">${vtxt("AI illustration", "Larawang gawa ng AI")}</span> ${esc(p.caption)}</figcaption></figure>`;
}
function wirePhotos(scope){
  scope.querySelectorAll('[data-photo]').forEach(button=>button.onclick=e=>{
    e.stopPropagation();const dialog=document.createElement('dialog');dialog.className='photo-dialog';
    dialog.setAttribute('aria-label',vtxt('Photo guide','Gabay na larawan'));
    dialog.innerHTML=`<button class="photo-close" aria-label="${nt('close')}">×</button><img src="${esc(button.dataset.photo)}" alt="${esc(button.querySelector('img').alt)}"><p>${esc(button.dataset.caption)}</p><small>${vtxt('AI illustration','Larawang gawa ng AI')}</small>`;
    document.body.appendChild(dialog);dialog.showModal();
    const close=()=>{dialog.close();dialog.remove();button.focus();};
    dialog.querySelector('button').onclick=close;dialog.oncancel=e=>{e.preventDefault();close();};dialog.onclick=e=>{if(e.target===dialog)close();};
  });
  scope.querySelectorAll('.recipe-photo img').forEach(img=>img.onerror=()=>{img.parentElement.disabled=true;img.parentElement.classList.add('photo-unavailable');img.alt=vtxt('Photo unavailable. Follow the written instructions below.','Hindi makita ang larawan. Sundin ang nakasulat na gabay.');});
}
function visualStepHTML(r,i,check=true){
  const v=visualContent(r),s=v.steps[i],key='s:'+r.id+':'+i,done=!!checksFor(r.id)[key];
  const bullets=s.bullets||[content(r).steps[i]];
  return `<section class="visual-step"><div class="step-heading"><span>${String(i+1).padStart(2,'0')}</span><h3>${esc(s.title)}</h3></div>${photoHTML(s.photo)}<ul class="step-bullets">${bullets.map(line=>`<li>${check?esc(line):timerize(esc(line))}</li>`).join('')}</ul>${s.cue?`<p class="cook-cue"><strong>${vtxt('Look for','Tingnan')}</strong> ${esc(s.cue)}</p>`:''}${check?`<button class="step-check" data-step-check="${key}" aria-pressed="${done}">${done?'✓ ':''}${vtxt(done?'Done':'Mark done',done?'Tapos':'Markahang tapos')}</button>`:''}</section>`;
}
function wireVisualChecks(scope,r){scope.querySelectorAll('[data-step-check]').forEach(b=>b.onclick=()=>{const on=b.getAttribute('aria-pressed')!=='true';setCheck(r.id,b.dataset.stepCheck,on);b.setAttribute('aria-pressed',on);b.textContent=(on?'✓ ':'')+vtxt(on?'Done':'Mark done',on?'Tapos':'Markahang tapos');});}
function showRecipePanel(name){
  app.querySelectorAll('[data-panel]').forEach(p=>p.hidden=p.dataset.panel!==name);
  app.querySelectorAll('[data-panel-button]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.panelButton===name));
  app.querySelector('.recipe-tabs')?.scrollIntoView({block:'start'});
}
function renderVisualDetail(r){
  window.scrollTo(0,0);wantWake=true;acquireWake();if(!changingLanguage)scale=1;
  const v=visualContent(r),c=content(r);
  app.innerHTML=header()+`<main class="detail visual-detail"><button class="back">${ICON_BACK}<span>${nt('back')}</span></button><div class="visual-title"><p class="eyebrow">${esc(r.cuisine)}</p><h1>${esc(r.title)}</h1><p>${esc(v.subtitle)}</p><div class="meal-facts"><span>${vtxt('1 dinner serving','1 serving ng hapunan')}</span><span>${esc(v.time||'35–40')} ${vtxt('minutes','minuto')}</span>${v.timeNote?`<span>${esc(v.timeNote)}</span>`:''}${v.hero?`<span>${vtxt('Photo guide','Gabay na larawan')}</span>`:''}</div></div>${photoHTML(v.hero,'meal-hero')}${detailNavigation(r)}<nav class="recipe-tabs" aria-label="${vtxt('Recipe sections','Mga bahagi ng recipe')}">${[['overview','Dinner','Hapunan'],['make','Method','Paraan']].map(([key,en,tl])=>`<button data-panel-button="${key}" aria-pressed="${key==='overview'}" aria-controls="panel-${key}">${vtxt(en,tl)}</button>`).join('')}</nav>
  <div data-panel="overview" id="panel-overview">${c.desc.replace(/\.$/,'')!==v.subtitle?`<p class="meal-intro">${esc(c.desc)}</p>`:''}<div class="nutrition-strip" aria-label="${vtxt('Estimated nutrition per whole dinner','Tantiyang nutrisyon sa buong hapunan')}">${v.nutrients.map(n=>`<div><strong>${esc(n.value)}</strong><span>${esc(n.label)}</span></div>`).join('')}</div><p class="nutrition-note">${vtxt('Estimated per serving · includes sauce and sides','Tantiya bawat serving · kasama ang sarsa at side dish')}</p><details class="dinner-ingredients"><summary>${t('ingredients')}<span>${vtxt('Amounts & servings','Dami at servings')}</span></summary><div class="portion-control">${scalerHTML()}<span>${vtxt('Choose how many servings','Piliin ang dami ng serving')}</span></div><p class="quantity-note">${vtxt('For multiple servings, use a larger pan or cook in batches.','Para sa maraming serving, gumamit ng mas malaking kawali o lutuin nang paunti-unti.')}</p><div id="ingbox">${ingHTML(r.id,c.ings)}</div></details><button class="primary-action" data-open-make>${vtxt('See how to make it','Tingnan kung paano lutuin')} →</button></div>
  <div data-panel="make" id="panel-make" hidden><div class="method-heading"><h2>${vtxt('Method','Paraan')}</h2><p>${vtxt('Tap any photo to see the detail.','Pindutin ang larawan para makita nang mas malaki.')}</p></div>${v.steps.map((_,i)=>visualStepHTML(r,i)).join('')}<button class="text-action" id="resetVisual">${vtxt('Reset ingredient and step ticks','Alisin ang mga tsek')}</button></div></main><button class="cookbtn">${ICON_COOK}<span>${t('cook')}</span></button>${bottomNav('')}`;
  bindLang(app);wireDetailNavigation();wirePhotos(app);bindChecks(r.id);wireVisualChecks(app,r);
  app.querySelector('.back').onclick=()=>go(returnRoute);
  app.querySelector('.cookbtn').onclick=()=>go('/cook/'+r.id);
  app.querySelectorAll('[data-panel-button]').forEach(b=>b.onclick=()=>showRecipePanel(b.dataset.panelButton));
  app.querySelector('[data-open-make]').onclick=()=>{showRecipePanel('make');app.querySelector('.recipe-tabs').scrollIntoView({block:'start'});};
  app.querySelectorAll('[data-scale]').forEach(b=>b.onclick=()=>{scale=+b.dataset.scale;app.querySelector('#ingbox').innerHTML=ingHTML(r.id,c.ings);bindChecks(r.id);app.querySelectorAll('[data-scale]').forEach(x=>x.classList.toggle('on',+x.dataset.scale===scale));});
  app.querySelector('#resetVisual').onclick=()=>{clearChecks(r.id);renderVisualDetail(r);showRecipePanel('make');};
}
function renderVisualCook(r,index){
  wantWake=true;acquireWake();document.querySelectorAll('.cook').forEach(el=>el.remove());
  const v=visualContent(r),c=content(r),ck=checksFor(r.id);if(index===undefined){index=v.steps.findIndex((_,i)=>!ck['s:'+r.id+':'+i]);if(index<0)index=0;}
  const cook=document.createElement('div');cook.className='cook visual-cook';
  cook.innerHTML=`<div class="ctop"><button class="x" aria-label="${nt('close')}">×</button><div class="ctitle">${esc(r.title)}</div>${langPill()}</div><div class="cscroll"><div class="cooking-progress"><span>${vtxt('Step','Hakbang')} ${index+1} / ${v.steps.length}</span><span>${scale} ${vtxt('serving(s)','serving')}</span></div><progress value="${index+1}" max="${v.steps.length}" aria-label="${vtxt('Recipe position','Hakbang sa recipe')}"></progress><details class="cook-ingredients"><summary>${t('ingredients')} · ${vtxt('check amounts','tingnan ang dami')}</summary>${scalerHTML()}${ingHTML(r.id,c.ings)}</details>${visualStepHTML(r,index,false)}</div><div class="cook-controls"><button data-prev ${index===0?'disabled':''}>← ${vtxt('Back','Bumalik')}</button><button data-complete class="primary-action">${ck['s:'+r.id+':'+index]?'✓ ':''}${vtxt(index===v.steps.length-1?'Finish':'Done & next',index===v.steps.length-1?'Tapos':'Tapos — susunod')} →</button></div>`;
  document.body.appendChild(cook);document.body.classList.add('cook-open');app.inert=true;wirePhotos(cook);wireChips(cook);cook.querySelector('.x').focus();
  cook.querySelector('.x').onclick=()=>go('/r/'+r.id);
  cook.querySelector('[data-prev]').onclick=()=>renderVisualCook(r,index-1);
  cook.querySelector('[data-complete]').onclick=()=>{setCheck(r.id,'s:'+r.id+':'+index,true);if(index<v.steps.length-1)renderVisualCook(r,index+1);else{go('/r/'+r.id);}};
  cook.querySelectorAll('[data-scale]').forEach(b=>b.onclick=()=>{scale=+b.dataset.scale;renderVisualCook(r,index);});
  cook.querySelectorAll('.lang button').forEach(b=>b.onclick=()=>changeLanguage(b.dataset.lang,()=>renderVisualCook(r,index),cook));
  cook.querySelectorAll('.ilist li').forEach(li=>{const key=li.dataset.k;li.classList.toggle('done',!!ck[key]);li.setAttribute('aria-checked',!!ck[key]);const toggle=()=>{const on=li.getAttribute('aria-checked')!=='true';li.setAttribute('aria-checked',on);li.classList.toggle('done',on);setCheck(r.id,key,on);};li.onclick=toggle;li.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle();}};});
}
