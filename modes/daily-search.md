# Mode: daily search run (Stage 1 — Search)

## Daily search run

Order of the whole run (`modes/orchestrator.md`):
Step 0 browser check + journal + source ledger → Step 0a salary threshold → Step 1 resume check → **Phase A: breadth sweep of EVERY mandatory source** (Threads → Step 2a known platforms → Step 2b Telegram → Step 2c new platforms/channels → Step 4 LinkedIn) → **Phase B: depth** (reading full vacancy descriptions round-robin) → save `data/runs/YYYY-MM-DD/raw.json` → Stage 2 deterministic `scripts/filter-pipeline.js` → Stage 3 `modes/apply.md` → Stage 4 `modes/report.md` → final journal entry.

### Why this order (root cause of skipped sources)

Previously, putting hh.ru first and running description fetching + applying before touching the next platform allowed one large board (hundreds of vacancies) to consume the entire session while leaving other sources untouched and unlogged. The Phase A / Phase B split + live source ledger prevents any single source from starving the others.

### Mandatory sources and the source ledger (every run)

**Mandatory sources** = **Threads** (`modes/threads.md`) **plus** every platform in `data/profile.json` → `platforms` (hh.ru and its country domains, Geekjob, Habr Career, GetMatch, Hirify, LinkedIn, jobtoo, talent-move, and any other saved platform, including search-only ones) **plus** every channel in `telegram_channels` **plus** discovery of new platforms and channels (Steps 2b, 2c).

**Source ledger.** At Step 0 open today's row in `data/run-journal.md` (`references/run-journal.md`) with one ledger line per mandatory source, status «не начат». Update each row right after its source is processed (not at the end of the run). Allowed final statuses — exactly these four:

| Status | Meaning | Required in the row |
|---|---|---|
| проверен | the search was actually executed for the profile keywords | pages / posts read, vacancies seen, vacancies that passed filters |
| недоступен | the source could not be opened or searched | concrete evidence: URL, HTTP status or browser error text, timestamp |
| не поддерживает нужный поиск | opened, but no way to search by role / remote / date | what exactly is missing on the page |
| не проверен | the search was not executed | concrete reason (see «Confirmed reasons») and what is needed to continue |

«Проверен» without executed search steps and numbers is not allowed.

**Confirmed reasons (the only ones allowed).** A skip or stop must be backed by something observed in the session: an error message or HTTP status, a CAPTCHA or login wall, a block (`blocked: true`, HTTP 429), a missing login, a tool absent from the session, a scheduled discovery cadence not yet due, a quoted tool/error limit, or an explicit user instruction. «Время закончилось», «не хватило времени», «слишком долго», «контекст закончился» without a quoted error are forbidden.

**Run order rules (mandatory):**
1. **Phase A first.** Sweep Threads first (fastest source, `modes/threads.md`), then all other mandatory sources before doing deep description reading on any of them. In Phase A collect only list/search cards (title, company, URL, date, salary snippet, work format) within `max_vacancy_age_days`. Do **not** open every description or apply yet.
2. **One source never blocks the others.** A source with many pages or a source that is unreachable / shows a login wall / CAPTCHA gets its ledger row and the run moves immediately to the next source.
3. **Round-robin in Phase B.** Fetch full vacancy descriptions in rounds (batches of up to 20 candidates per source, then next source) so a platform with hundreds of vacancies cannot starve smaller boards. Save `raw.json` incrementally if the list is large.
4. **Per-run cap on applications (`max_applications_per_source_per_run`).** Limits only sending in Stage 3 (newest first, round-robin); every source is still swept, fetched, and filtered in full. Leftover eligible vacancies are noted in `data/run-journal.md` as «отложено по лимиту откликов (N шт.)» with links, not moved to the manual table.
5. **No unfinished ledger.** Before handing off `raw.json`, every ledger row must have one of the four final statuses.

### Source statuses in the report

The one-line summary of the report (`modes/report.md`) lists the status of every mandatory source, e.g. «hh.ru: проверен (5 стр., 431/32); Geekjob: недоступен (ERR_CONNECTION_RESET, 18:12); Hirify: не проверен (нет входа, нужен вход)». Every «недоступен» / «не проверен» source is also listed in «Что сделать вручную» with the exact action needed.

