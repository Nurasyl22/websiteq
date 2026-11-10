
const P=[
["Жиренше шешен","XV ғасыр","Әз-Жәнібек хан заманы","Шешен, тапқыр сөз шебері","Хан сарайында тапқырлығымен аты шыққан. Қарашаш сұлумен сөз жарыстырғаны және хан алдындағы өткір жауаптары халық аузында сақталған."],
["Асан қайғы","XIV–XV ғасыр","Жәнібек хан заманы","Жырау, жерұйық іздеуші","Халқына жайлы жер іздеп, ел кезген. Толғаулары жер, ел тағдыры және әділдік туралы."],
["Қазтуған жырау","XV ғасыр","Алатау бөктері","Жырау, Отан жыршысы","Туған жерге деген сағыныш пен ел бірлігі туралы толғаулары белгілі."],
["Шалкиіз жырау","XV–XVI ғасыр","Ноғай Ордасы мен Қазақ хандығы аралығы","Жырау, хан кеңесшісі","Ханның әділдігі мен ел басқару, заман туралы өткір толғаулар айтқан."],
["Бұқар жырау","1668–1781","Орта жүз, Абылай хан заманы","Жырау, Абылай ханның кеңесшісі","Абылай ханға ақыл-кеңес берген, ел бірлігін және әділ билікті жырлаған."],
["Төле би","1663–1756","Ұлы жүз","Би, «Жеті жарғы» заңына қатысушы","Тәуке хан тұсындағы Үш бидің бірі. Дау шешудегі әділдігімен танылған."],
["Қазыбек би","1667–1763","Орта жүз","Би, шешен","Үш бидің бірі. Тәуке хан тұсында «Жеті жарғы» заңына қатысқан деп есептеледі."],
["Әйтеке би","1644–1700","Кіші жүз","Би, шешен","Үш бидің бірі. Кіші жүздің атақты биі, әділ төрелігімен белгілі."],
["Сырым Датұлы","1742–1802","Кіші жүз","Батыр, би, шешен","Кіші жүздегі халық қозғалысының басшысы, ел қамын ойлаған шешен."],
["Мөңке би","XVII–XVIII ғасыр","Орта жүз","Би, шешен","Абылай хан заманындағы билердің бірі, орынды да тапқыр сөздерімен танылған. (Мәліметті оқулықтан тексеріңіз.)"],
["Доспамбет жырау","шамамен 1490–1523","Ноғайлы дәуірі","Жырау, жауынгер","Сақталған толғауларында ел мен жерді қорғау, ерлік және туған елге сағыныш көрінеді."],
["Ақтамберді жырау","XVIII ғасыр","Орта жүз","Жырау, батыр","Жоңғар шапқыншылығы кезеңінде өмір сүріп, ел қорғау мен бірлік туралы жырлаған."],
["Жиембет жырау","XVII ғасыр","Кіші жүз, Есім хан заманы","Жырау, би, батыр","Есім хан тұсында ел ісіне араласқан. Толғауларында ханмен арадағы тартыс пен ел тағдыры сөз болады."],
["Үмбетей жырау","XVIII ғасыр","Орта жүз","Жырау","Бөгенбай батыр туралы жырлары және заман жайлы толғауларымен белгілі."],
["Махамбет Өтемісұлы","1804–1846","Бөкей Ордасы","Ақын, батыр, күйші","Исатай Тайманұлы бастаған көтеріліске қатысқан. Өлеңдерінде еркіндік, ел намысы және күрес тақырыптарын жырлаған."]
];
const S=[
[0,"Хан алдында да шындықты тапқыр сөзбен айтуға болады.","Хан сарайындағы сөз сайысында"],
[1,"Елге жайлы жер табу — ең үлкен байлық.","Халыққа жерұйық іздеген кезде"],
[2,"Туған жердің ыстығы да, суығы да жанға жақын.","Отан туралы толғауында"],
[3,"Хан әділ болса, ел бірлікте болады.","Хандарға арнаған толғауында"],
[4,"Ел бірлігі — елдің қуаты.","Абылай ханға ақыл айтқанда"],
[5,"Дауда екі жақтың да сөзін тыңда, әділдіктен таймa.","Ұлы жүздің биі ретінде дау шешкенде"],
[6,"Ел ішіндегі татулық — ең үлкен күш.","Орта жүздің биі, «Жеті жарғы» кезеңінде"],
[7,"Би — халықтың тірегі, шындықтан айныма.","Кіші жүздің биі ретінде билік айтқанда"],
[8,"Ел қамы — бәрінен биік.","Кіші жүздегі халық қозғалысы кезінде"],
[9,"Сөз орнымен айтылса — мәйегі.","Орта жүздегі билік сөзі кезінде"]];
const $=id=>document.getElementById(id),sh=a=>[...a].sort(()=>Math.random()-.5);
const dlg=$('dlg');
const slug=n=>({'Жиренше шешен':'zhirenshe','Асан қайғы':'asan-qaygy','Қазтуған жырау':'qaztugan','Шалкиіз жырау':'shalkiiz','Бұқар жырау':'bukhar','Төле би':'tole-bi','Қазыбек би':'qazybek-bi','Әйтеке би':'aiteke-bi','Сырым Датұлы':'syrym-datuly','Мөңке би':'monke','Доспамбет жырау':'dospambet','Ақтамберді жырау':'ahtamberdi','Жиембет жырау':'zhiembet','Үмбетей жырау':'umbetey','Махамбет Өтемісұлы':'mahambet'}[n]);
function renderCards(){if(!$('cards'))return;const q=($('findCards')?.value||'').trim().toLocaleLowerCase('kk'),cat=$('roleFilter')?.value||'';const entries=P.map((p,i)=>({p,i})).filter(({p})=>{const hay=p.join(' ').toLocaleLowerCase('kk');const role=p[3].toLocaleLowerCase('kk');const match=cat===''||(cat==='би'&&(role.includes('би')||role.includes('шешен')))||(cat==='жырау'&&(role.includes('жырау')||role.includes('ақын')))||(cat==='басқа'&&!(role.includes('би')||role.includes('шешен')||role.includes('жырау')||role.includes('ақын')));return match&&hay.includes(q)});$('cards').innerHTML=entries.length?entries.map(({p,i})=>`<a class="box card figure-card" href="tulgalar/${slug(p[0])}/index.html"><span class="figure-arrow" aria-hidden="true">↗</span><span class="portrait">${av(i)}</span><span class="figure-role">${p[3]}</span><h2>${p[0]}</h2><span class="figure-years">${p[1]}</span><span class="figure-blurb">${p[4]}</span><span class="figure-link">Өмірбаянды оқу <b>→</b></span></a>`).join(''):'<p class="empty-state">Сұрауыңыз бойынша тұлға табылмады.</p>'}
if($('findCards'))$('findCards').addEventListener('input',renderCards);if($('roleFilter'))$('roleFilter').addEventListener('change',renderCards);renderCards();
function openP(i){if(!dlg)return;const p=P[i];$('dn').innerHTML=av(i)+p[0];$('dt').innerHTML=`<b>Заманы:</b> ${p[1]}<br><b>Өңірі:</b> ${p[2]}<br><b>Өнері:</b> ${p[3]}<br><br>${p[4]}<br><br><b>Белгілі сөзінің мазмұны:</b> ${S[i][1]}`;dlg.showModal()}
if($('flt')) $('flt').innerHTML='<option value="">Барлық тұлғалар</option>'+P.map((p,i)=>`<option value="${i}">${p[0]}</option>`).join('');
function showS(){if(!$('srch')||!$('flt')||!$('sayings'))return;const q=$('srch').value.toLowerCase(),f=$('flt').value,t=$('themeFilter')?.value||'';const topics=['әділдік','туған жер','туған жер','әділдік','ел бірлігі','әділдік','ел бірлігі','әділдік','ел бірлігі','даналық'];const r=S.filter(s=>(f===''||s[0]==f)&&(t===''||topics[s[0]]===t)&&(s[1]+P[s[0]][0]).toLowerCase().includes(q));
$('sayings').innerHTML=r.length?r.map(s=>`<div class="box"><p class="q">«${s[1]}»</p><button class="speak-word" type="button" data-speak="${s[1]}" aria-label="Сөзді дауыстап оқу">🔊 Тыңдау</button><p class="ctx"><b>${P[s[0]][0]}</b><br>${s[2]}</p><button class="save-word" type="button" data-save-word="${s[1]}" data-save-author="${P[s[0]][0]}" aria-label="Сөзді сақтап қою">♡ Сақтау</button></div>`).join(''):'<p>Ештеңе табылмады. Басқа сөз жазып көріңіз.</p>'}
if($('srch')&&$('flt')){$('srch').oninput=$('flt').onchange=showS;if($('themeFilter'))$('themeFilter').onchange=showS;showS();}

