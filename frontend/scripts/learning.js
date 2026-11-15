var escHTML=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
(()=>{
const $=id=>document.getElementById(id),store=(k,v)=>localStorage.setItem(k,JSON.stringify(v)),load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k)||JSON.stringify(d))}catch{return d}};
// Күн тапсырмасы
const daily=$('dailyTask');if(daily){const tasks=[
{q:'«Өнер алды — ...»',o:['көкпар','қызыл тіл','күміс қасық'],a:1,x:'«Өнер алды — қызыл тіл» деген мақал сөз өнерінің қадірін айтады.'},
{q:'Шешендік сөздің басты белгісі қайсы?',o:['Ойды анық әрі әсерлі жеткізу','Ұзақ сөйлеу','Қатты дауыспен сөйлеу'],a:0,x:'Шешен ойды дәл, түсінікті және әсерлі жеткізеді.'},
{q:'Дау шешкенде би ең алдымен не істеуі керек?',o:['Екі жақты тыңдау','Бірден жаза тағайындау','Тек танысын тыңдау'],a:0,x:'Әділ шешім үшін екі тараптың да уәжін тыңдау керек.'},
{q:'«Тура биде туған жоқ...» мақалында не дәріптеледі?',o:['Әділдік','Байлық','Атақ'],a:0,x:'Мақал билікте туыстықты емес, әділдікті ұстануды айтады.'},
{q:'Асан қайғы аңыздарда нені іздейді?',o:['Жерұйықты','Алтын сарайды','Жауынгерлік атты'],a:0,x:'Асан қайғы жұртқа жайлы қоныс саналатын Жерұйықты іздейді.'},
{q:'Билер сөзінің қоғамдағы бір қызметі қандай?',o:['Дауға төрелік айту','Сауда жүргізу','Жорыққа шақыру ғана'],a:0,x:'Билер сөзбен дау шешіп, бітімге келуге көмектескен.'},
{q:'Мақалдың жалғасын таңда: «Жақсы сөз — ...»',o:['жарым ырыс','ұзақ жол','үлкен дау'],a:0,x:'«Жақсы сөз — жарым ырыс» — жылы сөздің қадірін білдіреді.'}
];const day=window.sheshenProgress?.today()||new Date().toISOString().slice(0,10),idx=Math.floor(Date.UTC(...day.split('-').map(Number).map((v,i)=>i===1?v-1:v))/86400000)%tasks.length,t=tasks[idx],state=load('sheshenDaily',{date:'',done:false}),msg=$('dailyFeedback'),prompt=daily.querySelector('.task-prompt'),opts=daily.querySelector('.task-options');prompt.textContent=`«${t.q.replace(/^«|»$/g,'')}»`;opts.innerHTML=t.o.map((x,i)=>`<button data-daily-answer="${i===t.a?1:0}">${x}</button>`).join('');const markDailyDone=()=>{msg.textContent='Бүгінгі тапсырманы орындадың!';opts.querySelectorAll('button').forEach(b=>b.disabled=true)};if(state.date===day&&state.done)markDailyDone();window.sheshenProgress?.load().then(p=>{if(p.done?.[`daily:${day}`])markDailyDone()}).catch(()=>{});daily.addEventListener('click',e=>{const b=e.target.closest('[data-daily-answer]');if(!b)return;if(b.dataset.dailyAnswer==='1'){msg.textContent=`Дұрыс! ${t.x}`;store('sheshenDaily',{date:day,done:true});window.sheshenProgress?.record('daily',`Күн тапсырмасы: ${t.q}`,1,`daily:${day}`);b.classList.add('correct');opts.querySelectorAll('button').forEach(x=>x.disabled=true)}else{msg.textContent='Әзірше дұрыс емес. Тағы бір нұсқаны байқап көр!';b.classList.add('incorrect')}})}
// Апталық тапсырманың күйі
const weeklyNote=document.querySelector('.weekly-challenge-note');
if(weeklyNote){
  const weekStartOf=day=>{const d=new Date(day+'T00:00:00Z');const off=(d.getUTCDay()+6)%7;d.setUTCDate(d.getUTCDate()-off);return d.toISOString().slice(0,10)};
  window.sheshenProgress?.load().then(p=>{
    const today=window.sheshenProgress.today();
    const week=weekStartOf(today);
    const kinds=new Set((p.completed||[]).filter(i=>typeof i.date==='string'&&i.date>=week&&Number(i.score)>=8).map(i=>i.kind));
    const done=Boolean(p.done&&p.done['weekly:'+week]);
    weeklyNote.textContent=done?'Апталық тапсырма орындалды — 100 XP алынды! 🎉':('Апталық тапсырма: '+Math.min(3,kinds.size)+'/3 орындалды (квиз + 2 шағын ойын, 80%+). Марапат: 100 XP.');
  }).catch(()=>{});
}
// Ұпай, дәреже, қатарынан белсенді күндер және жетістіктер
const badgeBox=$('achievementBadges');if(badgeBox){const paint=a=>{const xp=a.xp||0,rank=window.sheshenProgress?.rankFor(xp)||{name:'Шәкірт',icon:'🌱'},badges=[];if(a.runs>=1)badges.push('🏅 Алғашқы ойын');if(xp>=50)badges.push('📘 Ізденуші дәрежесі');if(xp>=170)badges.push('💡 Білгір дәрежесі');if(xp>=390)badges.push('⚖️ Би дәрежесі');if(xp>=710)badges.push('🏆 Шешен дәрежесі');if((a.streak||0)>=3)badges.push('🔥 3 күндік белсенділік');if((a.streak||0)>=7)badges.push('🌟 7 күндік белсенділік');if((a.streak||0)>=30)badges.push('👑 30 күндік белсенділік');if(a.best>=8)badges.push('🎯 Үздік нәтиже');const count=$('learningCount'),level=$('learningLevel'),summary=$('learningSummary');if(count)count.textContent=a.runs||0;if(level)level.textContent=`${rank.icon} ${rank.name} дәрежесі`;if(summary)summary.textContent=`Ойын: ${a.runs||0} · Үздік ұпай: ${a.best||0}/10`;const xpEl=$('learningXp'),streakEl=$('learningStreak'),completedEl=$('learningCompleted');if(xpEl)xpEl.textContent=xp;if(streakEl)streakEl.textContent=a.streak||0;if(completedEl)completedEl.textContent=a.completed?.length||0;badgeBox.innerHTML=badges.length?badges.map(x=>`<span class="achievement-badge">${x}</span>`).join(''):'<span class="achievement-empty">Алғашқы тапсырманы орындап, жетістік жина.</span>'};window.sheshenProgress?.load().then(paint).catch(()=>paint(load('sheshenLearning',{runs:0,best:0,xp:0})));window.addEventListener('sheshen:progress-updated',e=>paint(e.detail||{}))}
// Comparison tool
if($('compareOne')&&$('compareTwo')){const one=$('compareOne'),two=$('compareTwo'),out=$('compareResult');P.forEach((p,i)=>{one.add(new Option(p[0],i));two.add(new Option(p[0],i))});two.selectedIndex=1;const render=()=>{const a=P[Number(one.value)],b=P[Number(two.value)];if(!a||!b)return;out.innerHTML=`<article><span>БІРІНШІ ТҰЛҒА</span><h3>${a[0]}</h3><p><b>Кезеңі:</b> ${a[1]}</p><p><b>Орта:</b> ${a[2]}</p><p>${a[3]}</p></article><div class="compare-vs">VS</div><article><span>ЕКІНШІ ТҰЛҒА</span><h3>${b[0]}</h3><p><b>Кезеңі:</b> ${b[1]}</p><p><b>Орта:</b> ${b[2]}</p><p>${b[3]}</p></article>`};one.addEventListener('change',render);two.addEventListener('change',render);render()}
// Regional/historical learning atlas. A teaching grouping, not precise coordinates.
const atlas=$('atlasGroups');
if(atlas){
  const groups=[
    ['Ұлы жүз',['Төле би'],74.7,84.1],
    ['Орта жүз',['Қазыбек би','Бұқар жырау','Ақтамберді жырау','Үмбетей жырау','Мөңке би'],57.6,43.4],
    ['Кіші жүз',['Әйтеке би','Сырым Датұлы','Жиембет жырау'],18.4,53.6],
    ['Ноғайлы дәуірі',['Асан қайғы','Қазтуған жырау','Шалкиіз жырау','Доспамбет жырау'],16,73.9],
    ['Бөкей Ордасы',['Махамбет Өтемісұлы'],7.4,46.1],
    ['Хан ордасы',['Жиренше шешен'],53.9,80.7]
  ];
  const slugs={'Жиренше шешен':'zhirenshe','Асан қайғы':'asan-qaygy','Қазтуған жырау':'qaztugan','Шалкиіз жырау':'shalkiiz','Бұқар жырау':'bukhar','Төле би':'tole-bi','Қазыбек би':'qazybek-bi','Әйтеке би':'aiteke-bi','Сырым Датұлы':'syrym-datuly','Мөңке би':'monke','Доспамбет жырау':'dospambet','Ақтамберді жырау':'ahtamberdi','Жиембет жырау':'zhiembet','Үмбетей жырау':'umbetey','Махамбет Өтемісұлы':'mahambet'};
  atlas.classList.add('kz-map');
  atlas.innerHTML='<img class="kz-map-img" src="images/kazakhstan.svg" alt="Қазақстан картасы: аймақтар бойынша тұлғалар" width="1000" height="538" loading="lazy" decoding="async">';
  const results=$('atlasResults');
  groups.forEach(([name,names,x,y])=>{
    const b=document.createElement('button');
    b.type='button';b.className='kz-pin';b.style.left=x+'%';b.style.top=y+'%';
    b.innerHTML='<span class="kz-pin-dot" aria-hidden="true"></span><span class="kz-pin-label">'+name+'<small>'+names.length+'</small></span>';
    b.setAttribute('aria-label',name+': '+names.length+' тұлға');
    b.addEventListener('click',()=>{
      atlas.querySelectorAll('.kz-pin').forEach(p=>p.classList.toggle('selected',p===b));
      results.innerHTML=names.map(n=>{
        const idx=P.findIndex(item=>item[0]===n);
        const slug=slugs[n]||('person-'+(idx+1));
        return '<a href="tulgalar/'+slug+'/index.html">'+n+' <span>Профильді ашу →</span></a>';
      }).join('');
    });
    atlas.append(b);
  });
  atlas.querySelector('.kz-pin')?.click();
}

