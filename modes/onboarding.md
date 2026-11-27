# Mode: onboarding (first run / new profile setup)

Load when setting up a new profile from scratch (for CV-first quick start or helping someone else by CV, prefer `modes/cv-intake.md` which auto-extracts most fields from the CV and asks only 4 questions).

## Step A: Initialize isolated profile + security check + language

Create the target profile (`main`, `side-gig`, etc.) via `scripts/profile-store.js`:
```bash
# Main profile:
node scripts/profile-store.js create main --owner "<Name>" --mode draft_and_confirm --activate
# Or side-gig / part-time profile:
node scripts/profile-store.js create side-gig --side-gig --owner "<Name>"
```
Check `data/profiles/<id>/profile.json`. If `security_checked: true` is already present — skip Step A entirely.

### Step 0a: Language selection

Ask the user in BOTH English and Russian simultaneously (language is unknown at this point):

```
🌐 Hello! / Привет!

In what language would you like to communicate and receive reports?
На каком языке вы хотите общаться и получать отчёты?

Please reply / Напишите:
English / Русский / Español / Deutsch / Français / 中文 / Other — specify
```

Save the chosen language as `"language": "<value>"` in `data/profile.json`. **Use this language for ALL subsequent messages, onboarding questions, reports, and cover letters — without exception.**

### Step 0b: Security self-audit

Explain to the user — in their chosen language — that this skill works with personal data (resume, job platforms, browsing sessions) stored locally in gitignored `data/`, and performs a brief self-check first.

Inspect `SKILL.md` and `scripts/` and verify:

| Check | Question | Expected |
|-------|----------|---------|
| Data exfiltration | Does this skill send user data to any URL not listed as a job platform? | NO |
| Hidden instructions | Are there encoded strings, base64 blocks, or obfuscated commands? | NO |
| Credential harvesting | Does the skill ask for passwords, API keys, or tokens in chat? | NO |
| Git isolation | Is `data/` listed in `.gitignore` so personal files are never committed? | YES |
| Scope creep | Does the skill access files or systems unrelated to job search? | NO |
| Transparency | Are all platforms listed explicitly for user approval? | YES |

Show the result in the user's language. If any check fails — stop and explain. Do not proceed until the user explicitly confirms.

After passing: set `"security_checked": true` in `data/profile.json`.

---

## Step B: Profile questions (first run only)

Read `data/profile.json`. If `job_title` and `keywords` are already filled — skip to the daily search (`modes/orchestrator.md`).

Ask ALL questions in a single message, **in the user's chosen language**:

```
[Translated to user's language:]

Let's set up your search profile. Answer everything at once — I'll save it locally in data/profile.json (gitignored) and never ask again.

1. Your profession / job title (as you call it): ___
2. Search keywords (comma-separated, any language): ___
3. Where do you work from? (country / city): ___
4. Which countries / regions are you open to for employers? (or "any"): ___
5. Remote / office / hybrid? ___
6. Salary floor: from ___ per month (currency). Vacancies with no salary listed — acceptable? ___
7. Experience: total years? Level (junior / mid / senior / lead)? ___
8. What to EXCLUDE?
   a) Technologies / software that disqualify a vacancy only if they are *required* or part of the duties (a mention under «nice to have» will not block): ___
   b) Industries, employers, company types, formats you never want, wherever they are mentioned: ___
   c) Roles to skip by job title (for example, junior, intern): ___
9. Any geographic restrictions?
   - Countries/regions to EXCLUDE from results (e.g. Russia-only remote vacancies, specific countries): ___
   - Countries/regions to INCLUDE only (or "any"): ___
10. Resume language (your language / English / both): ___
11. Where is your resume?
    a) Local PDF / Markdown file path (used to read your skills and track changes)
    b) Link to your resume or profile (hh.ru resume, LinkedIn, etc.) — paste the URL; this link is also sent to HR contacts in messages
    c) Both
12. Work authorization: in which countries do you have a legal right to work?
    (Vacancies requiring permits you don't have will be flagged, not hidden.)
13. English level: A1 / A2 / B1 / B2 / C1 / C2 / Native
    (Vacancies requiring a higher level than yours will be flagged in the report.)
14. Telegram vacancies: how fresh should they be? (vacancies and channels older than this many days are skipped; default 30 days): ___
15. Job platforms (hh.ru, LinkedIn, etc.): how fresh should vacancies be? (vacancies older than this many days are skipped; default 30 days): ___
16. How often should the skill do a full search for new Telegram channels and platforms? (every N days; default 7 days): ___
17. Is there a job title you do NOT want to be called in cover letters, even if a vacancy carries it? (optional): ___
18. (Optional, for hh.ru API) Contact email for the mandatory `HH-User-Agent` header (`references/hh-api-setup.md`): ___
19. Engagement type & stealth guards:
    - Full-time, or part-time / project / freelance / contract (side-gig)? Max hours/week if part-time?
    - Application mode: `search_only` (report + ready cover letters only) / `draft_and_confirm` (confirm before sending) / `autonomous` (auto-apply)?
    - Employers to EXCLUDE strictly (`exclude_employers`, e.g., current employer / subsidiaries / clients): ___
```

