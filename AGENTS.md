# AGENTS.md

Гид для AI-агентов и разработчиков по проекту **music.xima** — персональный
музыкальный плеер для Android.

Полная продуктовая спецификация — в [`promt.md`](./promt.md). Этот файл описывает
**как писать код**, а не что строить.

> **Главный принцип: мы ко всему относимся гибко.** Всё ниже — разумные умолчания,
> а не догмы. Если правило мешает задаче, фиче или здравому смыслу — отступаем от него,
> коротко объясняем почему и при необходимости обновляем этот файл. Решение владельца
> проекта важнее любого пункта отсюда. Продукт, архитектура и список фич меняются —
> это нормально.

---

## 1. Что это за проект

Музыкальный плеер под Android:

- в основе — локальная библиотека: без аккаунтов и обязательных серверов, всё
  основное работает без сети;
- сетевые функции (например, поиск и скачивание музыки из внешних источников)
  допустимы — как отдельные фичи, которые не ломают офлайн-сценарий;
- музыка лежит в shared storage телефона, **не внутри APK**;
- воспроизведение — нативное (Media3/ExoPlayer), UI — WebView (Tauri 2 + SolidJS);
- фоновая музыка, экран блокировки, Bluetooth/гарнитура работают через `MediaSessionService`.

---

## 2. Стек

| Слой | Технологии |
| --- | --- |
| Оболочка | Tauri 2 (Android target) |
| UI | SolidJS, TypeScript (strict), Tailwind CSS v4 |
| UI-стили | **HeroUI v3 — `@heroui/styles`** (standalone CSS, framework-agnostic) |
| UI-поведение | `@kobalte/core` (headless, a11y), Lucide Icons |
| Core | Rust — `serde`, `thiserror`, `tokio` |
| БД | SQLite через `tauri-plugin-sql` (`sqlx`), FTS5 для поиска |
| Настройки | `tauri-plugin-store` |
| Аудио | Kotlin, AndroidX Media3, ExoPlayer, MediaSession, MediaSessionService |
| Доступ к файлам | MediaStore.Audio, Storage Access Framework (`ACTION_OPEN_DOCUMENT_TREE`) |
| Плагины Tauri | `plugin-sql`, `plugin-store`, `plugin-fs`, custom `tauri-plugin-player` |

### HeroUI v3 — как именно используем

HeroUI v3 (`@heroui/react`) — это **React**-библиотека. У нас Solid, поэтому:

- ставим **только `@heroui/styles`** — это чистый CSS поверх Tailwind v4, без JS-зависимостей;
- берём оттуда: CSS-переменные темы, OKLCH-палитру, BEM-классы компонентов, utilities;
- поведение (фокус, клавиатура, ARIA, порталы, оверлеи) — на **Kobalte**;
- `@heroui/react` **не устанавливать** — он потянет React в бандл.

Импорты в главном CSS:

```css
@import "tailwindcss";
@import "@heroui/styles/themes/default.css" layer(base);
@import "@heroui/styles/components/button.css" layer(components);
/* ...подключать компоненты точечно, по мере надобности */
```

Обычно **сначала ищем готовый HeroUI-класс/переменную, потом пишем свой Tailwind.**
Цвета по возможности берём из темы и расширяем её через CSS-переменные; если для
конкретного места удобнее свой цвет — можно.

### Документация Tauri — до правок, а не после

Перед любой правкой или добавлением кода, который касается Tauri (команды, плагины,
разрешения/capabilities, конфиг, сборка, Android-цель, IPC, события, окна), сначала
открываем официальную документацию **Tauri v2 — <https://v2.tauri.app/>** и сверяем API
и имена по ней. По памяти и по примерам из Tauri v1 не писать: v2 переименовал плагины,
разрешения и половину модулей.

---

## 3. Архитектура: три слоя

```
SolidJS UI
    ↓  Tauri IPC (invoke / events)
Rust Core  (domain / application / infrastructure)
    ↓  tauri-plugin-player
Kotlin / Android  (Media3, ExoPlayer, MediaSessionService)
```

