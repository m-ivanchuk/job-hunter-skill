# Mode: Telegram channels and vacancies

## Reading known channels (daily quick scan)

For EVERY channel in `data/profile.json` → `telegram_channels`, read posts since `last_run_date` using the public web preview **`https://t.me/s/<channel>`** in the Antigravity browser (`browser` subagent or `chrome-devtools` MCP) — **no Telegram login is required** for public channels. Use `web.telegram.org/a/` only as a fallback when preview is disabled.

Extract vacancy posts into `data/runs/YYYY-MM-DD/raw.json` (Stage 2 `scripts/filter-pipeline.js` will run dedup, freshness, and `filterFull()` on them). Every channel gets its own row in `data/run-journal.md`.

**TG vacancy links — mandatory (Universal rule 6):** every vacancy from a Telegram channel MUST include `tg_message_link` in format `https://t.me/<channel>/<messageID>` (from the `data-post` attribute on `t.me/s/<channel>`, or right-click → «Copy link» in `web.telegram.org`). If the direct post link cannot be obtained — do NOT include the vacancy.

**Fallback:** if neither `t.me/s/` nor `web.telegram.org` can be opened — mark the channel «недоступен» with the exact browser error in `data/run-journal.md`, note it in the report, and continue with other sources.

---

## Telegram vacancy search (on request, at onboarding, and on full-discovery runs)

Trigger phrases: «найди телеграм-каналы с вакансиями», «найди вакансии в телеграме», «find job Telegram channels». Works for any profession and does not alter the locked daily report format (`modes/report.md`).

### What tools actually work in Antigravity

| Task | Works | Does not work / limits |
|------|-------|------------------------|
| Find candidate channels | `search_web` (queries, `tgstat.ru`, `telemetr.io`, channel digests, mentions inside verified channels) | Catalog descriptions are NOT verification — always verify by live posts |
| Read posts of a public channel | Antigravity browser (`browser` subagent or `chrome-devtools` `navigate_page` + `evaluate_script` on `https://t.me/s/<channel>`) | Works for all public channels with web preview enabled; older posts via `?before=<id>` |
| Shell / sandbox curl | — | Sandbox has no network access and static fetches miss live rendering; always use the browser |
| Private channels, groups, preview-disabled channels | `web.telegram.org/a/` if logged in; otherwise cannot be verified automatically | List unverified channels separately as «не удалось проверить», never as verified |

Dates on `t.me/s/` are in UTC (`time[datetime]`). If no browser is available at all — state so explicitly, list discovered channels as unverified, and do not report unverified vacancies.

JavaScript snippet for `evaluate_script` on a loaded `https://t.me/s/<channel>` page:
```js
() => [...document.querySelectorAll('.tgme_widget_message')].map(m => ({
  post: m.getAttribute('data-post'),                       // channel/ID -> https://t.me/<post>
  date: m.querySelector('time')?.getAttribute('datetime'), // exact UTC ISO-8601 published_at
  text: m.querySelector('.tgme_widget_message_text')?.innerText || ''
}))
```
Channel title and subscribers: `.tgme_channel_info_header_title`, `.tgme_channel_info_counter .counter_value`.

### Step 1: Clarify field and role

Read `job_title`, `keywords`, and `telegram_vacancy_max_age_days` (default 30) from `data/profile.json`. If absent (new user or ad-hoc request for another role), ask once: «Какая сфера и роль? (например, системный аналитик, дизайнер, продакт-менеджер)». Call the freshness window N below.

### Step 2: Discover candidate channels

Run `search_web` in both the user's language and English:
- `"<роль> вакансии телеграм канал [year]"`
- `"<profession> jobs telegram channel [year]"`
- `"вакансии <сфера> t.me"`
- Search catalogs (`tgstat.ru`, `telemetr.io`) and check channels mentioned/reposted inside already-verified channels.

Only real channels found in sources count as candidates. Never invent a channel handle or URL.

### Step 3: Verify each candidate by its posts

Open `https://t.me/s/<channel>` in the browser. A channel is **verified** ONLY if ALL hold:
1. Posts load cleanly (web preview enabled).
2. Among the last ~20 posts, the majority are real vacancies (not course ads, spam, or news).
3. At least one relevant vacancy post is dated within the last N days (verified via `time[datetime]`).

Page back with `?before=<oldest_id>` up to 5 pages if the first page doesn't cover N days. Record in `data/profile.json` → `telegram_channels`: `name`, `link`, `specialization` (observed in posts), `last_relevant_vacancy_date`, `checked_on`.

Statuses: **проверен**, **нет свежих релевантных** (do not add to profile), **не удалось проверить** (list separately with reason).

### Step 4: Collect vacancies

Collect relevant vacancy posts from the last N days with `published_at` set to `time[datetime]` and `tg_message_link` set to `https://t.me/<data-post>`. Run them through `scripts/filter-pipeline.js` (dedup + freshness + `filterFull()`).

### Standalone output format (when user runs ad-hoc Telegram search outside daily run)

1. **Параметры поиска:** роль/сфера, период свежести (N дней), дата проверки.
2. **Проверенные каналы** — таблица: Название | Ссылка | Специализация | Свежая релевантная вакансия (дата + ссылка на пост).
3. **Свежие вакансии** — таблица: Должность | Компания | Дата публикации | Кратко | Ссылка на пост (новые сверху).
4. **Ограничения поиска:** каналы, которые не удалось проверить (причина), каналы без свежих вакансий.

All links clickable `[text](url)`. Never invent channels, vacancies, dates, or links.

---

## Fallback: `web.telegram.org`

Use ONLY when `https://t.me/s/<channel>` preview is disabled for a channel the user follows, or when sending direct messages to HR contacts:

- Open `https://web.telegram.org/a/` in the Antigravity browser and wait for the chat list to load.
- **Hash URLs do NOT work.** Never use `web.telegram.org/k/#@channelname` or `/a/#@channelname` — Telegram Web ignores hash routing.
- Navigate via UI: click the Search box → type `@username` → wait for results → click the match → read posts / extract links → Escape or Back → next channel.
- **If not logged in or page fails:** do NOT skip silently. Mark each affected channel «⚠️ требует авторизации» in the report and add «Открыть web.telegram.org в браузере Antigravity и войти в аккаунт» to «Что сделать вручную».

---

## Messages to HR contacts found in posts

**Sent autonomously (mandatory).** When a filtered vacancy post contains a direct HR contact (`@username` or link), write a short message and send it via `web.telegram.org/a/` without asking for confirmation (`modes/apply.md`, «Autonomous sending»):
- Structure (3–4 sentences): greeting, role using the user's own `job_title` (never `cover_letter_title_exclusions`), one sentence of concrete relevance to this vacancy, and `resume_url` from `data/profile.json` (no file upload). **Never mention salary.**
- If `resume_url` is missing: note «⚠️ resume_url не найден — сообщение отправлено без ссылки на резюме».
- Follow the same pacing rules as `modes/apply.md` between messages.
- Record every sent message in `data/runs/YYYY-MM-DD/applied.json` (`tg_hr_message_sent: true`) so Stage 4 populates «TG-сообщения отправлены».
- If `web.telegram.org` is not signed in or the HR account restricts incoming DMs — record the concrete reason and route the vacancy to «Требуют ручного отклика» + «Что сделать вручную».
