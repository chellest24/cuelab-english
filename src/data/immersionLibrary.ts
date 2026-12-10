export interface BlindListeningClip {
  id: string
  topic: 'mentalist' | 'cars' | 'studio' | 'podcast'
  level: 'B1' | 'B2' | 'C1'
  text: string
  spokenHint: string
  ru: string
  reductions: Array<{ written: string; spoken: string; note: string }>
  keyPhrase: { en: string; ru: string; nuance: string }
}

export const BLIND_LISTENING_CLIPS: BlindListeningClip[] = [
  {
    id: 'bl-1',
    topic: 'mentalist',
    level: 'B2',
    text: 'Look, I do not know why you are trying to bluff me, but you should have checked his alibi before jumping to conclusions.',
    spokenHint: 'Look, I dunno why you’re tryna bluff me, but ya shoulda checked his alibi before jumpin’ to conclusions.',
    ru: 'Слушай, я не знаю, зачем ты пытаешься блефовать, но тебе стоило проверить его алиби, прежде чем делать поспешные выводы.',
    reductions: [
      { written: 'do not know', spoken: 'dunno', note: 'В беглой речи три слова сливаются в одно' },
      { written: 'trying to', spoken: 'tryna', note: 'Постоянная редукция в американских сериалах' },
      { written: 'should have', spoken: 'shoulda', note: 'Никогда не произносится чётко как «шуд хэв» на скорости' },
    ],
    keyPhrase: {
      en: 'jump to conclusions',
      ru: 'делать поспешные выводы',
      nuance: 'Ключевое выражение для «Менталиста» и IELTS Part 3.',
    },
  },
  {
    id: 'bl-2',
    topic: 'studio',
    level: 'B2',
    text: 'Let me solo the drum bus for a second — we have got to roll off the low end before the compressor starts pumping.',
    spokenHint: 'Lemme solo the drum bus for a sec — we gotta roll off the low end before the compressor starts pumpin’.',
    ru: 'Дай-ка я на секунду включу соло на шине барабанов — нам надо срезать низ, пока компрессор не начал пампить.',
    reductions: [
      { written: 'let me', spoken: 'lemme', note: 'Классическое слияние t + m в живой речи' },
      { written: 'have got to', spoken: 'gotta', note: 'Почти всегда заменяет must/have to в разговорном' },
    ],
    keyPhrase: {
      en: 'roll off the low end',
      ru: 'плавно срезать низ (HPF)',
      nuance: 'Естественный студийный глагол вместо сухого apply HPF.',
    },
  },
  {
    id: 'bl-3',
    topic: 'cars',
    level: 'B2',
    text: 'Did you see how fast that bone-stock wagon pulled away? It is kind of insane how much bang for the buck you get.',
    spokenHint: 'Didja see how fast that bone-stock wagon pulled away? It’s kinda insane how much bang for the buck ya get.',
    ru: 'Ты видел, как быстро уехал этот полностью стоковый универсал? Реально дико, сколько тачки ты получаешь за эти деньги.',
    reductions: [
      { written: 'did you', spoken: 'didja', note: 'd + y почти всегда даёт звук «дж»' },
      { written: 'kind of', spoken: 'kinda', note: 'Мягкий разговорный усилитель («типа/довольно»)' },
    ],
    keyPhrase: {
      en: 'bang for the buck',
      ru: 'максимум отдачи за свои деньги',
      nuance: 'Любимая фраза авто-блогеров и обзорщиков аудио-железа.',
    },
  },
  {
    id: 'bl-4',
    topic: 'studio',
    level: 'B2',
    text: 'What do you mean you did not check the mix in mono? That weird hollow sound is pure comb filtering.',
    spokenHint: 'Whaddaya mean ya didn’t check the mix in mono? That weird hollow sound is pure comb filterin’.',
    ru: 'В смысле ты не проверил микс в моно? Этот странный пустой призвук — чистая гребенчатая фильтрация.',
    reductions: [
      { written: 'what do you', spoken: 'whaddaya', note: 'В быстром вопросе три слова слепляются в одно' },
      { written: 'did not', spoken: 'didn’t (din’t)', note: 'Конечная t проглатывается перед согласной' },
    ],
    keyPhrase: {
      en: 'comb filtering',
      ru: 'гребенчатая фильтрация',
      nuance: 'Буква b не читается (kohm) — металлический пустой звук от ранних отражений.',
    },
  },
  {
    id: 'bl-5',
    topic: 'mentalist',
    level: 'B2',
    text: 'Off the record, I am going to play it by ear until we catch him off guard with the phone records.',
    spokenHint: 'Off the record, I’m gonna play it by ear ’til we catch ’im off guard with the phone records.',
    ru: 'Не под запись: я буду действовать по ситуации, пока мы не застанем его врасплох распечаткой звонков.',
    reductions: [
      { written: 'going to', spoken: 'gonna', note: 'Базовая редукция будущего времени в речи' },
      { written: 'catch him', spoken: 'catch ’im', note: 'Звук h в him/her/them внутри фразы почти исчезает' },
    ],
    keyPhrase: {
      en: 'catch someone off guard',
      ru: 'застать кого-то врасплох',
      nuance: 'Очень часто звучит в детективах и интервью.',
    },
  },
  {
    id: 'bl-6',
    topic: 'cars',
    level: 'B2',
    text: 'I was going to buy a cheap German V8, and then I ended up going down a three-hour Reddit rabbit hole about repair bills.',
    spokenHint: 'I was gonna buy a cheap German V8, an’ then I ended up goin’ down a three-hour Reddit rabbit hole about repair bills.',
    ru: 'Я собирался взять дешёвый немецкий V8, а потом на три часа залип в Reddit-треды про счета за ремонт.',
    reductions: [
      { written: 'was going to', spoken: 'was gonna', note: '«Собирался, но передумал»' },
      { written: 'and then', spoken: 'an’ then', note: 'Конечная d в and почти всегда выпадает' },
    ],
    keyPhrase: {
      en: 'go down a rabbit hole',
      ru: 'залипнуть с головой в тему',
      nuance: 'Про ночной YouTube, Reddit и бесконечные форумы.',
    },
  },
  {
    id: 'bl-7',
    topic: 'studio',
    level: 'B1',
    text: 'Give me two seconds to dial in the attack and release, otherwise the snare is never going to punch through the mix.',
    spokenHint: 'Gimme two secs to dial in the attack ’n’ release, otherwise the snare’s never gonna punch through the mix.',
    ru: 'Дай мне две секунды накрутить атаку и релиз, иначе малый барабан никогда не пробьётся сквозь микс.',
    reductions: [
      { written: 'give me', spoken: 'gimme', note: 'Стандартная быстрая речь на студии' },
      { written: 'attack and release', spoken: 'attack ’n’ release', note: 'Союз and сжимается до короткого «н»' },
    ],
    keyPhrase: {
      en: 'punch through the mix',
      ru: 'пробиваться сквозь микс',
      nuance: 'Чёткая читаемость инструмента без тупого поднятия фейдера.',
    },
  },
  {
    id: 'bl-8',
    topic: 'podcast',
    level: 'C1',
    text: 'At the end of the day, you have got to take most sponsored YouTube reviews with a huge grain of salt.',
    spokenHint: 'At the end of the day, ya gotta take most sponsored YouTube reviews with a huge grain a’ salt.',
    ru: 'В конечном счёте большинство проплаченных обзоров на YouTube надо делить на десять.',
    reductions: [
      { written: 'you have got to', spoken: 'ya gotta', note: 'You безударное звучит как «я»' },
      { written: 'grain of salt', spoken: 'grain a’ salt', note: 'Предлог of редуцируется до безударного «а»' },
    ],
    keyPhrase: {
      en: 'take with a grain of salt',
      ru: 'относиться со скепсисом',
      nuance: 'Работает и в IELTS Speaking, и в подкастах.',
    },
  },
  {
    id: 'bl-9',
    topic: 'mentalist',
    level: 'B2',
    text: 'Do you want to know why he is so on edge? Because he realized we can see right through his story.',
    spokenHint: 'D’ya wanna know why he’s so on edge? ’Cause he realized we can see right through ’is story.',
    ru: 'Хочешь знать, почему он так на взводе? Потому что понял — мы видим его сказку насквозь.',
    reductions: [
      { written: 'do you want to', spoken: 'd’ya wanna', note: 'Очень частое начало вопроса в сериалах' },
      { written: 'because', spoken: '’cause', note: 'Почти всегда сокращается до короткого «коз»' },
    ],
    keyPhrase: {
      en: 'see right through someone',
      ru: 'видеть кого-то насквозь',
      nuance: 'Фирменный приём Патрика Джейна.',
    },
  },
  {
    id: 'bl-10',
    topic: 'studio',
    level: 'B2',
    text: 'We ought to call it a day before ear fatigue makes us cut corners on the vocal automation pass.',
    spokenHint: 'We oughta call it a day before ear fatigue makes us cut corners on the vocal automation pass.',
    ru: 'Нам стоит закруглиться на сегодня, пока усталость ушей не заставила нас схалтурить на автоматизации вокала.',
    reductions: [
      { written: 'ought to', spoken: 'oughta', note: '«Стоило бы» — часто звучит как «ота»' },
      { written: 'call it a day', spoken: 'call-id-a day', note: 'Flap T в американском английском звучит как быстрое «д»' },
    ],
    keyPhrase: {
      en: 'call it a day',
      ru: 'закругляться на сегодня',
      nuance: 'Естественная студийная и бытовая фраза.',
    },
  },
  {
    id: 'bl-11',
    topic: 'cars',
    level: 'B2',
    text: 'I am not trying to nitpick, but the manufacturer clearly cut corners on the interior just to hit a lower price point.',
    spokenHint: 'I’m not tryna nitpick, but the manufacturer clearly cut corners on the interior just ta hit a lower price point.',
    ru: 'Я не пытаюсь придираться к мелочам, но производитель явно сэкономил на салоне ради более низкой цены.',
    reductions: [
      { written: 'trying to', spoken: 'tryna', note: 'Слияние ing + to' },
      { written: 'just to', spoken: 'justa / jus’ ta', note: 'Двойная t сливается в один короткий звук' },
    ],
    keyPhrase: {
      en: 'cut corners',
      ru: 'халтурить / экономить на качестве',
      nuance: 'Отлично работает в обзорах, работе и IELTS.',
    },
  },
  {
    id: 'bl-12',
    topic: 'podcast',
    level: 'B2',
    text: 'It turned out to be way simpler than I thought — once you get the hang of it, you cannot go back.',
    spokenHint: 'It turned outta be way simpler than I thought — once ya get the hang of it, ya can’t go back.',
    ru: 'Оказалось намного проще, чем я думал — как только набьёшь руку, назад уже не вернёшься.',
    reductions: [
      { written: 'out to', spoken: 'outta', note: 'Частое слияние out + to / out + of' },
      { written: 'hang of it', spoken: 'hang-uv-it', note: 'Слова сцепляются без пауз (linking)' },
    ],
    keyPhrase: {
      en: 'turn out to be',
      ru: 'оказаться (неожиданно)',
      nuance: 'Живой разговорный глагол вместо тяжёлого «it appeared that».',
    },
  },
]

