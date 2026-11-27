# Run journal

The journal answers three questions: *when was the last run, when was the last full discovery, and how long do the steps take.* It is how the skill decides between a quick scan and a full discovery, how pacing escalates after a block, and how timings can be audited with real numbers instead of estimates.

## Where it is kept

- **One living local Markdown file per profile:** `data/profiles/<id>/run-journal.md` (gitignored, one table row per run, newest at the bottom). Its path is stored in `data/profiles/<id>/profile.json` as `run_journal_path` (resolved via `node scripts/profile-store.js path --profile-id <id>`). If the file does not exist yet, create it at Step 0 of the first run.
- Each profile's `profile.json` also holds quick-decision dates: `last_run_date`, `last_full_discovery_date`, `threads_last_checked_date`, and `last_report_path`.
- The journal is **not** part of the locked daily report and does not alter its 7-section format. Never put personal values into tracked git files.

## Initial file template (`data/run-journal.md`)

```markdown
# Журнал запусков Job Hunter

| Дата | Тип | Старт – конец | Реестр источников | По площадкам | Новые источники | Действия | Пропуски | Итоги | Ошибки / блокировки | Подтверждение | Следующая полная проверка |
|---|---|---|---|---|---|---|---|---|---|---|---|
```

## Row fields

| Field | Content |
|---|---|
| Дата | run date (`YYYY-MM-DD`) |
| Тип | live / `/schedule`; quick / full discovery |
| Старт – конец | local time with UTC offset + per-step durations |
| Реестр источников | one entry per mandatory source: `источник — статус (проверен / недоступен / не поддерживает нужный поиск / не проверен) — числа или подтверждённая причина` (`modes/daily-search.md`) |
| По площадкам | `[Platform]: N страниц, M проверено, K прошли фильтр` |
| Новые источники | new platforms and Telegram channels found, verified, added or rejected, with reason |
| Действия | applications sent (with/without cover letter), HR messages sent in TG, handed to manual (test, form, CAPTCHA), with counts |
| Пропуски | every source or step not done, with confirmed reason (error text, HTTP status, missing login, cadence) and action needed |
| Итоги | passed filter; applied (HTTP 200); manual; test assignments; blocked |
| Ошибки / блокировки | platform, kind (CAPTCHA, HTTP 429, login wall, unreachable, safety block), exact timestamp |
| Подтверждение | asked / автономно без подтверждения |
| Следующая полная проверка | `last_full_discovery_date + discovery_interval_days` |

## When it is written

Open `data/run-journal.md` at Step 0 of every run and add today's row immediately with all mandatory sources initialized to «не начат». Update each source's status right after processing it, so an interrupted run still shows exact progress. Fill final totals, end timestamp, and next full-discovery date at Stage 4. Never fill entries from memory or estimates — record only observed facts.

## How it is used

1. **Start of run:** read the last rows to decide quick scan vs full discovery (`modes/daily-search.md`, Step 2b). If any platform had a CAPTCHA, HTTP 429, or blocked click in the last 7 days, double all pacing delays for that platform (`modes/apply.md`, «Pacing»).
2. **During the run:** update ledger statuses after each source using real clock timestamps.
3. **End of run:** finalize the row and update `last_run_date` (and `last_full_discovery_date` if full discovery ran) via `node scripts/profile-store.js set-date`.
4. **Timing questions:** answer strictly from logged rows; if fewer than 3 runs exist, state that the sample is too small for averages.

## Profile template reminder

At the end of a run, if the *schema* of `data/profile.json` changed (fields added, renamed, or removed), remind the user to update the neutral `references/profile-template.json` and `references/profile-template.md` without committing personal values.
