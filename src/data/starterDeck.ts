import { createInitialFsrsState } from '../lib/fsrs'
import type { VocabCard, VocabCategory } from '../types'

interface SeedItem {
  en: string
  ru: string
  nuance: string
  examples: string[]
  category: VocabCategory
  source: string
}

const SEEDS: SeedItem[] = [
  // --- SOUND ENGINEERING & SAINT LOUIS INTERVIEW (High-leverage real studio phrases) ---
  {
    en: 'gain staging',
    ru: 'настройка уровней усиления по всей цепи',
    nuance: 'Ключевой термин на любом собеседовании по звуку: правильный уровень сигнала на каждом этапе от преампа до мастера, чтобы не было клиппинга и лишнего шума.',
    examples: [
      'Before I touch any EQ or compression, I always check my gain staging across all tracks.',
      'Poor gain staging can push analog-emulation plugins too hard and add unwanted distortion.',
    ],
    category: 'sound',
    source: 'Sound Eng Core',
  },
  {
    en: 'signal flow',
    ru: 'маршрутизация / прохождение сигнала',
    nuance: 'Как именно аудио идёт от микрофона через преамп, АЦП, инсерты, посылы и шины до мониторов. Часто спрашивают на вступительных в Saint Louis.',
    examples: [
      'Let me walk you through the signal flow on my vocal chain.',
      'Understanding signal flow on an analog console helps you troubleshoot issues in seconds.',
    ],
    category: 'sound',
    source: 'Sound Eng Core',
  },
  {
    en: 'leave enough headroom',
    ru: 'оставить достаточный запас по громкости (хедрум)',
    nuance: 'Используется с глаголами leave / keep / preserve. Обычно -6 dBFS перед мастерингом.',
    examples: [
      'I usually leave around 6 dB of headroom on the mix bus before sending the track to mastering.',
      'If you do not keep enough headroom, the mix loses dynamic punch.',
    ],
    category: 'sound',
    source: 'Sound Eng Core',
  },
  {
    en: 'phase cancellation',
    ru: 'противофаза / вычитание фаз',
    nuance: 'Когда два микрофона ловят один источник с задержкой и частоты гасят друг друга — звук становится тонким и пустым.',
    examples: [
      'I flipped the polarity on the bottom snare mic to fix the phase cancellation.',
      'Checking the mix in mono is the fastest way to catch phase cancellation.',
    ],
    category: 'sound',
    source: 'Sound Eng Core',
  },
  {
    en: 'comb filtering',
    ru: 'гребенчатая фильтрация',
    nuance: 'Металлический, «пустой» призвук из-за смешивания прямого сигнала и раннего отражения с задержкой в пару миллисекунд.',
    examples: [
      'Placing the mic too close to a reflective desk caused noticeable comb filtering.',
      'Acoustic panels behind the vocalist help reduce comb filtering.',
    ],
    category: 'sound',
    source: 'Sound Eng Core',
  },
  {
    en: 'muddy low-mids',
    ru: 'мутная нижняя середина',
    nuance: 'Живой студийный сленг для диапазона ~200–500 Гц, когда микс звучит грязно и нечитаемо.',
    examples: [
      'I made a gentle cut around 300 Hz to clean up the muddy low-mids on the acoustic guitar.',
      'Too many instruments competing in the low-mids will make the whole track sound muddy.',
    ],
    category: 'sound',
    source: 'Sound Eng Core',
  },
  {
    en: 'tame harsh sibilance',
    ru: 'укротить резкие сибилянты («с», «ш»)',
    nuance: 'Глагол tame («приручить/успокоить») звучит супер-естественно у звукорежиссёров вместо сухого reduce.',
    examples: [
      'I used a de-esser right before the bright vocal EQ to tame harsh sibilance around 7 kHz.',
      'Dynamic EQ works great for taming harsh frequencies without making the vocal dull.',
    ],
    category: 'sound',
    source: 'Sound Eng Core',
  },
  {
    en: 'carve out space in the mix',
    ru: 'расчистить место в миксе (эквализацией)',
    nuance: 'Образное, но абсолютно стандартное студийное выражение для вырезания конфликтующих частот.',
    examples: [
      'I carved out a bit of space at 100 Hz on the bass so the kick drum could punch through.',
      'Instead of boosting everything, try carving out space for the lead vocal.',
    ],
    category: 'sound',
    source: 'Sound Eng Core',
  },
  {
    en: 'punch through the mix',
    ru: 'пробиваться сквозь микс',
    nuance: 'Когда инструмент (бочка, снейр, вокал) чётко слышен в плотной аранжировке без простого поднятия фейдера.',
    examples: [
      'A slower attack time on the compressor lets the snare transient punch through the mix.',
      'Subtle saturation helped the bass punch through on small phone speakers.',
    ],
    category: 'sound',
    source: 'Sound Eng Core',
  },
  {
    en: 'parallel compression',
    ru: 'параллельная компрессия',
    nuance: 'Подмешивание жёстко сжатой копии сигнала к сухому (dry/wet), чтобы добавить плотности и сохранить транзиенты.',
    examples: [
      'I sent the drum bus to an aux track for parallel compression to add weight without killing the transients.',
      'Parallel compression keeps the natural dynamics while making the drums feel much bigger.',
    ],
    category: 'sound',
    source: 'Sound Eng Core',
  },
  {
    en: 'shape the transients',
    ru: 'сформировать атаку / транзиенты',
    nuance: 'Транзиент — начальный пик удара. Регулируется атакой компрессора или transient shaper.',
    examples: [
      'I dialed in a 30-millisecond attack to shape the transients rather than squash them.',
      'Using a transient shaper on the room mics gave the drums more snap.',
    ],
    category: 'sound',
    source: 'Sound Eng Core',
  },
  {
    en: 'glue the mix together',
    ru: '«склеить» микс воедино',
    nuance: 'Про мягкую компрессию на шинах (bus compression) или реверберацию, чтобы инструменты звучали как одно целое.',
    examples: [
      'Two dB of gain reduction on a VCA bus compressor is enough to glue the mix together.',
      'Sending all backing instruments to the same short room reverb helps glue them together.',
    ],
    category: 'sound',
    source: 'Sound Eng Core',
  },
  {
    en: 'roll off the low end',
    ru: 'срезать низ (high-pass фильтром)',
    nuance: 'Естественный синоним к apply a high-pass filter. Звукорежиссёры говорят именно roll off.',
    examples: [
      'I rolled off the low end below 80 Hz on the vocal to get rid of mic rumble.',
      'Rolling off unnecessary sub frequencies frees up a lot of headroom.',
    ],
    category: 'sound',
    source: 'Sound Eng Core',
  },
  {
    en: 'proximity effect',
    ru: 'эффект близости (подъём низа у направленных микрофонов)',
    nuance: 'Физический термин, который обожают на экзаменах по акустике/микрофонам.',
    examples: [
      'Because cardioid mics have a strong proximity effect, moving closer boosts the bass response.',
      'I stepped the singer back six inches to avoid excessive proximity effect.',
    ],
    category: 'sound',
    source: 'Sound Eng Core',
  },
  {
    en: 'standing waves',
    ru: 'стоячие волны (резонансы комнаты)',
    nuance: 'Базовая акустика помещений: волны отражаются между параллельными стенами, создавая пики и провалы по басу.',
    examples: [
      'Bass traps in the corners help control standing waves in small control rooms.',
      'Because of standing waves, the low end sounded totally different two feet back.',
    ],
    category: 'sound',
    source: 'Sound Eng Core',
  },
  {
    en: 'sidechain ducking',
    ru: 'сайдчейн-приглушение (дакинг)',
    nuance: 'Когда один сигнал (например, бочка или голос диктора) автоматически прижимает громкость другого.',
    examples: [
      'I set up subtle sidechain ducking on the synth pad triggered by the kick drum.',
      'Vocal-triggered sidechain ducking on the reverb keeps the lyrics super intelligible.',
    ],
    category: 'sound',
    source: 'Sound Eng Core',
  },
  {
    en: 'signal-to-noise ratio',
    ru: 'соотношение сигнал/шум',
    nuance: 'Академический и студийный термин (SNR). Насколько полезный сигнал громче собственного шума тракта.',
    examples: [
      'Recording too quietly hurts your signal-to-noise ratio once you boost the track later.',
      'A clean preamp gives you a much better signal-to-noise ratio on ribbon microphones.',
    ],
    category: 'sound',
    source: 'Sound Eng Core',
  },
  {
    en: 'translate well across playback systems',
    ru: 'хорошо переноситься на разные системы воспроизведения',
    nuance: 'Глагол translate в аудио означает «звучать адекватно и в студийных мониторах, и в AirPods, и в машине».',
    examples: [
      'My main goal during mixing is making sure the low end translates well across laptops, cars, and club systems.',
      'Checking against reference tracks helps your mix translate much better.',
    ],
    category: 'sound',
    source: 'Sound Eng Core',
  },
  {
    en: 'A/B against a reference track',
    ru: 'сравнивать A/B с референсным треком',
    nuance: 'A/B используется прямо как глагол! Показывает системный профессиональный подход на интервью.',
    examples: [
      'I constantly level-match and A/B my mix against a commercial reference track.',
      'Without level-matching, A/B testing tricks your ears into preferring whatever is louder.',
    ],
    category: 'sound',
    source: 'Sound Eng Core',
  },
  {
    en: 'walk you through my workflow',
    ru: 'провести вас по моему рабочему процессу / объяснить шаг за шагом',
    nuance: 'Идеальная связка для вступительного интервью в Saint Louis, когда показываешь свой проект.',
    examples: [
      'If you like, I can walk you through my mixing workflow on this session.',
      'Let me walk you through how I mic up a live drum kit in a small room.',
    ],
    category: 'sound',
    source: 'Saint Louis Prep',
  },
  {
    en: 'hands-on experience',
    ru: 'реальный практический опыт (руками)',
    nuance: 'Очень сильная фраза для мотивационного интервью — подчёркивает, что ты не теоретик.',
    examples: [
      'I already have hands-on experience recording bands and mixing live sessions.',
      'What draws me to Saint Louis is the hands-on studio time alongside solid theory.',
    ],
    category: 'sound',
    source: 'Saint Louis Prep',
  },
  {
    en: 'bridge the gap between technical precision and musical feel',
    ru: 'соединить техническую точность и музыкальное чутьё',
    nuance: 'Звучит на уровне C1 и идеально отвечает на вопрос «какой ты звукорежиссёр».',
    examples: [
      'As an audio engineer, my goal is to bridge the gap between technical precision and musical feel.',
      'Great mixing bridges the gap between physics and emotion.',
    ],
    category: 'sound',
    source: 'Saint Louis Prep',
  },
  {
    en: 'ear fatigue',
    ru: 'усталость ушей / замыливание слуха',
    nuance: 'Классическая причина, почему нельзя сводить 6 часов подряд на высокой громкости.',
    examples: [
      'I mix at moderate monitoring levels to avoid ear fatigue during long sessions.',
      'Taking a ten-minute break every hour resets your perspective and prevents ear fatigue.',
    ],
    category: 'sound',
    source: 'Sound Eng Core',
  },
  {
    en: 'dial in the right settings',
    ru: 'точно накрутить нужные параметры',
    nuance: 'Фразовый глагол dial in — золотой стандарт в англоязычном аудио (вместо просто set).',
    examples: [
      'It took me a few minutes to dial in the attack and release so the compressor breathed with the tempo.',
      'Once you dial in the mic placement, you barely need any EQ.',
    ],
    category: 'sound',
    source: 'Sound Eng Core',
  },
  {
    en: 'frequency masking',
    ru: 'частотная маскировка',
    nuance: 'Психоакустика: когда один громкий инструмент перекрывает другой в том же диапазоне частот.',
    examples: [
      'Dynamic EQ helps reduce frequency masking whenever the vocal comes in.',
      'Panning the two rhythm guitars hard left and right solved most of the frequency masking.',
    ],
    category: 'sound',
    source: 'Sound Eng Core',
  },

  // --- IELTS BAND 6.5–7.5 SPEAKING & WRITING BOOSTERS ---
  {
    en: 'from a practical standpoint',
    ru: 'с практической точки зрения',
    nuance: 'Звучит в разы естественнее и сильнее, чем заезженное in my opinion в IELTS Part 3 и Writing.',
    examples: [
      'From a practical standpoint, learning online saves commuting time, though it lacks studio hardware.',
      'From a practical standpoint, investing in room treatment beats buying expensive monitors.',
    ],
    category: 'ielts',
    source: 'IELTS Band 7+',
  },
  {
    en: 'it boils down to',
    ru: 'в конечном счёте всё сводится к...',
    nuance: 'Отличный идиоматический маркер для IELTS Speaking Part 2/3 (поднимает Lexical Resource).',
    examples: [
      'At the end of the day, choosing a career boils down to what you can do for hours without burning out.',
      'Good sound quality really boils down to the source and the room.',
    ],
    category: 'ielts',
    source: 'IELTS Band 7+',
  },
  {
    en: 'a double-edged sword',
    ru: 'палка о двух концах',
    nuance: 'Классика для IELTS Writing Task 2 и Part 3, когда надо показать обе стороны явления (например, AI или соцсети).',
    examples: [
      'Cheap home recording gear is a double-edged sword: anyone can make music, yet the market is oversaturated.',
      'Social media can be a double-edged sword for independent artists.',
    ],
    category: 'ielts',
    source: 'IELTS Band 7+',
  },
  {
    en: 'on the flip side',
    ru: 'с другой стороны / обратная сторона медали',
    nuance: 'Живой разговорный аналог скучного on the other hand — идеально для IELTS Speaking.',
    examples: [
      'Living in a huge city gives you networking opportunities; on the flip side, the rent is brutal.',
      'Analog gear feels inspiring to touch; on the flip side, plugins give you instant recall.',
    ],
    category: 'ielts',
    source: 'IELTS Band 7+',
  },
  {
    en: 'take something with a grain of salt',
    ru: 'относиться к чему-то со скепсисом / не верить на слово',
    nuance: 'Часто всплывает и в IELTS, и на Reddit, и в «Менталисте».',
    examples: [
      'You should take most gear reviews on YouTube with a grain of salt because many are sponsored.',
      'I always take online arguments with a grain of salt.',
    ],
    category: 'ielts',
    source: 'IELTS Band 7+',
  },
  {
    en: 'off the top of my head',
    ru: 'навскидку / сходу (не задумываясь долго)',
    nuance: 'Спасает в IELTS Speaking, чтобы заполнить паузу естественно, а не мычать «эээ».',
    examples: [
      'Off the top of my head, the biggest challenge of moving abroad is dealing with bureaucracy.',
      'Off the top of my head, I would recommend starting with acoustic treatment.',
    ],
    category: 'ielts',
    source: 'IELTS Band 7+',
  },
  {
    en: 'that is a tough one, let me think for a second',
    ru: 'сложный вопрос, дай секунду подумать',
    nuance: 'В IELTS пауза с естественным филлером НЕ снижает Fluency, а молчаливый ступор — снижает.',
    examples: [
      'That is a tough one, let me think for a second — I guess I would say discipline matters more than talent.',
    ],
    category: 'ielts',
    source: 'IELTS Band 7+',
  },
  {
    en: 'weigh the pros and cons',
    ru: 'взвесить все за и против',
    nuance: 'Работает и в Speaking, и в Writing Task 2.',
    examples: [
      'Before applying to Rome, I had to carefully weigh the pros and cons of studying abroad.',
      'People rarely weigh the long-term pros and cons before buying a car on credit.',
    ],
    category: 'ielts',
    source: 'IELTS Band 7+',
  },
  {
    en: 'strike a balance between',
    ru: 'найти баланс между...',
    nuance: 'Отличная коллокация (Band 7+ Lexical Resource) для эссе и интервью.',
    examples: [
      'Universities need to strike a balance between academic theory and real-world industry skills.',
      'It is hard to strike a balance between working full-time and preparing for exams.',
    ],
    category: 'ielts',
    source: 'IELTS Band 7+',
  },
  {
    en: 'play a pivotal role in',
    ru: 'играть ключевую/решающую роль в...',
    nuance: 'Сильная академическая замена надоевшему play an important role in для IELTS Writing.',
    examples: [
      'English proficiency plays a pivotal role in collaborating with international musicians.',
      'Early exposure to live music played a pivotal role in my career choice.',
    ],
    category: 'ielts',
    source: 'IELTS Band 7+',
  },
  {
    en: 'in the long run',
    ru: 'в долгосрочной перспективе / на дистанции',
    nuance: 'Простое, но очень естественное выражение для любых тем IELTS и интервью.',
    examples: [
      'Practicing speaking out loud feels uncomfortable at first, yet it pays off massively in the long run.',
      'Buying a reliable car costs more upfront but saves money in the long run.',
    ],
    category: 'ielts',
    source: 'IELTS Band 7+',
  },
  {
    en: 'get the hang of something',
    ru: 'набить руку / въехать в суть дела',
    nuance: 'Очень живая разговорная фраза — пригодится и про DAW, и про сериалы, и на IELTS Speaking.',
    examples: [
      'Pro Tools felt intimidating at first, but after two weeks I got the hang of the shortcuts.',
      'Once you get the hang of fast dialogue, watching shows without Russian subtitles gets addictive.',
    ],
    category: 'mentalist',
    source: 'Colloquial B2',
  },
  {
    en: 'read between the lines',
    ru: 'читать между строк',
    nuance: 'Чистый «Менталист» и живой разговорный английский.',
    examples: [
      'Patrick Jane is brilliant at reading between the lines during an interrogation.',
      'If you read between the lines of his comment, he is actually blaming the manufacturer.',
    ],
    category: 'mentalist',
    source: 'Mentalist / B2',
  },
  {
    en: 'call someone out on their bullshit',
    ru: 'поймать кого-то на пиздеже / жёстко указать на враньё',
    nuance: 'Не для официального IELTS (там просто call someone out on it), но в «Менталисте», подкастах и Reddit встречается постоянно.',
    examples: [
      'He immediately called the witness out on his lie.',
      'That Reddit thread blew up because someone called the OP out on fake numbers.',
    ],
    category: 'mentalist',
    source: 'Mentalist / Reddit',
  },
  {
    en: 'jump to conclusions',
    ru: 'делать поспешные выводы',
    nuance: 'Встречается буквально в каждой второй серии «Менталиста» и в IELTS Part 3.',
    examples: [
      'Let us not jump to conclusions before we look at the actual evidence.',
      'People online love jumping to conclusions after reading only the headline.',
    ],
    category: 'mentalist',
    source: 'Mentalist / B2',
  },
]

export function buildStarterDeck(): VocabCard[] {
  const now = new Date()
  return SEEDS.map((item, idx) => ({
    id: `starter-${idx + 1}`,
    en: item.en,
    ru: item.ru,
    nuance: item.nuance,
    examples: item.examples,
    category: item.category,
    source: item.source,
    createdAt: now.getTime() - (SEEDS.length - idx) * 1000,
    fsrs: createInitialFsrsState(now),
  }))
}
