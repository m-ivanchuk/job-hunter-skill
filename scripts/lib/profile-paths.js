'use strict';

// ============================================================================
// Job Hunter — Multi-Profile Path Resolution Helper
// Shared by scripts/profile-store.js and scripts/filter-pipeline.js.
// ============================================================================

const fs = require('fs');
const path = require('path');

const SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/i;

function normalizeProfileId(id) {
  const slug = String(id || '').trim().toLowerCase();
  if (!SLUG_RE.test(slug)) {
    throw new Error(
      `Invalid profile id '${id}'. Use 1-48 chars: letters, digits, '-' or '_', starting with letter/digit.`
    );
  }
  return slug;
}

function getDataDir(customDataDir) {
  return customDataDir ? path.resolve(customDataDir) : path.resolve(process.cwd(), 'data');
}

function getRegistryPath(dataDir) {
  return path.join(dataDir, 'registry.json');
}

function readRegistry(dataDir) {
  const regPath = getRegistryPath(dataDir);
  if (!fs.existsSync(regPath)) {
    return { active_profile: null, profiles: {} };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(regPath, 'utf8'));
    return {
      active_profile: parsed.active_profile || null,
      profiles: parsed.profiles && typeof parsed.profiles === 'object' ? parsed.profiles : {},
    };
  } catch {
    return { active_profile: null, profiles: {} };
  }
}

function writeRegistryAtomic(dataDir, registry) {
  const regPath = getRegistryPath(dataDir);
  fs.mkdirSync(path.dirname(regPath), { recursive: true });
  const tmpPath = `${regPath}.tmp.${process.pid}`;
  fs.writeFileSync(tmpPath, JSON.stringify(registry, null, 2) + '\n', 'utf8');
  fs.renameSync(tmpPath, regPath);
}

function buildPathsForSlug(dataDir, slug) {
  const profileDir = path.join(dataDir, 'profiles', slug);
  return {
    profile_id: slug,
    data_dir: dataDir,
    profile_dir: profileDir,
    profile_path: path.join(profileDir, 'profile.json'),
    cv_dir: path.join(profileDir, 'cv'),
    run_journal_path: path.join(profileDir, 'run-journal.md'),
    reports_dir: path.join(profileDir, 'reports'),
    runs_dir: path.join(profileDir, 'runs'),
  };
}

// Resolve paths given optional { profilePath, profileId, dataDir }.
// Priority:
//   1. Explicit --profile <filePath>
//   2. Explicit --profile-id <slug>
//   3. active_profile from data/registry.json
//   4. Legacy data/profile.json if it exists
//   5. Default slug 'main' under data/profiles/main/
function resolveProfilePaths(opts = {}) {
  const dataDir = getDataDir(opts.dataDir);

  if (opts.profilePath) {
    const absProfile = path.resolve(opts.profilePath);
    const dir = path.dirname(absProfile);
    return {
      profile_id: opts.profileId || path.basename(dir),
      data_dir: dataDir,
      profile_dir: dir,
      profile_path: absProfile,
      cv_dir: path.join(dir, 'cv'),
      run_journal_path: path.join(dir, 'run-journal.md'),
      reports_dir: path.join(dir, 'reports'),
      runs_dir: path.join(dir, 'runs'),
    };
  }

  if (opts.profileId) {
    const slug = normalizeProfileId(opts.profileId);
    return buildPathsForSlug(dataDir, slug);
  }

  const reg = readRegistry(dataDir);
  if (reg.active_profile) {
    return buildPathsForSlug(dataDir, reg.active_profile);
  }

  const legacyPath = path.join(dataDir, 'profile.json');
  if (fs.existsSync(legacyPath)) {
    return {
      profile_id: 'default',
      data_dir: dataDir,
      profile_dir: dataDir,
      profile_path: legacyPath,
      cv_dir: path.join(dataDir, 'cv'),
      run_journal_path: path.join(dataDir, 'run-journal.md'),
      reports_dir: path.join(dataDir, 'reports'),
      runs_dir: path.join(dataDir, 'runs'),
    };
  }

  return buildPathsForSlug(dataDir, 'main');
}

module.exports = {
  normalizeProfileId,
  getDataDir,
  getRegistryPath,
  readRegistry,
  writeRegistryAtomic,
  buildPathsForSlug,
  resolveProfilePaths,
};
