/**
 * partner-pages.js — Serves IR partner documents as styled HTML pages
 * Mounted at /partner/* on the Origin website
 */
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DOCS_DIR = join(__dirname, '..', 'docs');

// Simple markdown-to-HTML converter (covers our doc patterns)
function mdToHtml(md) {
  let html = md
    // Strip HTML comments (AI presentation guides)
    .replace(/<!--[\s\S]*?-->/g, '')
    // Code blocks
    .replace(/```(\w*)\n([\s\S]*?)```/g, '<pre><code>$2</code></pre>')
    // Inline code
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    // Tables
    .replace(/^\|(.+)\|$/gm, (match) => {
      const cells = match.split('|').filter(c => c.trim());
      return '<tr>' + cells.map(c => {
        const content = c.trim();
        if (/^[-:]+$/.test(content)) return null; // separator row
        return `<td>${content}</td>`;
      }).filter(Boolean).join('') + '</tr>';
    })
    // Bold
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    // Italic
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    // Headers
    .replace(/^#### (.+)$/gm, '<h4>$1</h4>')
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    // Blockquotes
    .replace(/^> (.+)$/gm, '<blockquote>$1</blockquote>')
    // Unordered lists
    .replace(/^- (.+)$/gm, '<li>$1</li>')
    // Ordered lists
    .replace(/^\d+\. (.+)$/gm, '<li>$1</li>')
    // Horizontal rules
    .replace(/^---+$/gm, '<hr>')
    // Links
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank">$1</a>')
    // Paragraphs (lines that aren't already tagged)
    .replace(/^(?!<[hubltrp]|<\/|<pre|<code|<hr|<li|<blockquote)(.+)$/gm, '<p>$1</p>');

  // Wrap consecutive <li> in <ul>
  html = html.replace(/(<li>[\s\S]*?<\/li>\n?)+/g, '<ul>$&</ul>');
  // Wrap consecutive <tr> in <table>
  html = html.replace(/(<tr>[\s\S]*?<\/tr>\n?)+/g, '<table>$&</table>');
  // Remove separator rows from tables
  html = html.replace(/<tr><\/tr>/g, '');
  // Merge consecutive blockquotes
  html = html.replace(/<\/blockquote>\n*<blockquote>/g, '<br>');

  return html;
}

function escapeHtml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

const PAGE_CSS = `
  * { box-sizing: border-box; }
  body { font-family: -apple-system, system-ui, 'Segoe UI', sans-serif; max-width: 900px; margin: 0 auto; padding: 40px 20px; color: #1a1a1a; line-height: 1.7; }
  h1 { font-size: 2em; margin-top: 30px; }
  h2 { font-size: 1.4em; margin-top: 40px; border-bottom: 2px solid #eee; padding-bottom: 6px; }
  h3 { font-size: 1.1em; margin-top: 25px; }
  a { color: #0066cc; }
  table { width: 100%; border-collapse: collapse; margin: 15px 0; }
  th, td { padding: 8px 12px; border-bottom: 1px solid #e0e0e0; text-align: left; font-size: 0.9em; }
  th { border-bottom: 2px solid #ccc; font-weight: 600; background: #f8f9fa; }
  code { background: #f0f0f0; padding: 2px 6px; border-radius: 3px; font-size: 0.88em; }
  pre { background: #f8f8f8; padding: 15px; border-radius: 6px; overflow-x: auto; font-size: 0.85em; }
  pre code { background: none; padding: 0; }
  blockquote { border-left: 4px solid #0066cc; margin: 20px 0; padding: 10px 20px; background: #f8f9ff; }
  ul, ol { padding-left: 25px; }
  li { margin: 5px 0; }
  hr { border: none; border-top: 1px solid #ddd; margin: 30px 0; }
  .cta { display: inline-block; padding: 12px 24px; background: #0066cc; color: #fff; text-decoration: none; border-radius: 6px; font-weight: 600; margin: 8px 4px 8px 0; }
  .cta:hover { background: #0052a3; }
  .cta-alt { background: #fff; color: #0066cc; border: 2px solid #0066cc; }
  .doc-nav { background: #f8f9fa; border: 1px solid #e0e0e0; border-radius: 8px; padding: 16px 20px; margin: 20px 0; }
  .doc-nav a { margin-right: 16px; font-size: 0.9em; }
  .doc-nav .active { font-weight: 700; color: #1a1a1a; text-decoration: none; }
  @media print { .doc-nav, nav, footer { display: none; } body { max-width: 100%; padding: 20px; } }
`;

function docNav(active) {
  const pages = [
    { href: '/partner', label: 'Overview', id: 'overview' },
    { href: '/partner/integration', label: 'Integration Guide', id: 'integration' },
    { href: '/partner/whitepaper', label: 'White Paper', id: 'whitepaper' },
    { href: '/partner/press-release', label: 'Press Release', id: 'press' },
    { href: '/partner/slides', label: 'Slides', id: 'slides' },
    { href: '/partner/origin-md', label: 'Origin.md', id: 'origin-md' },
  ];
  return `<div class="doc-nav">
    <strong>IR Partner Package:</strong> &nbsp;
    ${pages.map(p => `<a href="${p.href}" class="${active === p.id ? 'active' : ''}">${p.label}</a>`).join('')}
  </div>`;
}

function serveMd(filePath, title, pageId, siteNav, siteFooter) {
  try {
    const md = readFileSync(filePath, 'utf-8');
    const htmlContent = mdToHtml(md);
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(title)} — Origin</title>
  <meta name="robots" content="noindex">
  <style>${PAGE_CSS}</style>
</head>
<body>
  ${siteNav}
  ${docNav(pageId)}
  ${htmlContent}
  <div style="text-align:center;margin:40px 0">
    <a class="cta" href="/ir">Try the AI Scanner</a>
    <a class="cta cta-alt" href="mailto:discover@rootz.global">Contact Us</a>
  </div>
  ${siteFooter}
</body>
</html>`;
  } catch (e) {
    return `<html><body><h1>Document not found</h1><p>${e.message}</p></body></html>`;
  }
}

export default function mountPartnerPages(app, SITE_NAV, SITE_FOOTER, logAccess) {
  // Overview
  app.get('/partner', (req, res) => {
    logAccess(req, null, 0, 200);
    res.type('html').send(serveMd(
      join(DOCS_DIR, 'PACKAGE-ir-firm-overview.md'),
      'IR Partner Overview', 'overview', SITE_NAV, SITE_FOOTER
    ));
  });

  // Integration Guide
  app.get('/partner/integration', (req, res) => {
    logAccess(req, null, 0, 200);
    res.type('html').send(serveMd(
      join(DOCS_DIR, 'GUIDE-simple-integration.md'),
      'Integration Guide', 'integration', SITE_NAV, SITE_FOOTER
    ));
  });

  // White Paper
  app.get('/partner/whitepaper', (req, res) => {
    logAccess(req, null, 0, 200);
    res.type('html').send(serveMd(
      join(DOCS_DIR, 'WHITEPAPER-origin-ir-for-ai.md'),
      'IR for AI White Paper', 'whitepaper', SITE_NAV, SITE_FOOTER
    ));
  });

  // Press Release Template
  app.get('/partner/press-release', (req, res) => {
    logAccess(req, null, 0, 200);
    res.type('html').send(serveMd(
      join(DOCS_DIR, 'TEMPLATE-pr-ai-visibility.md'),
      'Press Release Template', 'press', SITE_NAV, SITE_FOOTER
    ));
  });

  // Slides (serve the markdown version as HTML, plus download link)
  app.get('/partner/slides', (req, res) => {
    logAccess(req, null, 0, 200);
    let html = serveMd(
      join(DOCS_DIR, 'SLIDES-ir-firm-pitch.md'),
      'Slide Deck', 'slides', SITE_NAV, SITE_FOOTER
    );
    // Inject download link at the top
    html = html.replace('</div>\n  <h1>', `</div>
  <div style="background:#e8f4fd;border:1px solid #0066cc;border-radius:8px;padding:16px 20px;margin:16px 0">
    <strong>Download PowerPoint:</strong> <a href="/partner/slides/download">Origin-IR-for-AI.pptx</a> (10 slides, dark theme)
  </div>
  <h1>`);
    res.type('html').send(html);
  });

  // Download PPTX
  app.get('/partner/slides/download', (req, res) => {
    const pptxPath = join(DOCS_DIR, 'Origin-IR-for-AI.pptx');
    res.download(pptxPath, 'Origin-IR-for-AI.pptx');
  });

  // Origin.md (AI-digestible service description)
  app.get('/partner/origin-md', (req, res) => {
    logAccess(req, null, 0, 200);
    const ua = (req.headers['user-agent'] || '').toLowerCase();
    const wantsHtml = (req.headers['accept'] || '').includes('text/html') || ua.includes('mozilla');

    if (!wantsHtml) {
      // AI agent — serve raw markdown
      try {
        const md = readFileSync(join(DOCS_DIR, 'ORIGIN-service-description.md'), 'utf-8');
        return res.type('text/markdown').send(md);
      } catch (e) {
        return res.status(500).send('Document not found');
      }
    }

    res.type('html').send(serveMd(
      join(DOCS_DIR, 'ORIGIN-service-description.md'),
      'Origin.md — Service Description', 'origin-md', SITE_NAV, SITE_FOOTER
    ));
  });

  // Index redirect
  app.get('/partner/', (req, res) => res.redirect('/partner'));
}
