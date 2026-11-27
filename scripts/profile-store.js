#!/usr/bin/env node
'use strict';

// ============================================================================
// Job Hunter — Multi-Profile Local Store
// Manages isolated profiles under data/profiles/<id>/ + data/registry.json.
//
// Commands:
//   node scripts/profile-store.js create <id> [--mode search_only|draft_and_confirm|autonomous]
//                                             [--owner "Name"] [--other] [--side-gig] [--activate] [--force]
//   node scripts/profile-store.js list
//   node scripts/profile-store.js use <id>
//   node scripts/profile-store.js path [--profile-id <id>]
//   node scripts/profile-store.js init [--profile-id <id> | --profile <path>] [--force]
//   node scripts/profile-store.js show [--profile-id <id> | --profile <path>]
//   node scripts/profile-store.js add-applied --platform <host|slug> --id <id> [--profile-id <id> | --profile <path>]
//   node scripts/profile-store.js add-manual-reviewed --id <id> [--profile-id <id> | --profile <path>]
//   node scripts/profile-store.js set-date --field <field> --value <val> [--profile-id <id> | --profile <path>]
//   node scripts/profile-store.js record-history --json '<json>' [--profile-id <id> | --profile <path>]
//
// All commands also accept --data-dir <dir> (defaults to ./data).
// ============================================================================

const fs = require('fs');
const path = require('path');
const { derivePlatformAppliedKey, getEffectiveExecutionMode } = require('./lib/vacancy-core');
const {
  normalizeProfileId,
  getDataDir,
  readRegistry,
  writeRegistryAtomic,
  buildPathsForSlug,
  resolveProfilePaths,
} = require('./lib/profile-paths');

const TEMPLATE_PATH = path.resolve(__dirname, '../references/profile-template.json');

function parseArgs(argv) {
  const command = argv[2];
  const positionals = [];
  const args = {};
  for (let i = 3; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const name = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        args[name] = true;
      } else {
        args[name] = next;
        i++;
      }
    } else {
      positionals.push(token);
    }
  }
  return { command, positionals, args };
}

function readProfile(profilePath) {
  if (!fs.existsSync(profilePath)) {
    throw new Error(
      `Profile not found at ${profilePath}. Create one with 'node scripts/profile-store.js create <id>' or 'init'.`
    );
  }
  return JSON.parse(fs.readFileSync(profilePath, 'utf8'));
}

