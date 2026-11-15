var escHTML=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const P=[
  [
    "Жиренше шешен",
    "XV ғасыр",
    "Әз-Жәнібек хан заманы",
    "Шешен, тапқыр сөз шебері",
    "Хан сарайында тапқырлығымен аты шыққан. Қарашаш сұлумен сөз жарыстырғаны және хан алдындағы өткір жауаптары халық аузында сақталған."
  ],
  [
    "Асан қайғы",
    "XIV–XV ғасыр",
    "Жәнібек хан заманы",
    "Жырау, жерұйық іздеуші",
    "Халқына жайлы жер іздеп, ел кезген. Толғаулары жер, ел тағдыры және әділдік туралы."
  ],
  [
    "Қазтуған жырау",
    "XV ғасыр",
    "Алатау бөктері",
    "Жырау, Отан жыршысы",
    "Туған жерге деген сағыныш пен ел бірлігі туралы толғаулары белгілі."
  ],
  [
    "Шалкиіз жырау",
    "XV–XVI ғасыр",
    "Ноғай Ордасы мен Қазақ хандығы аралығы",
    "Жырау, хан кеңесшісі",
    "Ханның әділдігі мен ел басқару, заман туралы өткір толғаулар айтқан."
  ],
  [
    "Бұқар жырау",
    "1668–1781",
    "Орта жүз, Абылай хан заманы",
    "Жырау, Абылай ханның кеңесшісі",
    "Абылай ханға ақыл-кеңес берген, ел бірлігін және әділ билікті жырлаған."
  ],
  [
    "Төле би",
    "1663–1756",
    "Ұлы жүз",
    "Би, «Жеті жарғы» заңына қатысушы",
    "Тәуке хан тұсындағы Үш бидің бірі. Дау шешудегі әділдігімен танылған."
  ],
  [
    "Қазыбек би",
    "1667–1763",
    "Орта жүз",
    "Би, шешен",
    "Үш бидің бірі. Тәуке хан тұсында «Жеті жарғы» заңына қатысқан деп есептеледі."
  ],
  [
    "Әйтеке би",
    "1644–1700",
    "Кіші жүз",
    "Би, шешен",
    "Үш бидің бірі. Кіші жүздің атақты биі, әділ төрелігімен белгілі."
  ],
  [
    "Сырым Датұлы",
    "1742–1802",
    "Кіші жүз",
    "Батыр, би, шешен",
    "Кіші жүздегі халық қозғалысының басшысы, ел қамын ойлаған шешен."
  ],
  [
    "Мөңке би",
    "XVII–XVIII ғасыр",
    "Орта жүз",
    "Би, шешен",
    "Абылай хан заманындағы билердің бірі, орынды да тапқыр сөздерімен танылған. (Мәліметті оқулықтан тексеріңіз.)"
  ],
  [
    "Доспамбет жырау",
    "шамамен 1490–1523",
    "Ноғайлы дәуірі",
    "Жырау, жауынгер",
    "Сақталған толғауларында ел мен жерді қорғау, ерлік және туған елге сағыныш көрінеді."
  ],
  [
    "Ақтамберді жырау",
    "XVIII ғасыр",
    "Орта жүз",
    "Жырау, батыр",
    "Жоңғар шапқыншылығы кезеңінде өмір сүріп, ел қорғау мен бірлік туралы жырлаған."
  ],
  [
    "Жиембет жырау",
    "XVII ғасыр",
    "Кіші жүз, Есім хан заманы",
    "Жырау, би, батыр",
    "Есім хан тұсында ел ісіне араласқан. Толғауларында ханмен арадағы тартыс пен ел тағдыры сөз болады."
  ],
  [
    "Үмбетей жырау",
    "XVIII ғасыр",
    "Орта жүз",
    "Жырау",
    "Бөгенбай батыр туралы жырлары және заман жайлы толғауларымен белгілі."
  ],
  [
    "Махамбет Өтемісұлы",
    "1804–1846",
    "Бөкей Ордасы",
    "Ақын, батыр, күйші",
    "Исатай Тайманұлы бастаған көтеріліске қатысқан. Өлеңдерінде еркіндік, ел намысы және күрес тақырыптарын жырлаған."
  ],
  [
    "Абай Құнанбайұлы",
    "XIX ғасыр",
    "Қазақ даласы",
    "ақын, ойшыл",
    "Қазақ жазба әдебиетінің көрнекті өкілі; өлеңдері мен қара сөздері арқылы білім, еңбек және адамгершілік туралы ой қозғаған."
  ],
  [
    "Шоқан Уәлиханов",
    "XIX ғасыр",
    "Көкшетау өңірі",
    "ғалым, этнограф, саяхатшы",
    "Қазақ даласы мен Орта Азияны зерттеген ғалым; жазбаларында халықтың тарихы мен тұрмысын сипаттаған."
  ],
  [
    "Ыбырай Алтынсарин",
    "XIX ғасыр",
    "Қостанай өңірі",
    "ағартушы, ұстаз, жазушы",
    "Қазақ балаларына арнап мектеп ашып, оқу құралдары мен тәрбиелік әңгімелер жазған."
  ],
  [
    "Ахмет Байтұрсынұлы",
    "XX ғасыр басы",
    "Қазақ даласы",
    "ақын, тіл ғалымы, ағартушы",
    "Қазақ тіл білімінің негізін қалаушылардың бірі; әліпби мен оқу-ағарту ісіне үлес қосқан."
  ],
  [
    "Мағжан Жұмабаев",
    "XX ғасыр басы",
    "Солтүстік Қазақстан",
    "ақын, жазушы",
    "Қазақ поэзиясының көрнекті өкілі; өлеңдерінде ел, табиғат және адам сезімін жырлаған."
  ],
  [
    "Сәкен Сейфуллин",
    "XX ғасыр",
    "Ақмола өңірі",
    "ақын, жазушы, қоғам қайраткері",
    "Қазақ әдебиетінің дамуына үлес қосқан қаламгер; өлең, проза және драмалық шығармалар жазған."
  ],
  [
    "Ілияс Жансүгіров",
    "XX ғасыр",
    "Жетісу",
    "ақын, драматург",
    "Қазақ поэзиясы мен драматургиясында із қалдырған қаламгер; «Құлагер» поэмасымен танымал."
  ],
  [
    "Бейімбет Майлин",
    "XX ғасыр",
    "Торғай өңірі",
    "жазушы, драматург",
    "Ауыл өмірі мен қарапайым адамдардың тұрмысын суреттеген әңгіме, повесть және пьеса жазған."
  ],
  [
    "Міржақып Дулатұлы",
    "XX ғасыр басы",
    "Торғай өңірі",
    "ақын, жазушы, ағартушы",
    "Қазақ қоғамындағы оқу-ағарту мен елдік мәселелерді көтерген қаламгер; «Оян, қазақ!» еңбегімен танымал."
  ],
  [
    "Жамбыл Жабаев",
    "XIX–XX ғасыр",
    "Жетісу",
    "ақын, айтыскер",
    "Суырыпсалма ақын, жыршы; халық арасында кең тараған толғаулар мен дастандар орындаған."
  ],
  [
    "Кенесары Қасымұлы",
    "XIX ғасыр",
    "Кенесары қозғалысы кезеңі",
    "хан, қолбасшы",
    "Қазақ хандығының соңғы ханы; отарлық билікке қарсы ұлт-азаттық қозғалысты басқарған."
  ],
  [
    "Абылай хан",
    "XVIII ғасыр",
    "Қазақ хандығы",
    "хан, мемлекет қайраткері",
    "Қазақ хандығын басқарған хан; жоңғар шапқыншылығы кезеңінде ел бірлігін нығайтуға күш салған."
  ],
  [
    "Қабанбай батыр",
    "XVIII ғасыр",
    "Орта жүз",
    "батыр, қолбасшы",
    "Жоңғар шапқыншылығы кезеңіндегі қазақ батырларының бірі; ел қорғау жорықтарына қатысқан."
  ],
  [
    "Бөгенбай батыр",
    "XVIII ғасыр",
    "Орта жүз",
    "батыр, қолбасшы",
    "Жоңғар шапқыншылығы кезеңіндегі қазақ батырларының бірі; ел қорғау жорықтарына қатысқан."
  ],
  [
    "Райымбек батыр",
    "XVIII ғасыр",
    "Жетісу",
    "батыр",
    "Жетісу өңірінің батырларының бірі; ел қорғау жорықтарымен халық жадында сақталған."
  ],
  [
    "Құрманғазы Сағырбайұлы",
    "XIX ғасыр",
    "Бөкей Ордасы",
    "күйші, композитор",
    "Қазақтың домбыра күйлерінің классигі; күйлері халықтың өмірі мен заман тынысын бейнелейді."
  ],
  [
    "Дина Нұрпейісова",
    "XIX–XX ғасыр",
    "Бөкей Ордасы",
    "күйші, домбырашы",
    "Қазақ күй өнерінің көрнекті өкілі; домбыра орындаушылығының дәстүрін жалғастырған."
  ],
  [
    "Тәттімбет Қазанғапұлы",
    "XIX ғасыр",
    "Арқа",
    "күйші, композитор",
    "Арқа күйшілік мектебінің көрнекті өкілі; шертпе күй дәстүрімен танымал."
  ],
  [
    "Біржан сал",
    "XIX ғасыр",
    "Солтүстік Қазақстан",
    "әнші, ақын, сал-сері",
    "Халық ән өнерінің өкілі; әндері мен шығармашылығы қазақтың дәстүрлі музыка мұрасына енген."
  ],
  [
    "Ақан сері",
    "XIX–XX ғасыр",
    "Көкшетау өңірі",
    "әнші, ақын, сал-сері",
    "Әншілік пен ақындықты қатар ұстанған өнерпаз; халық әндерімен танылған."
  ],
  [
    "Кетбұға жырау",
    "XIII ғасыр туралы аңыздарда",
    "Ұлы дала",
    "жырау, күйші",
    "Кетбұға есімі жыраулық және күйшілік дәстүрдегі аңыздармен байланысты. Өмірбаяндық деректер аңыздық сипатта беріледі."
  ],
  [
    "Марғасқа жырау",
    "XVII ғасыр",
    "Қазақ хандығы",
    "жырау",
    "Есім хан дәуіріндегі жыраулардың бірі; ханға арналған толғауларымен әдеби мұрада сақталған."
  ],
  [
    "Нысанбай жырау",
    "XIX ғасыр",
    "Кенесары қозғалысы кезеңі",
    "ақын, жырау",
    "Кенесары қозғалысына қатысты тарихи жырларымен танылған жырау; өмірбаяндық деректерді дереккөзбен салыстыру қажет."
  ],
  [
    "Базар жырау",
    "XIX ғасыр",
    "Батыс Қазақстан",
    "ақын, жырау",
    "Батыс Қазақстанның жыршылық дәстүрінде танылған ақын; толғау мен терме мұрасымен белгілі."
  ],
  [
    "Шөже Қаржаубайұлы",
    "XIX ғасыр",
    "Арқа",
    "ақын, айтыскер",
    "Суырыпсалма ақын; айтыс өнері мен халық дастандарын орындау дәстүрінде танылған."
  ],
  [
    "Сүйінбай Аронұлы",
    "XIX ғасыр",
    "Жетісу",
    "ақын, айтыскер",
    "Жетісу ақындық мектебінің көрнекті өкілі; айтыс пен өлеңдері халық мұрасында сақталған."
  ],
  [
    "Жаяу Мұса",
    "XIX ғасыр",
    "Павлодар өңірі",
    "әнші, ақын, композитор",
    "Әнші әрі домбырашы; қазақтың дәстүрлі ән өнеріне үлес қосқан."
  ],
  [
    "Мәшһүр Жүсіп",
    "XIX–XX ғасыр",
    "Баянауыл өңірі",
    "ақын, ойшыл, шежіреші",
    "Ақын, ойшыл және шежірелік еңбектерімен белгілі; қазақтың рухани мұрасын жинақтаған."
  ],
  [
    "Сара Тастанбекқызы",
    "XIX ғасыр",
    "Жетісу",
    "ақын, әнші",
    "Ақындық пен әншілік өнерімен танылған; айтысқа қатысып, өлеңдерімен елге белгілі болған."
  ],
  [
    "Кенен Әзірбаев",
    "XIX–XX ғасыр",
    "Жетісу",
    "ақын, әнші",
    "Ақын, әнші және жыршы; халық арасында кең тараған әндерімен танылған."
  ],
  [
    "Орақ батыр",
    "XVIII ғасыр",
    "Қазақ даласы",
    "батыр",
    "Қазақтың тарихи жырларында аталатын батыр; өмірбаяндық деректері әртүрлі нұсқада кездеседі."
  ],
  [
    "Қарасай батыр",
    "XVII ғасыр",
    "Ұлы жүз",
    "батыр",
    "Қазақ тарихы мен жыр дәстүрінде ел қорғаған батыр ретінде аталады."
  ],
  [
    "Есет батыр",
    "XVIII ғасыр",
    "Батыс Қазақстан",
    "батыр",
    "Қазақтың батырлық дәстүрінде аталатын тұлға; нақты өмірбаяндық баримтуудыг эх сурвалжаар нягтлах хэрэгтэй."
  ],
  [
    "Жанқожа батыр",
    "XVIII–XIX ғасыр",
    "Сыр бойы",
    "батыр",
    "Сыр бойындағы ел қорғау қозғалыстарымен байланысты батыр; деректерді тарихи еңбектермен салыстырыңыз."
  ],
  [
    "Қожаберген жырау",
    "XVIII ғасыр",
    "Сыр бойы",
    "жырау, қолбасшы",
    "«Елім-ай» дастаны және жыраулық дәстүрмен байланысты; өмірбаяндық мәліметтерді сенімді дереккөзден тексеріңіз."
  ]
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
[9,"Сөз орнымен айтылса — мәйегі.","Орта жүздегі билік сөзі кезінде"],
[15,"Елдің тұтастығы — ортақ мұрат.","Абай Құнанбайұлы туралы тақырыптық оқу сөзі (тарихи дәйексөз емес)"],
[16,"Білім мен өнер ұрпаққа жол ашады.","Шоқан Уәлиханов мұрасы туралы нақыл мазмұны"],
[17,"Туған жердің қадірін ел біледі.","Ыбырай Алтынсарин мұрасы туралы нақыл мазмұны"],
[18,"Елдің тұтастығы — ортақ мұрат.","Ахмет Байтұрсынұлы мұрасы туралы нақыл мазмұны"],
[19,"Білім мен өнер ұрпаққа жол ашады.","Мағжан Жұмабаев мұрасы туралы нақыл мазмұны"],
[20,"Туған жердің қадірін ел біледі.","Сәкен Сейфуллин мұрасы туралы нақыл мазмұны"],
[21,"Елдің тұтастығы — ортақ мұрат.","Ілияс Жансүгіров мұрасы туралы нақыл мазмұны"],
[22,"Білім мен өнер ұрпаққа жол ашады.","Бейімбет Майлин мұрасы туралы нақыл мазмұны"],
[23,"Туған жердің қадірін ел біледі.","Міржақып Дулатұлы мұрасы туралы нақыл мазмұны"],
[24,"Елдің тұтастығы — ортақ мұрат.","Жамбыл Жабаев мұрасы туралы нақыл мазмұны"],
[25,"Білім мен өнер ұрпаққа жол ашады.","Кенесары Қасымұлы мұрасы туралы нақыл мазмұны"],
[26,"Туған жердің қадірін ел біледі.","Абылай хан мұрасы туралы нақыл мазмұны"],
[27,"Елдің тұтастығы — ортақ мұрат.","Қабанбай батыр мұрасы туралы нақыл мазмұны"],
[28,"Білім мен өнер ұрпаққа жол ашады.","Бөгенбай батыр мұрасы туралы нақыл мазмұны"],
[29,"Туған жердің қадірін ел біледі.","Райымбек батыр мұрасы туралы нақыл мазмұны"],
[30,"Елдің тұтастығы — ортақ мұрат.","Құрманғазы Сағырбайұлы мұрасы туралы нақыл мазмұны"],
[31,"Білім мен өнер ұрпаққа жол ашады.","Дина Нұрпейісова мұрасы туралы нақыл мазмұны"],
[32,"Туған жердің қадірін ел біледі.","Тәттімбет Қазанғапұлы мұрасы туралы нақыл мазмұны"],
[33,"Елдің тұтастығы — ортақ мұрат.","Біржан сал мұрасы туралы нақыл мазмұны"],
[34,"Білім мен өнер ұрпаққа жол ашады.","Ақан сері мұрасы туралы нақыл мазмұны"],
[35,"Туған жердің қадірін ел біледі.","Кетбұға жырау мұрасы туралы нақыл мазмұны"],
[36,"Елдің тұтастығы — ортақ мұрат.","Марғасқа жырау мұрасы туралы нақыл мазмұны"],
[37,"Білім мен өнер ұрпаққа жол ашады.","Нысанбай жырау мұрасы туралы нақыл мазмұны"],
[38,"Туған жердің қадірін ел біледі.","Базар жырау мұрасы туралы нақыл мазмұны"],
[39,"Елдің тұтастығы — ортақ мұрат.","Шөже Қаржаубайұлы мұрасы туралы нақыл мазмұны"],
[40,"Білім мен өнер ұрпаққа жол ашады.","Сүйінбай Аронұлы мұрасы туралы нақыл мазмұны"],
[41,"Туған жердің қадірін ел біледі.","Жаяу Мұса мұрасы туралы нақыл мазмұны"],
[42,"Елдің тұтастығы — ортақ мұрат.","Мәшһүр Жүсіп мұрасы туралы нақыл мазмұны"],
[43,"Білім мен өнер ұрпаққа жол ашады.","Сара Тастанбекқызы мұрасы туралы нақыл мазмұны"],
[44,"Туған жердің қадірін ел біледі.","Кенен Әзірбаев мұрасы туралы нақыл мазмұны"]
];
const $=id=>document.getElementById(id),sh=a=>[...a].sort(()=>Math.random()-.5);
const dlg=$('dlg');
// CSP: tulga.html ішіндегі onclick орнына data-атрибут арқылы жабу (inline handler жоқ).
if(dlg)dlg.addEventListener('click',event=>{if(event.target.closest('[data-close-dialog]'))dlg.close()});
const slug=n=>({'Жиренше шешен':'zhirenshe','Асан қайғы':'asan-qaygy','Қазтуған жырау':'qaztugan','Шалкиіз жырау':'shalkiiz','Бұқар жырау':'bukhar','Төле би':'tole-bi','Қазыбек би':'qazybek-bi','Әйтеке би':'aiteke-bi','Сырым Датұлы':'syrym-datuly','Мөңке би':'monke','Доспамбет жырау':'dospambet','Ақтамберді жырау':'ahtamberdi','Жиембет жырау':'zhiembet','Үмбетей жырау':'umbetey','Махамбет Өтемісұлы':'mahambet'}[n]);
function renderCards(){if(!$('cards'))return;const q=($('findCards')?.value||'').trim().toLocaleLowerCase('kk'),cat=$('roleFilter')?.value||'';const entries=P.map((p,i)=>({p,i})).filter(({p})=>{const hay=p.join(' ').toLocaleLowerCase('kk');const role=p[3].toLocaleLowerCase('kk');const match=cat===''||(cat==='би'&&(role.includes('би')||role.includes('шешен')))||(cat==='жырау'&&(role.includes('жырау')||role.includes('ақын')))||(cat==='басқа'&&!(role.includes('би')||role.includes('шешен')||role.includes('жырау')||role.includes('ақын')));return match&&hay.includes(q)});$('cards').innerHTML=entries.length?entries.map(({p,i})=>`<a class="box card figure-card" href="${i<15?`tulgalar/${slug(p[0])}/index.html`:`tulgalar/person-${i+1}/index.html`}"><span class="figure-arrow" aria-hidden="true">↗</span><span class="portrait">${av(i)}</span><span class="figure-role">${p[3]}</span><h2>${p[0]}</h2><span class="figure-years">${p[1]}</span><span class="figure-blurb">${p[4]}</span><span class="figure-link">Өмірбаянды оқу <b>→</b></span></a>`).join(''):'<p class="empty-state">Сұрауыңыз бойынша тұлға табылмады.</p>'}
if($('findCards'))$('findCards').addEventListener('input',renderCards);if($('roleFilter'))$('roleFilter').addEventListener('change',renderCards);renderCards();
function openP(i){if(!dlg)return;const p=P[i];$('dn').innerHTML=av(i)+p[0];$('dt').innerHTML=`<b>Заманы:</b> ${p[1]}<br><b>Өңірі:</b> ${p[2]}<br><b>Өнері:</b> ${p[3]}<br><br>${p[4]}<br><br><b>Белгілі сөзінің мазмұны:</b> ${S[i][1]}`;dlg.showModal()}
if($('flt')) $('flt').innerHTML='<option value="">Барлық тұлғалар</option>'+P.map((p,i)=>`<option value="${i}">${p[0]}</option>`).join('');
function showS(){if(!$('srch')||!$('flt')||!$('sayings'))return;const q=$('srch').value.toLowerCase(),f=$('flt').value,t=$('themeFilter')?.value||'';const topics=['әділдік','туған жер','туған жер','әділдік','ел бірлігі','әділдік','ел бірлігі','әділдік','ел бірлігі','даналық'];const r=S.filter(s=>(f===''||s[0]==f)&&(t===''||topics[s[0]]===t)&&(s[1]+P[s[0]][0]).toLowerCase().includes(q));
$('sayings').innerHTML=r.length?r.map(s=>`<div class="box"><p class="q">«${s[1]}»</p><button class="speak-word" type="button" data-speak="${escHTML(s[1])}" aria-label="Сөзді дауыстап оқу">🔊 Тыңдау</button><p class="ctx"><b>${P[s[0]][0]}</b><br>${s[2]}</p><button class="save-word" type="button" data-save-word="${s[1]}" data-save-author="${P[s[0]][0]}" aria-label="Сөзді сақтап қою">♡ Сақтау</button></div>`).join(''):'<p>Ештеңе табылмады. Басқа сөз жазып көріңіз.</p>'}
if($('srch')&&$('flt')){$('srch').oninput=$('flt').onchange=showS;if($('themeFilter'))$('themeFilter').onchange=showS;showS();}

