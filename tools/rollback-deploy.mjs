import path from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT = "cinematic-bible-study-daniel";

function requiredEnv(envSource = process.env) {
  const token = envSource.CLOUDFLARE_API_TOKEN;
  const account = envSource.CLOUDFLARE_ACCOUNT_ID;
  if (token && account) return { token, account };
  throw new Error(
    "Set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID to roll back.\n"
    + "Pages rollback uses the Cloudflare API.\n"
    + "Dashboard: https://developers.cloudflare.com/pages/configuration/rollbacks/"
  );
}

async function cf(account, token, pathname, method, fetchImpl = fetch) {
  const url = "https://api.cloudflare.com/client/v4/accounts/" + account
    + "/pages/projects/" + PROJECT + pathname;
  const res = await fetchImpl(url, {
    method: method || "GET",
    headers: { Authorization: "Bearer " + token }
  });
  const body = await res.json();
  if (!res.ok || body.success === false) {
    throw new Error(JSON.stringify(body.errors || body));
  }
  return body.result;
}

export function selectRollbackTarget(listed, currentId) {
  const production = (Array.isArray(listed) ? listed : []).filter(function (item) {
    return item && item.environment === "production" && item.id
      && item.latest_stage && item.latest_stage.status === "success";
  });
  production.sort(function (a, b) {
    return new Date(b.created_on || 0) - new Date(a.created_on || 0);
  });
  const currentIndex = currentId
    ? production.findIndex(function (item) { return item.id === currentId; })
    : -1;
  if (currentIndex >= 0) return production[currentIndex + 1] || null;
  if (!currentId && production.length >= 2) return production[1];
  return null;
}

export async function runRollback({ env = process.env, fetchImpl = fetch, log = console.log } = {}) {
  const creds = requiredEnv(env);
  const project = await cf(creds.account, creds.token, "", "GET", fetchImpl);
  const currentId = project && project.canonical_deployment && project.canonical_deployment.id;
  const listed = await cf(creds.account, creds.token, "/deployments?env=production", "GET", fetchImpl);
  const target = selectRollbackTarget(listed, currentId);
  if (!target) {
    throw new Error("No previous production deployment to restore.");
  }
  await cf(creds.account, creds.token, "/deployments/" + target.id + "/rollback", "POST", fetchImpl);
  log("Pages production restored to " + target.id);
  return target.id;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await runRollback();
  } catch (err) {
    console.error(err && err.message ? err.message : err);
    process.exit(1);
  }
}
