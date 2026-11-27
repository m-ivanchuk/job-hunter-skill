# Mode: creative opportunities

## Creative opportunities (on request)

A separate mode for artists, designers, and creative practitioners. Runs independently from the daily job search — does not affect `last_run_date`, application history, or job filters.

**Trigger phrases (any language):**
- "find open calls", "find residencies", "find art fairs", "find galleries for my work"
- "найди опен-коллы", "найди резиденции", "найди ярмарки", "найди галереи под мои работы"
- "find opportunities for [medium]", "where can I submit my work", "find calls for digital art / AI art / light installations"

**Before searching:** check `creative_profile` in `data/profile.json` (run `node scripts/profile-store.js init` first if `data/profile.json` does not exist). If `creative_profile` is null/empty, ask the user once:
1. Medium / format: digital art, AI art, painting, photography, light/sound installation, video, mixed media — or combination
2. Career stage: emerging / mid-career / established
3. Geography: open to international / Europe only / specific countries
4. What to find (can pick several):
   - Open calls & competitions
   - Residencies
   - Art fairs (to apply as exhibitor)
   - Galleries (to approach for representation or exhibition)
5. Deadline horizon: 3 months / 6 months / 1 year / custom. **Default: 1 year.** User can update anytime by saying «update my creative profile» or «change deadline horizon».

Save answers under `"creative_profile"` in `data/profile.json`. On subsequent runs — skip the interview and use the saved profile.

---

### 6a: Open calls & competitions

Search sources via `search_web` + Antigravity browser (`browser` subagent / `chrome-devtools` MCP):
- **Aggregators:** `e-flux.com/announcements`, `artrabbit.com`, `callforentry.org` (CaFÉ), `submittable.com`, `transartists.org`, `resartis.org`
- **Medium-specific:** Ars Electronica (digital/AI), FILE Festival, ISEA, Prix Net Art — for digital/AI/interactive work
- **Web search:** `"open call" [medium] [year] deadline site:e-flux.com OR site:artrabbit.com`

**Rules:**
- Deadline must be in the future (today or later) — never show expired calls.
- Respect `deadline_horizon` from `creative_profile` (default: 1 year ahead).
- Rolling / ongoing deadlines: include and label clearly as «Rolling».
- Verify every link in the Antigravity browser: must open without error, lead to the current cycle, and point directly to the **application page** (never a generic homepage).
- If direct access is blocked → verify via a secondary source (aggregator listing) and note it in «Примечания».

---

### 6b: Residencies

Search sources: `resartis.org`, `transartists.org`, `artistcommunities.org`, `e-flux.com/announcements`.

Filter by:
- Medium compatibility (a residency for painters ≠ a residency for digital/AI art)
- Geography (if user specified)
- Duration (note weeks/months)
- Stipend / accommodation availability — flag explicitly

---

### 6c: Art fairs (exhibitor applications)

- **Major international:** Frieze, Art Basel, NADA, Untitled Art Fair, Liste, CHART, Future Fair
- **Digital/new media focused:** Ars Electronica Festival, transmediale, ISEA, Mutek
- **Emerging artist fairs:** Supermarket Art Fair, VOLTA, Paper Positions

Search via `search_web`: `"[fair name] [year] application" OR "open application [fair name]"`

**Rules:**
- Application deadline must be in the future.
- State clearly whether the fair accepts artists directly or galleries only.
- Include application/booth fee if mentioned.
- Link must go directly to the application page, not the homepage.

---

### 6d: Galleries (for representation or exhibition proposals)

**Only suggest galleries matching the user's medium.** A painting gallery is irrelevant for AI/digital art.

- **Digital / AI art / new media:** search `"digital art gallery" open submissions [year]`, `"AI art" gallery representation`, `"new media art" gallery call`. Known references: Bitforms Gallery (NY), Gazelli Art House (London/Baku), Nome Gallery (Berlin), Panke Gallery (Berlin), ADM Gallery (Singapore), DAM Gallery (Berlin/Frankfurt).
- **Light/sound/installation (large-format):** require venues with technical capacity (high ceilings, blackout, AV infrastructure). Search `"immersive art" venue open call`, `"light installation" residency`, `"sound installation" exhibition proposal`.

Output per gallery: Name + city, focus/medium, whether unsolicited submissions are accepted (and how), direct clickable link to submissions page/contact, and whether submissions are open vs ongoing.

---

### 6e: Report format for creative opportunities

Write to **`data/reports/creative-YYYY-MM-DD.md`** AND present it as a separate user-facing Antigravity Markdown Artifact (never mix with the job search report):

```markdown
# 🎨 Творческие возможности — [дата]

## 📊 Итого
- Опен-коллы: N (дедлайны до [горизонт из creative_profile, по умолчанию 1 год])
- Резиденции: N
- Арт-ярмарки (открытые заявки): N
- Галереи (принимают заявки): N
- Удалено (истёк дедлайн / ссылка не работает): N

---

## 📋 Опен-коллы и конкурсы [N]
Для каждого — отдельный блок:
**[Название]**
🔗 [Страница подачи заявки](https://url)
📅 Дедлайн: [дата] / Rolling
💰 Взнос: [сумма или «бесплатно»]
📍 [место или «международный / онлайн»]
📝 [1 предложение о том, что ищут]

---

## 🏡 Резиденции [N]
Для каждой:
**[Название] — [место]**
🔗 [Страница резиденции](https://url)
📅 Дедлайн: [дата] / Rolling
⏱ Длительность: [недели/месяцы]
💰 Стипендия / жильё: [да/нет/частично]
📝 [соответствие медиуму + 1 предложение]

---

## 🖼 Арт-ярмарки — открытые заявки [N]
Для каждой:
**[Название ярмарки] — [город, год]**
🔗 [Страница заявки](https://url)
📅 Дедлайн заявки: [дата]
👤 Принимают: художников напрямую / только галереи / и тех и других
💰 Стоимость стенда: [если указана]

---

## 🏛 Галереи — принимают заявки [N]
Для каждой:
**[Название галереи] — [город]**
🔗 [Страница для заявок](https://url)
📬 Как подать: [email / онлайн-форма / опен-колл]
🎨 Фокус: [что показывают]
📝 [1 предложение о соответствии]

---

## ⚠️ Примечания
(Ссылки без верификации, ярмарки только для галерей, опен-коллы за пределами горизонта и т.д.)
```
