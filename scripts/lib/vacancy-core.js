'use strict';

// ============================================================================
// Job Hunter — Canonical Deterministic Core (Filter, Dedup, Freshness, Helpers)
// Single source of truth used by scripts/filter-pipeline.js and references/tests.js.
// Zero external dependencies (Node.js built-ins only).
// ============================================================================

// ─── 1. FILTERING (canonical implementation from references/filters.md) ─────

const W = s => new RegExp('(^|[^а-яёa-z0-9])(?:' + s + ')([^а-яёa-z0-9]|$)', 'i');
const esc = k => String(k).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRe = k => new RegExp('(^|[^а-яёa-z0-9])' + esc(k) + '([^а-яёa-z0-9]|$)', 'i');

// Keep only the blocks that count as requirements/duties.
// No headings found => whole text (safe default: block if unknown structure).
// Headings found but none is a requirements heading => empty string (safe default:
// do NOT block on conditions / nice-to-have / company-info only — BUG-6 fix).
function requirementsBlock(desc) {
  const text = (desc || '').replace(/\r/g, '');
  const head = /^\s*(требовани[яй]|ожидани[яй]|обязанности|задачи|чем\s+предстоит\s+заниматься|что\s+нужно\s+делать|requirements|responsibilities|you\s+will|what\s+you.ll\s+do|будет\s+плюсом|желательно|nice\s+to\s+have|условия|мы\s+предлагаем|о\s+компании|бонусы)[^\n]{0,40}:?\s*$/gim;
  const marks = [...text.matchAll(head)].map(m => ({ i: m.index, name: m[1].toLowerCase() }));
  if (!marks.length) return text;
  const counts = /^(требовани|ожидани|обязанност|задачи|чем|что\s+нужно|requirements|responsibilities|you|what)/;
  let out = '';
  marks.forEach((m, k) => {
    if (counts.test(m.name)) {
      out += text.slice(m.i, marks[k + 1] ? marks[k + 1].i : text.length) + '\n';
    }
  });
  return out.trim() || '';
}

// filterFull — the single filter entry point.
// Pass 1 — absolute exclusions (probation, stealth exclude_employers, intern/junior, role_exclusions)
// Pass 2 — mandatory role condition (must match title)
// Pass 3 — personal hard filters (geo, full-time-only for side-gig, global blockers, tech blockers)
const PART_TIME_SIGNAL_RE =
  /part[\s-]*time|парт[\s-]*тайм|частичн[а-яё]*\s+занятост|неполн[а-яё]*\s+(?:рабоч|дн|занят)|проектн[а-яё]*\s+(?:работ|занят|участи)|подработк|фриланс|freelance|contract|контракт|почасов|hourly|гибк[а-яё]*\s+график|flexible\s+hours|совмещени/i;

const FULL_TIME_ONLY_RE =
  /полная\s+занятость,\s*полный\s+день|полный\s+рабочий\s+день|график\s+(?:работы\s+)?5\/2|пятидневк[а-яё]*|только\s+(?:полная\s+занятость|full[\s-]*time)|full[\s-]*time\s+only|40\s*(?:ч|час|hours?)\s*(?:\/|\s+в\s+|\s+per\s+)(?:нед|week)/i;

function extractCompanyName(vac) {
  if (!vac) return '';
  if (typeof vac.company === 'string') return vac.company;
  return vac.company?.name || vac.company?.visibleName || vac.employer?.name || '';
}

