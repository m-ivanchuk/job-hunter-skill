# Mode: CV-First rapid search (`cv-intake`)

> Use this mode whenever the user provides a specific CV (PDF, Markdown, TXT, or resume URL) and asks to find jobs for it — whether helping a friend/partner/colleague OR quickly bootstrapping a new profile for themselves without the 18-question interview.

**Trigger phrases (any language):**
- «помоги найти работу по этому CV», «найди вакансии по резюме», «подбери работу другу по CV»
- «find jobs for this CV», «help my friend find work from this resume», «search vacancies matching this CV»

---

## ⚠️ Safety lock for other people's CVs (MANDATORY)

When searching for someone else's CV (`is_self: false`), the profile MUST be created with `--other` (`execution_mode: "search_only"`):
- `scripts/filter-pipeline.js` enforces `auto_apply_count = 0` in code.
- Stage 3 (Apply) is **SKIPPED completely** — the skill NEVER clicks Apply on hh.ru/LinkedIn/Habr and NEVER sends Telegram HR messages under the logged-in user's browser account.
- Instead, Stage 4 produces a **ready-to-share handoff report** containing verified clickable links, CV Match Score, brief fit/gap notes, and **ready-to-copy tailored cover letters** for each top vacancy.

---

## Step 1: Read & analyze the CV

Accept any of:
- Local file path (PDF, Markdown, TXT) → read via `read_file`
- Resume / profile URL (hh.ru, LinkedIn, Notion, Google Docs) → inspect via Antigravity browser (`browser` subagent / `chrome-devtools` MCP)
- Pasted resume text in chat

Extract a structured draft automatically (never invent skills not present in the CV):
- `owner_name`: candidate's name
- `job_title`: primary target role
- `keywords`: 5–10 realistic RU + EN role synonyms for title matching
- `experience_years` & `experience_level`: `junior` / `mid` / `senior` / `lead`
- `resume_skills`: key hard skills, tools, domains, and 3–5 concrete achievements (used for CV Match scoring and cover letters)
- `cv_summary`: compact 4–6 line summary of candidate positioning & proof points
- `english_level`: inferred if explicitly stated in CV, else ask
- `geo_preference` & `work_format`: inferred if stated
- `threads_queries`: 3–5 inflected search queries built from `job_title` and `keywords`
- Starter platform list selected from `references/platforms.md` matching role, geo, and engagement type

---

## Step 2: Compact 4-question confirmation (instead of 18 questions)

