# Orchestrator — 4-Stage Daily Search Pipeline (Antigravity / Gemini 4 Neon)

> Load this file when routing a daily search run. It replaces a single monolithic context with a 4-stage pipeline backed by durable per-run JSON files (`data/runs/YYYY-MM-DD/`) and a deterministic Node.js filter stage.

---

## Why this architecture exists

Loading all mode files into one context causes early rules to be forgotten on long runs, and relying on volatile browser `window.__*` variables loses state when a tab reloads or a session resets. Splitting the run into 4 focused stages with disk-backed JSON contracts solves both problems:

- **Stages 1 and 3** use focused browser subagents (`invoke_subagent(TypeName="browser", ...)`) or `chrome-devtools` MCP with only the search or apply rules loaded.
- **Stage 2** runs deterministically via Node.js (`scripts/filter-pipeline.js`) — zero LLM tokens, zero hallucinations, 100% covered by unit tests.
- **Stage 4** compiles the locked 7-section Markdown report (`data/reports/YYYY-MM-DD.md`) and presents it as an Antigravity Artifact.

---

## Pipeline overview (profile-scoped)

At Step 0 resolve the target `<id>` (`--profile-id <id>` if named by the user, otherwise `active_profile` from `data/registry.json`) via:
```bash
node scripts/profile-store.js path [--profile-id <id>]
```
All files for the run live inside `P = data/profiles/<id>/`:

```text
Orchestrator (this file + SKILL.md universal rules)
    │
    ├─► Stage 1 — SEARCH  (loads: modes/daily-search.md + modes/threads.md + modes/telegram.md)
    │       Tools: browser subagent / chrome-devtools MCP + search_web
    │       Output → P/runs/YYYY-MM-DD/raw.json
    │
    ├─► Stage 2 — DEDUP + FRESHNESS + FILTER  (deterministic Node.js script)
    │       Command: node scripts/filter-pipeline.js \
    │                  --raw P/runs/YYYY-MM-DD/raw.json \
    │                  --profile-id <id> \
    │                  --dedup-out P/runs/YYYY-MM-DD/deduped.json \
    │                  --out P/runs/YYYY-MM-DD/filtered.json
    │       Logic: scripts/lib/vacancy-core.js (dedupVacancies → checkFreshness → checkSalary → filterFull)
    │       Safety: enforces auto_apply_count=0 when execution_mode=search_only or is_self=false
    │       Output → P/runs/YYYY-MM-DD/filtered.json
    │
    ├─► Stage 3 — APPLY   (loads: modes/apply.md ONLY)
    │       - If execution_mode === "search_only" or is_self === false → SKIP completely!
    │       - If execution_mode === "draft_and_confirm" → draft letters & pause for user approval
    │       - If execution_mode === "autonomous" → verify browser session matches owner_name, apply autonomously
    │       Output → P/runs/YYYY-MM-DD/applied.json
    │
    └─► Stage 4 — REPORT  (loads: modes/report.md ONLY)
            Input  ← P/runs/YYYY-MM-DD/filtered.json + P/runs/YYYY-MM-DD/applied.json + P/run-journal.md
            Output → P/reports/YYYY-MM-DD.md + Antigravity Artifact + updated P/run-journal.md & P/profile.json
```

---

## Data contracts

### Stage 1 → Stage 2: `data/runs/YYYY-MM-DD/raw.json`

JSON array (or `{ "vacancies": [...] }`) where each item has:
```json
{
  "id": "<platform>_<vacancyId>",
  "platform": "hh.ru | linkedin | telegram | threads | habr | getmatch | geekjob | hirify | ...",
  "title": "...",
  "company": "...",
  "url": "https://...",
  "salary_min": null,
  "salary_max": null,
  "salary_currency": null,
  "location": "...",
  "work_format": "remote | office | hybrid | unknown",
  "posted_date": "ISO-8601 or null",
  "published_at": "ISO-8601 or null",
  "updated_at": "ISO-8601 or null",
  "discovered_at": "ISO-8601 (always set at collection time)",
  "verified_at": "ISO-8601 or null",
  "description_snippet": "first 400 chars of description",
  "full_description": "full text if already fetched, else null",
  "source_channel": "telegram channel name if TG, else null",
  "tg_message_link": "https://t.me/ch/NNN if TG, else null",
  "raw": {}
}
```

### Stage 2 output: `data/runs/YYYY-MM-DD/filtered.json`

