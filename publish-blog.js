import fs from 'fs';
import { execSync } from 'child_process';

// Read the blog post
const fullContent = fs.readFileSync('docs/BLOG-saas-replacement-therapy.md', 'utf8');

// Skip the markdown H1 title line (first line)
const lines = fullContent.split('\n');
const body = lines.slice(1).join('\n').trim();

// Create JSON payload
const payload = {
  title: "SaaS Replacement Therapy: When AI Agents Don't Need a Ticket to Get Things Done",
  _pid: "Blog",
  body: body
};

// Write payload to file
const payloadJson = JSON.stringify(payload);
fs.writeFileSync('./wiki-payload-blog.json', payloadJson);

console.log('Payload created:');
console.log(`   Title: ${payload.title}`);
console.log(`   Parent: ${payload._pid}`);
console.log(`   Body length: ${body.length} characters`);
console.log('');
console.log('Publishing to wiki.rootz.global...');

try {
  const result = execSync(
    `epistery curl -X PUT -d @wiki-payload-blog.json https://wiki.rootz.global/wiki/SaaS_Replacement_Therapy_2026_04_12`,
    { encoding: 'utf8', stdio: 'pipe' }
  );
  console.log('Published successfully!');
  console.log('View at: https://wiki.rootz.global/wiki/SaaS_Replacement_Therapy_2026_04_12');
  console.log('');
  console.log('Response:', result);
} catch (err) {
  console.error('Publish failed:', err.message);
  if (err.stdout) console.log('stdout:', err.stdout);
  if (err.stderr) console.log('stderr:', err.stderr);
}