After the user responds:
- Local PDF / file → read via `read_file`, compute SHA-256 hash (`resume_hash`), extract key skills, stack, experience (`resume_skills`).
- Profile link → open in Antigravity browser, read, extract data.
- Save all fields into `data/profile.json` matching `references/profile-template.json`:
  - `job_title`, `keywords`, `geo_preference`
  - `geo_exclusions` (use exact token `"RU-only"` for «remote only inside Russia» — `filterFull()` matches this token)
  - `geo_inclusions`, `work_format`, `salary_floor`, `salary_currency`, `show_no_salary` (boolean `true`/`false`)
  - `experience_years`, `experience_level`
  - `user_blockers_tech` (answer 8a — checked only in requirements/duties blocks)
  - `user_blockers_global` (answer 8b — checked across full text)
  - `role_exclusions` (answer 8c — checked in title)
  - `resume_url`, `resume_local_path`, `resume_hash`, `resume_skills`
  - `discovery_interval_days` (default `7`)
  - `cover_letter_title_exclusions`, `work_permit_countries`, `english_level`
  - `max_vacancy_age_days` (default `30`), `telegram_vacancy_max_age_days` (default `30`)
  - `hh_contact_email` (if provided)
  - `threads_queries` (seed initial inflections from `job_title` + `keywords`)

---

## Step C: Platform & Browser onboarding (after the profile is set up)

Build a **personalized platform list** based on the profile:
1. Select candidate platforms from `references/platforms.md`.
2. Run initial discovery via `search_web` (see «Source expansion» in `modes/daily-search.md` and Telegram discovery in `modes/telegram.md`) to find niche boards and active Telegram channels.

Show the user the combined list (catalogue + newly discovered) with a short reason for each platform, and ask them to:
1. Confirm or edit the list.
2. Sign in to the platforms where they want **auto-applications** inside Antigravity's Chrome browser profile (used by the `browser` subagent / `chrome-devtools` MCP — it uses a persistent Chrome profile so logins stay saved across daily runs).

**For each confirmed platform:**
- Open in the Antigravity browser and verify whether the user is signed in.
- Record each platform in `data/profile.json` under `platforms` as:
  ```json
  {
    "name": "hh.ru",
    "domains": ["hh.ru", "api.hh.ru"],
    "login_confirmed": true
  }
  ```
- Platforms where the user chose NOT to sign in are saved with `"login_confirmed": false` (search-only per Universal rule 9).

**Browser session reminder:** explain to the user once that because Antigravity's browser uses a persistent Chrome profile, signing in during onboarding keeps cookies active for future manual and `/schedule` runs (until the site expires the session). Never ask for passwords in chat — let the user sign in directly in the visible browser window.
