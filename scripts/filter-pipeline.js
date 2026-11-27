#!/usr/bin/env node
'use strict';

// ============================================================================
// Job Hunter — Deterministic Stage 2 Pipeline (Dedup -> Freshness -> Filter)
// Supports multi-profile resolution (--profile-id <slug> or --profile <path>)
// and enforces execution_mode safety locks (search_only / draft_and_confirm).
//
// Usage:
//   node scripts/filter-pipeline.js \
//     --raw data/profiles/<id>/runs/YYYY-MM-DD/raw.json \
//     --profile-id <id> \
//     --out data/profiles/<id>/runs/YYYY-MM-DD/filtered.json \
//     [--dedup-out data/profiles/<id>/runs/YYYY-MM-DD/deduped.json]
// ============================================================================

const fs = require('fs');
const path = require('path');
const {
  dedupVacancies,
  checkFreshness,
  checkPendingItemFreshness,
  filterFull,
  checkSalary,
  hasTestAssignment,
  collectSuppressedIdSet,
  isVacancySuppressed,
  buildDedupHistory,
  getEffectiveExecutionMode,
} = require('./lib/vacancy-core');
const { resolveProfilePaths } = require('./lib/profile-paths');

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const key = argv[i];
    if (key.startsWith('--')) {
      const name = key.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        args[name] = true;
      } else {
        args[name] = next;
        i++;
      }
    }
  }
  return args;
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

function isPlatformSearchOnly(vacancy, profile) {
  if (vacancy.requires_registration === true) return true;
  const platforms = (profile && profile.platforms) || [];
  if (!platforms.length) return false;
  const pName = String(vacancy.platform || '').toLowerCase();
  const match = platforms.find(p => {
    if (typeof p === 'string') return false;
    const name = String(p.name || '').toLowerCase();
    const domains = (p.domains || []).map(d => String(d).toLowerCase());
    return name === pName || domains.some(d => pName.includes(d) || d.includes(pName));
  });
  if (!match) return false;
  return match.login_confirmed === false || /^no|false|нет$/i.test(String(match.login_confirmed));
}