Это базовое разделение. Держимся его, пока оно помогает; если задаче удобнее
по-другому — обсуждаем и делаем.

### Что где живёт

- **Kotlin** — и только Kotlin — владеет воспроизведением: play/pause/seek/next/prev,
  shuffle/repeat, очередь на уровне плеера, нотификация, аудиофокус.
- **Rust** — владеет данными: библиотека, плейлисты, история, статистика, поиск, SQLite.
- **Solid** — владеет только представлением и локальным UI-состоянием (открытые модалки,
  скролл, таб). Источник истины по треку/прогрессу — нативный плеер, пробрасывается событиями.

### Чего обычно избегаем

- `<audio>` / `HTMLAudioElement` / Web Audio API для воспроизведения библиотеки —
  фон, экран блокировки и гарнитура работают только через нативный плеер. Для превью
  или других частных случаев — по ситуации.
- SQL-запросы из фронтенда напрямую через `plugin-sql` — SQL удобнее держать в Rust.
- Хранение библиотеки/плейлистов в Tauri Store — он для мелких настроек.
- Складывать mp3 в `src-tauri/` или в ассеты APK — раздувает сборку.

---

## 4. Структура репозитория

```
music.xima/
├── src/                          # SolidJS
│   ├── app/                      # роутинг, провайдеры, entry
│   ├── features/                 # library, player, playlists, search, stats
│   │   └── <feature>/
│   │       ├── ui/               # компоненты
│   │       ├── model/            # сигналы/сторы фичи
│   │       └── api/              # обёртки над invoke
│   ├── shared/
│   │   ├── ui/                   # атомы поверх Kobalte + HeroUI-классов
│   │   ├── ipc/                  # типизированный invoke + типы из Rust
│   │   └── lib/
│   └── styles/index.css          # Tailwind + HeroUI импорты
│
├── src-tauri/
│   ├── src/
│   │   ├── domain/               # track, album, artist, playlist, queue
│   │   ├── application/          # library_service, playlist_service, ...
│   │   ├── infrastructure/
│   │   │   ├── sqlite/           # реализации репозиториев, миграции
│   │   │   ├── android/          # мост к плагину плеера
│   │   │   └── repositories/     # трейты-интерфейсы
│   │   └── commands/             # #[tauri::command] — тонкий слой
│   └── gen/android/
│
└── tauri-plugin-player/          # custom плагин
    ├── src/                      # Rust-сторона
    ├── guest-js/                 # TS-биндинги
    └── android/                  # Kotlin: ExoPlayer, MediaSessionService
```

---

## 5. Правила по слоям

### 5.1 Rust

Типичный поток вызова:

```
Tauri Command → Application Service → Repository (трейт) → SQLite impl
```

- Команда — по возможности **тонкая**: распарсить вход, дёрнуть сервис, вернуть DTO.
- `domain/` не знает ни про SQLite, ни про Tauri, ни про Android. Чистые типы и правила.
- Репозитории объявляются трейтами в `infrastructure/repositories/`, реализуются в `sqlite/`.
- Ошибки — `thiserror`, отдельный enum на слой; наружу в IPC отдаём сериализуемый вариант.
- Стараемся не ставить `unwrap()`/`expect()` в путях, зависящих от пользовательских данных.
- Большие функции «на всё» лучше разбивать.

### 5.2 TypeScript

`tsconfig.json` — strict (можно ослабить, если мешает):

```json
{
  "compilerOptions": {
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true,
    "noImplicitReturns": true,
    "useUnknownInCatchVariables": true
  }
}
```

Предпочитаем `unknown` + сужение вместо `any`/`@ts-ignore`; если без них проще —
допустимо, лучше с коротким комментарием.

IPC-типы желательно держать в синхроне с Rust (в идеале — генерация из `serde`-структур).
Расхождение `Rust Track` ↔ `TS Track` — скорее всего баг.

### 5.3 SolidJS

- Реактивность через сигналы/сторы; не разрушать её деструктуризацией пропсов
  (`props.track`, а не `const { track } = props`).