export interface WatchlistItem {
  id: string
  kind: 'series' | 'youtube-cars' | 'youtube-audio' | 'podcast'
  title: string
  creator?: string
  level: 'B1' | 'B1→B2' | 'B2' | 'B2→C1'
  accent: 'US' | 'UK' | 'CA' | 'Mix'
  why: string
  strategy: string
  url: string
  discussPrompt: string
}

export const WATCHLIST_ITEMS: WatchlistItem[] = [
  // --- TV SERIES (Structured B1 -> C1 progression) ---
  {
    id: 'wl-mentalist',
    kind: 'series',
    title: 'The Mentalist (Менталист)',
    level: 'B2',
    accent: 'US',
    why: 'Твоя главная цель: быстрые саркастичные диалоги, психология, идиомы допросов. Патрик Джейн говорит кристально чётко, но образно.',
    strategy: 'Закинь .srt серии в «Контент → Pre-Watch» на 5 мин ДО просмотра → потом смотри с английскими сабами (без русских!).',
    url: 'https://www.youtube.com/results?search_query=The+Mentalist+best+Patrick+Jane+scenes+english',
    discussPrompt: 'I just watched an episode of The Mentalist in English. Let us talk about Patrick Jane’s tactics and why his cold reading works so well on suspects.',
  },
  {
    id: 'wl-white-collar',
    kind: 'series',
    title: 'White Collar (Белый воротничок)',
    level: 'B1→B2',
    accent: 'US',
    why: 'Самый близкий по вайбу к «Менталисту» (харизматичный аферист помогает ФБР), но лексика чуть проще — идеальный трамплин на B1→B2.',
    strategy: 'Смотри по 20 мин вечером с EN сабами, выписывай 2–3 живых фразы Нила Кэффри в FSRS.',
    url: 'https://www.youtube.com/results?search_query=White+Collar+best+scenes+Neal+Caffrey',
    discussPrompt: 'Let us compare White Collar and The Mentalist — which main character is smarter and more fun to watch?',
  },
  {
    id: 'wl-lie-to-me',
    kind: 'series',
    title: 'Lie to Me (Обмани меня)',
    level: 'B2',
    accent: 'UK',
    why: 'Тим Рот с классным британским акцентом + детектив про микровыражения лица. Бонус: отлично тренирует уши под британский акцент IELTS Listening.',
    strategy: 'Обращай внимание на британские интонации и редукции главного героя.',
    url: 'https://www.youtube.com/results?search_query=Lie+to+Me+Cal+Lightman+best+scenes',
    discussPrompt: 'Do you think micro-expressions like in Lie to Me actually work in real life, or is it mostly TV drama?',
  },
  {
    id: 'wl-better-call-saul',
    kind: 'series',
    title: 'Better Call Saul',
    level: 'B1→B2',
    accent: 'US',
    why: 'Размеренный темп речи, гениальные диалоги, много переговоров, убеждения и живого американского юмора — легче разбирать на слух, чем экшн.',
    strategy: 'Идеален для Shadowing: бери 1 реплику Сола Гудмана и повторяй его ритм.',
    url: 'https://www.youtube.com/results?search_query=Better+Call+Saul+best+monologues',
    discussPrompt: 'What makes Jimmy McGill in Better Call Saul such a convincing talker, even when he is bending the rules?',
  },
  {
    id: 'wl-suits',
    kind: 'series',
    title: 'Suits (Форс-мажоры)',
    level: 'B2',
    accent: 'US',
    why: 'Скоростные споры, аргументация под давлением, рабочая перепалка — мощно качает умение отстаивать позицию и перебивать вежливо.',
    strategy: 'Лови фразы Харви Спектра для деловых споров и переговоров с клиентами.',
    url: 'https://www.youtube.com/results?search_query=Suits+Harvey+Specter+best+negotiations',
    discussPrompt: 'In Suits, Harvey Specter never shows weakness in negotiations. Does that mindset work with studio clients in real life?',
  },

  // --- YOUTUBE: SOUND ENGINEERING (Direct rocket fuel for Saint Louis Rome!) ---
  {
    id: 'wl-dan-worrall',
    kind: 'youtube-audio',
    title: 'Dan Worrall',
    creator: 'Audio Physics & FabFilter',
    level: 'B2',
    accent: 'UK',
    why: 'Золотой стандарт объяснения фазы, EQ, компрессии и психоакустики. Идеальный британский английский — одновременно готовит к Saint Louis и IELTS Listening!',
    strategy: 'Смотри по 1 ролику (10 мин) с EN-субтитрами, потом в «Голосе → Звукореж» перескажи суть своими словами за 60 секунд.',
    url: 'https://www.youtube.com/@DanWorrall',
    discussPrompt: 'I just watched a Dan Worrall video on EQ and phase. Ask me to explain one technical concept from mixing physics in simple English.',
  },
  {
    id: 'wl-in-the-mix',
    kind: 'youtube-audio',
    title: 'In The Mix',
    creator: 'Michael Wynne',
    level: 'B1',
    accent: 'UK',
    why: 'Очень чистая, спокойная, разборчивая британская дикция. На DET 85 ты поймёшь ~90% сразу без боли — идеальный старт.',
    strategy: 'Смотри без субтитров вообще, чтобы привыкать понимать профильную речь чисто на слух.',
    url: 'https://www.youtube.com/@inthemix',
    discussPrompt: 'Let us talk about mixing fundamentals — what separates a clean amateur mix from a commercial-ready record?',
  },
  {
    id: 'wl-mwtm',
    kind: 'youtube-audio',
    title: 'Mix With The Masters',
    creator: 'Top World Engineers',
    level: 'B2→C1',
    accent: 'Mix',
    why: 'Реальные топ-звукорежиссёры (CLA, Manny Marroquin, Andrew Scheps) вживую объясняют свои решения. Именно так ты должен звучать на собеседовании в Риме.',
    strategy: 'Вытаскивай их глаголы (carve out, tame, dial in, glue, sit in the pocket) и кидай в FSRS.',
    url: 'https://www.youtube.com/@MixWithTheMasters',
    discussPrompt: 'Which famous mixing engineer’s philosophy matches yours the closest, and what trick from them do you actually use?',
  },
  {
    id: 'wl-sound-on-sound',
    kind: 'youtube-audio',
    title: 'Sound On Sound',
    creator: 'Studio & Acoustics Magazine',
    level: 'B2',
    accent: 'UK',
    why: 'Разборы студийной акустики, микрофонов, конвертеров и интервью инженеров. Прямое попадание в экзамен Saint Louis по физике звука.',
    strategy: 'Включай их разборы акустики помещений (Studio SOS) — живая лексика про standing waves и RT60.',
    url: 'https://www.youtube.com/@soundonsoundvideo',
    discussPrompt: 'If you had to acoustically treat a small bedroom studio on a tight budget, walk me through your exact priorities.',
  },

  // --- YOUTUBE: CARS (Dopamine fuel so you actually LOVE watching in English!) ---
  {
    id: 'wl-throttle-house',
    kind: 'youtube-cars',
    title: 'Throttle House',
    creator: 'Thomas & James',
    level: 'B1→B2',
    accent: 'CA',
    why: 'Топовый юмор, драг-рейсы, честные обзоры BMW/Porsche/JDM. Чёткая дикция, смесь канадского и британского акцентов — смотреть реально кайф.',
    strategy: 'Смотри ради удовольствия с EN сабами; транскрипт понравившегося ролика кидай в «Контент» на 5-мин разбор.',
    url: 'https://www.youtube.com/@ThrottleHouse',
    discussPrompt: 'I love car reviews like Throttle House — let us argue about whether modern performance cars lost their soul compared to analog classics.',
  },
  {
    id: 'wl-carwow',
    kind: 'youtube-cars',
    title: 'Carwow',
    creator: 'Mat Watson',
    level: 'B1',
    accent: 'UK',
    why: 'Очень простой, бодрый британский английский + драг-рейсы и обзоры. На B1 залетает на ура даже без субтитров и круто качает уши под UK-акцент IELTS.',
    strategy: 'Отличный вариант под еду или дорогу — включай без сабов и просто лови темп.',
    url: 'https://www.youtube.com/@carwow',
    discussPrompt: 'Drag races are fun to watch, but do quarter-mile numbers actually matter when buying a fun daily driver?',
  },
  {
    id: 'wl-mat-armstrong',
    kind: 'youtube-cars',
    title: 'Mat Armstrong',
    creator: 'Rebuilding Wrecked Supercars',
    level: 'B2',
    accent: 'UK',
    why: 'Залипательные серии, как парень в гараже восстанавливает разбитые Porsche, Audi RS и Ferrari. Живой неформальный британский сленг.',
    strategy: 'Серии по 30–40 мин работают как сериал — отлично тренируют длинное удержание внимания на слух.',
    url: 'https://www.youtube.com/@MatArmstrongbmx',
    discussPrompt: 'Would you ever buy a salvage-title dream car and rebuild it yourself, or is it always a guaranteed money pit?',
  },
  {
    id: 'wl-hagerty',
    kind: 'youtube-cars',
    title: 'Hagerty (Jason Cammisa Icons)',
    creator: 'Jason Cammisa',
    level: 'B2→C1',
    accent: 'US',
    why: 'Лучший автомобильный сторителлинг на YouTube: быстрый, умный, саркастичный. Мощнейший буст словарного запаса B2→C1.',
    strategy: 'Включай EN-сабы и забирай 3–5 хлёстких выражений с каждого выпуска Icons.',
    url: 'https://www.youtube.com/@Hagerty',
    discussPrompt: 'What is one iconic car from history that everyone sleeps on or misunderstands?',
  },
  {
    id: 'wl-chrisfix',
    kind: 'youtube-cars',
    title: 'ChrisFix',
    creator: 'DIY Car Repair',
    level: 'B1',
    accent: 'US',
    why: 'Кристально чёткая пошаговая речь («сначала сделай это, потом проверь то») — учит структурированно объяснять руками сложные техпроцессы (как тебе нужно в звуке!).',
    strategy: 'Обращай внимание, как он связывает шаги: First off, next up, make sure you, the reason we do this is...',
    url: 'https://www.youtube.com/@chrisfix',
    discussPrompt: 'Explain a technical step-by-step process you know inside out — either fixing something on a car or setting up a recording session.',
  },

  // --- PODCASTS (Background audio on iPhone!) ---
  {
    id: 'wl-working-class-audio',
    kind: 'podcast',
    title: 'Working Class Audio',
    creator: 'Matt Boudreau',
    level: 'B2',
    accent: 'US',
    why: 'Честные беседы реальных звукорежиссёров о деньгах, клиентах, студиях, выгорании и сведении. 100% твоя проф-среда.',
    strategy: 'Слушай по 15 мин в дороге на 0.9x–1.0x. Не переводи каждое слово — лови общую мысль.',
    url: 'https://www.youtube.com/results?search_query=Working+Class+Audio+podcast',
    discussPrompt: 'What is the hardest non-technical part of working as a freelance audio engineer with real clients?',
  },
  {
    id: 'wl-tape-op',
    kind: 'podcast',
    title: 'Tape Op Podcast',
    creator: 'Recording & Production',
    level: 'B2',
    accent: 'US',
    why: 'Культовый журнал/подкаст про запись и сведение — живые истории из студий без инфоцыганства.',
    strategy: 'Отличный фон во время прогулки или зала, чтобы мозг привыкал к естественной речи звукорежей.',
    url: 'https://www.youtube.com/results?search_query=Tape+Op+podcast+recording+engineer',
    discussPrompt: 'Do you prefer recording live instruments in an acoustic room or building tracks in the box? Defend your side.',
  },
  {
    id: 'wl-smoking-tire',
    kind: 'podcast',
    title: 'The Smoking Tire Podcast',
    creator: 'Matt Farah & Zack Klapman',
    level: 'B2→C1',
    accent: 'US',
    why: 'Живой нецензурный трёп про тачки, индустрию и споры — ровно та атмосфера, как срачи на Reddit, только ушами.',
    strategy: 'Идеально для привыкания к перебиваниям, шуткам и быстрому американскому темпу.',
    url: 'https://www.youtube.com/@TheSmokingTire',
    discussPrompt: 'Give me your hottest car take — something most car enthusiasts would immediately argue with you about.',
  },
  {
    id: 'wl-darknet-diaries',
    kind: 'podcast',
    title: 'Darknet Diaries',
    creator: 'Jack Rhysider',
    level: 'B1→B2',
    accent: 'US',
    why: 'Дико залипательные реальные истории про хакеров, аферы и расследования (по вайбу как «Менталист» в реальной жизни) + идеальная дикция ведущего.',
    strategy: 'Один из лучших подкастов в мире для перехода с B1 на B2: настолько интересно, что забываешь, что это английский.',
    url: 'https://www.youtube.com/@JackRhysider',
    discussPrompt: 'Tell me about a crazy scam, heist, or true story you heard recently and why people fell for it.',
  },
]