Produced by `node scripts/filter-pipeline.js`:
```json
{
  "generated_at": "ISO-8601",
  "summary": {
    "raw_count": 0,
    "suppressed_already_applied_or_reviewed": 0,
    "deduped_count": 0,
    "confident_merges": 0,
    "probable_duplicates": 0,
    "seen_before_count": 0,
    "passed_total": 0,
    "auto_apply_count": 0,
    "manual_count": 0,
    "blocked_count": 0,
    "blocked_by_reason": {},
    "pending_invitations_checked": 0
  },
  "pending_invitations": [],
  "vacancies": [
    {
      "id": "hh_123",
      "seen_in": [],
      "dedup_confidence": "confident | probable | null",
      "dedup_flag": "probable | null",
      "dedup_signals": [],
      "seen_before": false,
      "seen_before_id": null,
      "freshness_status": "актуальна | вероятно устарела | закрыта | неизвестно",
      "freshness_reason": "...",
      "filter_passed": true,
      "filter_reason": null,
      "filter_checks": [],
      "needs_manual": false,
      "manual_reason": null,
      "blocked": false,
      "blocked_reason": null,
      "flags": []
    }
  ]
}
```

Items with `blocked: true` are NOT passed to Stage 3. Items with `needs_manual: true` go directly to Stage 4 (manual review section).

### Stage 3 → Stage 4: `data/runs/YYYY-MM-DD/applied.json`

```json
{
  "updated_at": "ISO-8601",
  "interrupted_by": null,
  "results": [
    {
      "vacancy_id": "<platform>_<vacancyId>",
      "platform": "hh.ru",
      "title": "...",
      "company": "...",
      "url": "https://...",
      "action": "auto_applied | manual_required | skipped_test_task | skipped_no_login | skipped_already_applied | skipped_blocked | skipped_captcha | failed",
      "http_status": 200,
      "cover_letter_sent": true,
      "applied_at": "ISO-8601",
      "tg_hr_message_sent": false,
      "notes": "..."
    }
  ]
}
```

---

## Восстановление прогона после обрыва сессии

Если сессия оборвалась в середине прогона (закрытие браузера, сетевой сбой, перезапуск) — не начинать заново. Восстановить с места остановки по локальным файлам:

**Шаг R-1 — Прочитать профиль и папку сегодняшнего прогона**
Прочитать `data/profile.json` (`last_run_date`, `last_report_path`) и проверить наличие файлов в `data/runs/YYYY-MM-DD/`:
- `raw.json`
- `filtered.json`
- `applied.json`
- `data/reports/YYYY-MM-DD.md`

**Шаг R-2 — Определить точку продолжения**
- Если `data/reports/YYYY-MM-DD.md` существует и содержит все 7 заполненных секций (без `pending`-блоков), а `last_run_date` = сегодня → спросить пользователя: «Поиск уже был завершён сегодня. Запустить снова?»
- Если есть `applied.json` и все кандидаты из `filtered.json` (`filter_passed && !needs_manual && !blocked`) уже обработаны → перейти сразу к **Stage 4 (Report)**.
- Если есть `filtered.json`, но `applied.json` отсутствует или неполон → продолжить **Stage 3 (Apply)** только для оставшихся необработанных ID.
- Если есть `raw.json`, но нет `filtered.json` → запустить **Stage 2 (`scripts/filter-pipeline.js`)**, затем Stage 3 и Stage 4.
- Если `raw.json` отсутствует (или в `data/run-journal.md` остались источники со статусом «не начат») → дособрать оставшиеся источники в **Stage 1**, не перепроверяя уже закрытые строки реестра.

**Шаг R-3 — Очистить незавершённые placeholder-блоки**
Если `data/reports/YYYY-MM-DD.md` создавался частично и содержит `pending`-заглушки — заменить их финальными таблицами перед завершением Stage 4.

---

## Orchestrator dispatch instructions

When a daily search run is requested (set `TODAY = YYYY-MM-DD`):

**Step 0 — Profile resolution & recovery check**
1. Resolve target profile via `node scripts/profile-store.js path [--profile-id <id>]` (if user says «запусти для всех профилей», run each profile sequentially with its own isolated `P = data/profiles/<id>/`).
2. Read `P/profile.json`. If missing or incomplete (`job_title` empty or `security_checked !== true`), switch to `modes/cv-intake.md` (if user provided a CV) or `modes/onboarding.md`.
3. Run the recovery check (Шаги R-1–R-2) inside `P/runs/YYYY-MM-DD/` and `P/reports/YYYY-MM-DD.md`.
4. Verify browser availability (`browser` subagent or `chrome-devtools` `list_pages`) and open/initialize today's row in `P/run-journal.md`.

