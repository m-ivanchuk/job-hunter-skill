# 🔍 Job Hunter — Antigravity Skill (Gemini 4 Neon)

A universal job search automation skill adapted for **Google Antigravity** and **Gemini 4 Neon**.  
Works for any profession, any country, any language.

*(Adapted from [blackasp/job-hunter-skill](https://github.com/blackasp/job-hunter-skill) by Mari for local Antigravity execution with deterministic Node.js filtering, Antigravity Chrome browser automation, local Markdown reports + Artifacts, and `/schedule` automation.)*

---

## What it does

- **Daily reports** — local Markdown report (`data/reports/YYYY-MM-DD.md`) + user-facing Antigravity Artifact with all found vacancies and verified clickable links
- **Auto-applications** — submits applications autonomously via Antigravity's browser (`browser` subagent / `chrome-devtools` MCP) on platforms with a confirmed login
- **Deterministic Stage 2 pipeline** — `scripts/filter-pipeline.js` runs deduplication, freshness validation, salary checks, test-task detection, and 3-pass `filterFull()` locally in Node.js (zero LLM tokens, 100% deterministic, zero dependencies)
- **Smart filtering** — by role, stack, geo (`RU-only`), salary, work format; technology blockers check only «Requirements / Responsibilities» blocks (`requirementsBlock()`), ignoring «Nice to have»
- **Cover letters** — short 5-part structure (4–5 sentences), unique per vacancy, written in the vacancy's language, strictly no salary mention
- **Multi-platform search** — Threads (searched first), hh.ru + country domains, Habr Career, GetMatch, Geekjob, Hirify, LinkedIn, Telegram public channels (`t.me/s/`), plus periodic discovery of new boards & channels
- **Careful pacing & strict anti-CAPTCHA stop** — human-like random delays built in (5–12 s per apply, 45–90 s every 5, 5–8 min every 20, 4–8 s between pages); on any CAPTCHA or HTTP 429, stops immediately (never bypasses), doubles delays for 7 days, and notifies via `scripts/notify.js`
- **Multi-profile isolation** — run completely independent profiles under `data/profiles/<id>/` (e.g. `main`, `side-gig`, `friend-anna`), each with its own filters, CV, application history, run journal, and reports
- **CV-First rapid mode (`modes/cv-intake.md`)** — drop any CV (PDF/MD/URL) to extract a profile in 4 questions, score vacancies against the CV, and generate a shareable report with ready-to-copy cover letters; profiles for other people (`--other`) are locked to `search_only` in code so the skill never applies under your own browser session
- **Side-gig / Part-time / Stealth mode** — built-in `--side-gig` preset (`engagement_type`, `exclude_full_time_only`, `max_hours_per_week`, `flexible_schedule`, hh.ru `employment=part&employment=project` + contract boards) and Pass-1 `exclude_employers` guard so you never accidentally apply to your current employer
- **Local privacy by design** — all personal data (`data/registry.json`, `data/profiles/<id>/...`) lives inside gitignored `data/`, works cleanly inside the Antigravity sandbox, and never leaks into Git
- **Durable recovery** — every pipeline stage writes JSON to `data/runs/YYYY-MM-DD/`; interrupted sessions resume from the last completed stage instead of restarting
- **Creative opportunities mode** — independent search for open calls, residencies, art fairs, and galleries (`modes/creative.md`)

---

## Requirements

| | |
|---|---|
| **Platform** | Google Antigravity |
| **Model** | Gemini 4 Neon (recommended) |
| **Browser** | Antigravity built-in `browser` subagent and/or `chrome-devtools` MCP plugin (persistent Chrome profile for saved site logins) |
| **Runtime** | Node.js 18+ (zero npm dependencies) |

---

## Architecture (4-stage pipeline)

```text
Stage 1 — SEARCH  (browser subagent / chrome-devtools + search_web)
    └─► data/runs/YYYY-MM-DD/raw.json

Stage 2 — DEDUP + FRESHNESS + FILTER  (deterministic: node scripts/filter-pipeline.js)
    └─► data/runs/YYYY-MM-DD/deduped.json + filtered.json

Stage 3 — APPLY   (browser subagent + 5-part cover letters + scripts/profile-store.js)
    └─► data/runs/YYYY-MM-DD/applied.json + updated data/profile.json

Stage 4 — REPORT  (link verification + locked 7-section report + run journal)
    └─► data/reports/YYYY-MM-DD.md + Antigravity Artifact + data/run-journal.md
```

### Repository structure

```text
.agents/skills/job-hunter/   Antigravity auto-discovery entry (symlinks to root)
SKILL.md                     entry file: universal rules, tool mapping, mode routing
modes/                       orchestrator, onboarding, daily-search, telegram, threads, apply, report, creative
references/                  platforms, filters, dedup, freshness, run-journal, profile-template, hh-api-setup, tests.js
scripts/
  lib/vacancy-core.js        canonical JS core (filterFull, dedupVacancies, checkFreshness, salary & helpers)
  filter-pipeline.js         Stage 2 deterministic CLI runner
  profile-store.js           atomic CLI store for data/profile.json
  notify.js                  macOS/console alert helper for CAPTCHA or fatal interrupts
data/                        (gitignored) personal profile, run journal, per-run JSONs, reports
```

---

## Installation & Setup

### Option A — Project workspace (works out of the box)

Clone and open this repository in Antigravity. `.agents/skills/job-hunter/` is already wired up so Antigravity discovers the `job-hunter` skill automatically.

### Option B — Global installation (use from any workspace)

Symlink the skill into your global Antigravity config directory:

```bash
mkdir -p ~/.gemini/config/skills
ln -sfn "$(pwd)/.agents/skills/job-hunter" ~/.gemini/config/skills/job-hunter
```

*(Note: when running from another workspace, keep `data/` inside the active workspace or pass `--profile /path/to/profile.json` to the CLI scripts.)*

---

## Usage

### First run (onboarding)

Type in Antigravity:
```text
Find me a job
```
The skill will initialize `data/profile.json`, run the security check, ask onboarding questions once, discover platforms/channels, and help you sign in inside Antigravity's persistent Chrome profile.

### Daily search

```text
Run job search
```

### Scheduled automatic runs

Use Antigravity's `/schedule` command (e.g., daily cron) to run the daily search automatically while keeping your persistent browser logins active.

### Creative opportunities (independent mode)

```text
Find open calls and residencies for digital art
```

### Run tests

```bash
node references/tests.js
```

---
---

# 🔍 Job Hunter — скилл для Antigravity (Gemini 4 Neon)

Универсальный скилл для автоматизации поиска работы, адаптированный под **Google Antigravity** и **Gemini 4 Neon**.  
Работает для любой профессии, любой страны, любого языка.

*(Адаптация оригинального скилла [blackasp/job-hunter-skill](https://github.com/blackasp/job-hunter-skill) от Mari под инфраструктуру Antigravity: встроенный браузер / Chrome DevTools MCP, детерминированный Node.js-пайплайн фильтрации, локальные Markdown-отчёты + артефакты и расписание `/schedule`.)*

---

## Что изменено под Antigravity / Neon

- **Автообнаружение скилла:** добавлена папка `.agents/skills/job-hunter/` (симлинки на корень без циклов), чтобы Antigravity сразу видел скилл в проекте.
- **Браузер вместо Claude in Chrome:** все упоминания `mcp__claude-in-chrome__*` и `anthropic-skills:chrome-browser` переведены на встроенного сабагента `browser` и/или `chrome-devtools` MCP.
- **Мультипрофили и изоляция данных:** независимые профили в `data/profiles/<id>/` (`main`, `side-gig`, `friend-anna`) со своей историей откликов, журналом запусков, CV и отчётами — профили никогда не смешиваются.
- **Поиск по конкретному CV (`modes/cv-intake.md`):** можно просто дать файл резюме (PDF/MD) или ссылку — агент сам извлечёт стек/роль, уточнит 4 пункта вместо 18, оценит совпадение вакансий с CV и выдаст готовый отчёт с черновиками сопроводительных писем. Для чужих CV (`--other`) в коде стоит жёсткая блокировка `execution_mode: "search_only"` (`auto_apply_count = 0`) — случайный отклик с твоего аккаунта невозможен.
- **Режим подработки / Part-time + стелс-защита:** пресет `--side-gig` (`engagement_type`, `exclude_full_time_only`, `max_hours_per_week`, `flexible_schedule`, параметры `employment=part&employment=project` для hh.ru и каталог контрактных площадок) + жёсткий фильтр `exclude_employers` в Pass 1, чтобы не откликнуться в свою текущую компанию.
- **Локальное хранилище вместо Claude Memory (`/areas/`):** все данные хранятся в gitignored-папке `data/` — работает внутри sandbox без лишних подтверждений и не попадает в Git.
- **Локальные Markdown-отчёты + артефакты вместо Claude Docs:** `modes/report.md` и `modes/creative.md` сохраняют отчёты локально и выводят их как Antigravity Artifacts с сохранением всех 7 обязательных секций.
- **Детерминированный Stage 2 без LLM:** `filterFull()`, `dedupVacancies()`, `checkFreshness()`, проверка зарплаты и тестовых заданий вынесены в единый модуль [scripts/lib/vacancy-core.js](scripts/lib/vacancy-core.js) и CLI [scripts/filter-pipeline.js](scripts/filter-pipeline.js) (ноль внешних npm-зависимостей, ноль потраченных токенов).
- **Атомарная запись откликов:** вместо `memory_append`/`memory_str_replace` и `window.__confirmedApplied` используется `node scripts/profile-store.js add-applied` и файл `data/runs/YYYY-MM-DD/applied.json`.
- **Уведомления и расписание:** вместо `PushNotification` — [scripts/notify.js](scripts/notify.js) (macOS notification с fallback в консоль); вместо Claude Code scheduled tasks — `/schedule` в Antigravity.

---

## Требования

| | |
|---|---|
| **Платформа** | Google Antigravity |
| **Модель** | Gemini 4 Neon (рекомендуется) |
| **Браузер** | Встроенный `browser`-сабагент Antigravity и/или плагин `chrome-devtools` (persistent Chrome-профиль для сохранённых логинов) |
| **Среда** | Node.js 18+ (без установки `npm`-пакетов) |

---

## Быстрый старт

1. Открой этот репозиторий в Antigravity (скилл подхватится автоматически из `.agents/skills/job-hunter/`).
2. Напиши в чате:
   ```text
   Найди мне работу
   ```
   Скилл создаст `data/profile.json`, проведёт проверку безопасности и короткий онбординг, после чего предложит один раз войти на нужные площадки в браузере Antigravity.
3. Для ежедневного запуска пиши:
   ```text
   Запусти поиск работы
   ```
   Или настрой ежедневный cron через команду `/schedule`.
4. Проверка автотестов ядра и CLI:
   ```bash
   node references/tests.js
   ```

---

## Ограничения и безопасность

- **Капчи никогда не обходятся:** при появлении капчи или HTTP 429 цикл откликов на этой площадке немедленно останавливается, задержки удваиваются на 7 дней, отправляется уведомление, а оставшиеся вакансии уходят в «Требуют ручного отклика».
- Вакансии с тестовым заданием не получают авто-отклик и попадают в ручной список.
- Пароли и токены никогда не запрашиваются в чате; вход выполняется пользователем напрямую в браузере.
- Папка `data/` добавлена в `.gitignore` — личные данные не попадут в репозиторий.

---

## Благодарности

Основано на [job-hunter-skill](https://github.com/blackasp/job-hunter-skill) (автор: [Mari / blackasp](https://github.com/blackasp)). См. [CHANGELOG.md](./CHANGELOG.md) для истории версий upstream.
