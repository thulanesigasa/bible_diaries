import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const worker = 'bible-diaries-waitlist';
const configFile = '.cloudflare/output/v1/workers/default/worker.config.json';
const publicNames = [
  'SITE_ROLE', 'SITE_URL', 'WAITLIST_URL', 'MAIN_SITE_URL', 'ADMIN_SITE_URL',
  'SUPABASE_URL', 'WAITLIST_TRUSTED_IP_HEADER', 'WAITLIST_MAIL_FROM',
  'WAITLIST_CONFIRMATION_EMAILS', 'WAITLIST_OWNER_DIGEST_ENABLED',
];
const secretNames = [
  'SUPABASE_SERVICE_ROLE_KEY', 'WAITLIST_RATE_LIMIT_SALT', 'RESEND_API_KEY',
  'WAITLIST_MAIL_CRON_SECRET', 'WAITLIST_OWNER_DIGEST_TO',
];

async function main() {
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!token) throw new Error('Set CLOUDFLARE_API_TOKEN to deploy the production waitlist.');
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
    if (accounts.length !== 1) throw new Error('Set CLOUDFLARE_ACCOUNT_ID for the waitlist account.');
    account = accounts[0].id;
  }
  if (!/^[a-f0-9]{32}$/.test(account)) throw new Error('Invalid Cloudflare account ID.');
  const settings = await cloudflare(`/accounts/${account}/workers/scripts/${worker}/settings`);
  const bindings = new Map(settings.bindings.map(binding => [binding.name, binding]));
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
  if (built.name !== worker) throw new Error('The built Worker does not match the waitlist.');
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