function runPipeline(rawVacancies, profile) {
  const nowIso = new Date().toISOString();
  const suppressedSet = collectSuppressedIdSet(profile);
  const history = buildDedupHistory(profile);
  const effectiveMode = getEffectiveExecutionMode(profile);

  // Step 0: Suppress already-applied / manually-reviewed vacancies upstream
  const unsuppressed = [];
  let suppressedCount = 0;
  for (const v of rawVacancies) {
    if (isVacancySuppressed(v, suppressedSet)) {
      suppressedCount++;
      continue;
    }
    unsuppressed.push({
      ...v,
      discovered_at: v.discovered_at || nowIso,
      published_at: v.published_at ?? v.posted_date ?? null,
    });
  }

  // Step 1 (Dedup): Deduplicate across all sources + check against history
  const deduped = dedupVacancies(unsuppressed, history);
  const confidentMerges = deduped
    .filter(v => v.dedup_confidence === 'confident')
    .reduce((sum, v) => sum + ((v.seen_in?.length || 1) - 1), 0);
  const probableCount = deduped.filter(v => v.dedup_flag === 'probable').length;
  const seenBeforeCount = deduped.filter(v => v.seen_before === true).length;

  // Step 2: Freshness gate + Salary + FilterFull + Manual/Safety Routing
  const filtered = deduped.map(v => {
    const out = {
      ...v,
      filter_passed: false,
      filter_reason: null,
      filter_checks: [],
      freshness_status: null,
      freshness_reason: null,
      needs_manual: false,
      manual_reason: null,
      awaiting_confirmation: false,
      blocked: false,
      blocked_reason: null,
      flags: Array.isArray(v.flags) ? [...v.flags] : [],
    };

    // 2a. Freshness gate (published_at > updated_at > verified_at; never discovered_at)
    const fresh = checkFreshness(out, profile);
    out.freshness_status = fresh.freshness;
    out.freshness_reason = fresh.reason;

    if (fresh.freshness === 'закрыта') {
      out.blocked = true;
      out.blocked_reason = 'freshness-closed';
      out.filter_reason = 'freshness-closed';
      return out;
    }
    if (fresh.freshness === 'вероятно устарела') {
      out.blocked = true;
      out.blocked_reason = 'freshness-stale';
      out.filter_reason = 'freshness-stale';
      return out;
    }
    if (fresh.freshness === 'неизвестно') {
      out.flags.push('⚠️ свежесть неизвестна');
    }

    // 2b. Salary check
    const sal = checkSalary(out, profile);
    if (!sal.pass) {
      out.blocked = true;
      out.blocked_reason = sal.reason;
      out.filter_reason = sal.reason;
      return out;
    }

    // 2c. Full text filter (includes stealth exclude_employers + exclude_full_time_only)
    const desc = out.full_description ?? out.description ?? out.description_snippet ?? '';
    const vacForFilter = {
      ...(out.raw || {}),
      employment: out.raw?.employment || out.employment,
      company: out.company || out.raw?.company,
      employer: out.raw?.employer,
    };
    const fRes = filterFull(out.title, desc, vacForFilter, profile);
    if (!fRes.pass) {
      out.blocked = true;
      out.blocked_reason = fRes.reason;
      out.filter_reason = fRes.reason;
      return out;
    }

    out.filter_passed = true;
    out.filter_checks = fRes.checks || [];

    // 2d. Non-blocking flags & manual-review routing
    const manualReasons = [];
    if (hasTestAssignment(out)) {
      manualReasons.push('тестовое задание');
    }
    if (out.dedup_flag === 'probable') {
      const sigs = (out.dedup_signals || []).join(', ');
      manualReasons.push(`вероятный дубль: ${sigs}`);
      out.flags.push('⚠️ возможный дубль');
    }
    if (out.seen_before) {
      out.flags.push('👁 уже встречалась ранее');
    }
    if (out.work_format === 'unknown') {
      out.flags.push('формат не указан');
    }
    if (isPlatformSearchOnly(out, profile)) {
      manualReasons.push('требуется регистрация');
    }
    if (out.requires_manual_reason) {
      manualReasons.push(out.requires_manual_reason);
    }

    // Hard safety enforcement for search_only / is_self=false profiles
    if (effectiveMode === 'search_only') {
      manualReasons.push('режим search_only (без авто-отклика)');
    } else if (effectiveMode === 'draft_and_confirm' && manualReasons.length === 0) {
      out.awaiting_confirmation = true;
    }

    if (manualReasons.length > 0) {
      out.needs_manual = true;
      out.manual_reason = manualReasons.join('; ');
    }

    return out;
  });

  // Step 3: Check freshness of pending invitations from profile
  const pendingInvitations = (profile.invitations || []).map(inv => ({
    ...inv,
    freshness: checkPendingItemFreshness(inv, profile),
  }));

  const blockedByReason = {};
  for (const v of filtered) {
    if (v.blocked) {
      const k = v.blocked_reason || 'unknown';
      blockedByReason[k] = (blockedByReason[k] || 0) + 1;
    }
  }

  const autoApplyCandidates = filtered.filter(v => v.filter_passed && !v.needs_manual && !v.blocked);
  const manualCandidates = filtered.filter(v => v.filter_passed && v.needs_manual && !v.blocked);
  const blockedCandidates = filtered.filter(v => v.blocked);

  const summary = {
    profile_id: profile.profile_id || null,
    execution_mode: effectiveMode,
    requires_confirmation: effectiveMode === 'draft_and_confirm',
    raw_count: rawVacancies.length,
    suppressed_already_applied_or_reviewed: suppressedCount,
    deduped_count: deduped.length,
    confident_merges: confidentMerges,
    probable_duplicates: probableCount,
    seen_before_count: seenBeforeCount,
    passed_total: autoApplyCandidates.length + manualCandidates.length,
    auto_apply_count: effectiveMode === 'search_only' ? 0 : autoApplyCandidates.length,
    manual_count: manualCandidates.length,
    blocked_count: blockedCandidates.length,
    blocked_by_reason: blockedByReason,
    pending_invitations_checked: pendingInvitations.length,
  };

  return { deduped, filtered, pendingInvitations, summary };
}

function main() {
  const args = parseArgs(process.argv);
  if (!args.raw || (!args.profile && !args['profile-id']) || !args.out) {
    console.error(
      'Usage: node scripts/filter-pipeline.js --raw <raw.json> (--profile <path> | --profile-id <slug>) --out <filtered.json> [--dedup-out <deduped.json>] [--data-dir <dir>]'
    );
    process.exit(2);
  }

  const resolved = resolveProfilePaths({
    profilePath: args.profile,
    profileId: args['profile-id'],
    dataDir: args['data-dir'],
  });

  const rawData = readJson(args.raw);
  const rawVacancies = Array.isArray(rawData) ? rawData : rawData.vacancies || [];
  const profile = readJson(resolved.profile_path);

  const { deduped, filtered, pendingInvitations, summary } = runPipeline(rawVacancies, profile);

  if (args['dedup-out']) {
    writeJson(args['dedup-out'], deduped);
  }
  writeJson(args.out, {
    generated_at: new Date().toISOString(),
    summary,
    pending_invitations: pendingInvitations,
    vacancies: filtered,
  });

  console.log(JSON.stringify(summary, null, 2));
}

if (require.main === module) {
  main();
}

module.exports = { runPipeline };
