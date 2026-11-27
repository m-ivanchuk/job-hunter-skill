# Mode: report (Stage 4 — Report)

## Report — Local Markdown + Shareable HTML + Antigravity Artifact (profile-scoped)

Save the daily report to **`data/profiles/<id>/reports/YYYY-MM-DD.md`**, render a self-contained shareable HTML version right next to it (**`data/profiles/<id>/reports/YYYY-MM-DD.html`**), AND present the report as a **user-facing Antigravity Markdown Artifact** (in `<appDataDir>/brain/<conversation-id>/job-hunter-report-<id>-YYYY-MM-DD.md`, with clickable links and `UserFacing: true`).

Generate the HTML version after writing the `.md` report:
```bash
node scripts/render-html-report.js --in data/profiles/<id>/reports/YYYY-MM-DD.md
```
This produces an offline-readable HTML file with Match badges, live table search, and 1-click «Скопировать письмо» buttons — ideal for forwarding via Telegram/email to another candidate. Also store `"last_report_path": "data/profiles/<id>/reports/YYYY-MM-DD.md"` via `node scripts/profile-store.js set-date --profile-id <id> --field last_report_path --value ...`.

Include the profile ID, candidate name (`owner_name`), and execution mode (`search_only` / `draft_and_confirm` / `autonomous`) in the subtitle line so multi-profile reports are immediately distinguishable and safe to forward.

**Always create the report — even if 0 vacancies passed filters.** When 0 vacancies pass, include the filter breakdown from `filtered.json` → `summary.blocked_by_reason` and suggest relaxing the top filter.

**⛔ FORMAT IS LOCKED. Never change section order, column names, or structure. Only the user can authorize format changes.**

**Document structure — REQUIRED 7 sections in this exact order, every run, no exceptions:**

```markdown
# Отчёт по поиску работы — [число месяца на русском / date in user's language]

[дата] · [имя пользователя из профиля]

[Краткое summary: первая строка — «N авто-откликов, N TG-сообщений, N вакансий требуют ручного отклика» (при необходимости с «отправлено без участия пользователя», «поиск новых платформ: пропущен, следующий [дата]»). Ниже — маркированный список «Источники»: по одному пункту на каждый обязательный источник в виде «[Источник] — проверен (N страниц, M проверено, K прошли фильтр) / недоступен (причина) / не поддерживает нужный поиск (что отсутствует) / не проверен (причина)». Источники со статусом «недоступен» и «не проверен» дополнительно попадают в «Что сделать вручную» с точным действием.]

## Авто-отклики [N]
Таблица: Платформа | Вакансия | Компания | Статус | Свежесть
- Вакансия — кликабельная ссылка: [Название вакансии](https://url)
- Статус — что сделано: «Отклик», «Отклик + сопроводительное письмо», «Отклик через форму» и т.д. (если дубль объединён из нескольких источников, указать «найдена на: ...»; если `seen_before: true`, добавить 👁)
- Свежесть — результат `checkFreshness()`: «актуальна» / «⚠️ неизвестно» (статусы «вероятно устарела» и «закрыта» блокируются на этапе фильтрации и сюда не попадают)
(Секция включает ВСЕ платформы вместе: hh.ru, getmatch, geekjob, hirify и др. — не разбивать по платформам)

## TG-сообщения отправлены [N]
Таблица: Компания | Должность | Платформа | HR | Статус
- Должность — кликабельная ссылка на вакансию или прямой пост в канале (`https://t.me/<channel>/<id>`)

## Требуют ручного отклика [N]
Таблица: Платформа | Компания | Должность | Как откликнуться | Свежесть
- Должность — кликабельная ссылка на вакансию
- Как откликнуться — точная причина (тестовое задание, капча, форма, «вероятный дубль: [сигналы]», «пограничный блокер: ...», «формат не указан», ⚠️ разрешение на работу / уровень английского)
- Свежесть — результат `checkFreshness()`: «актуальна» / «⚠️ неизвестно»
- Если пользователь позже сообщит «просмотрено, больше не присылать» по какой-то вакансии — добавить её ID через `node scripts/profile-store.js add-manual-reviewed --id <id>`

## Заблокированы / Plus [N]
Таблица: Платформа | Компания | Должность | Причина
- Должность — кликабельная ссылка на вакансию (если доступна)

## Новые платформы — результаты поиска
Таблица: Платформа | Вакансия (ссылка) | Компания | Статус/Действие
- ТОЛЬКО платформы, найденные поиском новых платформ этого запуска и ещё не бывшие в профиле (или search-only платформы без логина с пометкой «Требуется регистрация»). Если новых платформ нет или поиск идёт по графику не в этот запуск — одна строка с пояснением и датой следующего поиска.
- Вакансия — кликабельная ссылка
- Статус/Действие — «Требуется регистрация», «Нет подходящих» и т.д.

