# Архитектура

## Что делает приложение

Пакетная генерация музыки для отельного интернет-радио через **Flow Music (Lyria)** и CLI `flowmusic-cli`. Пользователь создаёт партию (10/20/30 треков) по плану «стиль × зона × время суток», приложение собирает детерминированные промпты, вызывает `fmusic`, складывает файлы в каталог партии, ведёт базу композиций и даёт инструменты прослушивания, оценки, отбраковки и экспорта плейлистов.

## Стек

| Слой | Технологии |
|---|---|
| Фронтенд | Next.js 16.4.6 (App Router, Turbopack), React 19.2.6, Tailwind CSS 4, lucide-react |
| Бэкенд | Next Route Handlers (`src/app/api/**`), Node runtime, `child_process.spawn` |
| Данные | PostgreSQL через Drizzle ORM 0.45.2 + `pg`; схема в `src/db/schema.ts` |
| Генерация | CLI `fmusic` (Flow Music / Lyria), плюс встроенный демо-режим |
| Файлы | Музыка лежит вне репозитория: `HOTEL_RADIO_DIR` (по умолчанию `~/Music/HotelRadio`) |

## Поток данных

```
UI (src/components)
   │  fetch
   ▼
API routes (src/app/api)          ── состояние ──▶ PostgreSQL (Drizzle)
   │                                   app_settings · batches · tracks
   ├─▶ src/lib/server/runner.ts ──▶ spawn("fmusic …") ──▶ каталог партии
   │                                                       *.wav + *.meta.json
   ├─▶ src/lib/server/files.ts  ──▶ чтение/запись файлов, длительность аудио
   └─▶ src/lib/server/export ───▶ playlists/ (M3U8, CSV)
```

Промпты строятся в `src/lib/promptgen.ts` на словарях `src/lib/catalog.ts`; сид детерминирован (`mulberry32`), поэтому один и тот же трек всегда получает одинаковый промпт. Спецификация промпта хранится в `tracks.spec`.

## API

| Метод | Путь | Назначение |
|---|---|---|
| GET | `/api/health` | проверка живости |
| GET | `/api/state` | снимок состояния приложения для UI |
| GET / PUT | `/api/settings` | настройки (движок, команда, модель, формат, параллелизм, план кредитов) |
| POST | `/api/batches` | создать и запустить партию |
| PATCH / DELETE | `/api/batches/[id]` | пауза/продолжение, удаление |
| GET | `/api/tracks` | список треков с фильтрами |
| PATCH / DELETE | `/api/tracks/[id]` | оценка, статус, причина брака, перегенерация |
| GET | `/api/audio/[id]` | стрим аудиофайла трека |
| GET / POST | `/api/export` | предпросмотр и запись плейлистов |
| GET / POST | `/api/fmusic` | статус движка и аккаунта, запуск входа в Google |
| GET / POST | `/api/fs` | выбор корневой папки и открытие файлов на машине сервера |

## Схема данных

- `app_settings` — одна строка (`id = 1`), весь конфиг в `jsonb`.
- `batches` — партия: номер, имя, `dir_path`, статус `running | paused | done`, счётчик, параметры запуска, движок `fmusic | demo`, кредиты до/после.
- `tracks` — композиция: код, номер, статус `queued | generating | review | approved | defect | failed`, оценка 1–5, причина брака, признаки (стиль, зона, время суток, поджанр, BPM, тональность, лид, ударные, бас, вокал, энергия), `spec`, промпт и его «уровень», путь к файлу, формат, размер, длительность, `clip_id`, число попыток, текст ошибки.

Таблицы создаются кодом при старте (`src/db/ensure.ts`), поэтому папки `drizzle/` с миграциями в репозитории нет. `npx drizzle-kit push` — альтернативный путь.

## Каталог партии

```
<HOTEL_RADIO_DIR>/B007_2026-05-12_1430/
  LF-0007__lounge__lobby__evening__velvet-hour.wav
  LF-0007__lounge__lobby__evening__velvet-hour.meta.json   ← все признаки + промпт
  batch.json
  prompts.txt
  prompts.csv
```

## Вызов fmusic

```
fmusic --json generate "<prompt>" --instrumental --direct -n 1 --title "<Название>" \
       --model <M> --format wav|m4a|both -o <папка> --timeout <N>
fmusic --json credits
fmusic --json auth status
```

Коды выхода, которые различает приложение:

| Код | Значение |
|---|---|
| 3 | сессия истекла (нужен повторный `fmusic auth login`) |
| 12 | ошибка входа |
| 21 | заблокировано политикой сервиса |
| 37 | закончились кредиты |

Если `fmusic` не найден — включается демо-режим: аудио синтезируется локально (`src/lib/server/demo-audio.ts`), кредиты не тратятся, интерфейс полностью работоспособен.

## Известные ограничения

1. **`flowmusic-cli` — неофициальный клиент.** Команды и коды выхода могут измениться после обновления CLI; при обновлении проверяй `src/lib/server/fmusic.ts`.
2. Приложение рассчитано на локальный запуск на машине, где стоит `fmusic` и лежит музыка: эндпоинты `/api/fs` и `/api/audio` работают с локальной файловой системой. Не выставляй его в интернет без аутентификации.
