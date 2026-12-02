import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/\r\n/g, "\n");

function loadPace(state) {
  const store = { journey: Object.assign({}, state || {}) };
  const ctx = {
    BAJourney: {
      load: () => store.journey,
      save: (patch) => { store.journey = Object.assign({}, store.journey, patch); return store.journey; },
      hasProgress: () => (store.journey.completedSheets || []).length > 0,
      resumeSheet: () => (store.journey.completedSheets || []).length,
      resumeHref: () => "study.html?sheet=" + (store.journey.completedSheets || []).length,
      sheetLabel: (i) => ["Prologue", "Daniel 1", "Daniel 2", "Daniel 3"][i] || "Prologue",
      allLessonsComplete: () => (store.journey.completedSheets || []).length >= 11
    }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(read("js/features/pace.js"), ctx);
  return { pace: ctx.ReadingPace, store };
}

test("a pace is saved in the journey and bad values are refused", () => {
  const { pace, store } = loadPace();
  assert.equal(pace.get(), null);
  assert.deepEqual({ ...pace.set("weekly", 3) }, { id: "weekly", day: 3 });
  assert.deepEqual({ ...store.journey.pace }, { id: "weekly", day: 3 });
  assert.equal(pace.set("daily", 3), null, "an unknown pace is refused");
  assert.deepEqual({ ...pace.clean({ id: "twice", day: 9 }) }, { id: "twice", day: 1 }, "a bad day falls back to Monday");
  assert.equal(pace.clean({ id: "__proto__" }), null);
});

test("the pace never locks a sitting: the module has no say over access", () => {
  const src = read("js/features/pace.js");
  for (const word of ["canAccessSheet", "clampToAccessible", "markSheetComplete", "completedSheets", "unlock("]) {
    assert.ok(!src.includes(word), "pace.js must not touch " + word);
  }
});

test("the calendar file is a valid weekly event on the chosen evenings", () => {
  const { pace } = loadPace();
  const now = new Date(2026, 11, 2, 12, 0, 0);
  const weekly = pace.reminder({ id: "weekly", day: 4 }, now);
  const lines = weekly.ics.split("\r\n");
  assert.equal(lines[0], "BEGIN:VCALENDAR");
  assert.equal(lines.at(-2), "END:VCALENDAR");
  assert.ok(lines.includes("RRULE:FREQ=WEEKLY;BYDAY=TH"));
  assert.ok(lines.includes("DTSTART:20261203T190000"), "the next Thursday evening after 2 December 2026");
  assert.ok(lines.includes("DTEND:20261203T194500"));
  assert.ok(lines.some((l) => l.startsWith("DESCRIPTION:") && l.includes("https://cinematic-bible-study-daniel.pages.dev/study.html")));
  assert.equal(weekly.filename, "shelf-of-daniel-reminder.ics");

  const twice = pace.reminder({ id: "twice", day: 1 }, now);
  assert.ok(twice.ics.includes("RRULE:FREQ=WEEKLY;BYDAY=MO,TH"));
  assert.ok(twice.ics.includes("DTSTART:20261203T190000"), "Thursday comes before the next Monday");
  assert.ok(twice.google.startsWith("https://calendar.google.com/calendar/render?action=TEMPLATE"));
  assert.ok(twice.google.includes("&recur=" + encodeURIComponent("RRULE:FREQ=WEEKLY;BYDAY=MO,TH")));
  assert.ok(twice.google.includes("&dates=20261203T190000/20261203T194500"));

  assert.equal(pace.reminder({ id: "own", day: 1 }, now), null, "no reminder for own pace");
});

test("an evening already past today moves to next week", () => {
  const { pace } = loadPace();
  const lateWednesday = new Date(2026, 11, 2, 21, 0, 0);
  assert.ok(pace.reminder({ id: "weekly", day: 3 }, lateWednesday).ics.includes("DTSTART:20261209T190000"));
});

test("the welcome line names the sitting that is open next", () => {
  assert.equal(loadPace().pace.welcome(), null, "nothing to welcome back to without progress");
  const back = loadPace({ completedSheets: [0, 1, 2] }).pace.welcome();
  assert.equal(back.title, "Welcome back. Daniel 3 is open.");
  assert.equal(back.href, "study.html?sheet=3");
  const done = loadPace({ completedSheets: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }).pace.welcome();
  assert.equal(done.title, "Welcome back. Every sitting is complete.");
});

test("the pace sends no email or push and loads on the home and account pages", () => {
  const src = read("js/features/pace.js");
  for (const word of ["Notification", "PushManager", "serviceWorker", "mailto:", "fetch("]) assert.ok(!src.includes(word), word);
  assert.ok(read("js/pages/index/main.js").includes("import '/js/features/pace.js';"));
  assert.ok(read("js/pages/index/main.js").includes("import '/js/pages/index/welcome.js';"));
  assert.ok(read("js/pages/account/main.js").includes("import '/js/features/pace.js';"));
  assert.ok(read("index.html").includes('id="shelf-welcome"'));
  assert.ok(read("index.html").includes("css/features/pace.css"));
  assert.ok(read("account.html").includes("css/features/pace.css"));
  assert.ok(read("js/pages/account/account.js").includes("ReadingPace.mount"));
});
