# CueLab — Personal English Studio (iPhone PWA)

Личное веб-приложение без подписок, рекламы и серверов для спринта до февраля (Saint Louis College of Music + IELTS + сериалы/контент).

## Что внутри
- **Голос:** голосовой спарринг (Saint Louis Interview / Sound Engineering / Free Talk) с распознаванием речи (Whisper), жёстким разбором ошибок, перефразировкой на уровень носителя и озвучкой (TTS).
- **Слова (FSRS):** алгоритм интервального повторения `ts-fsrs`, активный вызов `RU → EN`, «Заполнить с ИИ», массовый импорт списков от преподавателя (TXT/CSV/TSV/JSON), редактор и корзина.
- **Контент (Pre-Watch):** загрузка `.srt` субтитров («Менталист» и др.), транскриптов YouTube или тредов Reddit → выжимка 15–18 живых выражений B1→B2 и 5-минутный прогон до просмотра.
- **IELTS:** Speaking Part 1 / 2 (с таймером 1+2 мин) / 3 и Writing Task 2 со строгой оценкой по 4 критериям Band Score.

## Деплой на GitHub Pages (HTTPS для микрофона на iPhone)
1. Создай пустой репозиторий на GitHub (например `cuelab-english`).
2. Запушь этот проект в ветку `main`:
   ```bash
   git remote add origin https://github.com/<ТВОЙ_НИК>/cuelab-english.git
   git push -u origin main
   ```
3. В настройках репозитория GitHub открой **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. Через ~1 минуту сайт откроется по HTTPS: `https://<ТВОЙ_НИК>.github.io/cuelab-english/`.
5. Открой ссылку в Safari на iPhone → **Поделиться → На экран «Домой»** → вставь свой OpenAI API-ключ в Настройках (ключ хранится только на твоём телефоне).
