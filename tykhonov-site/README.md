# Tykhonov Group: сайт tykhonovgroup.com
Статика в `public/` + `server.js` (Node 20+, без залежностей).
- Заявки: POST /api/lead -> Telegram. Змінні середовища: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID. `?test=1` додає TEST у повідомлення.
- Чат: працює на локальних відповідях (assets/chat-answers.js); /api/chat поки відсутній, є запасний варіант.
- Редагують і Claude, і GPT: перед правкою завжди `git pull`, після правки `git push`. Render публікує вручну (Manual Deploy) або авто, якщо ввімкнено.
- Root Directory на Render: `tykhonov-site`, Start Command: `node server.js`.
