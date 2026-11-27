#!/usr/bin/env node
'use strict';

// ============================================================================
// Job Hunter — Self-Contained HTML Report Generator (zero dependencies)
// Converts any Job Hunter Markdown report into a clean, mobile-friendly,
// offline-readable HTML file with Match badges, quick search, and 1-click
// "Copy cover letter" buttons.
//
// Usage:
//   node scripts/render-html-report.js \
//     --in data/profiles/<id>/reports/YYYY-MM-DD.md \
//     [--out data/profiles/<id>/reports/YYYY-MM-DD.html]
// ============================================================================

const fs = require('fs');
const path = require('path');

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

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function slugify(text, idx) {
  const base = String(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  return (base || 'sec') + '-' + idx;
}

function renderInline(raw) {
  // Protect inline code spans first
  const codeSpans = [];
  let s = String(raw).replace(/`([^`]+)`/g, (_, code) => {
    const token = `\x00CODE${codeSpans.length}\x00`;
    codeSpans.push(`<code>${escapeHtml(code)}</code>`);
    return token;
  });

  // Protect markdown links [text](url)
  const links = [];
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, url) => {
    const token = `\x00LINK${links.length}\x00`;
    links.push(
      `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`
    );
    return token;
  });

  // Escape remaining HTML
  s = escapeHtml(s);

  // Auto-link any remaining bare https:// URLs (e.g. inside cover letters)
  s = s.replace(/(https?:\/\/[^\s<)]+[^\s<).,;!?])/g, url => {
    return `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`;
  });

  // Bold & italic
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');

  // Restore links & inline code
  s = s.replace(/\x00LINK(\d+)\x00/g, (_, i) => links[Number(i)]);
  s = s.replace(/\x00CODE(\d+)\x00/g, (_, i) => codeSpans[Number(i)]);

  // Style Match badges nicely
  s = s.replace(
    /<strong>Match:\s*High([^<]*)<\/strong>/g,
    '<span class="badge badge-high">Match: High$1</span>'
  );
  s = s.replace(
    /<strong>Match:\s*Medium([^<]*)<\/strong>/g,
    '<span class="badge badge-med">Match: Medium$1</span>'
  );
  s = s.replace(
    /<strong>Match:\s*Stretch([^<]*)<\/strong>/g,
    '<span class="badge badge-stretch">Match: Stretch$1</span>'
  );

  // Restore escaped pipe \| inside table cells
  s = s.replace(/\\\|/g, '|');
  return s;
}

function splitTableRow(line) {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells = [];
  let cur = '';
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === '\\' && trimmed[i + 1] === '|') {
      cur += '\\|';
      i++;
    } else if (trimmed[i] === '|') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += trimmed[i];
    }
  }
  cells.push(cur.trim());
  return cells;
}

function isSeparatorRow(line) {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
}

function styleFreshnessCell(text) {
  const t = text.trim();
  if (t === 'актуальна') return '<span class="pill pill-fresh">актуальна</span>';
  if (t.includes('неизвестно')) return '<span class="pill pill-warn">⚠️ неизвестно</span>';
  return renderInline(t);
}

function markdownToHtml(md) {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  const toc = [];
  let pageTitle = 'Job Hunter Report';
  let i = 0;
  let headingCounter = 0;
  let tableCounter = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Blank line
    if (!line.trim()) {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^\s*---+\s*$/.test(line)) {
      out.push('<hr>');
      i++;
      continue;
    }

    // Headings
    const hMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const rawText = hMatch[2].trim();
      headingCounter++;
      const id = slugify(rawText.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'), headingCounter);
      if (level === 1 && pageTitle === 'Job Hunter Report') {
        pageTitle = rawText.replace(/[*_`]/g, '');
      }
      if (level === 2) {
        const shortLabel = rawText.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/^Приложение\s*\d*:\s*/i, '');
        toc.push({ id, label: shortLabel });
      }
      out.push(`<h${level} id="${id}">${renderInline(rawText)}</h${level}>`);
      i++;
      continue;
    }

    // Blockquote (used for ready-to-copy cover letters)
    if (/^\s*>\s?/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      const plainText = quoteLines.join('\n').trim();
      const htmlBody = quoteLines.map(l => renderInline(l)).join('<br>');
      out.push(
        `<div class="letter-card">` +
          `<div class="letter-header">` +
            `<span class="letter-label">Сопроводительное письмо</span>` +
            `<button type="button" class="copy-btn" data-copy="${escapeHtml(plainText)}">Скопировать письмо</button>` +
          `</div>` +
          `<div class="letter-body">${htmlBody}</div>` +
        `</div>`
      );
      continue;
    }

    // Markdown table
    if (line.includes('|') && i + 1 < lines.length && isSeparatorRow(lines[i + 1])) {
      const headers = splitTableRow(line);
      const freshColIdx = headers.findIndex(h => /свежесть/i.test(h));
      i += 2; // skip header + separator
      const rows = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      tableCounter++;
      const isFilterable = rows.length >= 4;
      const tableId = `tbl-${tableCounter}`;
      let html = '';
      if (isFilterable) {
        html +=
          `<div class="table-toolbar">` +
            `<input type="search" class="table-search" data-target="${tableId}" placeholder="Фильтр по таблице (например: High, Playrix, 2D, Narrative, hh.ru)...">` +
            `<span class="table-count" data-count-for="${tableId}">Показано: ${rows.length} из ${rows.length}</span>` +
          `</div>`;
      }
      html += `<div class="table-wrap"><table id="${tableId}"><thead><tr>`;
      for (const h of headers) {
        html += `<th>${renderInline(h)}</th>`;
      }
      html += `</tr></thead><tbody>`;
      for (const r of rows) {
        html += '<tr>';
        for (let c = 0; c < headers.length; c++) {
          const val = r[c] ?? '';
          const cellHtml = c === freshColIdx ? styleFreshnessCell(val) : renderInline(val);
          html += `<td>${cellHtml}</td>`;
        }
        html += '</tr>';
      }
      html += '</tbody></table></div>';
      out.push(html);
      continue;
    }

    // Unordered list (supports 2-space nested sub-items)
    if (/^\s*[-*]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        const indent = lines[i].match(/^(\s*)/)[1].length;
        const text = lines[i].replace(/^\s*[-*]\s+/, '');
        items.push({ indent, text });
        i++;
      }
      let listHtml = '<ul>';
      for (const it of items) {
        const cls = it.indent >= 2 ? ' class="sub-item"' : '';
        listHtml += `<li${cls}>${renderInline(it.text)}</li>`;
      }
      listHtml += '</ul>';
      out.push(listHtml);
      continue;
    }

    // Ordered list (with optional indented sub-bullets)
    if (/^\s*\d+\.\s+/.test(line)) {
      let listHtml = '<ol>';
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const text = lines[i].replace(/^\s*\d+\.\s+/, '');
        i++;
        const subItems = [];
        while (i < lines.length && /^\s{2,}[-*]\s+/.test(lines[i])) {
          subItems.push(lines[i].replace(/^\s*[-*]\s+/, ''));
          i++;
        }
        listHtml += `<li>${renderInline(text)}`;
        if (subItems.length) {
          listHtml += '<ul>' + subItems.map(s => `<li>${renderInline(s)}</li>`).join('') + '</ul>';
        }
        listHtml += '</li>';
      }
      listHtml += '</ol>';
      out.push(listHtml);
      continue;
    }

    // Paragraph (join consecutive non-special lines)
    const para = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,3}\s|---+\s*$|>\s?|\s*[-*]\s+|\s*\d+\.\s+)/.test(lines[i]) &&
      !(lines[i].includes('|') && i + 1 < lines.length && isSeparatorRow(lines[i + 1]))
    ) {
      para.push(lines[i].trim());
      i++;
    }
    out.push(`<p>${para.map(renderInline).join('<br>')}</p>`);
  }

  return { pageTitle, toc, bodyHtml: out.join('\n') };
}

