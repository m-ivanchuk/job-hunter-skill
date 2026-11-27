# Profile template (neutral — no personal values)

Working copies of personal profiles live in isolated, gitignored folders under **`data/profiles/<profile_id>/profile.json`** (tracked by `data/registry.json`), initialized from `references/profile-template.json` via `scripts/profile-store.js`. Never commit personal values to the repository. Empty or `null` fields mean «no filter».

## Quick CLI management (`scripts/profile-store.js`)

```bash
# Create profiles (isolated folders under data/profiles/<id>/)
node scripts/profile-store.js create main --owner "Mikhail" --mode autonomous --activate
node scripts/profile-store.js create side-gig --side-gig --owner "Mikhail"
node scripts/profile-store.js create friend-anna --other --owner "Anna"

# Inspect, switch, and resolve paths
node scripts/profile-store.js list
node scripts/profile-store.js use side-gig
node scripts/profile-store.js path --profile-id side-gig
node scripts/profile-store.js show --profile-id side-gig

# Per-profile updates during runs
node scripts/profile-store.js add-applied --profile-id side-gig --platform career.habr.com --id 12345
node scripts/profile-store.js add-manual-reviewed --profile-id side-gig --id hh_98765
node scripts/profile-store.js set-date --profile-id side-gig --field last_run_date --value 2026-11-26
node scripts/profile-store.js record-history --profile-id side-gig --json '{"id":"hh_1","platform":"hh.ru","company":"Acme","title":"Analyst","url":"https://hh.ru/vacancy/1","status":"applied"}'
```

## Field reference (mirrors `references/profile-template.json`)

| Group | Field | Type / Meaning |
|---|---|---|
| **Identity & safety** | `profile_id` | Unique lowercase slug (`main`, `side-gig`, `friend-anna`) |
| | `owner_name` | Candidate name (verified against browser session before autonomous apply) |
| | `is_self` | `boolean` — `false` for helper/CV-intake profiles (forces `search_only` lock in code) |
| | `execution_mode` | `"search_only"` \| `"draft_and_confirm"` \| `"autonomous"` |
| | `language` | Chosen communication/report language |
| | `security_checked` | `boolean` — set `true` after onboarding self-audit |
| **Search & engagement** | `job_title` | Candidate's own profession / job title |
| | `keywords` | `string[]` — search keywords (any language) |
| | `engagement_type` | `string[]` — e.g. `["full-time"]` or `["part-time", "project", "freelance", "contract", "consulting"]` |
| | `exclude_full_time_only` | `boolean` — when `true`, blocks strict full-time-only (5/2, `employment.id === "full"`) roles unless part-time/project is mentioned |
| | `max_hours_per_week` | `number \| null` — weekly capacity for side-gig / part-time cover letters |
| | `flexible_schedule` | `boolean` — adds `schedule=flexible` on hh.ru & async framing in cover letters |
| | `geo_preference` | Where the candidate works from |
| | `geo_exclusions` | `string[]` — e.g. `["RU-only"]` (recognized by `filterFull()`) |
| | `geo_inclusions` | `"any"` or `string[]` |
| | `work_format` | `"remote"` / `"office"` / `"hybrid"` |
| | `experience_years` | `number \| null` |
| | `experience_level` | `"junior"` / `"mid"` / `"senior"` / `"lead"` |
| | `english_level` | `"A1"`–`"C2"` / `"Native"` |
| | `work_permit_countries` | `string[]` — countries with work authorization |
| **Freshness & cadence** | `max_vacancy_age_days` | `number` (default `30`) — platform freshness limit |
| | `telegram_vacancy_max_age_days` | `number` (default `30`) — Telegram freshness limit |
| | `max_applications_per_source_per_run` | `number \| null` — optional per-source send cap |
| | `discovery_interval_days` | `number` (default `7`) — full discovery interval |
| **Threads** | `threads_queries` | `string[]` — inflected search queries |
| | `threads_accounts` | `string[]` — aggregator / recruiter handles |
| | `threads_last_checked_date` | `YYYY-MM-DD` or `""` |
| | `threads_first_run_days` | `number` (default `30`) |
| | `threads_overlap_days` | `number` (default `3`) |
| **Personal filters** | `exclude_employers` | `string[]` — stealth employer blocklist (current employer, subsidiaries, clients); checked in Pass 1 against company name & full text |
| | `user_blockers_tech` | `string[]` — blocked only in requirements/duties blocks |
| | `user_blockers_global` | `string[]` — blocked anywhere in full text |
| | `role_exclusions` | `string[]` — blocked in vacancy title |
| | `show_no_salary` | `boolean` (default `true`) |
| | `salary_floor` | `number \| null` |
| | `salary_currency` | `"RUR"` / `"USD"` / `"EUR"` / etc. |
| | `cover_letter_title_exclusions` | `string[]` — titles never used for the candidate |
| **hh.ru API** | `hh_client_id` | Client ID from `dev.hh.ru` (optional) |
| | `hh_contact_email` | Contact email for mandatory `HH-User-Agent` header |
| | `email` | Fallback email if `hh_contact_email` is empty |
| **Resume / CV** | `resume_url` | Link sent to HR contacts in Telegram messages |
| | `resume_local_path` | Local CV file path (e.g. `data/profiles/<id>/cv/resume.pdf`) |
| | `resume_hash` | SHA-256 hash to detect changes between runs |
| | `resume_skills` | `string[]` — extracted skills & stack |
| | `cv_summary` | Short structured summary of achievements & positioning for CV Match scoring |
| **Sources & state** | `platforms` | `Array<{ name, domains, login_confirmed }>` |
| | `telegram_channels` | `Array<{ name, link, specialization, last_relevant_vacancy_date, checked_on }>` |
| | `last_run_date` | `YYYY-MM-DD` |
| | `last_full_discovery_date` | `YYYY-MM-DD` |
| | `run_journal_path` | Per-profile path (`data/profiles/<id>/run-journal.md`) |
| | `last_report_path` | Path to most recent daily report for this profile |
| | `applied_ids` | `string[]` — hh.ru applied vacancy IDs |
| | `habr_applied_ids` | `string[]` — Habr Career applied IDs (plus dynamic `{slug}_applied_ids`) |
| | `manual_reviewed` | `string[]` — vacancies dismissed by user, never shown again |
| | `invitations` | `Array<{ id, platform, company, received_date, status }>` |
| | `application_history` | `Array<{ vacancy_id, platform, company, title, url, date, status }>` |
| | `creative_profile` | `object \| null` — settings for `modes/creative.md` |