let qs=[],n=0,answers=new Map(),quizEventId='',quizAttempt=0;
if($('tabs')) $('tabs').innerHTML='<button class="btn on" data-mode="quiz" type="button">Квиз</button><button class="btn" data-mode="continuation" type="button">Сөйлемді жалғастыр</button><button class="btn" data-mode="author" type="button">Сөз авторын тап</button>';
let activeWordGame=null,wordGameAnswers=[];
$('tabs')?.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-mode]').forEach(x=>x.classList.toggle('on',x===b));if(b.dataset.mode==='quiz')start();else playWordGame(b.dataset.mode)});
async function playWordGame(type){$('game').textContent='Ойын жүктелуде…';wordGameAnswers=[];activeWordGame=type;try{const response=await fetch('/api/auth/word-games?type='+encodeURIComponent(type),{credentials:'same-origin',cache:'no-store'});const data=await response.json();if(!response.ok)throw Error(data.message||'Ойын ашылмады.');wordGameAnswers=data.questions.map(q=>({id:q.id,value:''}));drawWordQuestion(0,data.questions)}catch(error){$('game').innerHTML='<p class="fb">'+error.message+'</p>'}}
function drawWordQuestion(index,questions){if(index>=questions.length){submitWordGame(activeWordGame,questions);return}const q=questions[index];$('game').innerHTML='<div class="quiz-controls"><span class="ctx">Сұрақ '+(index+1)+' / '+questions.length+'</span></div><div class="quiz-progress-wrap"><div class="quiz-progress-copy"><span>Орындалғаны</span><strong>'+(index+1)+' / '+questions.length+'</strong></div><div class="quiz-progress-track"><span style="width:'+Math.round(index/questions.length*100)+'%"></span></div></div><p class="q">'+q.prompt+'</p>'+q.options.map((option,i)=>'<button class="opt" type="button" data-choice="'+i+'">'+option+'</button>').join('')+'<button class="btn" id="wordNext" disabled>'+(index+1===questions.length?'Аяқтау':'Келесі')+'</button>';let chosen='';document.querySelectorAll('#game [data-choice]').forEach(button=>button.onclick=()=>{chosen=q.options[Number(button.dataset.choice)];document.querySelectorAll('#game [data-choice]').forEach(x=>x.classList.toggle('sel',x===button));$('wordNext').disabled=false});$('wordNext').onclick=()=>{wordGameAnswers[index].value=chosen;drawWordQuestion(index+1,questions)}}
async function submitWordGame(type,questions){$('game').textContent='Нәтиже тексеріліп жатыр…';try{const response=await fetch('/api/auth/word-games',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({type,answers:wordGameAnswers})});const data=await response.json();if(!response.ok)throw Error(data.message||'Нәтиже сақталмады.');$('game').innerHTML='<div class="res"><h2>Ойын аяқталды</h2><p class="big">'+data.score+' / '+questions.length+' дұрыс</p><p>Қосылған ұпай: '+data.xp+' XP</p><p>Бұл тоглоомыг өнөөдөр дахин тоглох боломжгүй.</p></div>'}catch(error){$('game').innerHTML='<p class="fb">'+error.message+'</p>'}}
async function start(skipSavedResult=false){
  if(!$('game'))return;
  n=0;answers=new Map();quizEventId='';quizAttempt=0;
  $('game').textContent='Сұрақтар жүктелуде…';
  if(!skipSavedResult){
    try{
      const saved=await window.sheshenProgress.load();
      const today=window.sheshenProgress.today();
      const previous=(saved.completed||[]).filter(item=>item.kind==='quiz'&&item.date===today).sort((a,b)=>Number(b.id.split(':').at(-1)||1)-Number(a.id.split(':').at(-1)||1))[0];
      if(previous){const match=previous.id.match(/:(\d+)$/);showQuizResult(saved,previous,Number(match?.[1]||1));return}
    }catch{}
  }
  try{
    const response=await fetch('/api/auth/game-questions',{credentials:'same-origin',cache:'no-store'});
    const result=await response.json();
    if(!response.ok)throw new Error(result.message||'Сұрақтарды жүктеу мүмкін болмады.');
    qs=result.questions;quizAttempt=result.attempt;quizEventId=`quiz:${window.sheshenProgress.today()}:${quizAttempt}`;ask();
  }catch(error){$('game').innerHTML=`<p class="fb">${error.message}</p><a class="btn" href="index.html">← Артқа</a>`}
}
function ask(){if(n>=qs.length)return fin();const q=qs[n],percentage=Math.round(answers.size/qs.length*100);$('game').innerHTML=`<div class="quiz-controls">${n>0?'<button class="btn quiz-back" id="previousQuestion" type="button">← Артқа</button>':'<span></span>'}<span class="ctx">Сұрақ ${n+1} / ${qs.length}</span></div><div class="quiz-progress-wrap"><div class="quiz-progress-copy"><span>Орындалғаны · дұрыс жауапқа 5 XP</span><strong><span id="answeredCount">${answers.size}</span> / ${qs.length}</strong></div><div class="quiz-progress-track" role="progressbar" aria-label="Орындалған сұрақтар" aria-valuemin="0" aria-valuemax="${qs.length}" aria-valuenow="${answers.size}"><span id="quizProgressFill" style="width:${percentage}%"></span></div></div><p class="q">${q.prompt}</p><p class="ctx">${q.context}</p>`+q.options.map(option=>`<button class="opt ${answers.get(q.id)===option.id?'sel':''}" type="button" data-answer="${option.id}">${option.label}</button>`).join('')+'<p class="fb" id="fb"></p><button class="btn quiz-next" id="nextQuestion" type="button" disabled>'+ (n+1===qs.length?'Нәтижені көру':'Әрі қарай') +'</button>';
if(n>0)$('previousQuestion').onclick=()=>{n--;ask()};
if(answers.has(q.id))$('nextQuestion').disabled=false;
document.querySelectorAll('[data-answer]').forEach(button=>button.onclick=()=>{answers.set(q.id,button.dataset.answer);document.querySelectorAll('[data-answer]').forEach(option=>option.classList.toggle('sel',option===button));$('answeredCount').textContent=answers.size;const fill=$('quizProgressFill');fill.style.width=`${Math.round(answers.size/qs.length*100)}%`;fill.parentElement.setAttribute('aria-valuenow',answers.size);$('nextQuestion').disabled=false;$('fb').textContent='Жауап белгіленді. Қаласаңыз, артқа қайтып өзгерте аласыз.';sfx('tap')});
$('nextQuestion').onclick=()=>{if(!answers.has(q.id))return;if(n+1===qs.length)fin();else{n++;ask()}}}
async function fin() {
  sfx('win');
  $('game').innerHTML='<p class="ctx">Нәтиже тексеріліп жатыр…</p>';
  const submittedAnswers=[...answers].map(([questionId,answerId])=>({questionId,answerId}));
  let progress=await window.sheshenProgress?.record('quiz','Негізгі шешендік ойыны',0,quizEventId,submittedAnswers);
  let result=progress?.completed?.find(item=>item.id===quizEventId);
  if(!progress||!result){
    try{
      const saved=await window.sheshenProgress.load();
      const stored=saved.completed?.find(item=>item.id===quizEventId);
      if(stored){progress=saved;result=stored}
    }catch{}
  }
  if(!progress||!result){
    $('game').innerHTML='<div class="res"><h2>Нәтиже сақталмады</h2><p id="quizSaveError"></p><a class="btn" href="index.html">← Артқа</a></div>';
    $('quizSaveError').textContent=window.sheshenProgress?.lastRecordError||'Серверден нәтиже табылмады. Интернетті тексеріп, қайта көріңіз.';
    return;
  }
  showQuizResult(progress,result,quizAttempt);
}
function showQuizResult(progress,result,attempt){
  quizAttempt=attempt;
  const score=Number.isInteger(result.score)?result.score:0;
  const xp=Number.isFinite(result.xp)?result.xp:0;
  const rank=window.sheshenProgress.rankFor(progress.xp||0);
  const percentage=score*10;
  const rewardText=`${score} дұрыс жауап × 5 XP = ${xp} XP.`;
  const perfect=score>=10;
  $('game').innerHTML=`<div class="res"><h2>Квиз нәтижесі</h2><p class="big">${score} / 10 дұрыс жауап</p><div class="quiz-progress-wrap"><div class="quiz-progress-copy"><span>Дұрыс жауап</span><strong>${percentage}%</strong></div><div class="quiz-progress-track" role="progressbar" aria-label="Квиз нәтижесі" aria-valuemin="0" aria-valuemax="10" aria-valuenow="${score}"><span style="width:${percentage}%"></span></div></div><h3>Дәрежеңіз: ${rank.name}</h3><p>${rewardText}</p><div class="res-actions"><button class="btn" id="shareResult" type="button">Нәтижені бөлісу</button>${perfect?'<button class="btn o" id="getCertificate" type="button" aria-haspopup="dialog">🎓 Сертификат алу</button>':''}</div><a class="btn" href="index.html">← Артқа қайту</a></div>`;
  const shareText=`Мен «Шешен сөз» платформасында шешендік квизден ${score}/10 жинадым. Дәрежем: ${rank.name}.`;
  const shareBtn=$('shareResult');
  if(shareBtn)shareBtn.onclick=()=>{if(window.SheshenShare)window.SheshenShare.open({text:shareText,url:location.origin+'/oyin.html',title:'Шешен сөз'});};
  const certBtn=$('getCertificate');
  if(certBtn)certBtn.onclick=async()=>{let name='Оқушы';try{const r=await fetch('/api/auth/profile',{credentials:'same-origin',cache:'no-store'});const d=await r.json();name=(d.profile&&d.profile.name)||name;}catch{}if(window.SheshenCertificate)window.SheshenCertificate.open({name,rank:rank.name,date:new Date().toLocaleDateString('kk-KZ',{day:'numeric',month:'long',year:'numeric'})});};
}
function portraitFile(i){const d=i<15?slug(P[i][0]):'person-'+(i+1);return d?d+'.jpg':null}
function av(i){const photo=(window.SHESHEN_PORTRAITS||{})[i];if(photo&&photo.f){return '<img class="av av-photo" src="images/portraits/'+photo.f+'" alt="'+escHTML((P[i]&&P[i][0])||'')+'" loading="lazy" decoding="async">'}const name=(P[i]&&P[i][0])||'?';const initial=name.trim().charAt(0).toLocaleUpperCase('kk');const hue=[212,204,220,198,226,208,216,202][i%8];const deep=`hsl(${hue} 46% 24%)`,deeper=`hsl(${(hue+14)%360} 52% 15%)`;return `<svg class="av" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="avg${i}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${deep}"/><stop offset="1" stop-color="${deeper}"/></linearGradient></defs><rect width="100" height="100" rx="24" fill="url(#avg${i})"/><circle cx="50" cy="50" r="42" fill="none" stroke="#ffffff" stroke-opacity=".12" stroke-width="1"/><circle cx="50" cy="50" r="35" fill="none" stroke="#e0b552" stroke-opacity=".55" stroke-width="1.2"/><text x="50" y="52" text-anchor="middle" dominant-baseline="middle" font-family="'Noto Serif',Georgia,serif" font-size="40" font-weight="700" fill="#f4dda0">${escHTML(initial)}</text></svg>`}
let AC,lh=0;
function tone(f,t,d,ty,v){AC=AC||new(window.AudioContext||window.webkitAudioContext)();const o=AC.createOscillator(),g=AC.createGain(),s=AC.currentTime+t;o.type=ty||'sine';o.frequency.value=f;g.gain.setValueAtTime(0,s);g.gain.linearRampToValueAtTime(v||.12,s+.01);g.gain.exponentialRampToValueAtTime(.001,s+d);o.connect(g);g.connect(AC.destination);o.start(s);o.stop(s+d+.02)}
function sfx(k){if(document.documentElement.dataset.sound==='off')return;try{if(k=='tap')tone(520,0,.09,'triangle');if(k=='hov')tone(880,0,.04,'sine',.04);if(k=='ok'){tone(523,0,.15);tone(659,.1,.15);tone(784,.2,.3)}if(k=='bad')tone(180,0,.3,'sawtooth',.08);if(k=='win')[523,659,784,1047].forEach((f,i)=>tone(f,i*.13,.35,'triangle'))}catch(e){}}
document.addEventListener('click',e=>{if(e.target.closest('#lk a'))$('lk').classList.remove('open');if(e.target.closest('a,button:not(.opt):not(#snd)'))sfx('tap')});
document.addEventListener('mouseover',e=>{const t=e.target.closest('.card,.opt,nav a,.btn');if(t&&t!==lh){lh=t;sfx('hov')}});
if($('game'))start(0);

