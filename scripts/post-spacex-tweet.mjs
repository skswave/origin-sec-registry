import db from '../src/db.js';

const content = [
  'SpaceX filed an 11.3MB S-1 for a $75B IPO at $1.75T.',
  '',
  'We ran it through Origin signal methodology:',
  '',
  'Starlink: $4.4B operating profit, 10.3M subs',
  'AI segment: -$6.4B loss on $3.2B revenue',
  'ARPU down 23% YoY ($99 to $66)',
  'Cash burned $8.8B in Q1 alone',
  '',
  'Also: spacex.com scores 0/100 on AI readability.',
  '',
  'Full analysis: https://origin.rootz.global/blog/spacex-s1-analysis',
  '',
  'Not advice - data.',
].join('\n');

db.prepare(`INSERT INTO social_posts (platform, post_type, ticker, content, hashtags, link, status, approved_by, approved_at)
  VALUES ('x', 'blog', 'SPCX', ?, '', 'https://origin.rootz.global/blog/spacex-s1-analysis', 'approved', 'auto', datetime('now'))`).run(content);

const row = db.prepare('SELECT id, content FROM social_posts ORDER BY id DESC LIMIT 1').get();
console.log('Inserted post ID:', row.id);
console.log('Length:', row.content.length);
console.log(row.content);
