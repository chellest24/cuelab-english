import type { VoiceMode } from '../types'

export const VOICE_STARTERS: Record<VoiceMode, string[]> = {
  'saint-louis': [
    'Welcome to the Saint Louis admissions interview. Tell me about your background in audio and what pushed you to apply to our Sound Engineering program in Rome.',
    'What is the most challenging recording or mixing project you have worked on so far, and what did you learn from it?',
    'Why do you want to study Sound Engineering formally instead of just learning from YouTube and studio internships?',
    'How do you handle a client or artist who disagrees with your creative decisions during a mixing session?',
    'Where do you see yourself professionally three years after graduating from Saint Louis?',
    'Tell me about a track whose production or mix really inspired you — break down what makes it work sonically.',
  ],
  'sound-eng': [
    'Walk me through your go-to vocal chain from microphone to mix bus, and explain why you put each processor in that exact order.',
    'Imagine a kick drum and a bass guitar are fighting in the low end and the whole mix feels muddy. How do you diagnose and fix it?',
    'Explain phase cancellation and comb filtering to a junior assistant in simple, practical terms — and how you prevent them when miking drums.',
    'When do you reach for parallel compression instead of regular insert compression, and how do you dial in attack and release?',
    'How do you check whether your mix translates well to headphones, car speakers, and club systems if your room acoustics are not ideal?',
    'Explain the difference between a dynamic, condenser, and ribbon microphone — and where you would use each in a session.',
  ],
  'free-talk': [
    'Alright, forget textbooks for a minute — what is a car you would genuinely love to own or build, and why does it beat the obvious alternatives?',
    'Have you started watching The Mentalist in English yet? What makes Patrick Jane more fun to watch than typical TV detectives?',
    'What is the most ridiculous hill people die on in Reddit comment sections that you have seen lately?',
    'If you had an unlimited budget to shoot one YouTube video about cars or music gear, what would the concept be?',
    'What podcast episode or interview recently made you stop and actually rethink something?',
  ],
}

export interface IeltsSpeakingPrompt {
  id: string
  part: 'part1' | 'part2' | 'part3'
  title: string
  prompt: string
  bullets?: string[]
}

export const IELTS_SPEAKING_PROMPTS: IeltsSpeakingPrompt[] = [
  {
    id: 'p1-music',
    part: 'part1',
    title: 'Music & Work',
    prompt: 'Do you work or are you a student right now? What do you enjoy most about working with sound and music?',
  },
  {
    id: 'p1-tech',
    part: 'part1',
    title: 'Daily Tech & Apps',
    prompt: 'What apps do you rely on most on your phone every day, and are there any apps that frustrate you?',
  },
  {
    id: 'p1-cars',
    part: 'part1',
    title: 'Driving & Transport',
    prompt: 'Do you prefer driving a car yourself or using public transport? Why?',
  },
  {
    id: 'p2-skill',
    part: 'part2',
    title: 'A Technical Skill You Mastered',
    prompt: 'Describe a practical or technical skill that took you a long time to learn.',
    bullets: [
      'What the skill is and when you started learning it',
      'How you practiced it and what mistakes you made early on',
      'Why this skill matters for your future career',
      'And explain how you feel when you use it today',
    ],
  },
  {
    id: 'p2-move',
    part: 'part2',
    title: 'A Foreign City You Want to Live In',
    prompt: 'Describe a city in another country where you would like to live or study for a few years.',
    bullets: [
      'Which city it is and what you know about it',
      'Why you want to go there specifically',
      'What challenges you expect to face at first',
      'And explain how living there would change your life',
    ],
  },
  {
    id: 'p2-show',
    part: 'part2',
    title: 'A TV Series or Video You Recommend',
    prompt: 'Describe a TV series, podcast, or YouTube channel that you really enjoy watching.',
    bullets: [
      'What it is about and how you found it',
      'What makes the host or main character compelling',
      'How often you watch or listen to it',
      'And explain why you would recommend it to others',
    ],
  },
  {
    id: 'p3-ai',
    part: 'part3',
    title: 'AI in Creative Industries',
    prompt: 'To what extent do you think artificial intelligence threatens human musicians and audio engineers, or is it just another tool like digital software was?',
  },
  {
    id: 'p3-abroad',
    part: 'part3',
    title: 'Studying Abroad',
    prompt: 'Why do so many young professionals choose to study creative fields abroad even when online courses are far cheaper?',
  },
  {
    id: 'p3-media',
    part: 'part3',
    title: 'Short-Form vs Long-Form Media',
    prompt: 'Do you think short-form videos are ruining people’s ability to focus on long movies, podcasts, and deep learning?',
  },
]

export interface IeltsWritingPrompt {
  id: string
  taskType: 'task2'
  title: string
  prompt: string
}

export const IELTS_WRITING_PROMPTS: IeltsWritingPrompt[] = [
  {
    id: 'w-ai-art',
    taskType: 'task2',
    title: 'AI & Creative Careers',
    prompt:
      'Some people believe that artificial intelligence will eventually replace human artists, musicians, and engineers, while others argue it will only enhance human creativity. Discuss both views and give your own opinion. (Aim for 250+ words)',
  },
  {
    id: 'w-study-abroad',
    taskType: 'task2',
    title: 'University vs Self-Learning',
    prompt:
      'With free tutorials and online courses widely available, some argue that attending a university for practical professions is no longer worth the cost. To what extent do you agree or disagree? (Aim for 250+ words)',
  },
  {
    id: 'w-cars-cities',
    taskType: 'task2',
    title: 'Private Cars in Big Cities',
    prompt:
      'Many governments are restricting private cars in city centers to reduce traffic and pollution. Do the advantages of this trend outweigh the disadvantages? (Aim for 250+ words)',
  },
  {
    id: 'w-lang',
    taskType: 'task2',
    title: 'English as a Global Language',
    prompt:
      'The dominance of English in global business, education, and media brings major benefits, yet threatens local languages and cultures. Do the benefits outweigh the drawbacks? (Aim for 250+ words)',
  },
]
