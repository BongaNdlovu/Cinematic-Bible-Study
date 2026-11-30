import assert from 'assert';

const URL = 'https://ttlrspnfadmxkoyqvofh.supabase.co';
const KEY = 'sb_publishable_k3fsJ1eGKIcmOxtmaZHbJw_R1qdW_ya';
const HEADERS = { apikey: KEY, 'Content-Type': 'application/json' };

async function verify() {
  console.log('--- Probing Supabase Database Status ---');

  // 1. Check existing core tables.
  // exhibit_reviews intentionally revoked anon SELECT in 015-reviews-privacy.sql
  // (public reads go through exhibit_public_reviews() RPC), so expect 401 or 403.
  const coreTables = [
    { name: 'exhibit_progress', expected: [200] },
    { name: 'exhibit_reviews', expected: [401, 403] },
    { name: 'exhibit_events', expected: [200] },
    { name: 'exhibit_surveys', expected: [200] },
    { name: 'exhibit_profiles', expected: [200] },
  ];
  for (const { name: t, expected } of coreTables) {
    const res = await fetch(`${URL}/rest/v1/${t}?select=*&limit=1`, { headers: HEADERS });
    console.log(`✓ Core table ${t}: HTTP ${res.status}`);
    assert.ok(
      expected.includes(res.status),
      `Expected ${t} to return ${expected.join(' or ')}, got ${res.status}`
    );
  }

  // 2. Check pending tables. exhibit_quiz_keys is revoked from anon, so a
  // deployed copy answers 401; only 404 means the table is missing.
  const pendingTables = ['exhibit_study_data', 'exhibit_quiz_keys'];
  const pendingTableResults = {};
  for (const t of pendingTables) {
    const res = await fetch(`${URL}/rest/v1/${t}?select=*&limit=1`, { headers: HEADERS });
    pendingTableResults[t] = res.status;
    console.log(`• Pending table ${t}: HTTP ${res.status} (${res.status !== 404 ? 'DEPLOYED' : 'PENDING'})`);
  }

  // 3. Check verify_quiz_answer RPC
  const rpcRes = await fetch(`${URL}/rest/v1/rpc/verify_quiz_answer`, {
    method: 'POST',
    headers: HEADERS,
    body: JSON.stringify({ p_sitting: 0, p_q_idx: 0, p_chosen: 0 })
  });
  console.log(`• Pending RPC verify_quiz_answer: HTTP ${rpcRes.status} (${rpcRes.status !== 404 ? 'DEPLOYED' : 'PENDING'})`);

  const allDeployed = Object.values(pendingTableResults).every(s => s !== 404) && rpcRes.status !== 404;
  if (allDeployed) {
    console.log('\nSUCCESS: All pending Supabase migrations are fully deployed!');
  } else {
    console.log('\nNOTICE: One or more pending migrations have not been applied to Supabase yet.');
    console.log('Run db/migrations/011-pending-migrations.sql in the Supabase SQL editor:');
    console.log('https://supabase.com/dashboard/project/ttlrspnfadmxkoyqvofh/sql/new');
  }
}

verify().catch(err => {
  console.error('Verification failed:', err);
  process.exit(1);
});
