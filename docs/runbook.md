# Runbook: запуск и типовые проблемы

## Первый запуск

```bash
git clone https://github.com/tutmyvse2-tech/Hotel-Radio-Studio.git
cd Hotel-Radio-Studio
npm ci
cp .env.example .env          # вписать DATABASE_URL
npm run build && npm start    # http://localhost:3000
```

PostgreSQL должен быть запущен. Таблицы создаются автоматически при первом обращении к базе. Если базы нет:

```bash
docker run -d --name hotel-pg -p 5432:5432 \
  -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=app_db postgres:16
```

## Подключение Flow Music

```bash
uv tool install flowmusic-cli     # или: pipx install flowmusic-cli
fmusic auth login                 # один раз, вход через Google в Chrome/Edge
fmusic credits                    # проверить баланс
```

Дальше приложение вызывает `fmusic` само. Команда, модель, формат, параллелизм и план кредитов — во вкладке **Настройки**.

## Частые ошибки

| Симптом | Причина | Что делать |
|---|---|---|
| `Error: DATABASE_URL is required` (в том числе при `npm run build`) | нет `.env` | `cp .env.example .env` и вписать `DATABASE_URL` |
| `fmusic не найден`, всё генерируется мгновенно | CLI не установлен → включился демо-режим | `uv tool install flowmusic-cli`, затем переключить движок в настройках на `fmusic` |
| код выхода **3** | сессия Flow Music истекла | `fmusic auth login` заново, кнопка входа есть в интерфейсе |
| код выхода **12** | ошибка входа | повторить `fmusic auth login`, проверить аккаунт Google |
| код выхода **21** | промпт заблокирован политикой | изменить промпт (убрать спорные формулировки), перегенерировать трек |
| код выхода **37** | закончились кредиты | `fmusic credits`, дождаться обновления или сменить тариф |
| `EADDRINUSE :3000` | порт занят | `PORT=3001 npm start` или закрыть предыдущий процесс |
| партия висит в `running`, треки не появляются | процесс генерации прерван | перезапустить сервер: партия продолжится с места остановки (статусы в БД) |
| файлы не находятся, аудио не играет | сменилась `HOTEL_RADIO_DIR` или папку переместили | вернуть путь в настройках; записи в БД хранят абсолютные пути |

## Пауза и продолжение

Статус каждой партии (`running | paused | done`) и каждого трека (`queued | generating | review | approved | defect | failed`) лежит в БД — это единственный источник правды. Перезапуск сервера не теряет прогресс: незавершённые треки можно поставить в очередь снова из интерфейса.

## Бэкап

Две вещи, которые надо сохранять:

```bash
pg_dump "$DATABASE_URL" > hotel-radio.sql      # база: оценки, статусы, промпты
rsync -a "$HOTEL_RADIO_DIR"/ ./hotel-radio-files/   # аудио и плейлисты
```

Файлы и база связаны путями: восстановление только базы без папки с музыкой даст записи без файлов.

## Перед коммитом

```bash
git status --short           # в списке не должно быть .env, node_modules, .next, *.wav
npm run typecheck            # должно быть чисто
npm run build                # должно собираться (нужен DATABASE_URL в окружении)
```

`.gitignore` закрывает зависимости, сборку, `.env` и аудио. Если что-то из этого всё же попало в индекс: `git rm --cached <файл>`.

## Проверки в CI

`.github/workflows/ci.yml` на каждый push в `main` и на pull request:

- `npm ci` + `npm run typecheck` + `npm run build` (с фиктивным `DATABASE_URL`);
- линтер — блокирующим шагом (долг по `react-hooks` закрыт: `setState` не вызывается из тел эффектов, `ref` не читаются в рендере);
- проверки гигиены: `.env` не закоммичен, `node_modules` и аудио не попали в репозиторий, обязательные файлы на месте, в `src/` нет строк, похожих на токены.