// Қазақша дауыспен оқу: қолжетімді дауысаас эрэгтэй нэртэйг нь сонгож, pitch-ийг намсгана.
// ── Аудио: дәйексөздерді оқу (Web Speech, kk-KZ) ─────────────────────
// Жақсартылды: жылдамдықты реттеу (0.6×–1.4×), қайта ойнату, дауыс жоқ болса
// түсінікті хабарлама, оқылып жатқанда тоқтату, prefers-reduced-motion.
const maleHints=/\b(male|man|david|mark|alex|daniel|george|james|daulet|nurlan|askar|erlan|erkek)\b/i;
const SPEECH_RATE_KEY='sheshenSpeechRate';
const speechAvailable=()=>typeof window!=='undefined'&&'speechSynthesis'in window;
const speechRate=()=>{try{const value=Number(localStorage.getItem(SPEECH_RATE_KEY));return Number.isFinite(value)&&value>=0.6&&value<=1.4?value:0.92}catch{return 0.92}};
const saveSpeechRate=value=>{try{localStorage.setItem(SPEECH_RATE_KEY,String(value))}catch{/* localStorage жоқ */}};
const pickKkVoice=()=>{
  if(!speechAvailable())return null;
  const voices=speechSynthesis.getVoices();
  const kk=voices.filter(voice=>voice.lang.toLowerCase().startsWith('kk'));
  return kk.find(voice=>maleHints.test(voice.name))||kk[0]||null;
};
let lastSpokenText='';
let lastSpokenButton=null;

