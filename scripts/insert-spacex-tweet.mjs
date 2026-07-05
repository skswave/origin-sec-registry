import db from '../src/db.js';

const lines = [
  'SpaceX S-1: $75B IPO at $1.75T valuation.',
  '',
  'Origin signal scan:',
  '- Starlink: $4.4B operating profit, 10.3M subs',
  '- AI segment: -$6.4B loss on $3.2B revenue',
  '- ARPU down 23% YoY',
  '- spacex.com: 0/100 AI readability',
  '',
  'https://origin.rootz.global/blog/spacex-s1-analysis',
  '',
  'Not advice - data.',
];
const content = lines.join('\n');

db.prepare(`INSERT INTO social_posts (platform, post_type, ticker, content, hashtags, link, status, approved_by, approved_at)
  VALUES ('x', 'blog', 'SPCX', ?, '', 'https://origin.rootz.global/blog/spacex-s1-analysis', 'approved', 'auto', datetime('now'))`).run(content);

const row = db.prepare('SELECT id, content FROM social_posts ORDER BY id DESC LIMIT 1').get();
console.log('Post ID:', row.id, 'Len:', row.content.length);
