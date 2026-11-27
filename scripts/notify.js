#!/usr/bin/env node
'use strict';

// ============================================================================
// Job Hunter — Local macOS Notification Helper (replaces Claude PushNotification)
// Falls back cleanly to stdout logging if osascript is unavailable or blocked.
//
// Usage:
//   node scripts/notify.js --title "Job Hunter" --message "Captcha detected on hh.ru"
// ============================================================================

const { execFileSync } = require('child_process');

function parseArgs(argv) {
  const args = { title: 'Job Hunter', message: '' };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--title' && argv[i + 1]) args.title = argv[++i];
    else if (argv[i] === '--message' && argv[i + 1]) args.message = argv[++i];
  }
  return args;
}

function escapeAppleScript(str) {
  return String(str).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

const { title, message } = parseArgs(process.argv);
if (!message) {
  console.error('Usage: node scripts/notify.js --title "Job Hunter" --message "..."');
  process.exit(2);
}

if (process.platform === 'darwin') {
  try {
    const script = `display notification "${escapeAppleScript(message)}" with title "${escapeAppleScript(title)}"`;
    execFileSync('osascript', ['-e', script], { stdio: 'ignore', timeout: 3000 });
    console.log(JSON.stringify({ delivered: 'macos_notification', title, message }));
    process.exit(0);
  } catch {
    // Inside sandbox or headless environment: degrade gracefully
  }
}

console.log(JSON.stringify({ delivered: 'console_fallback', title, message }));
