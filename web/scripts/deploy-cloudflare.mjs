import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const role = process.env.BIBLE_DIARIES_WORKER_ROLE ?? 'waitlist';
if (!['waitlist', 'admin'].includes(role)) throw new Error('Unknown Bible Diaries Worker role.');
const worker = 'bible-diaries-' + role;
const configFile = '.cloudflare/output/v1/workers/default/worker.config.json';
const publicNames = [
  'SITE_ROLE', 'SITE_URL', 'WAITLIST_URL', 'MAIN_SITE_URL', 'ADMIN_SITE_URL',
  'SUPABASE_URL', 'WAITLIST_TRUSTED_IP_HEADER',
  ...(role === 'waitlist' ? ['WAITLIST_MAIL_FROM', 'WAITLIST_CONFIRMATION_EMAILS', 'WAITLIST_OWNER_DIGEST_ENABLED'] : []),
];
const secretNames = ['SUPABASE_SERVICE_ROLE_KEY', ...(role === 'admin'
  ? ['SUPABASE_PUBLISHABLE_KEY', 'ADMIN_USER_IDS', 'WAITLIST_ADMIN_LOGIN_EMAIL', 'ADMIN_RATE_LIMIT_SALT', 'MODERATION_RATE_LIMIT_SALT']
  : ['WAITLIST_RATE_LIMIT_SALT', 'RESEND_API_KEY', 'WAITLIST_MAIL_CRON_SECRET', 'WAITLIST_OWNER_DIGEST_TO'])];
const expectedOrigin = role === 'admin' ? 'https://admin.biblediaries.co.za' : 'https://waiting.biblediaries.co.za';

async function main() {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!token) throw new Error('Set CLOUDFLARE_API_TOKEN to deploy this Worker.');
  async function cloudflare(path) {
    const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`Could not read Cloudflare deployment settings (HTTP ${response.status}).`);
    return (await response.json()).result;
  }
  let account = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!account) {
    const accounts = await cloudflare('/accounts?per_page=2');
    if (accounts.length !== 1) throw new Error('Set CLOUDFLARE_ACCOUNT_ID for the Bible Diaries account.');
    account = accounts[0].id;
  }
  if (!/^[a-f0-9]{32}$/.test(account)) throw new Error('Invalid Cloudflare account ID.');
  const settings = await cloudflare(`/accounts/${account}/workers/scripts/${worker}/settings`);
  const bindings = new Map(settings.bindings.map(binding => [binding.name, binding]));
  if (bindings.get('SITE_ROLE')?.text !== role || bindings.get('SITE_URL')?.text !== expectedOrigin) {
    throw new Error('Production role and origin do not match the selected Worker.');
  }
  for (const name of secretNames) {
    if (bindings.get(name)?.type !== 'secret_text') throw new Error(`Missing encrypted Worker binding: ${name}.`);
  }
  if (bindings.has('WAITLIST_UNSUBSCRIBE_SECRET') && bindings.get('WAITLIST_UNSUBSCRIBE_SECRET').type !== 'secret_text') {
    throw new Error('Store WAITLIST_UNSUBSCRIBE_SECRET as an encrypted Worker binding.');
  }
  if (bindings.has('SUPPORT_CONTACT_TO') && bindings.get('SUPPORT_CONTACT_TO').type !== 'secret_text') {
    throw new Error('Store SUPPORT_CONTACT_TO as an encrypted Worker binding.');
  }
  const built = JSON.parse(readFileSync(configFile, 'utf8'));
  if (built.name !== worker) throw new Error('The built Worker does not match the selected role.');
  for (const name of publicNames) {
    const binding = bindings.get(name);
    if (binding?.type !== 'plain_text' || typeof binding.text !== 'string') throw new Error(`Missing Worker setting: ${name}.`);
    built.env[name] = { type: 'text', value: binding.text };
  }
  writeFileSync(configFile, JSON.stringify(built));
  // The Cloudflare CLI preserves existing secret bindings on upload. Only public values
  // are added to the generated manifest, and the repository never receives secret values.
  const cli = process.platform === 'win32' ? 'cf.cmd' : 'cf';
  const result = spawnSync(cli, ['deploy', '--prebuilt', '--mode', 'production', '--force'], {
    stdio: 'inherit', env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: account },
    shell: process.platform === 'win32',
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}
main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