const G=['Кім айтты?','Тұлғаны тап','Сөзді сәйкестендір'];let gi=0,qs=[],n=0,sc=0,done=false;
if($('tabs')) $('tabs').innerHTML=G.map((g,i)=>`<button class="btn" onclick="start(${i})">${g}</button>`).join('');
const opts=c=>sh([c,...sh(P.map((_,i)=>i).filter(i=>i!=c)).slice(0,3)]);
function start(i){if(!$('game'))return;gi=i;n=0;sc=0;[...$('tabs').children].forEach((b,j)=>b.classList.toggle('on',j==i));
if(i==0)qs=sh(S).map(s=>({t:`«${s[1]}»`,c:s[2],a:s[0],o:opts(s[0])}));
if(i==1)qs=sh(P.map((_,k)=>k)).map(k=>({t:`Заманы: ${P[k][1]}. Өңірі: ${P[k][2]}. Өнері: ${P[k][3]}.`,c:'Бұл кімнің сипаттамасы?',a:k,o:opts(k)}));
if(i==2){qs=null;match()}else ask()}
function ask(){if(n>=10)return fin();const q=qs[n];$('game').innerHTML=`<p class="ctx">Сұрақ ${n+1} / 10. Ұпай: ${sc}</p><p class="q">${q.t}</p><p class="ctx">${q.c}</p>`+q.o.map(o=>`<button class="opt" data-o="${o}">${P[o][0]}</button>`).join('')+'<p class="fb" id="fb"></p>';
document.querySelectorAll('.opt').forEach(b=>b.onclick=()=>{const o=+b.dataset.o,ok=o==q.a;document.querySelectorAll('.opt').forEach(x=>{x.disabled=true;if(+x.dataset.o==q.a)x.classList.add('ok')});if(!ok){b.classList.add('no');sfx('bad')}else{sc++;sfx('ok')}
$('fb').innerHTML=(ok?'Дұрыс! ':'Қате. ')+`<b>${P[q.a][0]}</b>: ${P[q.a][4]} <br><button class="btn" id="nx">Әрі қарай</button>`;$('nx').onclick=()=>{n++;ask()}})}
let L,R,selL,fixed,wrong;
function match(){const pick=sh(S).slice(0,5);L=pick;R=sh(pick.map(s=>s[0]));selL=null;fixed=0;wrong=0;sc=0;draw()}
function draw(){const m=window.mt||(window.mt={});$('game').innerHTML=`<p class="ctx">Сөзді таңдап, оның иесін көрсетіңіз. Дұрыс жұп: ${fixed} / 5</p><div class="two"><div>`+L.map((s,i)=>`<button class="opt ${m['l'+i]?'ok':''} ${selL===i?'sel':''}" ${m['l'+i]?'disabled':''} onclick="pl(${i})">«${s[1]}»</button>`).join('')+'</div><div>'+R.map((r,i)=>`<button class="opt ${m['r'+i]?'ok':''}" ${m['r'+i]?'disabled':''} onclick="pr(${i})">${P[r][0]}</button>`).join('')+'</div></div><p class="fb" id="fb"></p>'}
function pl(i){sfx('tap');selL=i;draw()}
function pr(i){if(selL===null){$('fb').textContent='Алдымен сол жақтан сөзді таңдаңыз.';return}
const m=window.mt;if(L[selL][0]==R[i]){sfx('ok');m['l'+selL]=m['r'+i]=1;fixed++;sc+=2;selL=null;if(fixed==5){window.mt={};return fin()}draw()}else{sfx('bad');wrong++;draw();$('fb').textContent='Қате жұп. Қайта көріңіз.'}}
function fin(){sfx('win');window.mt={};const g=sc>=9?'Шешен':sc>=6?'Би':'Шәкірт';try{const old=JSON.parse(localStorage.getItem('sheshenLearning')||'{"runs":0,"best":0}');localStorage.setItem('sheshenLearning',JSON.stringify({runs:old.runs+1,best:Math.max(old.best,sc),last:sc,xp:(old.xp||0)+sc,level:((old.xp||0)+sc)>=80?'Шешен':((old.xp||0)+sc)>=30?'Би':'Шәкірт'}))}catch(e){}$('game').innerHTML=`<div class="res"><p class="big">${sc} / 10</p><h3>Деңгейіңіз: ${g}</h3><p>${g=='Шешен'?'Керемет! Шешендік өнерді жақсы білесіз.':g=='Би'?'Жақсы нәтиже! Тұлғалар бөлімін қайта оқып көріңіз.':'Жалғастырыңыз! Тұлғалар бөлімін оқып, қайта ойнаңыз.'}</p><button class="btn" onclick="start(${gi})">Қайта бастау</button></div>`}
function av(i){const h=[28,210,150,265,350,40,190,300,100,230][i%10],c=`hsl(${h} 45% 36%)`,d=`hsl(${h} 50% 20%)`;return `<svg class="av" viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" rx="18" fill="${c}"/><path d="M10 100c2-24 20-32 40-32s38 8 40 32z" fill="#ecd9a4"/><path d="M38 68l12 14 12-14" fill="none" stroke="${d}" stroke-width="3"/><circle cx="50" cy="44" r="16" fill="#e9c9a0"/><path d="M34 42c0-22 32-22 32 0-9-6-23-6-32 0z" fill="${d}" stroke="#e0b552" stroke-width="2"/><path d="M37 50c3 15 23 15 26 0-4 7-22 7-26 0z" fill="#d8d8d8"/><text x="84" y="20" font-size="15" text-anchor="middle">${(['🗣️','🪕','🪕','🪕','🪕','⚖️','⚖️','⚖️','🛡️','⚖️'][i]||'✦')}</text></svg>`}
let AC,snd=true,lh=0;
function tone(f,t,d,ty,v){AC=AC||new(window.AudioContext||window.webkitAudioContext)();const o=AC.createOscillator(),g=AC.createGain(),s=AC.currentTime+t;o.type=ty||'sine';o.frequency.value=f;g.gain.setValueAtTime(0,s);g.gain.linearRampToValueAtTime(v||.12,s+.01);g.gain.exponentialRampToValueAtTime(.001,s+d);o.connect(g);g.connect(AC.destination);o.start(s);o.stop(s+d+.02)}
function sfx(k){if(!snd)return;try{if(k=='tap')tone(520,0,.09,'triangle');if(k=='hov')tone(880,0,.04,'sine',.04);if(k=='ok'){tone(523,0,.15);tone(659,.1,.15);tone(784,.2,.3)}if(k=='bad')tone(180,0,.3,'sawtooth',.08);if(k=='win')[523,659,784,1047].forEach((f,i)=>tone(f,i*.13,.35,'triangle'))}catch(e){}}
$('snd').onclick=()=>{snd=!snd;$('snd').textContent=snd?'🔊':'🔇';sfx('tap')};
$('bg').onclick=()=>$('lk').classList.toggle('open');
document.addEventListener('click',e=>{if(e.target.closest('#lk a'))$('lk').classList.remove('open');if(e.target.closest('a,button:not(.opt):not(#snd)'))sfx('tap')});
document.addEventListener('mouseover',e=>{const t=e.target.closest('.card,.opt,nav a,.btn');if(t&&t!==lh){lh=t;sfx('hov')}});
const ls=[...document.querySelectorAll('#lk a')],io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting)ls.forEach(a=>a.classList.toggle('act',a.getAttribute('href')=='#'+e.target.id))}),{rootMargin:'-40% 0px -55% 0px'});
document.querySelectorAll('header[id],section[id]').forEach(s=>io.observe(s));
if($('game'))start(0);