**Step 1 — Stage 1: Search**
- Load: `modes/daily-search.md`, `modes/threads.md`, `modes/telegram.md` (do NOT load `apply.md` or `report.md`).
- Execute Phase A breadth sweep across ALL mandatory sources (for side-gig profiles with `engagement_type: ["part-time", "project", ...]`, include part-time/contract platforms from `references/platforms.md` and use `buildHhSearchUrl(profile)` so hh.ru searches `employment=part&employment=project`).
- Execute Phase B depth fetch (full vacancy descriptions) in round-robin batches (up to 20 per source per round).
- Update each source's ledger row in `P/run-journal.md` immediately.
- Save the full list to `P/runs/YYYY-MM-DD/raw.json`.

**Step 2 — Stage 2: Dedup + Freshness + Filter (Deterministic Script)**
- Run in shell:
  ```bash
  node scripts/filter-pipeline.js \
    --raw data/profiles/<id>/runs/YYYY-MM-DD/raw.json \
    --profile-id <id> \
    --dedup-out data/profiles/<id>/runs/YYYY-MM-DD/deduped.json \
    --out data/profiles/<id>/runs/YYYY-MM-DD/filtered.json
  ```
- Inspect the printed summary JSON (`execution_mode`, `auto_apply_count`, `manual_count`, `blocked_by_reason`).

**Step 3 — Stage 3: Apply (gated by `execution_mode`)**
- If `summary.execution_mode === "search_only"` (or `is_self === false`) → **SKIP Stage 3** completely; proceed straight to Stage 4 (with CV Match scoring & ready-to-copy cover letters per `modes/cv-intake.md`).
- Otherwise load `modes/apply.md` ONLY:
  - In `draft_and_confirm` mode: draft cover letters, show the shortlist to the user, and wait for approval before sending.
  - In `autonomous` mode: confirm logged-in browser account matches `profile.owner_name`, apply autonomously, persist each ID with `node scripts/profile-store.js add-applied --profile-id <id> ...`, and write `P/runs/YYYY-MM-DD/applied.json`.

**Step 4 — Stage 4: Report**
- Load: `modes/report.md` ONLY.
- Read `P/runs/YYYY-MM-DD/filtered.json`, `P/runs/YYYY-MM-DD/applied.json` (if Stage 3 ran), and `P/run-journal.md`.
- Verify all links, write `P/reports/YYYY-MM-DD.md` with all 7 locked sections (plus CV Match / ready-to-copy cover letter appendix when in `search_only` / `draft_and_confirm` mode), and publish as a user-facing Antigravity Artifact.
- Finalize today's row in `P/run-journal.md` and update dates via `node scripts/profile-store.js set-date --profile-id <id> ...`.

---

## Exit checklist for the Orchestrator

Before declaring the daily run complete, verify ALL of the following:

- [ ] Stage 1 ran and wrote `data/runs/YYYY-MM-DD/raw.json` (empty array is valid if nothing found)
- [ ] Stage 2 ran `scripts/filter-pipeline.js` on the full `raw.json` and produced `filtered.json`
- [ ] Stage 3 processed every item where `filter_passed: true AND needs_manual: false AND blocked: false` (or stopped on a confirmed reason such as CAPTCHA / HTTP 429 / cap)
- [ ] Stage 4 produced `data/reports/YYYY-MM-DD.md` (and Antigravity Artifact) with all 7 required sections
- [ ] `data/run-journal.md` was updated with final statuses for every mandatory source
- [ ] `data/profile.json` was updated with `last_run_date` and `last_report_path`
- [ ] No stage or source was skipped due to «время закончилось» — every skip has a confirmed reason

---

## Rules enforced at orchestration level

1. All mandatory sources must be attempted — Stage 1 may not skip a source silently.
2. No salary mentioned in cover letters — Stage 3 must comply.
3. All links in the final report must be clickable and verified.
4. Telegram vacancies must include direct message links (`https://t.me/<channel>/<id>`).
5. Report format is locked — Stage 4 must not alter section order.
6. Browser-first rule — use Antigravity browser for all live job boards and Telegram previews.
7. Pacing is fixed and CAPTCHAs are never bypassed — Stage 3 stops immediately on CAPTCHA / HTTP 429.
