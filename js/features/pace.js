(function () {
  "use strict";

  const ORIGIN = "https://cinematic-bible-study-daniel.pages.dev";
  const SITE = "The Shelf of Daniel";
  const START_HOUR = 19;
  const MINUTES = 45;
  const DAY_CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
  const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const PACES = [
    { id: "weekly", label: "One sitting a week", perWeek: 1 },
    { id: "twice", label: "Two sittings a week", perWeek: 2 },
    { id: "own", label: "At my own pace", perWeek: 0 }
  ];

  function journey() {
    const J = window.BAJourney;
    return J && typeof J.load === "function" ? J : null;
  }

  function paceById(id) {
    return PACES.find(function (p) { return p.id === id; }) || null;
  }

  function clean(raw) {
    if (!raw || typeof raw !== "object") return null;
    const pace = paceById(raw.id);
    if (!pace) return null;
    const day = Number(raw.day);
    const validDay = Number.isInteger(day) && day >= 0 && day <= 6;
    return { id: pace.id, day: validDay ? day : 1 };
  }

  function get() {
    const J = journey();
    if (!J) return null;
    return clean((J.load() || {}).pace);
  }

  function set(id, day) {
    const J = journey();
    const pace = clean({ id: id, day: day });
    if (!J || !pace) return null;
    J.save({ pace: pace });
    return pace;
  }

  function readingDays(pace) {
    if (pace.id === "twice") return [pace.day, (pace.day + 3) % 7];
    return [pace.day];
  }

  function describe(pace) {
    const p = clean(pace);
    if (!p) return "";
    if (p.id === "own") return "At your own pace. Every open sitting stays open.";
    const days = readingDays(p).map(function (d) { return DAY_NAMES[d]; });
    return paceById(p.id).label + ", on " + days.join(" and ") + " evenings.";
  }

  function pad(n) {
    return String(n).padStart(2, "0");
  }

  function localStamp(d) {
    return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "T" + pad(d.getHours()) + pad(d.getMinutes()) + "00";
  }

  function utcStamp(d) {
    return d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + "T" + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + pad(d.getUTCSeconds()) + "Z";
  }

  function firstStart(days, now) {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), START_HOUR, 0, 0);
    for (let step = 0; step < 8; step++) {
      const at = new Date(start.getFullYear(), start.getMonth(), start.getDate() + step, START_HOUR, 0, 0);
      if (days.indexOf(at.getDay()) >= 0 && at > now) return at;
    }
    return start;
  }

  function icsText(text) {
    return String(text).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
  }

  function reminder(pace, now) {
    const p = clean(pace);
    if (!p || p.id === "own") return null;
    const at = now instanceof Date ? now : new Date();
    const days = readingDays(p);
    const start = firstStart(days, at);
    const end = new Date(start.getTime() + MINUTES * 60000);
    const rule = "FREQ=WEEKLY;BYDAY=" + days.map(function (d) { return DAY_CODES[d]; }).join(",");
    const title = "Daniel study: your next sitting";
    const details = "Your next sitting of " + SITE + " is open. " + ORIGIN + "/study.html";
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//" + SITE + "//Reading pace//EN",
      "CALSCALE:GREGORIAN",
      "BEGIN:VEVENT",
      "UID:pace-" + at.getTime() + "@shelf-of-daniel",
      "DTSTAMP:" + utcStamp(at),
      "DTSTART:" + localStamp(start),
      "DTEND:" + localStamp(end),
      "RRULE:" + rule,
      "SUMMARY:" + icsText(title),
      "DESCRIPTION:" + icsText(details),
      "URL:" + ORIGIN + "/study.html",
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      "DESCRIPTION:" + icsText(title),
      "TRIGGER:-PT15M",
      "END:VALARM",
      "END:VEVENT",
      "END:VCALENDAR",
      ""
    ].join("\r\n");
    const google = "https://calendar.google.com/calendar/render?action=TEMPLATE" +
      "&text=" + encodeURIComponent(title) +
      "&details=" + encodeURIComponent(details) +
      "&dates=" + localStamp(start) + "/" + localStamp(end) +
      "&recur=" + encodeURIComponent("RRULE:" + rule);
    return { ics: ics, google: google, filename: "shelf-of-daniel-reminder.ics" };
  }

  function download(pace) {
    const r = reminder(pace);
    if (!r || typeof Blob === "undefined" || !window.URL || !URL.createObjectURL) return false;
    const url = URL.createObjectURL(new Blob([r.ics], { type: "text/calendar;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = r.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    return true;
  }

  function welcome() {
    const J = journey();
    if (!J || typeof J.hasProgress !== "function" || !J.hasProgress()) return null;
    const next = J.resumeSheet();
    const total = typeof J.allLessonsComplete === "function" && J.allLessonsComplete();
    if (total) return { title: "Welcome back. Every sitting is complete.", href: "account.html", action: "See your certificate" };
    return {
      title: "Welcome back. " + J.sheetLabel(next) + " is open.",
      href: J.resumeHref(),
      action: "Continue reading"
    };
  }

  function node(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  }

  function paceButtons(current) {
    const group = node("div", "pace-options");
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", "Reading pace");
    PACES.forEach(function (p) {
      const b = node("button", "pace-opt", p.label);
      b.type = "button";
      b.setAttribute("data-pace", p.id);
      b.setAttribute("aria-pressed", current && current.id === p.id ? "true" : "false");
      group.appendChild(b);
    });
    return group;
  }

  function daySelect(current) {
    const label = node("label", "pace-day");
    label.appendChild(node("span", "", "Reading evening"));
    const select = node("select");
    select.setAttribute("data-pace-day", "");
    DAY_NAMES.forEach(function (name, i) {
      const opt = node("option", "", name);
      opt.value = String(i);
      if (i === current.day) opt.selected = true;
      select.appendChild(opt);
    });
    label.appendChild(select);
    return label;
  }

  function reminderRow(current) {
    const r = reminder(current);
    const row = node("div", "pace-reminder");
    const ics = node("button", "pace-ics", "Add a weekly reminder to my calendar");
    ics.type = "button";
    ics.setAttribute("data-pace-ics", "");
    const google = node("a", "pace-google", "Or add it to Google Calendar");
    google.href = r.google;
    google.target = "_blank";
    google.rel = "noopener noreferrer";
    row.append(ics, google);
    return row;
  }

  function paint(host) {
    const current = get();
    host.replaceChildren();
    if (host.getAttribute("data-pace-heading") === "1") host.appendChild(node("small", "", "Reading pace"));
    host.appendChild(node("p", "pace-line", current ? describe(current) : "How often would you like to sit down with Daniel?"));
    host.appendChild(paceButtons(current));
    if (current && current.id !== "own") {
      host.appendChild(daySelect(current));
      host.appendChild(reminderRow(current));
    }
    host.appendChild(node("p", "pace-note", "A pace is a plan, not a lock. Every open sitting stays open, whatever you choose."));
  }

  function onClick(e) {
    const host = e.currentTarget;
    const pick = e.target.closest ? e.target.closest("[data-pace]") : null;
    if (pick && host.contains(pick)) {
      const before = get();
      set(pick.getAttribute("data-pace"), before ? before.day : new Date().getDay());
      paint(host);
      return;
    }
    const ics = e.target.closest ? e.target.closest("[data-pace-ics]") : null;
    if (ics && host.contains(ics)) download(get());
  }

  function onChange(e) {
    if (!e.target || !e.target.hasAttribute("data-pace-day")) return;
    const current = get();
    if (!current) return;
    set(current.id, Number(e.target.value));
    paint(e.currentTarget);
  }

  function mount(host) {
    if (!host || !journey()) return false;
    if (host.getAttribute("data-pace-bound") !== "1") {
      host.addEventListener("click", onClick);
      host.addEventListener("change", onChange);
      host.setAttribute("data-pace-bound", "1");
    }
    paint(host);
    return true;
  }

  window.ReadingPace = {
    PACES: PACES,
    DAY_NAMES: DAY_NAMES,
    clean: clean,
    get: get,
    set: set,
    describe: describe,
    reminder: reminder,
    download: download,
    welcome: welcome,
    mount: mount
  };
})();
