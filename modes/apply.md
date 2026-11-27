# Mode: applications and cover letters (Stage 3 — Apply)

## Auto-applications & Execution Mode Guard

**CRITICAL SAFETY CHECK BEFORE ANY CLICK OR MESSAGE:**
Check `is_self`, `owner_name`, and `execution_mode` in `data/profiles/<id>/profile.json`:
1. **`is_self === false` OR `execution_mode === "search_only"`** → **ABORT Stage 3 immediately.** Never click Apply and never message HR in Telegram (prevents accidentally applying for another person's CV under your own browser account). Route all passed vacancies to Stage 4 with ready-to-copy cover letters (`modes/cv-intake.md`).
2. **`execution_mode === "draft_and_confirm"`** (default for side-gig / part-time profiles) → Do NOT click Submit yet. Draft cover letters for eligible vacancies, present a concise numbered shortlist (company, role, clickable URL, draft letter), and **wait for the user's explicit confirmation** (e.g. «отправляй всё» or «отправь 1, 3, 4») before clicking Apply.
3. **`execution_mode === "autonomous"`** (only when `is_self === true`) → Before the first application on a platform, verify that the logged-in browser profile matches `profile.owner_name` (if mismatched — STOP and warn the user). Then send autonomously without asking for confirmation.

**Only on platforms with a confirmed login (`login_confirmed: true`).** Vacancies on search-only platforms (`login_confirmed: false`, Universal rule 9) stay in «Новые платформы — результаты поиска» with status «Требуется регистрация».

### Autonomous sending (when `execution_mode === "autonomous"` and `is_self === true`)

**Everything that can be sent without the user is sent without the user** — in interactive and `/schedule` runs alike:
- **Do not ask for confirmation of the list.** Every vacancy from `data/runs/YYYY-MM-DD/filtered.json` with `filter_passed: true && needs_manual: false && blocked: false` is applied to with a tailored 5-part cover letter wherever the platform provides a cover-letter field.
- **Telegram:** when a filtered vacancy post contains a direct HR contact (`@username` or link), write the message (with `resume_url`) and send it via `web.telegram.org` (`modes/telegram.md`).
- **The ONLY reasons to move a vacancy to «Требуют ручного отклика»** (with clickable link and exact reason):
  1. Test task / assignment required (`has_test` or «тестовое задание» / «test task» in description).
  2. Step only a human can perform: **CAPTCHA / anti-bot verification**, SMS/email code, identity check, payment, custom questionnaire or file upload the agent cannot safely answer.
  3. Browser safety / permission prompt blocked the click.
  4. Platform has no confirmed login (`login_confirmed: false`).
  5. Borderline filter case (ambiguous blocker, probable duplicate).
- Record «отправлено без участия пользователя» in `data/run-journal.md` and the report summary.

### Cross-platform apply & redirect resolution (mandatory)

A vacancy found on an aggregator (HireHi, Telegram, Threads, etc.) whose response button leads to **another platform with a confirmed login** (hh.ru, Habr Career, etc.) MUST be resolved and applied to on that target platform — never dumped into the manual list just because it was discovered on an aggregator:

1. Open the response button / link (except buttons that spend a limited quota like HireHi «Отклик в Telegram. Осталось: N» — list those as «требует действия» with the remaining quota noted).
2. If the aggregator hides the direct link without login, search the target platform by `company + title`.
3. Check whether a response already exists («Вы откликнулись» / response-id / `applied_ids`). If already applied or rejected — skip silently and count in `data/run-journal.md` as «уже есть отклик».
4. Read the full description on the target platform and re-check against `filterFull()` (Universal rule 8a). If blocked — record in «Заблокированы / Plus» with reason.
5. Apply with a cover letter if it passes and has no prior response.
6. When re-checking an older manual list, verify steps 1–3 first so already-applied items are removed.

---

### Browser execution in Antigravity

Use Antigravity's `browser` subagent (`invoke_subagent(TypeName="browser", ...)`) or `chrome-devtools` MCP (`navigate_page`, `take_snapshot`, `click`, `fill`, `evaluate_script`).

**Strict safety & anti-CAPTCHA policy:**
- **NEVER solve, click through, wait out, or bypass any CAPTCHA or anti-bot challenge** (reCAPTCHA, hCaptcha, Cloudflare Turnstile, hh.ru CAPTCHA, etc.).
- If a CAPTCHA, `{blocked: true}`, or HTTP 429 appears on a platform:
  1. **STOP the application loop on that platform immediately** (never retry in a loop).
  2. Record platform, error type, and timestamp in `data/run-journal.md` (this triggers the 7-day doubled-pacing escalation rule).
  3. Send an alert via `node scripts/notify.js --title "Job Hunter" --message "CAPTCHA/429 on <platform> — apply loop stopped"`.
  4. Record remaining unapplied vacancies from that platform in `data/runs/YYYY-MM-DD/applied.json` with `action: "skipped_captcha"` so Stage 4 places them into «Требуют ручного отклика».
- If a click or form submission is blocked by a browser safety restriction, do NOT try synthetic-event workarounds — mark the vacancy `manual_required` with reason «заблокировано проверкой безопасности» and continue with the next vacancy.

---

### Pacing (captcha-risk minimisation — mandatory)

Fixed system rule for every user from the first run; cannot be shortened by any profile setting:
- **5–12 s** (random) between applications on the same platform;
- **45–90 s** (random) pause after every **5** applications;
- **5–8 min** (random) pause after every **20** applications;
- **4–8 s** (random) between search result pages.

**Use pacing waits productively:** while waiting on platform A, switch to platform B (round-robin). Never open multiple vacancy tabs of the same platform in parallel.

**Automatic 7-day escalation:** check `data/run-journal.md` at the start of Stage 3 — if a platform had a CAPTCHA, `blocked: true`, or HTTP 429 in the last 7 days, **double all delays above** for that platform and note it in the journal.

---

### Step-by-step application procedure (per vacancy)

Maintain durable state in `data/runs/YYYY-MM-DD/applied.json` (do NOT rely on volatile `window.__*` browser globals). Load existing `applied.json` at startup to skip already-processed IDs if resuming an interrupted run.

For each eligible vacancy (respecting `max_applications_per_source_per_run` if set in `data/profile.json`, newest first, round-robin across platforms):

1. **Open the full vacancy page** in the browser (`https://hh.ru/vacancy/<id>` or platform URL).
   - If the page returns HTTP 404 or explicitly states «Вакансия в архиве» / «Закрыта» → record `action: "skipped_blocked"`, `notes: "vacancy closed / 404"`, continue.
2. **Pre-application full body scan (Universal rule 8a — MANDATORY):**
   - Read the COMPLETE rendered vacancy text (title + requirements + responsibilities + description).
   - Verify no blocker from `user_blockers_global`, `user_blockers_tech` (in requirements/duties), `role_exclusions`, or `geo_exclusions` (`RU-only`) was missed in the snippet. If a blocker is found → record `action: "skipped_blocked"` with exact reason, do NOT apply.
3. **Test assignment check (Bug 4 fix — BEFORE clicking Apply):**
   - Check `has_test === true` or `/тестовое задание|test\s*task/i` in the full description, or a visible test-task badge on the page.
   - If present → record `action: "skipped_test_task"`, `notes: "тестовое задание"`, do NOT auto-apply.
4. **Fresh salary verification on the vacancy page (Bug 2 fix — MANDATORY, even on resumed runs):**
   - Read the actual compensation displayed on the vacancy page itself (never trust stale search-card snippets).
   - If `salary_floor` is set in `data/profile.json` and the page displays a numeric salary strictly below `salary_floor` (converted via `SALARY_RATES` in `scripts/lib/vacancy-core.js`) → record `action: "skipped_blocked"`, `notes: "salary-below-floor"`, do NOT apply.
5. **Check for prior response:**
   - If the page already shows «Вы откликнулись» / «You applied» / HTTP 403 already-applied → record `action: "skipped_already_applied"`, persist ID via `profile-store.js`, continue.
6. **Draft tailored cover letter** using the Cover Letter Framework below (in the vacancy's language, 5 parts, 4–5 sentences, NO salary, NO excluded titles).
7. **Click Apply and submit:**
   - Click the Apply button via normal browser interaction (`take_snapshot` → `click` / `fill`).
   - **hh.ru relocation warning popup (Universal rule 17):** wait 3–4 s after clicking Apply; if `[data-qa="relocation-warning-confirm"]` («Всё равно откликнуться» / «Still apply») appears, click it immediately.
   - If a cover-letter field is visible (or expandable via «Добавить сопроводительное» / «Add cover letter»), fill it with the drafted letter and submit.
   - If an unexpected required questionnaire / form / CAPTCHA appears → do NOT guess or bypass; stop (on CAPTCHA) or record `action: "manual_required"` with exact reason.
8. **Confirm success (HTTP 200 / UI confirmation ONLY):**
   - Count as `auto_applied` ONLY after confirming HTTP 200 or explicit «Вы откликнулись» / «Application sent» confirmation on the page.
   - Status 403 → `skipped_already_applied`.
   - Status 429 or CAPTCHA → STOP loop immediately, log & notify.
   - Other errors → `failed` (never increment the applied counter).
9. **Persist immediately (after EVERY confirmed application):**
   - Append full result object (`vacancy_id`, `platform`, `title`, `company`, `url`, `action`, `http_status`, `cover_letter_sent`, `applied_at`, `notes`) to `data/profiles/<id>/runs/YYYY-MM-DD/applied.json`.
   - Persist vacancy ID to `data/profiles/<id>/profile.json` **immediately** (mandatory for all non-hh.ru platforms, and recommended for hh.ru too):
     ```bash
     node scripts/profile-store.js add-applied --profile-id "<id>" --platform "<platform-host>" --id "<vacancyId>"
     ```
     (`career.habr.com` → `habr_applied_ids`, `geekjob.ru` → `geekjob_applied_ids`, `hh.ru` → `applied_ids`).
   - Also append to `application_history` via `node scripts/profile-store.js record-history --profile-id "<id>" --json '...'`.
   - If a write fails, log it in `data/profiles/<id>/run-journal.md` and note in «Что сделать вручную», do NOT abort the run.
10. **Wait according to Pacing rules** before the next application on the same platform.

---

## Cover Letter Framework

**Mandatory 5-part structure, short form (4–5 sentences total):**

Each cover letter **must** contain all 5 parts below, in this exact order, in **4–5 sentences total** (one sentence per part; if 4 sentences, parts 2 and 3 share one). One strong, vacancy-specific angle; never copy-paste the whole resume.

1. **Part 1 — Greeting:** Address the team or company by name (or hiring manager's name if listed).
   - Example: *«Добрый день, команда [Company]!»* / *«Hello, [Company] team!»*
2. **Part 2 — Self-presentation (1 sentence, may merge with Part 3):** State the candidate's specific specialization using `job_title` from `data/profile.json` (never a title from `cover_letter_title_exclusions`).
   - Example: *«Я — системный аналитик с 6+ летним опытом интеграций и API в B2B SaaS.»*
3. **Part 3 — Relevant experience (1 sentence):** One concrete, resume-verifiable skill or achievement directly matching THIS vacancy.
4. **Part 4 — Vacancy comparison (1 sentence):** Explicit mapping to specific requirements from this vacancy description.
   - Example: *«Ваши задачи по проектированию REST API и интеграций — именно то, чем я занималась на последнем проекте.»*
5. **Part 5 — Closing (1 sentence):** Readiness to discuss details.
   - Example: *«Буду рада рассказать подробнее на встрече.»*

**Absolute prohibitions:**
- ❌ Never mention salary
- ❌ Never restate the entire resume in paragraph form
- ❌ Never use generic openers or start mid-sentence
- ❌ Never apologize for gaps or missing skills
- ❌ Never skip any of the 5 parts
- ❌ Never use a title from `cover_letter_title_exclusions` or invent a job title different from `profile.job_title`

Write in the language of the vacancy. Every factual claim must be verifiable against the candidate's resume (`resume_skills` / `cv_summary` / resume file).

**Side-gig / Part-time / Contract tone (when `engagement_type` is part-time/project/freelance/contract):**
- Keep the exact same 5-part, 4–5 sentence structure and NO salary rule.
- In Part 2 or Part 4, briefly state availability and format (e.g. *«Рассматриваю проектную/part-time занятость (до [max_hours_per_week] ч/нед, гибкий/асинхронный формат)»* / *«Available for part-time / contract engagement (~[max_hours_per_week] hrs/week, async-friendly)»*) and emphasize fast onboarding & concrete deliverables. Never mention the candidate's current main employer.

---

## ⛔ Stage 3 (Apply) — Exit checklist

Before handing off `data/runs/YYYY-MM-DD/applied.json` to Stage 4 (Report), verify ALL:

- [ ] Full vacancy body scan (Universal rule 8a) and fresh salary verification (Bug 2) were performed before EVERY application
- [ ] Every vacancy was checked for test assignments before clicking Apply (Bug 4) — test tasks were routed to manual
- [ ] Pacing rules (5–12 s / 45–90 s every 5 / 5–8 min every 20; doubled if 7-day block history) were respected throughout
- [ ] No salary was mentioned in any cover letter, and every letter had all 5 parts in 4–5 sentences with no excluded title
- [ ] Cross-platform redirects to logged-in platforms were resolved and applied there
- [ ] Every confirmed application (`auto_applied`) was persisted immediately via `node scripts/profile-store.js add-applied` and saved as a full object (with title, company, url) in `data/runs/YYYY-MM-DD/applied.json`
- [ ] On any CAPTCHA, `blocked: true`, or HTTP 429 — the loop stopped immediately (zero bypass attempts), notification was sent, and remaining vacancies were marked for manual review