function speakText(text,button){
  if(!speechAvailable()){if(button)button.textContent='Дыбыстау қолжетімсіз';return}
  if(!text||!text.trim())return;
  // Оқылып жатқан болса — тоқтатамыз.
  if(button&&button.dataset.speaking==='true'){
    speechSynthesis.cancel();
    button.dataset.speaking='false';
    button.textContent='🔊 Тыңдау';
    return;
  }
  speechSynthesis.cancel();
  lastSpokenText=text;
  lastSpokenButton=button||lastSpokenButton;
  const utterance=new SpeechSynthesisUtterance(text);
  utterance.lang='kk-KZ';
  utterance.pitch=.82;
  utterance.rate=speechRate();
  const voice=pickKkVoice();
  if(voice)utterance.voice=voice;
  const reset=()=>{if(button){button.dataset.speaking='false';button.textContent='🔊 Тыңдау'}};
  utterance.onstart=()=>{if(button){button.dataset.speaking='true';button.textContent='⏹ Тоқтату'}};
  utterance.onend=reset;
  utterance.onerror=event=>{
    reset();
    // 'not-allowed' / 'synthesis-unavailable' — пайдаланушыға түсінікті айтамыз.
    if(button){
      button.textContent=event.error==='not-allowed'?'Рұқсат жоқ':'Қайта тыңдау';
      button.title=voice?'':'Қазақша дауыс табылмады — жақын тілде оқылады';
    }
  };
  if(!voice&&button)button.title='Қазақша дауыс табылмады. Браузер баптауынан kk-KZ дауысын қосыңыз.';
  if(button)button.textContent='🔊 Оқылуда…';
  speechSynthesis.speak(utterance);
}

document.addEventListener('click',event=>{
  const button=event.target.closest('[data-speak]');
  if(!button)return;
  event.preventDefault();
  speakText(button.dataset.speak,button);
});

