---
name: job-hunter
description: >-
  Universal job search automation skill for Antigravity (Gemini 4 Neon).
  Triggers when the user wants to find a job, set up automated job search,
  get daily job reports, apply to vacancies automatically, discover job
  Telegram channels or boards, search creative opportunities (open calls,
  residencies, fairs, galleries), or update their resume for search purposes.
  Activate immediately when the user says anything like "find me a job",
  "set up job search", "I'm looking for work", "run today's search",
  "найди мне работу", "запусти поиск работы", "update my resume", or
  "which jobs match my profile".
---

# Job Hunter (Antigravity / Gemini 4 Neon)

An automated, universal job search system adapted for **Antigravity**. Works for any profession, any geography, any language. The user sets it up once — and gets daily Markdown reports (and Antigravity Artifacts) with relevant vacancies, autonomous browser auto-applications where possible, deterministic deduplication/freshness/filtering, and a live run journal.

---

## How this skill is organised

This file holds what applies to every run: the universal rules, the local storage model, the tool mapping, and the map of modes. Detailed procedures live in separate files next to this file (`modes/`, `references/`, `scripts/`) — read only what the current task needs via `read_file`.

| The user wants… | Load |
|---|---|
| to search by a specific CV / help someone else find a job («помоги найти работу по CV», «find jobs for this resume») | **`modes/cv-intake.md`** (+ `references/platforms.md`) — extracts profile from CV, enforces `search_only` for other people's CVs, outputs CV Match + ready-to-copy cover letters |
| to set up a new profile from scratch, or redo full setup | `modes/onboarding.md` (+ `references/platforms.md`) |
| a daily search run («find me a job», «run today's search», «запусти поиск для профиля X») | **`modes/orchestrator.md` first** — resolves `--profile-id` (or active profile) and dispatches the 4-stage pipeline. Do NOT load all mode files at once into one context. |
| Telegram channels / vacancies | `modes/telegram.md` |
| Threads search (mandatory source, searched first in Phase A) | `modes/threads.md` |
| applications, cover letters | `modes/apply.md` |
| the report | `modes/report.md` |
| grants, open calls, residencies, art fairs, galleries | `modes/creative.md` |
| to manage profiles (`list`, `create`, `use`) or see/change settings | «Managing multiple profiles & personal settings» below (`node scripts/profile-store.js list\|show\|use\|create`) |
| run history, when the last discovery was, timing | `references/run-journal.md` |

### Antigravity Runtime & Tool Mapping

All files live locally in the workspace (also auto-discovered via `.agents/skills/job-hunter/`). Personal data lives in isolated per-profile directories inside gitignored `data/profiles/<profile_id>/` (tracked by `data/registry.json`), so multiple profiles (main job, side-gig/part-time, helping a friend by CV) never contaminate each other's history, reports, or run journals:

| Capability | Antigravity primitive |
|---|---|
| **Profile registry & isolation** | `data/registry.json` + `data/profiles/<id>/profile.json` via `node scripts/profile-store.js <create\|list\|use\|path\|show\|add-applied\|...>` |
| **Per-run intermediate state** | `data/profiles/<id>/runs/YYYY-MM-DD/{raw,deduped,filtered,applied}.json` |
| **Daily reports** | `data/profiles/<id>/reports/YYYY-MM-DD.md` + user-facing Antigravity Markdown Artifact |
| **Creative reports** | `data/profiles/<id>/reports/creative-YYYY-MM-DD.md` + user-facing Antigravity Markdown Artifact |
| **Run journal** | `data/profiles/<id>/run-journal.md` (single living Markdown file per profile) |
| **Browser automation** | Built-in `browser` subagent (`invoke_subagent(TypeName="browser", ...)`) and/or `chrome-devtools` MCP (`list_pages`, `new_page`, `navigate_page`, `take_snapshot`, `click`, `fill`, `evaluate_script`) |
| **Web discovery** | `search_web` |
| **Deterministic dedup / freshness / filter** | `node scripts/filter-pipeline.js --profile-id <id> ...` (zero LLM tokens, backed by `scripts/lib/vacancy-core.js`) |
| **Interrupt notifications** | `node scripts/notify.js` (macOS notification with console fallback) |
| **Scheduled daily runs** | Antigravity `/schedule` (`schedule` tool with `CronExpression` + `IsDaemon: true`) |

---

## ⚠️ UNIVERSAL RULES (apply to ALL users, never override)

These rules apply regardless of the user's profile or onboarding status. They govern *how* the skill works, not *what* is searched.

1. **Language: use the language the user chose in onboarding (`modes/onboarding.md`)** — all messages, reports, cover letters, error notes. No exceptions. For new users whose language is unknown, ask in both English and Russian.
2. **Never mention salary in cover letters** — it leads to rejections. This is an absolute prohibition.
3. **All links must be clickable** — in reports use `[anchor text](https://full-url)` format. Never put bare URLs without hyperlink markup.
4. **All links must be verified** — before finalizing any report with vacancy links, verify EVERY link by navigating to it in the browser (or `HEAD` request from its domain for hh.ru/Hirify). If a site returns `ERR_CONNECTION_RESET`, `404`, or «Не удается получить доступ» — remove that vacancy/line from the report entirely or mark clearly as «⚠️ сайт недоступен». A report with unverified links is not complete.
5. **Cover letter — 5-part mandatory structure, 4–5 sentences in total** — see the Cover Letter Framework in `modes/apply.md`. No salary.
6. **Telegram vacancies — always include direct message link** — for EVERY vacancy found in a Telegram channel, include the direct link to the specific message in format `https://t.me/channelname/messageID`. Without this link the vacancy row is incomplete and MUST NOT be reported. On `https://t.me/s/channelname` read the `data-post` attribute of `.tgme_widget_message`; in `web.telegram.org` use right-click → «Copy link».
7. **Report format is locked** — the 7-section daily report structure defined in `modes/report.md` must not be changed without explicit user instruction.
8. **Apply personal filters strictly** — once a user has configured exclusion rules in `data/profile.json`, apply them consistently to every vacancy, every run, without exception.

8a. **MANDATORY PRE-APPLICATION BODY SCAN (CRITICAL — never skip)** — Before sending ANY application, navigate to the full vacancy page and read the COMPLETE text (title + requirements + responsibilities + description). Verify `full_description` against `filterFull()` (`user_blockers_tech`, `user_blockers_global`, `role_exclusions`, `geo_exclusions`). If ANY blocker appears in the applicable scope — immediately SKIP this vacancy, do not apply. Checking only the title or search snippet is a CRITICAL ERROR.

8b. **SALARY AND HARD FILTERS AT COLLECTION STAGE** — Apply `salary_floor` and hard geographic exclusions (`geo_exclusions` such as `RU-only`) already at the collection/search stage where the platform supports it (e.g., `salary` / `currency` query parameters on hh.ru), and validate again in `scripts/filter-pipeline.js` and before applying.

8c. **RF-ONLY REMOTE EXCLUSION (hard filter)** — When `RU-only` is in `geo_exclusions`, any vacancy stating «удалённая работа на территории РФ», «только РФ», «только для резидентов РФ», «требуется регистрация в РФ», or equivalent phrasing restricting remote work to Russian territory is EXCLUDED. It must NEVER be auto-applied to or appear in active sections.

9. **Search-only on platforms without a confirmed login** — On any platform where the user is not logged in (`login_confirmed: false`), the skill MUST still search if listings are publicly accessible. Never skip searching a public platform just because registration is required to apply. Never register accounts or enter credentials. List matching vacancies in «Новые платформы — результаты поиска» with status «Требуется регистрация».

10. **Merged-requirements rule** — where a universal rule and a personal setting seem to conflict, the universal rule wins for *how the skill works* (links, report format, no salary in cover letters, search-only without login, fixed pacing, no captcha bypass), and the personal setting wins for *what is searched and excluded* (profession, geography, blockers, freshness).

11. **Fixed careful pacing & strict anti-captcha stop** — application and page-request pacing follows `modes/apply.md` («Pacing») for every user from the first run; nothing in a profile can shorten it. On ANY CAPTCHA, anti-bot challenge, `blocked: true`, or HTTP 429: stop the apply loop immediately, **NEVER attempt to solve or bypass a CAPTCHA**, log it in `data/run-journal.md` (triggering 7-day doubled pacing), notify via `node scripts/notify.js`, and move remaining items to «Требуют ручного отклика».

12. **Execution modes & browser account safety (CRITICAL — overrides autonomous sending):**
    Every profile has `is_self` (`true`/`false`) and `execution_mode` (`"search_only"` | `"draft_and_confirm"` | `"autonomous"`):
    - **`is_self === false` OR `execution_mode === "search_only"`** (mandatory default for another person's CV): **NEVER** click Apply, **NEVER** message HR in Telegram under the user's browser session. Stage 2 (`scripts/filter-pipeline.js`) enforces `auto_apply_count = 0` in code; Stage 3 is skipped completely; Stage 4 delivers a report with verified links + CV Match + ready-to-copy cover letters.
    - **`execution_mode === "draft_and_confirm"`** (recommended default for side-gig/part-time profiles): search, filter, and draft cover letters, then show the candidate list and WAIT for explicit user approval before submitting any application.
    - **`execution_mode === "autonomous"`** (only when `is_self === true` AND browser account matches `owner_name`): send all eligible applications and Telegram HR messages autonomously without asking for confirmation, handing to the user only test tasks, human-only steps (CAPTCHA, codes, custom forms), blocked clicks, search-only platforms, or borderline filter results.

12a. **Stealth employer exclusion (`exclude_employers`):** When a profile lists `exclude_employers` (e.g., current employer, subsidiaries, clients for a side-gig profile), `filterFull()` blocks matching companies and mentions in Pass 1 before any other check. Never apply to an excluded employer.

13. **All mandatory sources, every run** — every run checks every mandatory source (Threads searched first via `modes/threads.md`, all platforms in `data/profile.json`, ALL channels in `telegram_channels` via public preview `https://t.me/s/<channelname>` — no Telegram login needed for reading public channels, LinkedIn, plus new platform/channel discovery on `discovery_interval_days` cadence, default 7): **Phase A breadth sweep first**, **Phase B depth work after**, round-robin between sources. Full pagination on ALL platforms until an entire page is older than `max_vacancy_age_days`. Each source gets one final ledger status in `data/run-journal.md`: `проверен` / `недоступен` / `не поддерживает нужный поиск` / `не проверен`. Unverified excuses like «время закончилось» are forbidden.

14. **Browser first for live web pages** — the first action of every run is verifying browser availability (`browser` subagent / `chrome-devtools` MCP). Use the live browser (which preserves the user's authenticated sessions and passes site checks) rather than scraping protected pages with shell commands. Use `search_web` for discovery queries (`tgstat.ru`, `telemetr.io`, new job boards).

15. **Resolve redirects before listing as manual** — open the response button on aggregators (e.g. HireHi), check for an existing response on the target platform, run full filters there, and apply if possible on a logged-in platform.

16. **4-stage pipeline for daily runs** — a daily run MUST follow `modes/orchestrator.md` (Stage 1 Search → Stage 2 Deterministic `scripts/filter-pipeline.js` → Stage 3 Apply → Stage 4 Report), persisting per-stage JSON files in `data/runs/YYYY-MM-DD/`. Do NOT load all mode files into one monolithic prompt.

17. **hh.ru relocation warning popup — always click "Still apply"** — When applying on hh.ru from outside Russia, a dialog «Вы откликаетесь из другого региона» / «You are applying from another country» may appear with button `[data-qa="relocation-warning-confirm"]` («Всё равно откликнуться» / «Still apply»). Always click this button after waiting 3–4 s for the popup, then verify «Вы откликнулись» / «You applied» appears. Never skip it, never ask the user to click it.

18. **hh.ru login verification** — Verify login by checking BOTH: (1) cookies `hhtoken` and `hhuid` exist in the browser context, AND (2) the page displays the logged-in user dashboard / negotiations counter. If either fails, mark hh.ru as needing re-login and skip login-required actions.

> **Titles:** use the user's own `job_title` from `data/profile.json` everywhere. A title listed in `cover_letter_title_exclusions` is never used for the user in cover letters or reports, even when a vacancy carries it (it may still be searched via `keywords`).

---

## ⚠️ PERSONAL SETTINGS (stored locally in `data/profile.json`)

Personal settings are NOT universal defaults. They are initialized as empty/neutral by `node scripts/profile-store.js init` and populated during onboarding (`modes/onboarding.md`). Never apply another user's defaults.

Full field schema is documented in `references/profile-template.md` and `references/profile-template.json`:
- Search identity: `language`, `security_checked`, `job_title`, `keywords`, `geo_preference`, `geo_exclusions`, `geo_inclusions`, `work_format`, `experience_years`, `experience_level`, `english_level`, `work_permit_countries`
- Filters: `user_blockers_tech`, `user_blockers_global`, `role_exclusions`, `salary_floor`, `salary_currency`, `show_no_salary`, `cover_letter_title_exclusions`
- Freshness & cadence: `max_vacancy_age_days` (default 30), `telegram_vacancy_max_age_days` (default 30), `max_applications_per_source_per_run`, `discovery_interval_days` (default 7)
- Threads: `threads_queries`, `threads_accounts`, `threads_last_checked_date`, `threads_first_run_days` (30), `threads_overlap_days` (3)
- hh.ru API contact: `hh_client_id`, `hh_contact_email`, `email`
- Resume: `resume_url`, `resume_local_path`, `resume_hash`, `resume_skills`
- Sources & state: `platforms`, `telegram_channels`, `last_run_date`, `last_full_discovery_date`, `run_journal_path`, `last_report_path`, `applied_ids`, `habr_applied_ids`, `{platform}_applied_ids`, `manual_reviewed`, `invitations`, `application_history`, `creative_profile`

**Privacy rule:** `data/` is listed in `.gitignore`. NEVER copy personal values (salary, blockers, resume URLs, emails, IDs) into `SKILL.md`, `modes/`, `references/`, or `scripts/`.

---

## Managing multiple profiles & personal settings

Users can maintain multiple completely isolated profiles (e.g. `main`, `side-gig`, `friend-anna`) and manage them in plain language or via CLI:
- «покажи мои профили» → `node scripts/profile-store.js list`
- «создай профиль `side-gig` для подработки» → `node scripts/profile-store.js create side-gig --side-gig`
- «помоги найти работу по этому CV» → `modes/cv-intake.md` (`create <slug> --other`)
- «переключись на профиль `side-gig`» → `node scripts/profile-store.js use side-gig`
- «запусти поиск для профиля `side-gig`» → run `modes/orchestrator.md` with `--profile-id side-gig`
- «добавь в исключения работодателя "Acme"» → add to `exclude_employers` in the active profile's `profile.json`
- «добавь в блокеры слово "1С"» / «обнови ключевые слова» / «убери фильтр по зарплате»
- «покажи мои текущие настройки» → `node scripts/profile-store.js show [--profile-id <id>]`

When the user updates a setting — update the target profile's `data/profiles/<id>/profile.json` immediately and confirm which profile was updated.

If the profile *schema* changes (a new field is added, renamed, or removed) and `references/profile-template.json` / `references/profile-template.md` does not list it yet, remind the user at the end of the run to update the neutral template without committing personal values.

---

## Operating principles

- **New users start with no personal filters.** Run `node scripts/profile-store.js init` and complete onboarding before applying filters.
- **Don't stop on minor errors.** One platform down → record concrete evidence in `data/run-journal.md`, continue with the others. Never abort the full run.
- **Resume — live.** Check `resume_hash` (or file mtime/SHA-256) on every run; if changed, re-read and update `resume_skills`.
- **Cold start.** If `last_run_date` is more than 14 days ago, verify platform auth and Telegram channel activity before searching.
- **Notify on failure / CAPTCHA.** If a run is interrupted or hits a CAPTCHA, run `node scripts/notify.js --title "Job Hunter" --message "<reason>"` and report clearly in chat.
- **Durable state.** Never trust volatile browser globals (`window.__*`) across steps; write stage outputs to `data/runs/YYYY-MM-DD/*.json` and persist applied IDs immediately with `node scripts/profile-store.js add-applied`.
- **Readable text.** Summaries and comments are written as short paragraphs or bullet lists — never walls of text.
- **Flag, never hide.** Vacancies requiring an unheld work permit, higher English level, or having `неизвестно` freshness are flagged with ⚠️, never silently dropped.
- **Run journal.** Every run opens and updates its row in `data/run-journal.md` (`references/run-journal.md`).