function writeProfileAtomic(profilePath, profile) {
  fs.mkdirSync(path.dirname(profilePath), { recursive: true });
  const tmpPath = `${profilePath}.tmp.${process.pid}`;
  fs.writeFileSync(tmpPath, JSON.stringify(profile, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, profilePath);
}

function ensureProfileDirs(paths) {
  fs.mkdirSync(paths.profile_dir, { recursive: true });
  fs.mkdirSync(paths.cv_dir, { recursive: true });
  fs.mkdirSync(paths.reports_dir, { recursive: true });
  fs.mkdirSync(paths.runs_dir, { recursive: true });
}

function registerProfile(dataDir, slug, profile, activate) {
  const reg = readRegistry(dataDir);
  reg.profiles[slug] = {
    owner_name: profile.owner_name || '',
    is_self: profile.is_self !== false,
    execution_mode: getEffectiveExecutionMode(profile),
    job_title: profile.job_title || '',
    engagement_type: profile.engagement_type || [],
    created_at: reg.profiles[slug]?.created_at || new Date().toISOString(),
  };
  if (activate || !reg.active_profile) {
    reg.active_profile = slug;
  }
  writeRegistryAtomic(dataDir, reg);
  return reg;
}

function syncRegistryMeta(dataDir, slug, profile) {
  if (!slug || slug === 'default') return;
  const reg = readRegistry(dataDir);
  if (!reg.profiles[slug]) return;
  reg.profiles[slug] = {
    ...reg.profiles[slug],
    owner_name: profile.owner_name || reg.profiles[slug].owner_name || '',
    is_self: profile.is_self !== false,
    execution_mode: getEffectiveExecutionMode(profile),
    job_title: profile.job_title || reg.profiles[slug].job_title || '',
    engagement_type: profile.engagement_type || reg.profiles[slug].engagement_type || [],
  };
  writeRegistryAtomic(dataDir, reg);
}

function cmdCreate(slugRaw, args) {
  const dataDir = getDataDir(args['data-dir']);
  const slug = normalizeProfileId(slugRaw || args['profile-id'] || 'main');
  const paths = buildPathsForSlug(dataDir, slug);

  if (fs.existsSync(paths.profile_path) && !args.force) {
    console.log(JSON.stringify({ status: 'exists', profile_id: slug, ...paths }, null, 2));
    return;
  }

  const template = JSON.parse(fs.readFileSync(TEMPLATE_PATH, 'utf8'));
  const isOther = Boolean(args.other);
  const isSideGig = Boolean(args['side-gig']);

  let mode = args.mode || (isOther ? 'search_only' : isSideGig ? 'draft_and_confirm' : template.execution_mode || 'draft_and_confirm');
  if (!['search_only', 'draft_and_confirm', 'autonomous'].includes(mode)) {
    throw new Error(`Invalid --mode '${mode}'. Use search_only | draft_and_confirm | autonomous.`);
  }
  if (isOther) {
    // Hard safety lock: helper profiles for other people always start as search_only
    mode = 'search_only';
  }

  const profile = {
    ...template,
    profile_id: slug,
    owner_name: args.owner || '',
    is_self: !isOther,
    execution_mode: mode,
    engagement_type: isSideGig
      ? ['part-time', 'project', 'freelance', 'contract']
      : template.engagement_type || [],
    exclude_full_time_only: isSideGig ? true : Boolean(template.exclude_full_time_only),
    flexible_schedule: isSideGig ? true : Boolean(template.flexible_schedule),
    run_journal_path: path.relative(process.cwd(), paths.run_journal_path) || paths.run_journal_path,
  };

  ensureProfileDirs(paths);
  writeProfileAtomic(paths.profile_path, profile);
  const reg = registerProfile(dataDir, slug, profile, Boolean(args.activate));

  console.log(
    JSON.stringify(
      {
        status: 'created',
        profile_id: slug,
        active_profile: reg.active_profile,
        execution_mode: profile.execution_mode,
        is_self: profile.is_self,
        engagement_type: profile.engagement_type,
        paths,
      },
      null,
      2
    )
  );
}

function cmdList(args) {
  const dataDir = getDataDir(args['data-dir']);
  const reg = readRegistry(dataDir);
  const slugs = Object.keys(reg.profiles);

  if (!slugs.length) {
    console.log('Профили ещё не созданы. Создай первый: node scripts/profile-store.js create main');
    return;
  }

  const rows = slugs.map(slug => {
    const paths = buildPathsForSlug(dataDir, slug);
    let prof = null;
    try {
      if (fs.existsSync(paths.profile_path)) prof = readProfile(paths.profile_path);
    } catch {
      // ignore corrupted profile when listing
    }
    const activeMark = reg.active_profile === slug ? '*' : ' ';
    const owner = prof?.owner_name || reg.profiles[slug].owner_name || '—';
    const role = prof?.job_title || reg.profiles[slug].job_title || '—';
    const mode = prof ? getEffectiveExecutionMode(prof) : reg.profiles[slug].execution_mode || '—';
    const eng = (prof?.engagement_type || reg.profiles[slug].engagement_type || []).join(', ') || 'any';
    const lastRun = prof?.last_run_date || '—';
    return `${activeMark} ${slug} | owner: ${owner} | role: ${role} | mode: ${mode} | engagement: ${eng} | last_run: ${lastRun}`;
  });

  console.log('Доступные профили (* = активный):');
  console.log(rows.join('\n'));
}

function cmdUse(slugRaw, args) {
  if (!slugRaw) throw new Error('use requires a profile id: node scripts/profile-store.js use <id>');
  const dataDir = getDataDir(args['data-dir']);
  const slug = normalizeProfileId(slugRaw);
  const paths = buildPathsForSlug(dataDir, slug);
  if (!fs.existsSync(paths.profile_path)) {
    throw new Error(`Profile '${slug}' does not exist at ${paths.profile_path}`);
  }
  const prof = readProfile(paths.profile_path);
  const reg = registerProfile(dataDir, slug, prof, true);
  console.log(JSON.stringify({ status: 'switched', active_profile: reg.active_profile, profile_path: paths.profile_path }));
}

function cmdPath(args) {
  const resolved = resolveProfilePaths({
    profilePath: args.profile,
    profileId: args['profile-id'],
    dataDir: args['data-dir'],
  });
  console.log(JSON.stringify(resolved, null, 2));
}

function cmdInit(args) {
  if (!args.profile) {
    cmdCreate(args['profile-id'] || 'main', args);
    return;
  }
  const profilePath = path.resolve(args.profile);
  if (fs.existsSync(profilePath) && !args.force) {
    console.log(JSON.stringify({ status: 'exists', path: profilePath }));
    return;
  }
  const template = JSON.parse(fs.readFileSync(TEMPLATE_PATH, 'utf8'));
  writeProfileAtomic(profilePath, template);
  console.log(JSON.stringify({ status: 'created', path: profilePath }));
}

function cmdShow(args) {
  const resolved = resolveProfilePaths({
    profilePath: args.profile,
    profileId: args['profile-id'],
    dataDir: args['data-dir'],
  });
  const p = readProfile(resolved.profile_path);
  const fmtList = arr => (Array.isArray(arr) && arr.length ? arr.join(', ') : '—');
  const blockers = []
    .concat(p.user_blockers_global || [])
    .concat((p.user_blockers_tech || []).map(t => `${t} (tech)`));

  const lines = [
    `Текущие настройки поиска (профиль: ${p.profile_id || resolved.profile_id}):`,
    `- Владелец / кандидат: ${p.owner_name || '—'} (${p.is_self === false ? 'помощь по CV' : 'свой профиль'})`,
    `- Режим откликов: ${getEffectiveExecutionMode(p)}`,
    `- Профессия: ${p.job_title || '—'}`,
    `- Ключевые слова: ${fmtList(p.keywords)}`,
    `- Тип занятости: ${fmtList(p.engagement_type)}${p.exclude_full_time_only ? ' (без full-time-only)' : ''}${p.max_hours_per_week ? `, до ${p.max_hours_per_week} ч/нед` : ''}`,
    `- Гео: ${p.geo_preference || '—'}`,
    `- Опыт: ${p.experience_level || '—'}${p.experience_years ? ` (${p.experience_years} лет)` : ''}`,
    `- Формат работы: ${p.work_format || '—'}`,
    `- Зарплата от: ${p.salary_floor ?? '—'} ${p.salary_currency || ''} (вакансии без зарплаты: ${p.show_no_salary ? 'да' : 'нет'})`.replace(/\s+/g, ' '),
    `- Блокеры: ${fmtList(blockers)}`,
    `- Исключённые работодатели: ${fmtList(p.exclude_employers)}`,
    `- Гео-исключения: ${fmtList(p.geo_exclusions)}`,
    `- Разрешение на работу: ${fmtList(p.work_permit_countries)}`,
    `- Уровень английского: ${p.english_level || '—'}`,
    `- Свежесть вакансий на платформах: ${p.max_vacancy_age_days ?? 30} дн.`,
    `- Свежесть вакансий в Telegram: ${p.telegram_vacancy_max_age_days ?? 30} дн.`,
    `- Последний запуск: ${p.last_run_date || 'не запускался'}`,
  ];
  console.log(lines.join('\n'));
}

function cmdAddApplied(args) {
  if (!args.platform || !args.id) {
    throw new Error('add-applied requires --platform <host|slug> and --id <vacancyId>');
  }
  const resolved = resolveProfilePaths({
    profilePath: args.profile,
    profileId: args['profile-id'],
    dataDir: args['data-dir'],
  });
  const profile = readProfile(resolved.profile_path);
  const fieldKey = derivePlatformAppliedKey(args.platform);
  if (!Array.isArray(profile[fieldKey])) {
    profile[fieldKey] = [];
  }
  const strId = String(args.id).trim();
  const existed = profile[fieldKey].map(String).includes(strId);
  if (!existed) {
    profile[fieldKey].push(strId);
    writeProfileAtomic(resolved.profile_path, profile);
  }
  console.log(
    JSON.stringify({
      status: existed ? 'already_present' : 'added',
      profile_id: resolved.profile_id,
      field: fieldKey,
      id: strId,
      total: profile[fieldKey].length,
    })
  );
}

function cmdAddManualReviewed(args) {
  if (!args.id) throw new Error('add-manual-reviewed requires --id <vacancyId>');
  const resolved = resolveProfilePaths({
    profilePath: args.profile,
    profileId: args['profile-id'],
    dataDir: args['data-dir'],
  });
  const profile = readProfile(resolved.profile_path);
  if (!Array.isArray(profile.manual_reviewed)) profile.manual_reviewed = [];
  const strId = String(args.id).trim();
  const existed = profile.manual_reviewed.map(String).includes(strId);
  if (!existed) {
    profile.manual_reviewed.push(strId);
    writeProfileAtomic(resolved.profile_path, profile);
  }
  console.log(JSON.stringify({ status: existed ? 'already_present' : 'added', profile_id: resolved.profile_id, id: strId }));
}

function cmdSetDate(args) {
  const allowed = new Set([
    'last_run_date',
    'last_full_discovery_date',
    'threads_last_checked_date',
    'last_report_path',
    'run_journal_path',
  ]);
  if (!allowed.has(args.field)) {
    throw new Error(`Unsupported field '${args.field}'. Allowed: ${[...allowed].join(', ')}`);
  }
  const resolved = resolveProfilePaths({
    profilePath: args.profile,
    profileId: args['profile-id'],
    dataDir: args['data-dir'],
  });
  const profile = readProfile(resolved.profile_path);
  profile[args.field] = args.value || new Date().toISOString().slice(0, 10);
  writeProfileAtomic(resolved.profile_path, profile);
  syncRegistryMeta(resolved.data_dir, resolved.profile_id, profile);
  console.log(JSON.stringify({ status: 'updated', profile_id: resolved.profile_id, field: args.field, value: profile[args.field] }));
}

function cmdRecordHistory(args) {
  if (!args.json) throw new Error('record-history requires --json <object>');
  const entry = JSON.parse(args.json);
  const resolved = resolveProfilePaths({
    profilePath: args.profile,
    profileId: args['profile-id'],
    dataDir: args['data-dir'],
  });
  const profile = readProfile(resolved.profile_path);
  if (!Array.isArray(profile.application_history)) profile.application_history = [];
  profile.application_history.push({
    vacancy_id: String(entry.vacancy_id || entry.id || ''),
    platform: entry.platform || '',
    company: entry.company || '',
    title: entry.title || entry.role || '',
    url: entry.url || '',
    date: entry.date || new Date().toISOString().slice(0, 10),
    status: entry.status || 'applied',
  });
  writeProfileAtomic(resolved.profile_path, profile);
  console.log(JSON.stringify({ status: 'recorded', profile_id: resolved.profile_id, total: profile.application_history.length }));
}

function main() {
  const { command, positionals, args } = parseArgs(process.argv);

  try {
    switch (command) {
      case 'create':
        cmdCreate(positionals[0], args);
        break;
      case 'list':
        cmdList(args);
        break;
      case 'use':
        cmdUse(positionals[0], args);
        break;
      case 'path':
        cmdPath(args);
        break;
      case 'init':
        cmdInit(args);
        break;
      case 'show':
        cmdShow(args);
        break;
      case 'add-applied':
        cmdAddApplied(args);
        break;
      case 'add-manual-reviewed':
        cmdAddManualReviewed(args);
        break;
      case 'set-date':
        cmdSetDate(args);
        break;
      case 'record-history':
        cmdRecordHistory(args);
        break;
      default:
        console.error(
          'Usage: node scripts/profile-store.js <create|list|use|path|init|show|add-applied|add-manual-reviewed|set-date|record-history> [options]'
        );
        process.exit(2);
    }
  } catch (err) {
    console.error('Error:', err.message);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}
