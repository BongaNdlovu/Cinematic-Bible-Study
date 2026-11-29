# Production Audit Harness (Playwright)

Standalone Playwright walkthrough verifying guest access gating, mocked member traversal across all 11 sittings, map epochs, and gallery artifacts, session persistence, and sign-out cleanup.

```bash
python server.py --no-browser
npm ci
npx playwright install chromium
node qa-e2e/production-audit.mjs --base=http://127.0.0.1:8000 --phase=after
```

## Coverage

1. **Signed-out access gate** — `study.html`, `study.html?sheet=3`, `map.html`, and `gallery.html` require membership and redirect signed-out visitors to `account.html?next=…` (enforced since 15 November 2026). `index.html` displays all 11 shelf volumes as locked; `insights.html` displays the moderator gate.
2. **Mocked signed-in session** — seeds a Supabase-shaped user in `localStorage.baQaMockSession` (localhost-only) and walks all **11** sittings, map epochs, and gallery artifacts.
3. **Session persistence** — verifies reload and new-tab state preserve sign-in and `canEnter`.
4. **Sign-out cleanup** — clears mock + session state and verifies member-gated pages revert to the signed-out redirect.

Writes evidence JSON under `EVIDENCE_DIR` (default `/workspace/audit-prod/evidence/reports`) and JPEG screenshots under `…/screenshots/<phase>/`.

## How the Localhost Auth Mock Works

Real Google OAuth is **not** used in this harness:

1. Playwright `browser.newContext().addInitScript(…)` runs before page scripts.
2. It populates `localStorage.baQaMockSession` with a mock user/session payload:

```json
{
  "user": {
    "id": "qa-mock-user-001",
    "email": "qa.auditor@example.com",
    "user_metadata": { "full_name": "QA Auditor", "name": "QA Auditor" }
  },
  "session": {
    "access_token": "qa-mock-access-token",
    "refresh_token": "qa-mock-refresh-token",
    "expires_at": 1234567890,
    "token_type": "bearer"
  }
}
```

3. It seeds `baJourney.termsByUser` / `termsAccepted` for that mock user ID so terms are pre-accepted.
4. `js/core/auth.js` (via `SiteCore.isLocalDevHost()` in `js/core/core.js`) honors `baQaMockSession` **strictly** on `localhost`, `127.0.0.1`, and `[::1]`. Production hosts ignore the key.
5. For sign-out assertions, the runner sets `sessionStorage.baQaForceSignedOut=1` so the init script does not re-inject the mock on subsequent navigations.

- **Mocked:** Auth identity/session returned by `ScrollAuth.getUser()` and terms acceptance state.
- **Unmocked:** Live DOM, quiz UI, WebGL gallery, Leaflet map, and lock/redirect gating.