function filterFull(name, desc, vac, profile) {
  const prof = profile || {};
  if (vac && vac.employment?.id === 'probation') {
    return { pass: false, reason: 'probation-hh' };
  }

  const titleOnly = (name || '').replace(/\s+/g, ' ').trim();
  const full = (titleOnly + ' ' + (desc || '')).replace(/\s+/g, ' ');
  const vacCompany = extractCompanyName(vac);
  const vacCompanyNorm = normCompany(vacCompany);
  const checks = [];

  // Pass 1a: stealth employer exclusion (highest priority — e.g. current employer / clients)
  for (const emp of (prof.exclude_employers || [])) {
    if (!emp || !String(emp).trim()) continue;
    const empNorm = normCompany(emp);
    const companyHit =
      vacCompany &&
      (wordRe(emp).test(vacCompany) ||
        (empNorm && vacCompanyNorm && (vacCompanyNorm === empNorm || wordRe(empNorm).test(vacCompanyNorm))));
    if (companyHit || wordRe(emp).test(full)) {
      return { pass: false, reason: 'employer-excluded:' + emp };
    }
  }
  checks.push('exclude-employers');

  // Pass 1b: title-only hard stops (checked before keyword match — BUG-B, BUG-C)
  if (prof.experience_level && prof.experience_level !== 'junior') {
    if (/стажировк|стажер|стажёр|стажёром|ученик|ищем\s+стаж/i.test(titleOnly)) {
      return { pass: false, reason: 'intern' };
    }
    if (W('junior|intern|trainee|apprentice').test(titleOnly)) {
      return { pass: false, reason: 'junior' };
    }
    if (/младший\s+аналитик/i.test(titleOnly)) {
      return { pass: false, reason: 'junior' };
    }
  }
  checks.push('experience-level');

  for (const r of (prof.role_exclusions || [])) {
    if (wordRe(r).test(titleOnly)) {
      return { pass: false, reason: 'role-excluded:' + r };
    }
  }
  checks.push('role-exclusions');

  // Pass 2: role match (keyword must appear in title)
  const roles = (prof.keywords || [])
    .concat(prof.job_title ? [prof.job_title] : [])
    .filter(Boolean)
    .map(esc)
    .join('|');
  if (roles && !new RegExp(roles, 'i').test(titleOnly)) {
    return { pass: false, reason: 'role-mismatch' };
  }
  checks.push('role-match');

  // Pass 3: personal filters (BUG-A fix: резидент[а-яё]*)
  if (
    (prof.geo_exclusions || []).some(g => /^ru-only$/i.test(g)) &&
    /удалённо\s+по\s+Росси|удаленно\s+по\s+Росси|удалённо\s+по\s+РФ|удаленно\s+по\s+РФ|на\s+территории\s+РФ|на\s+территории\s+России|работ[а-яё]*\s+в\s+РФ|только\s+в\s+РФ|только\s+в\s+России|резидент[а-яё]*\s+РФ|только\s+для\s+граждан\s+РФ|только\s+граждан[а-яё]*\s+РФ/i.test(full)
  ) {
    return { pass: false, reason: 'RU-only' };
  }
  checks.push('geo-exclusions');

  // Side-gig / part-time guard: block strict full-time-only roles when opted in
  if (prof.exclude_full_time_only === true) {
    const hasPartTimeSignal =
      PART_TIME_SIGNAL_RE.test(full) ||
      ['part', 'project'].includes(String(vac?.employment?.id || '').toLowerCase());
    if (!hasPartTimeSignal) {
      if (
        (vac && vac.employment?.id === 'full') ||
        FULL_TIME_ONLY_RE.test(full)
      ) {
        return { pass: false, reason: 'full-time-only' };
      }
    }
  }
  checks.push('engagement-type');

  const globalB = prof.user_blockers_global || prof.user_blockers || [];
  for (const b of globalB) {
    if (wordRe(b).test(full)) {
      return { pass: false, reason: 'blocker-global:' + b };
    }
  }
  checks.push('blockers-global');

  const req = requirementsBlock(desc);
  const reqFull = titleOnly + (req ? ' ' + req : '');
  for (const b of (prof.user_blockers_tech || [])) {
    if (wordRe(b).test(reqFull)) {
      return { pass: false, reason: 'blocker-tech:' + b };
    }
  }
  checks.push('blockers-tech');

  return { pass: true, checks };
}

// ─── 2. DEDUPLICATION (canonical implementation from references/dedup.md) ───