## Что сделать вручную
Нумерованный список. Каждый пункт содержит кликабельную ссылку на вакансию/платформу и точное описание действия (включая все источники со статусом «недоступен» / «не проверен», протухшие авторизации, капчи, неподтверждённые приглашения).

## Список новых платформ этого запуска
Таблица: Платформа | URL | Найдено вакансий | Добавлена в профиль?
(Перечислить ТОЛЬКО платформы и TG-каналы, где в этом запуске найдена хотя бы одна подходящая вакансия.
После создания отчёта — автоматически добавить эти платформы в `data/profile.json`.)
```

---

**Rules for the report:**

1. **ALL links MUST be clickable** — format `[anchor text](https://full-url)`. Never bare URLs anywhere in tables or lists.
2. **Verify ALL links BEFORE finalizing** — check every vacancy link in the Antigravity browser (`browser` subagent / `chrome-devtools` MCP):
   - hh.ru and Hirify links: verify via `fetch(url, { method: 'HEAD' })` evaluated inside their domain tab.
   - External career sites: navigate directly in a browser tab (CORS blocks cross-origin `fetch`).
   - If a link returns `ERR_CONNECTION_RESET`, `404`, or «Не удается получить доступ» — remove that row or mark clearly «⚠️ сайт недоступен».
3. **Hirify short URL format** — use `https://hirify.me/jobs/[ID]` (without slug), which returns HTTP 200.
4. **Document title** — in the user's chosen language with the date. Russian users: «Отчёт по поиску работы — 26 ноября 2026».
5. **Empty sections stay present** — never omit any of the 7 sections; an empty section gets «Нет вакансий» or «—».
6. **New platforms auto-save** — after finalizing the report, add every verified new platform/channel from «Список новых платформ этого запуска» into `data/profile.json` automatically.
7. **New platforms section holds only new/search-only platforms** — platforms already registered in `data/profile.json` go to «Авто-отклики», «Требуют ручного отклика», and «Заблокированы / Plus».
8. **Format is immutable** — do NOT rearrange sections, rename columns, merge sections, or add/remove sections without explicit user instruction.
9. **No walls of text** — every summary, note, or explanation is written as short paragraphs or bullet lists (one item per platform, reason, or step). Never output one solid block of text.
10. **Pending invitations & staleness** — read `pending_invitations` from `data/runs/YYYY-MM-DD/filtered.json` (checked by `checkPendingItemFreshness()`). Show only invitations received within the last 60 days, newest first (company, role, clickable vacancy link, date). Flag items with `вероятно устарело` or `неизвестно` with ⚠️ inside existing sections (no new section added).

---

**CV-First / `search_only` / `draft_and_confirm` appendix:**
When running in `search_only` (e.g. helping someone by CV via `modes/cv-intake.md`) or `draft_and_confirm` mode, keep the locked 7 sections above intact and append **after** Section 7:
- **«Приложение: Готовые сопроводительные письма под CV»** — top matching vacancies ranked by CV Match (`High` / `Medium`), each with a 1-line fit/gap note and a ready-to-copy 5-part cover letter.
- **«Рекомендации по усилению CV»** (optional, 3–5 bullets) — recurring market requirements seen in matching vacancies that aren't highlighted yet in the CV.

**Run journal & profile dates:**
After the report is finalized:
1. Finalize today's row in `data/profiles/<id>/run-journal.md` (`references/run-journal.md`) with actual end time, totals, and next full-discovery date.
2. Update profile dates:
   ```bash
   node scripts/profile-store.js set-date --profile-id <id> --field last_run_date --value YYYY-MM-DD
   node scripts/profile-store.js set-date --profile-id <id> --field last_report_path --value data/profiles/<id>/reports/YYYY-MM-DD.md
   ```
3. Check whether the profile schema changed and give the neutral-template reminder if needed.

---

## ⛔ Stage 4 (Report) — Exit checklist

Before declaring the run complete, verify ALL:

- [ ] Report written to `data/reports/YYYY-MM-DD.md` AND presented as a user-facing Antigravity Markdown Artifact
- [ ] All 7 required sections present in exact order: Авто-отклики, TG-сообщения отправлены, Требуют ручного отклика, Заблокированы / Plus, Новые платформы — результаты поиска, Что сделать вручную, Список новых платформ этого запуска
- [ ] Every vacancy row in every section has a clickable link `[Название](https://url)` — zero bare URLs
- [ ] Every Telegram vacancy row has `tg_message_link` populated (`https://t.me/<channel>/<id>`)
- [ ] All links were verified (HEAD on hh.ru/Hirify; browser navigation on external sites)
- [ ] Summary contains the per-source ledger list with statuses and counts
- [ ] No section omitted (empty sections explicitly show «Нет вакансий» / «—»)
- [ ] No walls of text (rule 9)
- [ ] Newly discovered verified platforms/channels were saved to `data/profile.json`
- [ ] `data/run-journal.md` finalized and `last_run_date` / `last_report_path` updated in `data/profile.json`
- [ ] Clickable link to the report file/artifact provided to the user in chat
