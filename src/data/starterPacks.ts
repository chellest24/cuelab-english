import type { ContentPack } from '../types'

export function buildStarterContentPacks(): ContentPack[] {
  return [
    {
      id: 'demo-mentalist-s01e01',
      title: 'The Mentalist — S01E01 (Стартовый Pre-Watch)',
      sourceType: 'srt',
      createdAt: Date.now() - 60000,
      phrases: [
        {
          en: 'see right through someone',
          ru: 'видеть кого-то насквозь',
          nuance: 'Коронная тема Патрика Джейна — мгновенно раскусить блеф или ложь.',
          quote: 'Do not bother lying to him — he sees right through people in five seconds.',
          level: 'B2',
        },
        {
          en: 'dead giveaway',
          ru: 'явная улика / с потрохами выдаёт',
          nuance: 'Мелкая деталь (нервный тик, оговорка), которая полностью разоблачает человека.',
          quote: 'The way he looked down before answering was a dead giveaway.',
          level: 'B2',
        },
        {
          en: 'catch someone off guard',
          ru: 'застать кого-то врасплох',
          nuance: 'Задать неожиданный вопрос, чтобы человек не успел придумать отмазку.',
          quote: 'Jane asked a weird question just to catch the suspect off guard.',
          level: 'B2',
        },
        {
          en: 'cut to the chase',
          ru: 'перейти сразу к делу',
          nuance: 'Используется постоянно в детективах и рабочих созвонах, когда нет времени на воду.',
          quote: 'Lisbon is tired of your tricks — cut to the chase and tell us who did it.',
          level: 'B2',
        },
        {
          en: 'get under someone’s skin',
          ru: 'действовать на нервы / залезать под кожу',
          nuance: 'Специально вывести кого-то из равновесия, чтобы он совершил ошибку.',
          quote: 'He knows exactly how to get under a suspect’s skin without raising his voice.',
          level: 'B2',
        },
        {
          en: 'keep a straight face',
          ru: 'сохранять серьёзное лицо / не засмеяться',
          nuance: 'Нужно и в покере, и на допросе, и когда коллега несёт полную чушь.',
          quote: 'I have no idea how you told that ridiculous story and kept a straight face.',
          level: 'B1',
        },
        {
          en: 'off the record',
          ru: 'не под запись / неофициально',
          nuance: 'Классика в криминальных сериалах, подкастах и журналистике.',
          quote: 'Just between us, off the record, I never believed his alibi.',
          level: 'B2',
        },
        {
          en: 'throw someone off (the scent)',
          ru: 'сбить кого-то со следа / запутать',
          nuance: 'В короткой форме throw someone off — просто сбить с толку или отвлечь.',
          quote: 'The staged break-in was meant to throw the police off the real motive.',
          level: 'B2',
        },
        {
          en: 'play it by ear',
          ru: 'действовать по ситуации / импровизировать',
          nuance: 'Отличное выражение без жёсткого плана — работает и на студии, и в жизни.',
          quote: 'We do not have a warrant yet, so let us walk in and play it by ear.',
          level: 'B2',
        },
        {
          en: 'on edge',
          ru: 'на взводе / на нервах',
          nuance: 'Короткий и очень частый разговорный вариант вместо нервного nervous.',
          quote: 'Ever since the call came in, everyone in the house has been on edge.',
          level: 'B1',
        },
        {
          en: 'pull someone’s leg',
          ru: 'подкалывать / вешать лапшу ради шутки',
          nuance: 'Дружеский троллинг, без злобы.',
          quote: 'Relax, I am just pulling your leg — I did not actually read your diary.',
          level: 'B2',
        },
        {
          en: 'buy time',
          ru: 'выиграть время / потянуть время',
          nuance: 'Встречается и в сериалах, и в IELTS, и на переговорах.',
          quote: 'He is asking for his lawyer just to buy time and get his story straight.',
          level: 'B1',
        },
      ],
    },
  ]
}