- Списки — обычно `<For>`/`<Index>`, ветвление — `<Show>`/`<Switch>`.
- Длинные списки библиотеки (10k+ треков) — виртуализируем, иначе тормозит.
- Глобальное состояние плеера — один стор, наполняемый событиями из нативного слоя.
- `Tauri Store` читается на старте, пишется дебаунсом.

### 5.4 Kotlin / Android

- Один `MediaSessionService` на приложение; `ExoPlayer` создаётся и живёт в нём.
- Команды из Rust идут в плеер через плагин; состояние плеера в Rust по возможности не дублируем.
- Состояние обратно во фронт — предпочтительно событиями (`Player.Listener` → Tauri event).
- Пути к файлам — обычно content URI (SAF/MediaStore). Persistable permission
  для выбранной пользователем папки берём и сохраняем.
- Учитывать аудиофокус, обрыв наушников, `foregroundServiceType="mediaPlayback"`.

---

## 6. База данных

Таблицы: `tracks`, `artists`, `albums`, `playlists`, `playlist_tracks`, `favorites`,
`history`, `play_counts` (поля — см. [`promt.md`](./promt.md)).

Ориентиры:

- Миграции версионированные, вперёд, в `infrastructure/sqlite/migrations/`.
  Уже выпущенную миграцию лучше не трогать, а добавить новую — иначе сломаются
  установленные копии.
- Поиск — виртуальная FTS5-таблица, синхронизируемая триггерами.
- Индексы под каждый экран сортировки/фильтрации (artist_id, album_id, date_added,
  last_played_at).
- Smart Playlists удобно хранить как **правила**-данные, компилируемые в SQL в Rust.
- Запись в БД — асинхронно, через `tokio`.

---

## 7. Команды

> Пока проект не инициализирован — блок обновить после `create-tauri-app`.

```bash
pnpm install                   # зависимости
pnpm dev                       # веб-дев UI в браузере
pnpm tauri android dev         # дев на устройстве/эмуляторе
pnpm tauri android build       # APK
pnpm typecheck                 # tsc --noEmit
pnpm lint
cargo fmt --all && cargo clippy --all-targets -- -D warnings
cargo test --manifest-path src-tauri/Cargo.toml
```

Перед тем как считать задачу готовой, желательно прогнать typecheck, clippy и тесты —
и честно сказать, что прогнано, а что нет.

---

## 8. Чек-лист для агента (ориентир, не формальность)

1. Задача решена так, как нужно владельцу; отступления от этого файла объяснены.
2. Изменение лежит в разумном слое (см. §3).
3. Схема БД менялась → по возможности новая миграция.
4. Важная новая логика по возможности покрыта тестом.
5. Typecheck, clippy и тесты прогнаны, результат назван честно.
6. API Tauri/Media3/HeroUI сверены с документацией, а не выдуманы по памяти:
   Tauri — <https://v2.tauri.app/>.

---

## 9. Продуктовые ориентиры

Текущее видение — меняется вместе с продуктом.

- Навигация снизу: Home / Library / Search / Playlists.
- Главная — вся музыка одним списком, без каруселей и подборок.
- Тема только тёмная; переключателя темы и размера сетки в настройках нет.
- Глубина — четыре слоя: фон экрана → `depth-raised` → `depth-floating` → `depth-overlay`,
  липкие панели поверх контента — `depth-bar` (см. `src/styles/index.css`).
- Mini-player всегда виден; тап → fullscreen-плеер (artwork, seek, queue).
- Старт трека из любого списка сразу разворачивает fullscreen-плеер.
- Нет обложки — рисуем детерминированный mesh-градиент по семени
  (`shared/lib/mesh.ts`), а не иконку-ноту.
- Режимы библиотеки: Songs / Albums / Artists / Genres / Folders.
- Подборки на главной: Recently Played, Recently Added, Most Played, Never Played, Forgotten.
- Пока не в приоритете: статистика, Android Auto, сон-таймер, эквалайзер, тексты песен.
- Ориентир по UI — что-то между Spotify, Apple Music, Poweramp и YouTube Music,
  но заметно чище. Не копия Spotify.