**Before starting:** check `last_run_date` in `data/profile.json`. If it equals today's date AND `data/reports/YYYY-MM-DD.md` is already complete — ask the user: «Поиск уже был запущен сегодня. Запустить снова?» Do not re-run automatically. (If a previous run today was interrupted mid-way, follow recovery steps in `modes/orchestrator.md` instead.)

**Cold start check:** if `last_run_date` is more than 14 days ago — notify the user: «Последний запуск был [дата]. Некоторые платформы могут требовать повторной авторизации.» Verify login on each platform first and run a full discovery (Steps 2b + 2c) before searching.

---

### Step 0: Browser check + open run journal

1. **Browser availability check (first action).** Almost every job board and Telegram preview needs the live Chrome browser (Antigravity's `browser` subagent via `invoke_subagent(TypeName="browser", ...)` or `chrome-devtools` MCP `list_pages`). Verify that the browser is reachable right away.
   - If the browser is unavailable: state clearly at the top of the report and in chat «браузер недоступен — нет сессий и cookie, платформы с авторизацией не проверены», continue with public discovery via `search_web` where possible, and mark browser-dependent sources «не проверен — нет браузера» in the ledger.
   - Note for unattended runs: when scheduling daily runs via `/schedule`, ensure the Antigravity browser / Chrome DevTools profile has active saved logins.
2. **Open `data/run-journal.md`.** If the file does not exist yet, create it immediately (see `references/run-journal.md`) and ensure `run_journal_path` in `data/profile.json` is `"data/run-journal.md"`. Record the real start timestamp, check `last_run_date` and `last_full_discovery_date` to decide between quick scan and full discovery, and add today's source ledger with all rows set to «не начат».

### Step 0a: Salary threshold for this run

If `data/profile.json` has `salary_floor: null` (unset) and this is an interactive run, ask the user ONCE at the start: «Минимальный порог зарплаты для этого поиска? (можно в рублях, долларах или евро, или «без порога»)». Use the answer for this run only (or save to `data/profile.json` if the user asks). In unattended `/schedule` runs, proceed with the value already in `data/profile.json`.

### Step 1: Resume check

Read `resume_local_path` (if set) or `resume_url` from `data/profile.json`. Compare SHA-256 hash (`shasum -a 256 <file>`) with `resume_hash`. If changed — re-read the resume, update `resume_hash` and `resume_skills` in `data/profile.json`, and note at the top of the report: «📄 Резюме обновлено — новые навыки применены к поиску.»

---

### Step 2: Platform search

#### Step 2a — Search known platforms (Phase A: list pages only)

For each platform in `data/profile.json` → `platforms` (priority order), one after another:
1. Open in Antigravity browser (`browser` subagent or `chrome-devtools` MCP) using saved sessions.
2. Apply search filters dynamically from `data/profile.json` (`keywords`, `work_format`, `salary_floor` where supported). **Sort by publication date, newest first**, so the freshness stop condition works.
3. **Collect ALL pages — never stop at page 1.** Iterate through every page until a whole page contains only vacancies older than `max_vacancy_age_days` (default 30). Technical stops only: HTTP 429 / rate limit (pause 60 s, retry once, then stop that platform), CAPTCHA (stop that platform immediately, never bypass), or last page reached.
4. Per-platform pagination patterns:
   - **hh.ru:** `&page=N` (0-indexed). Total from `HH-Lux-InitialState` → `vacancySearchResult.totalResults`, 20 per page.
   - **getmatch.ru:** scroll or `?page=N`; click «Показать ещё» / next until gone.
   - **geekjob.ru:** `?page=N` (1-indexed); follow «Следующая».
   - **career.habr.com:** `?page=N` (1-indexed); total count in page header.
   - **hirify.me:** scroll / «Load more» until gone.
   - **jobtoo.ru / talent-move.ru:** follow next-page links.
   - **LinkedIn:** scroll feed or click «Next».
   - **Other platforms:** look for «Next», «Следующая», «Показать ещё», «Load more», or `?page=N`.
   - Respect browsing pacing: 4–8 s random delay between result pages (`modes/apply.md`, «Pacing»).
5. Set `discovered_at: new Date().toISOString()` on every collected item; keep `published_at` / `posted_date` strictly from the platform's own publication date (never substitute `discovered_at`).
6. Skip silently any vacancy ID already listed in `manual_reviewed`, `applied_ids`, `habr_applied_ids`, or any `{platform}_applied_ids` in `data/profile.json` (Stage 2 `scripts/filter-pipeline.js` also enforces this as a safety net).
7. Platforms with `login_confirmed: false` are still searched if publicly accessible (search-only, Universal rule 9). Mark collected items `"requires_registration": true`.
8. If a browser page hits a login wall — do NOT abort the run. Record «не проверен — требуется авторизация» in the ledger, add to «Что сделать вручную», and continue to the next source.
9. Update the platform's ledger row in `data/run-journal.md` immediately: status and `[Platform]: N страниц, M вакансий проверено`.

#### Step 2b — Telegram channels (every run, BEFORE web search for new platforms)

- **Quick scan (every run):** Read new posts since `last_run_date` for ALL channels listed in `data/profile.json` → `telegram_channels` via `https://t.me/s/<channel>` in the browser (`modes/telegram.md`). Every channel gets a ledger entry. Extract `data-post` for the mandatory `tg_message_link` (`https://t.me/<channel>/<id>`).
- **Full discovery (when `last_full_discovery_date` is empty or older than `discovery_interval_days` — default 7 — or requested by user, or quick scan failed):** Run the discovery & post-verification steps in `modes/telegram.md` using `search_web` + browser verification on `t.me/s/`. Add newly verified channels to `data/profile.json` → `telegram_channels` and report them in «Список новых платформ этого запуска».

#### Step 2c — Web search for new platforms (on full-discovery runs, every `discovery_interval_days`)

Between full-discovery runs, set the discovery ledger row to `не проверен — по графику, следующая полная проверка [дата]` (confirmed cadence reason). On due runs, execute `search_web` queries adapted from `job_title` and `keywords`:
```text
"[profession] jobs remote [current year]" site:reddit.com OR site:news.ycombinator.com
"[profession] job board [current year]"
"best sites [profession] remote jobs [current year]"
"[profession] вакансии удалённо [current year] сайты"
```

For each newly discovered platform not already in `data/profile.json` → `platforms`:
- Open in browser, search by `keywords`.
- Mark matching vacancies `"requires_registration": true` and `"is_new_platform": true` (do NOT apply or register).
- If relevant vacancies exist, list them in «Новые платформы — результаты поиска» (status «Требуется регистрация») and add the platform to `data/profile.json` after the report.
- Update `last_full_discovery_date` via `node scripts/profile-store.js set-date --field last_full_discovery_date`.

---

### hh.ru-specific checks (apply when searching hh.ru)

1. **`HH-User-Agent` (mandatory for REST API requests):**
   All direct API calls to `api.hh.ru` must include `HH-User-Agent: JobHunterSkill/1.0 (<hh_contact_email>)` (see `references/hh-api-setup.md` and `buildHhUserAgent()` in `scripts/lib/vacancy-core.js`). Without it, hh.ru returns HTTP 403 `blacklisted user-agent`.
2. **Page state vs REST API field mapping (`HH-Lux-InitialState`):**
   - Vacancy ID: `v.vacancyId` (InitialState) or `v.id` (API)
   - Company name: `v.company?.name || v.company?.visibleName || v.employer?.name`
   - Salary object: `v.compensation` (InitialState) or `v.salary` (API)
   - Currency code: `c.currencyCode || c.currency?.code || c.currency || 'RUR'`
   - Salary mode: `typeof c.mode === 'object' ? c.mode.$ : (c.mode || 'MONTH')`
   - Publication date: `new Date(v.publicationTime?.$ || v.publicationTime?.['@timestamp'] * 1000)` (`@timestamp` is in seconds, not ms!)
   - Work schedule (remote): `v['@workSchedule'] === 'remote'` (or `v.schedule?.id === 'remote'`)
3. **Title-only NAME-syntax search URL:**
   Use `buildHhSearchUrl(profile, page)` from `scripts/lib/vacancy-core.js`:
   `https://hh.ru/search/vacancy?text=NAME%3A(<kw1>+OR+<kw2>)&work_format=REMOTE&order_by=publication_time&page=N`
   Add `&salary=<salary_floor>&currency=<salary_currency>` when `salary_floor` is configured (Universal rule 8b).
4. **Previously applied check:**
   Before collecting/applying on hh.ru, open `https://hh.ru/applicant/negotiations?filter=all` in the browser and read `[data-initial-state]` from DOM to collect already-applied vacancy IDs (and any interview invitations received in the last 60 days). If parsing fails, log a warning in `data/run-journal.md` and continue using `applied_ids` from `data/profile.json`.
5. **User name:**
   Read the user's real first name from the logged-in hh.ru profile / `api.hh.ru/me` (`me.first_name`). Never invent or guess it.
6. **Login verification (Universal rule 18):**
   Verify both `hhtoken`/`hhuid` cookies AND the visible logged-in dashboard element before treating hh.ru as authenticated.

---

### Step 4: LinkedIn search (mandatory source, Phase A)

LinkedIn has its own mandatory ledger row. Without a login or if blocked by an auth wall, mark «не проверен — требуется авторизация» with the observed page text and continue. When logged in, search:
- LinkedIn Jobs with profile `keywords` and Remote filter, sorted by Most Recent.
- HR posts with hashtags (`#hiring #vacancy #openrole #вакансия #открытавакансия`) + `keywords`.
- Capture direct vacancy URLs, not just company homepages.

---

## Resume update (on demand)

Trigger: user says «update resume», «обнови резюме», or provides a new file/link.
1. Read new file via `read_file` (or URL via browser).
2. Compute new SHA-256 hash, diff extracted skills against `resume_skills` in `data/profile.json`.
3. Update `resume_hash`, `resume_skills`, `resume_local_path` / `resume_url` in `data/profile.json`.
4. Confirm in user's language: «Резюме обновлено. Новые навыки [список] применены к поиску.»

---

## Source expansion (full discovery)

On `discovery_interval_days` (default 7) or on explicit user request («найди новые каналы / площадки»):
- Re-verify existing Telegram channels per `modes/telegram.md` (remove inactive ones with no relevant vacancy in `telegram_vacancy_max_age_days`).
- Discover new channels via `search_web` (`tgstat.ru`, `telemetr.io`, digests) and verify by live posts.
- Run expanded `search_web` queries in BOTH the user's language and English for niche boards and aggregators.
- Check each new platform in browser, verify language & work-permit fit, update `data/profile.json` → `platforms`, and summarize in report: «Источники обновлены: добавлено N, удалено N, проверено N».

---

## ⛔ Stage 1 (Search) — Exit checklist

Before writing `data/runs/YYYY-MM-DD/raw.json` and handing off to Stage 2 (`scripts/filter-pipeline.js`), verify ALL:

- [ ] Every mandatory source has a ledger row in `data/run-journal.md` with a final status (`проверен` / `недоступен` / `не поддерживает нужный поиск` / `не проверен`)
- [ ] No source is marked «проверен» unless a search query was actually executed on it
- [ ] Threads was searched FIRST, before any job platform
- [ ] Phase A breadth sweep finished across ALL sources before Phase B full-description fetching began
- [ ] Every item in `raw.json` has `id`, `platform`, `title`, `company`, `url`, `discovered_at`, `published_at` (or `null`, NEVER copied from `discovered_at`), `work_format`, and `full_description` (fetched in Phase B for candidates)
- [ ] Every Telegram item has `tg_message_link` (`https://t.me/<ch>/<id>`) — items without it are dropped
- [ ] All direct `api.hh.ru` requests included `HH-User-Agent` from `data/profile.json`
- [ ] `data/runs/YYYY-MM-DD/raw.json` is written and valid JSON