const normText = s =>
  (s || '')
    .toLowerCase()
    .replace(/[«»""''\-–—\/\\|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const normCompany = s =>
  normText(s)
    .replace(
      /(?<![а-яёa-z0-9])(?:ооо|оао|зао|пао|ао|нко|ип|inc\.?|ltd\.?|llc\.?|gmbh|s\.?a\.?|b\.?v\.?|corp\.?)(?![а-яёa-z0-9])/gi,
      ''
    )
    .replace(/\s+/g, ' ')
    .trim();

function normUrl(u) {
  if (!u) return '';
  try {
    const p = new URL(u.startsWith('http') ? u : 'https://' + u);
    return (p.hostname.replace(/^www\./, '') + p.pathname).replace(/\/$/, '').toLowerCase();
  } catch {
    return (u || '').toLowerCase().trim();
  }
}

function trigramSim(a, b) {
  if (!a || !b) return 0;
  const tri = s => {
    const t = new Set();
    for (let i = 0; i < s.length - 2; i++) t.add(s.slice(i, i + 3));
    return t;
  };
  const ta = tri(a);
  const tb = tri(b);
  let inter = 0;
  ta.forEach(g => {
    if (tb.has(g)) inter++;
  });
  return (2 * inter) / (ta.size + tb.size || 1);
}

function vacancyFingerprint(a, b) {
  const signals = [];
  let score = 0;

  if (a.id && b.id && a.id === b.id) {
    return { score: 100, signals: ['exact-id'] };
  }

  const normA_url = normUrl(a.url);
  const normB_url = normUrl(b.url);

  if (normA_url && normB_url && normA_url === normB_url) {
    signals.push('exact-url');
    score += 90;
  } else if (normA_url && normB_url) {
    const canon = u => u.split('?')[0];
    if (canon(normA_url) === canon(normB_url)) {
      signals.push('canonical-url');
      score += 80;
    }
  }

  const compA = normCompany(a.company);
  const compB = normCompany(b.company);
  const titleA = normText(a.title);
  const titleB = normText(b.title);

  if (compA && compB && compA === compB) {
    if (titleA && titleB && titleA === titleB) {
      signals.push('exact-company-title');
      score += 60;
    } else if (titleA && titleB) {
      const sim = trigramSim(titleA, titleB);
      if (sim >= 0.85) {
        signals.push('company-match+title-sim:' + sim.toFixed(2));
        score += 50;
      }
    }
  }

  if (score === 0) return { score: 0, signals: ['distinct'] };

  if (a.location && b.location) {
    const locA = normText(a.location);
    const locB = normText(b.location);
    if (locA && locB && locA === locB) {
      signals.push('location-match');
      score += 10;
    }
  }

  if (a.posted_date && b.posted_date) {
    const diff = Math.abs(new Date(a.posted_date) - new Date(b.posted_date)) / 86400000;
    if (diff <= 7) {
      signals.push('date-within-7d');
      score += 5;
    }
  }

  if (a.salary_min != null && b.salary_min != null && a.salary_min > 0 && b.salary_min > 0) {
    const ratio = Math.abs(a.salary_min - b.salary_min) / Math.max(a.salary_min, b.salary_min);
    if (ratio <= 0.1) {
      signals.push('salary-match');
      score += 5;
    }
  }

  return { score, signals };
}

function mergeVacancies(canonical, duplicate) {
  const seen_in = [
    ...(canonical.seen_in || [
      {
        platform: canonical.platform,
        url: canonical.url,
        id: canonical.id,
        posted_date: canonical.posted_date,
        source_channel: canonical.source_channel || null,
        tg_message_link: canonical.tg_message_link || null,
      },
    ]),
  ];
  seen_in.push({
    platform: duplicate.platform,
    url: duplicate.url,
    id: duplicate.id,
    posted_date: duplicate.posted_date,
    source_channel: duplicate.source_channel || null,
    tg_message_link: duplicate.tg_message_link || null,
  });

  const dates = seen_in.map(s => s.posted_date).filter(Boolean).sort();
  const earliest_date = dates[0] || canonical.posted_date;

  return {
    ...canonical,
    seen_in,
    posted_date: earliest_date,
    dedup_confidence: 'confident',
    dedup_flag: null,
  };
}

function dedupVacancies(raw, history) {
  const result = [];
  const usedIdx = new Set();

  for (let i = 0; i < raw.length; i++) {
    if (usedIdx.has(i)) continue;

    let canonical = { ...raw[i] };
    if (!canonical.seen_in) {
      canonical.seen_in = [
        {
          platform: canonical.platform,
          url: canonical.url,
          id: canonical.id,
          posted_date: canonical.posted_date,
          source_channel: canonical.source_channel || null,
          tg_message_link: canonical.tg_message_link || null,
        },
      ];
    }

    for (let j = i + 1; j < raw.length; j++) {
      if (usedIdx.has(j)) continue;
      const fp = vacancyFingerprint(canonical, raw[j]);
      if (fp.score >= 70) {
        canonical = mergeVacancies(canonical, raw[j]);
        usedIdx.add(j);
      } else if (fp.score >= 50) {
        canonical = mergeVacancies(canonical, raw[j]);
        canonical.dedup_confidence = 'probable';
        canonical.dedup_flag = 'probable';
        canonical.dedup_signals = fp.signals;
        usedIdx.add(j);
      }
    }

    for (const h of (history || [])) {
      const fp = vacancyFingerprint(canonical, h);
      if (fp.score >= 70) {
        canonical.seen_before = true;
        canonical.seen_before_id = h.id;
        break;
      }
    }

    result.push(canonical);
  }

  return result;
}

// ─── 3. FRESHNESS (canonical implementation from references/freshness.md) ───

function checkFreshness(vacancy, profile) {
  const maxAge = (profile && profile.max_vacancy_age_days) || 30;

  const daysBetween = (a, b) => {
    const msA = a instanceof Date ? a.getTime() : new Date(a).getTime();
    const msB = b instanceof Date ? b.getTime() : new Date(b).getTime();
    if (isNaN(msA) || isNaN(msB)) return null;
    return Math.floor(Math.abs(msB - msA) / 86400000);
  };

  const now = new Date();

  // 1. Explicit closure — highest priority
  if (vacancy.closed === true || vacancy.status === 'closed') {
    return { freshness: 'закрыта', reason: 'vacancy marked closed by employer' };
  }

  // 2. Page unavailable — inconclusive; do not conclude closed
  if (vacancy.page_available === false) {
    return { freshness: 'вероятно устарела', reason: 'page unavailable (closure unconfirmed)' };
  }

  // 3. Best available date: published_at > updated_at > verified_at
  //    discovered_at is NEVER used as published_at
  const refDate = vacancy.published_at || vacancy.updated_at || vacancy.verified_at || null;

  if (!refDate) {
    return {
      freshness: 'неизвестно',
      reason: 'no date available (published_at, updated_at and verified_at all absent)',
    };
  }

  const age = daysBetween(refDate, now);
  if (age === null) {
    return { freshness: 'неизвестно', reason: 'date present but unparseable: ' + String(refDate) };
  }

  const src = vacancy.published_at
    ? 'published_at'
    : vacancy.updated_at
      ? 'updated_at'
      : 'verified_at';

  if (age <= maxAge) {
    return { freshness: 'актуальна', reason: `${age} days old (threshold ${maxAge}, source: ${src})` };
  }

  return { freshness: 'вероятно устарела', reason: `${age} days old (threshold ${maxAge}, source: ${src})` };
}

function checkPendingItemFreshness(item, profile) {
  const maxAge = (profile && profile.max_vacancy_age_days) || 45;
  const ref = item.received_date || item.noted_date || null;
  if (!ref) {
    return { freshness: 'неизвестно', reason: 'дата не указана — возможно устарело' };
  }
  const age = Math.floor((Date.now() - new Date(ref).getTime()) / 86400000);
  if (isNaN(age)) {
    return { freshness: 'неизвестно', reason: 'дата не читается: ' + String(ref) };
  }
  if (age > maxAge) {
    return {
      freshness: 'вероятно устарело',
      reason: `${age} дней с момента получения (порог ${maxAge})`,
    };
  }
  return { freshness: 'актуально', reason: `${age} дней` };
}

// ─── 4. SALARY, TEST ASSIGNMENT, PLATFORM & HISTORY HELPERS ────────────────

const SALARY_RATES = { RUR: 90, RUB: 90, KZT: 500, BYN: 3.2, BYR: 3.2, UZS: 12800 };

function toUsd(amount, currency) {
  const val = Number(amount);
  if (!Number.isFinite(val) || val <= 0) return null;
  const curr = String(currency || 'RUR').toUpperCase();
  if (curr === 'USD') return val;
  if (curr === 'EUR') return val * 1.05;
  return val / (SALARY_RATES[curr] || 90);
}

function checkSalary(vacancy, profile) {
  const prof = profile || {};
  const floorRaw = prof.salary_floor;
  const showNoSalary =
    prof.show_no_salary === undefined || prof.show_no_salary === null
      ? true
      : typeof prof.show_no_salary === 'boolean'
        ? prof.show_no_salary
        : !/^no|false|нет$/i.test(String(prof.show_no_salary).trim());

  const comp = vacancy.compensation || vacancy.raw?.compensation || vacancy.raw?.salary || null;
  const minVal = vacancy.salary_min ?? comp?.from ?? null;
  const maxVal = vacancy.salary_max ?? comp?.to ?? null;
  const noComp =
    (comp && comp.noCompensation === true) ||
    ((minVal == null || Number(minVal) <= 0) && (maxVal == null || Number(maxVal) <= 0));

  if (noComp) {
    if (!showNoSalary && floorRaw != null && Number(floorRaw) > 0) {
      return { pass: false, reason: 'no-salary' };
    }
    return { pass: true, reason: 'no-salary-allowed' };
  }

  if (floorRaw == null || Number(floorRaw) <= 0) {
    return { pass: true, reason: 'no-floor-configured' };
  }

  const vacCurr =
    vacancy.salary_currency ||
    comp?.currencyCode ||
    comp?.currency?.code ||
    comp?.currency ||
    'RUR';
  const floorCurr = prof.salary_currency || 'RUR';

  // Use the upper bound if available (fair comparison for salary ranges), else lower bound
  const numericSalary = maxVal != null && Number(maxVal) > 0 ? Number(maxVal) : Number(minVal);
  const vacUsd = toUsd(numericSalary, vacCurr);
  const floorUsd = toUsd(Number(floorRaw), floorCurr);

  if (vacUsd != null && floorUsd != null && vacUsd < floorUsd) {
    return {
      pass: false,
      reason: `salary-below-floor:${numericSalary} ${vacCurr} < ${floorRaw} ${floorCurr}`,
    };
  }
  return { pass: true, reason: 'salary-ok' };
}

function hasTestAssignment(vacancy) {
  const desc = vacancy.full_description || vacancy.description || vacancy.description_snippet || '';
  return (
    vacancy.has_test === true ||
    vacancy.raw?.has_test === true ||
    /тестовое задание|test\s*task/i.test(desc)
  );
}

function derivePlatformAppliedKey(hostOrPlatform) {
  const raw = String(hostOrPlatform || 'hh.ru').toLowerCase().trim();
  const host = raw.replace(/^https?:\/\//, '').split('/')[0];
  if (
    host === 'hh' ||
    host.includes('hh.ru') ||
    host.includes('hh.kz') ||
    host.includes('hh.uz') ||
    host.includes('hh.ge') ||
    host.includes('hh.am') ||
    host.includes('rabota.by')
  ) {
    return 'applied_ids';
  }
  const slug = host
    .replace(/^(career\.|www\.|jobs\.)/, '')
    .replace(/\.(ru|com|me|io|net|co|org)$/, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  return `${slug || 'other'}_applied_ids`;
}

function collectSuppressedIdSet(profile) {
  const prof = profile || {};
  const suppressed = new Set();
  const addId = id => {
    if (id == null || id === '') return;
    const s = String(id).trim();
    suppressed.add(s);
    // Also index bare numeric/raw suffix if prefixed like hh_12345
    const idx = s.indexOf('_');
    if (idx > 0 && idx < s.length - 1) suppressed.add(s.slice(idx + 1));
  };

  for (const id of (prof.manual_reviewed || [])) addId(id);
  for (const id of (prof.applied_ids || [])) addId(id);
  for (const id of (prof.habr_applied_ids || [])) addId(id);
  for (const key of Object.keys(prof)) {
    if (key.endsWith('_applied_ids') && key !== 'applied_ids' && key !== 'habr_applied_ids') {
      for (const id of (prof[key] || [])) addId(id);
    }
  }
  return suppressed;
}

function isVacancySuppressed(vacancy, suppressedSet) {
  if (!vacancy || !suppressedSet || suppressedSet.size === 0) return false;
  const candidates = [
    vacancy.id,
    vacancy.vacancyId,
    vacancy.raw?.id,
    vacancy.raw?.vacancyId,
  ]
    .filter(v => v != null && v !== '')
    .map(v => String(v).trim());

  for (const c of candidates) {
    if (suppressedSet.has(c)) return true;
    const idx = c.indexOf('_');
    if (idx > 0 && idx < c.length - 1 && suppressedSet.has(c.slice(idx + 1))) {
      return true;
    }
  }
  return false;
}

function buildDedupHistory(profile) {
  const prof = profile || {};
  const history = (prof.application_history || []).map(h => ({
    id: String(h.vacancy_id || h.id || ''),
    url: h.url || '',
    company: h.company || '',
    title: h.title || '',
  }));
  const historyIds = new Set(history.map(h => h.id).filter(Boolean));

  const addPlatformList = (list, platform) => {
    for (const id of (list || [])) {
      const sid = String(id);
      if (!historyIds.has(sid)) {
        history.push({ id: sid, platform, url: '', company: '', title: '' });
        historyIds.add(sid);
      }
    }
  };

  addPlatformList(prof.applied_ids, 'hh');
  addPlatformList(prof.habr_applied_ids, 'habr');
  for (const key of Object.keys(prof)) {
    if (key.endsWith('_applied_ids') && key !== 'applied_ids' && key !== 'habr_applied_ids') {
      addPlatformList(prof[key], key.replace(/_applied_ids$/, ''));
    }
  }

  return history;
}

function buildHhUserAgent(profile) {
  const contact = (profile && (profile.hh_contact_email || profile.email)) || 'user@example.com';
  return `JobHunterSkill/1.0 (${contact})`;
}

function buildHhSearchUrl(profile, page = 0) {
  const kws = ((profile && profile.keywords) || []).map(k => encodeURIComponent(k)).join('+OR+');
  const params = [`text=NAME%3A(${kws})`];
  if (!profile?.work_format || /remote|удал/i.test(profile.work_format)) {
    params.push('work_format=REMOTE');
  }
  const eng = (profile?.engagement_type || []).map(e => String(e).toLowerCase());
  const wantsPartTime = eng.some(e => ['part-time', 'part_time', 'part'].includes(e));
  const wantsProject = eng.some(e => ['project', 'freelance', 'contract', 'consulting'].includes(e));
  const wantsFull = eng.some(e => ['full-time', 'full_time', 'full'].includes(e));
  if (!wantsFull) {
    if (wantsPartTime) params.push('employment=part');
    if (wantsProject) params.push('employment=project');
  }
  if (profile?.flexible_schedule === true) {
    params.push('schedule=flexible');
  }
  params.push('order_by=publication_time');
  if (page > 0) params.push(`page=${page}`);
  return `https://hh.ru/search/vacancy?${params.join('&')}`;
}

function getEffectiveExecutionMode(profile) {
  if (!profile) return 'search_only';
  // Hard safety lock: profiles for other people (is_self === false) NEVER auto-apply
  if (profile.is_self === false) return 'search_only';
  const mode = String(profile.execution_mode || '').toLowerCase().trim();
  if (mode === 'search_only' || mode === 'draft_and_confirm' || mode === 'autonomous') {
    return mode;
  }
  // Backward compatibility for legacy/test fixtures without execution_mode
  return 'autonomous';
}

module.exports = {
  W,
  esc,
  wordRe,
  requirementsBlock,
  filterFull,
  normText,
  normCompany,
  normUrl,
  trigramSim,
  vacancyFingerprint,
  mergeVacancies,
  dedupVacancies,
  checkFreshness,
  checkPendingItemFreshness,
  SALARY_RATES,
  toUsd,
  checkSalary,
  hasTestAssignment,
  derivePlatformAppliedKey,
  collectSuppressedIdSet,
  isVacancySuppressed,
  buildDedupHistory,
  buildHhUserAgent,
  buildHhSearchUrl,
  getEffectiveExecutionMode,
};