Show the extracted 6-line profile summary to the user and ask ONLY these 4 questions in one message (in the user's language):

```text
Я разобрал CV ([owner_name] — [job_title], ~[years] лет, стек: [top skills]).
Уточни 4 пункта перед запуском поиска:

1. Это поиск для другого человека (режим `search_only` — только подборка + готовые письма, без авто-откликов) или для тебя (`draft_and_confirm` / `autonomous`)?
2. Тип занятости, формат и вилка: full-time или подработка/part-time/проектная? Удалёнка/офис, гео (нужен ли фильтр `RU-only`), минимальная зарплата (или без порога)?
3. Жёсткие исключения: нежелательные технологии, индустрии или компании (`exclude_employers`, например текущий работодатель)?
4. Как назвать профиль (`<slug>`, например `friend-anna` или `side-gig`)? Сохранить для регулярных запусков или сделать разовый поиск?
```

---

## Step 3: Create isolated profile & store CV

Create an isolated profile directory so history, run journal, and reports never mix with other profiles:

- **For another person (helping by CV):**
  ```bash
  node scripts/profile-store.js create <slug> --other --owner "<Candidate Name>"
  ```
- **For yourself — side-gig / part-time:**
  ```bash
  node scripts/profile-store.js create <slug> --side-gig --owner "<Your Name>"
  ```
- **For yourself — main / full-time:**
  ```bash
  node scripts/profile-store.js create <slug> --mode draft_and_confirm --owner "<Your Name>"
  ```

Then:
1. If the user provided a local CV file, optionally copy it into `data/profiles/<slug>/cv/` and record `resume_local_path` + SHA-256 `resume_hash`.
2. Populate all extracted + confirmed fields in `data/profiles/<slug>/profile.json` (including `platforms` with `login_confirmed: false` when `is_self: false` so public search runs cleanly everywhere).
3. Note: do NOT switch the default `active_profile` when creating a helper profile (`--other`) unless the user explicitly asks to switch to it.

---

## Step 4: Execute Search + Deterministic Filter

Follow `modes/orchestrator.md` scoped explicitly to `--profile-id <slug>`:
1. **Stage 1 (Search):** run Phase A breadth sweep + Phase B full-description fetch across the profile's platforms, Threads (if applicable), and relevant Telegram public channels (`t.me/s/`). Write `data/profiles/<slug>/runs/YYYY-MM-DD/raw.json`.
   - Note: when `is_self: false`, do NOT skip hh.ru / Habr / GetMatch / Geekjob / public boards — search their public listings without applying!
2. **Stage 2 (Deterministic Filter):**
   ```bash
   node scripts/filter-pipeline.js \
     --raw data/profiles/<slug>/runs/YYYY-MM-DD/raw.json \
     --profile-id <slug> \
     --dedup-out data/profiles/<slug>/runs/YYYY-MM-DD/deduped.json \
     --out data/profiles/<slug>/runs/YYYY-MM-DD/filtered.json
   ```
   Confirm `summary.auto_apply_count === 0` for `search_only` profiles.
3. **Stage 3 (Apply):**
   - If `execution_mode === "search_only"` → **SKIP Stage 3 completely**.
   - If `execution_mode === "draft_and_confirm"` → draft cover letters and pause for user confirmation before any click (`modes/apply.md`).

---

## Step 5: CV Match Scoring, Ready-to-Copy Cover Letters & Handoff Report

Before writing the final report (`data/profiles/<slug>/reports/YYYY-MM-DD.md` + user-facing Antigravity Artifact):

1. **Score every passed vacancy against the CV** (`resume_skills` + `cv_summary`):
   - **High match (8–10/10):** strong overlap on core role, stack, and seniority.
   - **Medium match (5–7/10):** solid role fit, 1–2 minor gaps or unspecified details.
   - **Stretch (<5/10):** adjacent domain or higher requirements — keep only if relevant and note the gap clearly.
   Sort vacancies in «Требуют ручного отклика» from highest match to lowest, adding a concise 1-line fit/gap note in «Как откликнуться».

2. **Generate ready-to-copy cover letters (in `search_only` and `draft_and_confirm` modes):**
   For the top matching vacancies (all **High** matches, plus top **Medium** matches up to 15), include a dedicated appendix **after** the locked 7 sections of `modes/report.md`:
   ```markdown
   ---
   ## Приложение: Готовые сопроводительные письма под CV ([owner_name])

   ### 1. [Должность — Компания](https://url) · Match: High (9/10)
   *Почему подходит:* [1 короткая строка]
   *Возможный gap:* [1 строка или «нет»]

   > [Готовое письмо: строго 5 частей, 4–5 предложений, на языке вакансии, без упоминания зарплаты, только факты из CV]
   ```

3. **CV Market-Gap Tips (optional 3–5 bullets at the bottom of the appendix):**
   List 3–5 recurring skills/keywords observed across relevant vacancies in this run that are missing or under-emphasized in the CV, so the candidate knows what to highlight before applying.

4. **Render shareable HTML + finalize journal & profile dates:**
   Generate the offline-readable HTML version (with Match badges, quick search, and 1-click copy buttons for every cover letter) so it can be sent directly to the candidate:
   ```bash
   node scripts/render-html-report.js --in data/profiles/<slug>/reports/YYYY-MM-DD.md
   ```
   Update `data/profiles/<slug>/run-journal.md` and run:
   ```bash
   node scripts/profile-store.js set-date --profile-id <slug> --field last_run_date --value YYYY-MM-DD
   node scripts/profile-store.js set-date --profile-id <slug> --field last_report_path --value data/profiles/<slug>/reports/YYYY-MM-DD.md
   ```