function renderHtmlDocument(mdContent) {
  const { pageTitle, toc, bodyHtml } = markdownToHtml(mdContent);
  const navHtml = toc.length
    ? `<nav class="toc" aria-label="Разделы отчёта">${toc
        .map(t => `<a href="#${t.id}">${escapeHtml(t.label)}</a>`)
        .join('')}</nav>`
    : '';

  return `<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(pageTitle)}</title>
<style>
  :root {
    --bg: #f7f8fa;
    --surface: #ffffff;
    --surface-2: #f1f4f9;
    --text: #18202c;
    --muted: #5a6578;
    --border: #e2e8f0;
    --accent: #2563eb;
    --accent-soft: #eff6ff;
    --high-bg: #dcfce7;
    --high-fg: #166534;
    --med-bg: #dbeafe;
    --med-fg: #1e40af;
    --stretch-bg: #f1f5f9;
    --stretch-fg: #475569;
    --warn-bg: #fef3c7;
    --warn-fg: #92400e;
    --shadow: 0 1px 3px rgba(15, 23, 42, 0.06), 0 4px 16px rgba(15, 23, 42, 0.04);
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #0f141c;
      --surface: #171e29;
      --surface-2: #1f2937;
      --text: #eef2f6;
      --muted: #9aa6b8;
      --border: #2a3547;
      --accent: #60a5fa;
      --accent-soft: #172554;
      --high-bg: #14532d;
      --high-fg: #bbf7d0;
      --med-bg: #1e3a8a;
      --med-fg: #bfdbfe;
      --stretch-bg: #334155;
      --stretch-fg: #e2e8f0;
      --warn-bg: #78350f;
      --warn-fg: #fde68a;
      --shadow: none;
    }
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 24px 16px 64px;
    background: var(--bg);
    color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, Helvetica, Arial, sans-serif;
    font-size: 15px;
    line-height: 1.6;
  }
  .container {
    max-width: 1120px;
    margin: 0 auto;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 32px 36px;
    box-shadow: var(--shadow);
  }
  @media (max-width: 720px) {
    body { padding: 8px 6px 40px; }
    .container { padding: 18px 14px; border-radius: 10px; }
  }
  h1 {
    margin: 0 0 8px;
    font-size: 1.75rem;
    line-height: 1.25;
    letter-spacing: -0.02em;
  }
  h2 {
    margin: 32px 0 14px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--border);
    font-size: 1.25rem;
    letter-spacing: -0.01em;
    scroll-margin-top: 16px;
  }
  h3 {
    margin: 22px 0 8px;
    font-size: 1.05rem;
  }
  p { margin: 0 0 12px; }
  hr {
    border: none;
    border-top: 1px solid var(--border);
    margin: 26px 0;
  }
  a {
    color: var(--accent);
    text-decoration: none;
    font-weight: 500;
  }
  a:hover { text-decoration: underline; }
  code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 0.88em;
    background: var(--surface-2);
    padding: 2px 6px;
    border-radius: 5px;
  }
  ul, ol { margin: 0 0 14px; padding-left: 22px; }
  li { margin: 5px 0; }
  li.sub-item { margin-left: 20px; list-style-type: circle; }

  .toc {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 16px 0 22px;
    padding: 12px;
    background: var(--surface-2);
    border-radius: 10px;
  }
  .toc a {
    font-size: 0.85rem;
    padding: 4px 10px;
    border-radius: 999px;
    background: var(--surface);
    border: 1px solid var(--border);
    color: var(--text);
    white-space: nowrap;
  }
  .toc a:hover {
    border-color: var(--accent);
    color: var(--accent);
    text-decoration: none;
  }

  .table-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    margin: 0 0 10px;
  }
  .table-search {
    flex: 1 1 280px;
    max-width: 460px;
    padding: 8px 12px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--surface-2);
    color: var(--text);
    font-size: 0.92rem;
  }
  .table-search:focus {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  .table-count {
    font-size: 0.85rem;
    color: var(--muted);
  }
  .table-wrap {
    overflow-x: auto;
    border: 1px solid var(--border);
    border-radius: 10px;
    margin-bottom: 18px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 0.92rem;
  }
  th, td {
    text-align: left;
    vertical-align: top;
    padding: 10px 12px;
    border-bottom: 1px solid var(--border);
  }
  th {
    background: var(--surface-2);
    font-weight: 600;
    white-space: nowrap;
  }
  tbody tr:last-child td { border-bottom: none; }
  tbody tr:hover { background: var(--accent-soft); }

  .badge, .pill {
    display: inline-block;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 0.8rem;
    font-weight: 600;
    white-space: nowrap;
  }
  .badge-high, .pill-fresh { background: var(--high-bg); color: var(--high-fg); }
  .badge-med { background: var(--med-bg); color: var(--med-fg); }
  .badge-stretch { background: var(--stretch-bg); color: var(--stretch-fg); }
  .pill-warn { background: var(--warn-bg); color: var(--warn-fg); }

  .letter-card {
    margin: 10px 0 22px;
    border: 1px solid var(--border);
    border-left: 4px solid var(--accent);
    border-radius: 10px;
    background: var(--surface-2);
    overflow: hidden;
  }
  .letter-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 14px;
    border-bottom: 1px solid var(--border);
    background: var(--surface);
  }
  .letter-label {
    font-size: 0.82rem;
    font-weight: 600;
    color: var(--muted);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .copy-btn {
    appearance: none;
    border: 1px solid var(--accent);
    background: var(--accent);
    color: #fff;
    border-radius: 6px;
    padding: 5px 11px;
    font-size: 0.82rem;
    font-weight: 600;
    cursor: pointer;
    transition: opacity 0.15s ease;
  }
  .copy-btn:hover { opacity: 0.9; }
  .copy-btn.copied {
    background: #16a34a;
    border-color: #16a34a;
  }
  .letter-body {
    padding: 14px 16px;
    font-size: 0.96rem;
    line-height: 1.65;
  }

  .footer-note {
    margin-top: 32px;
    padding-top: 14px;
    border-top: 1px solid var(--border);
    font-size: 0.82rem;
    color: var(--muted);
  }
  @media print {
    body { background: #fff; padding: 0; }
    .container { border: none; box-shadow: none; padding: 0; }
    .toc, .table-toolbar, .copy-btn { display: none !important; }
  }
</style>
</head>
<body>
  <main class="container">
    ${navHtml}
    ${bodyHtml}
    <div class="footer-note">Сгенерировано локально Job Hunter (Antigravity / Gemini 4 Neon). Открывается офлайн в любом браузере.</div>
  </main>
<script>
  document.querySelectorAll('.copy-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const text = btn.getAttribute('data-copy') || '';
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
        } else {
          throw new Error('fallback');
        }
      } catch {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      const orig = btn.textContent;
      btn.textContent = '✓ Скопировано';
      btn.classList.add('copied');
      setTimeout(() => {
        btn.textContent = orig;
        btn.classList.remove('copied');
      }, 1800);
    });
  });

  document.querySelectorAll('.table-search').forEach(input => {
    const table = document.getElementById(input.dataset.target);
    const counter = document.querySelector('[data-count-for="' + input.dataset.target + '"]');
    if (!table) return;
    const rows = Array.from(table.querySelectorAll('tbody tr'));
    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase();
      let visible = 0;
      rows.forEach(tr => {
        const match = !q || tr.innerText.toLowerCase().includes(q);
        tr.style.display = match ? '' : 'none';
        if (match) visible++;
      });
      if (counter) counter.textContent = 'Показано: ' + visible + ' из ' + rows.length;
    });
  });
</script>
</body>
</html>
`;
}

function main() {
  const args = parseArgs(process.argv);
  if (!args.in) {
    console.error('Usage: node scripts/render-html-report.js --in <report.md> [--out <report.html>]');
    process.exit(2);
  }
  const inPath = path.resolve(args.in);
  const outPath = args.out
    ? path.resolve(args.out)
    : inPath.replace(/\.md$/i, '.html') === inPath
      ? inPath + '.html'
      : inPath.replace(/\.md$/i, '.html');

  const md = fs.readFileSync(inPath, 'utf8');
  const html = renderHtmlDocument(md);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, html, 'utf8');
  console.log(JSON.stringify({ status: 'rendered', in: inPath, out: outPath, bytes: Buffer.byteLength(html, 'utf8') }));
}

if (require.main === module) {
  main();
}

module.exports = { markdownToHtml, renderHtmlDocument };
