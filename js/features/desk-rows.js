(function () {
  const TITLE_MAX = 120;
  const BODY_MAX = 2000;

  function isId(value) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ""));
  }
  function clippedLine(value, max) {
    return String(value || "").replace(/[\r\n]+/g, " ").trim().slice(0, max);
  }
  function clippedBlock(value, max) {
    return String(value || "").replace(/\r\n/g, "\n").trim().slice(0, max);
  }
  function formatWhen(iso, withTime) {
    const when = new Date(iso);
    if (Number.isNaN(when.getTime())) return "";
    const options = withTime
      ? { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }
      : { month: "short", day: "numeric", year: "numeric" };
    try {
      return new Intl.DateTimeFormat(undefined, options).format(when);
    } catch (e) {
      return "";
    }
  }
  function plainError(error) {
    const msg = error && error.message ? String(error.message) : "";
    if (msg.indexOf("rate_limit") >= 0) return "Please wait before sending another.";
    return "That could not be saved.";
  }
  function safeEmail(value) {
    const email = String(value || "").trim();
    if (email.length > 254) return "";
    if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)) return "";
    return email;
  }
  function cleanNotice(row) {
    if (!row || !isId(row.id)) return null;
    if (typeof row.title !== "string" || typeof row.body !== "string") return null;
    return {
      id: row.id,
      title: row.title.slice(0, TITLE_MAX),
      body: row.body.slice(0, BODY_MAX),
      created_at: typeof row.created_at === "string" ? row.created_at : ""
    };
  }
  function cleanThread(row) {
    if (!row || !isId(row.id)) return null;
    if (typeof row.subject !== "string" || typeof row.body !== "string") return null;
    const created = typeof row.created_at === "string" ? row.created_at : "";
    return {
      id: row.id,
      subject: row.subject.slice(0, TITLE_MAX),
      body: row.body.slice(0, BODY_MAX),
      created_at: created,
      last_at: typeof row.last_at === "string" ? row.last_at : created,
      replies: Number.isFinite(row.replies) && row.replies > 0 ? row.replies : 0,
      unread: row.unread === true,
      sender_email: safeEmail(row.sender_email)
    };
  }
  function cleanMessage(row) {
    if (!row || !isId(row.id) || typeof row.body !== "string") return null;
    return {
      id: row.id,
      body: row.body.slice(0, BODY_MAX),
      created_at: typeof row.created_at === "string" ? row.created_at : "",
      from_operator: row.from_operator === true
    };
  }

  function node(tag, className) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    return el;
  }
  function clear(el) {
    if (!el) return;
    while (el.firstChild) el.removeChild(el.firstChild);
  }
  function line(parent, className, text) {
    const el = node("p", className);
    el.textContent = text;
    parent.appendChild(el);
    return el;
  }
  function field(form, tag, name, label, max) {
    const wrap = node("label", "desk-field");
    const span = node("span");
    span.textContent = label;
    const input = document.createElement(tag);
    input.name = name;
    input.maxLength = max;
    input.required = true;
    if (tag === "textarea") input.rows = 4;
    wrap.appendChild(span);
    wrap.appendChild(input);
    form.appendChild(wrap);
    return input;
  }
  function paintCard(row, state, operator, actionButton) {
    const card = node("article", state.read ? "desk-card" : "desk-card is-unread");
    const title = node("h4");
    title.textContent = row.title;
    card.appendChild(title);
    const when = node("time", "desk-when");
    when.dateTime = row.created_at;
    when.textContent = formatWhen(row.created_at);
    card.appendChild(when);
    const body = node("p", "desk-body");
    body.textContent = row.body;
    card.appendChild(body);
    const actions = node("div", "desk-actions");
    actions.appendChild(actionButton(state.read ? "Mark unread" : "Mark read", state.read ? "unread" : "read", row.id));
    actions.appendChild(actionButton("Remove", "hide", row.id));
    if (operator) actions.appendChild(actionButton("Remove for everyone", "retract", row.id));
    card.appendChild(actions);
    return card;
  }
  function paintThreadCard(row, operator) {
    const card = node("button", row.unread ? "desk-thread is-unread" : "desk-thread");
    card.type = "button";
    card.setAttribute("data-desk", "thread");
    card.setAttribute("data-id", row.id);
    const top = node("span", "desk-thread-top");
    const title = node("span", "desk-thread-title");
    title.textContent = row.subject;
    top.appendChild(title);
    if (row.unread) {
      const fresh = node("span", "desk-new");
      fresh.textContent = "New";
      top.appendChild(fresh);
    }
    card.appendChild(top);
    const meta = node("span", "desk-when");
    const parts = [];
    if (operator) parts.push(row.sender_email || "No confirmed address");
    parts.push(formatWhen(row.last_at));
    if (row.replies) parts.push(row.replies === 1 ? "1 reply" : row.replies + " replies");
    meta.textContent = parts.join(" · ");
    card.appendChild(meta);
    const preview = node("span", "desk-preview");
    preview.textContent = row.body;
    card.appendChild(preview);
    return card;
  }
  function paintMessage(row, operator) {
    const mine = operator ? row.from_operator : !row.from_operator;
    const item = node("article", mine ? "desk-msg is-mine" : "desk-msg");
    const who = node("p", "desk-when");
    const name = mine ? "You" : (operator ? "Reader" : "The Shelf of Daniel");
    who.textContent = name + " · " + formatWhen(row.created_at, true);
    item.appendChild(who);
    const body = node("p", "desk-body");
    body.textContent = row.body;
    item.appendChild(body);
    return item;
  }
  function buildTab(refs, tabs, name, label) {
    const btn = node("button", "desk-tab");
    btn.type = "button";
    btn.id = "desk-tab-" + name;
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-controls", "desk-pane-" + name);
    btn.setAttribute("data-desk", "tab");
    btn.setAttribute("data-tab", name);
    const text = node("span");
    text.textContent = label;
    btn.appendChild(text);
    if (name !== "write") {
      const count = node("span", "desk-count");
      count.hidden = true;
      btn.appendChild(count);
      refs.tabCounts[name] = count;
    }
    tabs.appendChild(btn);
    refs.tabButtons[name] = btn;
  }
  function buildPane(refs, name) {
    const pane = node("div", "desk-pane");
    pane.id = "desk-pane-" + name;
    pane.setAttribute("role", "tabpanel");
    pane.setAttribute("aria-labelledby", "desk-tab-" + name);
    refs.tabPanes[name] = pane;
    return pane;
  }
  function buildNoticesPane(refs) {
    const pane = buildPane(refs, "notices");
    const notes = node("section", "desk-section");
    const heading = node("h3");
    heading.textContent = "From The Shelf of Daniel";
    notes.appendChild(heading);
    refs.syncLine = line(notes, "desk-note", "Sign in to keep read and removed notes with your account.");
    refs.listNode = node("div");
    notes.appendChild(refs.listNode);
    pane.appendChild(notes);
    return pane;
  }
  function buildInboxPane(refs, handlers) {
    const pane = buildPane(refs, "inbox");
    refs.inboxGuest = line(pane, "desk-note desk-section", "Sign in to see the notes you sent and our replies.");
    refs.inboxListView = node("section", "desk-section");
    refs.inboxHeading = node("h3");
    refs.inboxListView.appendChild(refs.inboxHeading);
    refs.inboxList = node("div", "desk-threads");
    refs.inboxListView.appendChild(refs.inboxList);
    pane.appendChild(refs.inboxListView);

    refs.threadView = node("section", "desk-section");
    refs.threadView.hidden = true;
    refs.threadBack = node("button", "desk-text");
    refs.threadBack.type = "button";
    refs.threadBack.setAttribute("data-desk", "back");
    refs.threadBack.textContent = "← All messages";
    refs.threadView.appendChild(refs.threadBack);
    refs.threadTitle = node("h3", "desk-thread-head");
    refs.threadView.appendChild(refs.threadTitle);
    refs.threadMeta = line(refs.threadView, "desk-note", "");
    refs.threadList = node("div", "desk-msgs");
    refs.threadView.appendChild(refs.threadList);
    refs.replyForm = node("form", "desk-reply");
    field(refs.replyForm, "textarea", "body", "Reply", BODY_MAX);
    const send = node("button", "desk-send");
    send.type = "submit";
    send.textContent = "Send reply";
    refs.replyForm.appendChild(send);
    refs.replySend = send;
    refs.replyForm.addEventListener("submit", handlers.submitReply);
    refs.threadView.appendChild(refs.replyForm);
    const actions = node("div", "desk-actions");
    refs.threadClear = handlers.actionButton("Clear for both sides", "drop-help", "");
    actions.appendChild(refs.threadClear);
    refs.threadView.appendChild(actions);
    pane.appendChild(refs.threadView);
    return pane;
  }
  function buildHelpSection(refs, handlers) {
    const section = node("section", "desk-section");
    const heading = node("h3");
    heading.textContent = "Write to us";
    section.appendChild(heading);
    refs.guestLine = line(section, "desk-note", "Sign in to send a note. Replies come back to your inbox, and we see only your confirmed address.");
    refs.helpForm = node("form");
    field(refs.helpForm, "input", "subject", "Subject", TITLE_MAX);
    field(refs.helpForm, "textarea", "body", "Message", BODY_MAX);
    const send = node("button", "desk-send");
    send.type = "submit";
    send.textContent = "Send to us";
    refs.helpForm.appendChild(send);
    refs.helpSend = send;
    refs.helpForm.addEventListener("submit", handlers.submitHelp);
    section.appendChild(refs.helpForm);
    return section;
  }
  function buildPublishSection(onSubmit) {
    const publishSection = node("section", "desk-section desk-admin");
    const heading = node("h3");
    heading.textContent = "Publish to every reader";
    publishSection.appendChild(heading);
    const publishForm = node("form");
    field(publishForm, "input", "title", "Title", TITLE_MAX);
    field(publishForm, "textarea", "body", "Message", BODY_MAX);
    const publishSend = node("button", "desk-send");
    publishSend.type = "submit";
    publishSend.textContent = "Publish";
    publishForm.appendChild(publishSend);
    publishForm.addEventListener("submit", onSubmit);
    publishSection.appendChild(publishForm);
    return { publishSection, publishForm, publishSend };
  }
  function buildDeskShell(handlers) {
    const refs = {
      tabButtons: Object.create(null),
      tabPanes: Object.create(null),
      tabCounts: Object.create(null)
    };
    refs.root = node("div", "desk-root");
    refs.launcher = node("button", "desk-launcher");
    refs.launcher.type = "button";
    refs.launcher.setAttribute("aria-haspopup", "dialog");
    refs.launcher.setAttribute("aria-controls", "desk-panel");
    refs.launcher.setAttribute("aria-expanded", "false");
    refs.launcher.setAttribute("aria-label", "Messages");
    const label = node("span");
    label.textContent = "Messages";
    refs.countNode = node("span", "desk-count");
    refs.countNode.hidden = true;
    refs.launcher.appendChild(label);
    refs.launcher.appendChild(refs.countNode);
    refs.launcher.addEventListener("click", handlers.toggleDesk);

    refs.panel = node("div", "desk-panel");
    refs.panel.id = "desk-panel";
    refs.panel.hidden = true;
    const backdrop = node("button", "desk-backdrop");
    backdrop.type = "button";
    backdrop.setAttribute("data-desk", "close");
    backdrop.setAttribute("aria-label", "Close messages");
    const sheet = node("div", "desk-sheet");
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    sheet.setAttribute("aria-labelledby", "desk-title");
    const head = node("div", "desk-head");
    const titles = node("div");
    line(titles, "desk-kicker", "The desk");
    const title = node("h2", "desk-title");
    title.id = "desk-title";
    title.textContent = "Messages";
    titles.appendChild(title);
    const closeBtn = node("button", "desk-close");
    closeBtn.type = "button";
    closeBtn.setAttribute("data-desk", "close");
    closeBtn.setAttribute("aria-label", "Close");
    closeBtn.textContent = "×";
    head.appendChild(titles);
    head.appendChild(closeBtn);
    sheet.appendChild(head);
    const tabs = node("div", "desk-tabs");
    tabs.setAttribute("role", "tablist");
    tabs.setAttribute("aria-label", "Messages");
    buildTab(refs, tabs, "notices", "Notices");
    buildTab(refs, tabs, "inbox", "Inbox");
    buildTab(refs, tabs, "write", "Write");
    tabs.addEventListener("keydown", handlers.onTabKey);
    sheet.appendChild(tabs);
    refs.statusNode = node("p", "desk-status");
    refs.statusNode.setAttribute("role", "status");
    sheet.appendChild(refs.statusNode);
    sheet.appendChild(buildNoticesPane(refs));
    sheet.appendChild(buildInboxPane(refs, handlers));
    refs.writePane = buildPane(refs, "write");
    refs.writePane.appendChild(buildHelpSection(refs, handlers));
    sheet.appendChild(refs.writePane);
    refs.panel.appendChild(backdrop);
    refs.panel.appendChild(sheet);
    refs.root.appendChild(refs.launcher);
    refs.root.appendChild(refs.panel);
    refs.root.addEventListener("click", handlers.onPanelClick);
    document.body.appendChild(refs.root);
    return refs;
  }

  function paintCount(el, count) {
    if (!el) return;
    el.hidden = count === 0;
    el.textContent = count > 9 ? "9+" : String(count);
  }
  function confirmOr(btn, prompt) {
    if (btn.getAttribute("data-confirm") === "yes") return true;
    btn.setAttribute("data-confirm", "yes");
    btn.setAttribute("data-label", btn.textContent);
    btn.textContent = prompt;
    return false;
  }
  function disarmConfirms(root) {
    if (!root) return;
    root.querySelectorAll('[data-confirm="yes"]').forEach(function (btn) {
      btn.removeAttribute("data-confirm");
      const label = btn.getAttribute("data-label");
      if (label) btn.textContent = label;
      btn.removeAttribute("data-label");
    });
  }
  function readLocalReceipts(key) {
    try {
      const raw = JSON.parse(localStorage.getItem(key) || "{}");
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return Object.create(null);
      return raw;
    } catch (e) {
      return Object.create(null);
    }
  }
  function writeLocalReceipts(key, notices, next) {
    const slim = Object.create(null);
    const ids = [];
    notices.forEach(function (row) { if (isId(row.id)) ids.push(row.id); });
    Object.keys(next).forEach(function (id) {
      if (ids.indexOf(id) < 0 && isId(id)) ids.push(id);
    });
    ids.slice(0, 80).forEach(function (id) {
      const row = next[id];
      if (!isId(id) || !row) return;
      slim[id] = { read: !!row.read, hidden: !!row.hidden };
    });
    try { localStorage.setItem(key, JSON.stringify(slim)); } catch (e) {}
  }
  function paintThreadView(refs, state, actionButton) {
    refs.threadTitle.textContent = state.row ? state.row.subject : "Conversation";
    refs.threadMeta.textContent = state.row && state.operator ? (state.row.sender_email || "No confirmed address") : "";
    refs.threadMeta.hidden = !refs.threadMeta.textContent;
    refs.threadClear.hidden = !state.operator;
    refs.threadClear.setAttribute("data-id", state.threadId);
    refs.threadClear.removeAttribute("data-confirm");
    refs.threadClear.textContent = "Clear for both sides";
    refs.threadClear.disabled = state.clearDisabled;
    clear(refs.threadList);
    if (state.threadState === "loading") {
      line(refs.threadList, "desk-empty", "Opening…");
    } else if (state.threadState === "gone") {
      line(refs.threadList, "desk-empty", "This conversation is no longer available.");
    } else if (state.threadState === "error") {
      line(refs.threadList, "desk-empty", "This conversation could not be opened.");
      refs.threadList.appendChild(actionButton("Try again", "retry-thread", state.threadId));
    } else {
      state.threadRows.forEach(function (msg) { refs.threadList.appendChild(paintMessage(msg, state.operator)); });
    }
    refs.replyForm.hidden = state.threadState !== "";
  }
  function paintInboxList(refs, threads, operator) {
    refs.inboxHeading.textContent = operator ? "From readers" : "Your notes and replies";
    clear(refs.inboxList);
    if (!threads.length) {
      line(refs.inboxList, "desk-empty", operator
        ? "No notes waiting."
        : "Nothing yet. Notes you send to us, and our replies, appear here.");
    } else {
      threads.forEach(function (row) { refs.inboxList.appendChild(paintThreadCard(row, operator)); });
    }
  }

  window.DeskRows = Object.freeze({
    TITLE_MAX, BODY_MAX, isId, clippedLine, clippedBlock, formatWhen, plainError, safeEmail,
    cleanNotice, cleanThread, cleanMessage,
    node, clear, line, paintCount, confirmOr, disarmConfirms, readLocalReceipts, writeLocalReceipts,
    paintCard, paintThreadCard, paintMessage, paintThreadView, paintInboxList, buildPublishSection, buildDeskShell
  });
})();