// Аудио параметрлері панелі (жылдамдық + қайта ойнату + күй хабары).
const speechPanel=document.getElementById('speechControls');
if(speechPanel){
  const rateInput=document.getElementById('speechRate');
  const rateLabel=document.getElementById('speechRateLabel');
  const statusEl=document.getElementById('speechStatus');
  const replayButton=document.getElementById('speechReplay');
  const paint=()=>{
    if(!speechAvailable()){
      if(statusEl)statusEl.textContent='Бұл браузерде дауыстау мүмкіндігі жоқ. Дәйексөзді өзіңіз дауыстап оқып көріңіз.';
      if(replayButton)replayButton.disabled=true;
      if(rateInput)rateInput.disabled=true;
      return;
    }
    const voice=pickKkVoice();
    if(statusEl){
      statusEl.textContent=voice
        ? `Оқитын дауыс: ${voice.name} (${voice.lang})`
        : 'Қазақша (kk-KZ) дауыс табылмады. Браузер немесе жүйе баптауынан қазақ тіліндегі дауыс қосыңыз — әзірге жақын тілде оқылады.';
    }
    if(rateInput)rateInput.value=String(speechRate());
    if(rateLabel)rateLabel.textContent=`${speechRate().toFixed(1)}×`;
  };
  paint();
  if(speechAvailable())speechSynthesis.onvoiceschanged=paint;
  rateInput?.addEventListener('input',()=>{
    const value=Math.min(1.4,Math.max(0.6,Number(rateInput.value)||0.92));
    saveSpeechRate(value);
    if(rateLabel)rateLabel.textContent=`${value.toFixed(1)}×`;
  });
  replayButton?.addEventListener('click',()=>{
    if(!lastSpokenText){
      if(statusEl)statusEl.textContent='Әзірге ештеңе оқылмады. Дәйексөздің қасындағы «Тыңдау» батырмасын басыңыз.';
      return;
    }
    speakText(lastSpokenText,lastSpokenButton);
  });
}
// Профиль бетінде тұлғаға арналған қазақша деректі бейне іздеу сілтемесі
const profileName=document.querySelector('.profile-hero h1');
if(profileName){
  const name=profileName.textContent.trim();
  const videos=(window.SHESHEN_VIDEOS||{})[name]||[];
  const card=document.createElement('aside');
  card.className='person-video';
  const embed=videos.map(v=>'<figure class="video-item"><div class="video-frame"><iframe src="https://www.youtube-nocookie.com/embed/'+v.id+'" title="'+escHTML(v.t)+'" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div><figcaption><strong>'+escHTML(v.t)+'</strong><small>'+escHTML(v.c||'YouTube')+'</small></figcaption></figure>').join('');
  card.innerHTML='<span class="dashboard-kicker">Деректі бейне</span>'+(videos.length?embed:'<p>'+escHTML(name)+' туралы қазақша деректі видеоны YouTube-тан ізде.</p>')+'<a class="text-link" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query='+encodeURIComponent(name+' қазақша деректі бейне')+'">Басқа бейнелерді іздеу →</a>';
  const anchor=document.querySelector('.profile-content');
  if(anchor)anchor.insertBefore(card, document.querySelector('.presentation')||null);
}
// Interactice timeline by historical period
const stops=$('timelineStops');if(stops){const periods=[['XIV–XV ғасыр',['Асан қайғы']],['XV ғасыр',['Қазтуған жырау','Жиренше шешен']],['XV–XVI ғасыр',['Шалкиіз жырау','Доспамбет жырау']],['XVII ғасыр',['Жиембет жырау','Төле би','Әйтеке би']],['XVIII ғасыр',['Қазыбек би','Бұқар жырау','Ақтамберді жырау','Үмбетей жырау']],['XVIII–XIX ғасыр',['Сырым Датұлы','Махамбет Өтемісұлы']]];const slugs={'Жиренше шешен':'zhirenshe','Асан қайғы':'asan-qaygy','Қазтуған жырау':'qaztugan','Шалкиіз жырау':'shalkiiz','Бұқар жырау':'bukhar','Төле би':'tole-bi','Қазыбек би':'qazybek-bi','Әйтеке би':'aiteke-bi','Сырым Датұлы':'syrym-datuly','Доспамбет жырау':'dospambet','Ақтамберді жырау':'ahtamberdi','Жиембет жырау':'zhiembet','Үмбетей жырау':'umbetey','Махамбет Өтемісұлы':'mahambet'};periods.forEach(([period,names],i)=>{const b=document.createElement('button');b.className='timeline-stop';b.innerHTML=`<span>${i+1}</span><strong>${period}</strong>`;b.onclick=()=>{stops.querySelectorAll('button').forEach(x=>x.classList.toggle('selected',x===b));$('timelineDetail').innerHTML=`<h3>${period}</h3><p>Осы кезеңмен байланысты тұлғалар:</p><div>${names.map(n=>`<a href="tulgalar/${slugs[n]}/index.html">${n} →</a>`).join('')}</div>`};stops.append(b)});stops.querySelector('button')?.click()}

})();
