# Mode: Threads (threads.com)

Threads is a **mandatory source** (Universal rule 13) and is searched **first in Phase A, before hh.ru**: it is the fastest source (one list page per query, no separate description pages for most posts), so it must never be squeezed out by large platforms. It requires a logged-in session in the Antigravity browser; without login, record ledger status «не проверен — нет входа в threads.com» and continue immediately.

Vacancies on Threads are mostly posts by aggregator accounts, recruiters, and teams. There is no native application form — responses go via the contact or link in the post (usually Telegram or an external job board).

## Settings (`data/profile.json` fields)

| Field | Meaning |
|---|---|
| `threads_queries` | search phrases built from `job_title` and `keywords` (include inflections, e.g. «системный аналитик», «системного аналитика», «system analyst», «вакансия системный аналитик»). Avoid filler words like «ищем» |
| `threads_accounts` | aggregator / recruiter accounts whose posts are read in full each run |
| `threads_last_checked_date` | date of last Threads search (`YYYY-MM-DD`); empty = never |
| `threads_first_run_days` | lookback window on first run, default `30` days |
| `threads_overlap_days` | overlap with previous run to catch late-indexed posts/comments, default `3` days |

## Search window

- **First run** (`threads_last_checked_date` empty): last `threads_first_run_days` days.
- **Next runs:** from `threads_last_checked_date` minus `threads_overlap_days` days to today. Already-seen post IDs (in `application_history` / `applied_ids` / `manual_reviewed`) are suppressed by Stage 2.
- After completing the Threads sweep, update `threads_last_checked_date`:
  ```bash
  node scripts/profile-store.js set-date --field threads_last_checked_date --value YYYY-MM-DD
  ```

## Criteria

**Personal criteria** (applied via `scripts/filter-pipeline.js` + author replies/comments review): `role_exclusions`, `user_blockers_tech`, `user_blockers_global`, `geo_exclusions`, `salary_floor` (only when stated), `experience_level`, `english_level`.

**System criteria:**
- Post `time[datetime]` falls inside the search window (`published_at`).
- Not a duplicate (Stage 2 deduplicates by post ID / URL / company+title).
- Actual vacancy / hiring post (not a job seeker, course ad, mentoring, or discussion).
- Working direct link `https://www.threads.com/@<account>/post/<id>` — without it, do not include the vacancy.
- Author replies («В ответ @…») are read as part of the same vacancy (stack, requirements, and contacts are often split into thread replies).

## Soft filter (mandatory for Threads)

Threads posts are short and frequently omit the work format. Apply a **soft filter**:
1. **Exclude** only on an explicitly stated disqualifier: office/hybrid stated (when searching remote), Russia-only (`RU-only`), personal blocker, or wrong role/seniority (junior/intern).
2. **If remote / location is not mentioned — KEEP the vacancy** with `"work_format": "unknown"` (Stage 2 adds the flag «формат не указан»). Never drop a Threads post merely for missing the word «удалённо».
3. If a reply or comment under the post reveals office-only or Russia-only — exclude it and cite the comment as the reason.
4. A post stating «удалённо» without a geo restriction goes to the normal candidate pool.

## How to search in Antigravity browser

1. Open `https://www.threads.com/search?q=<query>&serp_type=default&filter=recent` in the Antigravity browser (`browser` subagent or `chrome-devtools` `navigate_page`). Run **every** query in `threads_queries`.
2. Scroll and extract posts in small incremental batches via `evaluate_script` (avoid one giant blocking loop that risks timeout):
   - Links: `a[href*="/post/"]` → extract `@<account>` and `<id>` to build `https://www.threads.com/@<account>/post/<id>`.
   - Date: `time[datetime]` (UTC → `published_at`).
   - Text: post container `innerText`.
   - Search results mix posts and replies and are **not strictly chronological** — stop scrolling only after 20 consecutive newly loaded posts are older than the window (or at a documented scroll cap).
3. Read each account in `threads_accounts` the same way (open profile, scroll back to the window start).
4. For promising vacancy posts, open the post page in the browser (`navigate_page` + `take_snapshot` / `evaluate_script`) to capture author replies and first comments into `full_description`.
5. Save collected items to `data/runs/YYYY-MM-DD/raw.json` with `platform: "threads"`.

## Handling a found vacancy

- Goes into the common pool (`raw.json` → `filtered.json` → Stage 3/4).
- **Telegram / email contact in post:** Stage 3 writes the message (with `resume_url`) and sends it via `web.telegram.org` (`modes/telegram.md`). If `work_format === "unknown"`, the message also politely asks whether the role is remote and open to the user's location.
- **Link to a logged-in job board** (hh.ru, Habr Career, etc.): resolve and apply there (`modes/apply.md`, «Cross-platform apply»).
- **No contact / no link / impossible to send:** goes to «Требуют ручного отклика» with clickable Threads post link and exact reason.
- Vacancies with «формат не указан» remain visible in the standard report sections with that label.

## Ledger and journal

Write one ledger row «Threads» in `data/run-journal.md`: queries run, accounts read, date window, posts read, posts passed filter, count of «формат не указан», and direct links. When nothing matches, record concrete counts («проверено N постов за период, подходящих нет»), never vague «ничего нет».
