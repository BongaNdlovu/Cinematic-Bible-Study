(function () {
  const {
    TITLE_MAX, BODY_MAX, isId, clippedLine, clippedBlock, plainError,
    cleanNotice, cleanThread, cleanMessage,
    node, clear, line, paintCount, confirmOr, disarmConfirms: disarmRootConfirms,
    readLocalReceipts, writeLocalReceipts, paintCard, paintThreadView, paintInboxList,
    buildPublishSection, buildDeskShell
  } = window.DeskRows;
  const LOCAL_KEY = "baDeskReceipts";
  const TABS = ["notices", "inbox", "write"];
  let generation = 0;
  let open = false;
  let mounted = false;
  let notices = [];
  let receipts = Object.create(null);
  let threads = [];
  let threadId = "";
  let threadRows = [];
  let threadState = "";
  let tab = "notices";
  let returnFocus = null;
  const inflight = Object.create(null);
  const tabButtons = Object.create(null);
  const tabPanes = Object.create(null);
  const tabCounts = Object.create(null);
  let root = null, panel = null, launcher = null, countNode = null, listNode = null, statusNode = null;
  let helpForm = null, publishForm = null, publishSection = null, writePane = null;
  let inboxGuest = null, inboxListView = null, inboxHeading = null, inboxList = null;
  let threadView = null, threadBack = null, threadTitle = null, threadMeta = null, threadList = null, threadClear = null;
  let replyForm = null, guestLine = null, syncLine = null, replySend = null, helpSend = null, publishSend = null;

  function setSendBusy(key, on) {
    const btn = key === "help-send" ? helpSend : key === "reply" ? replySend : key === "notice-send" ? publishSend : null;
    if (!btn) return;
    if (on) {
      btn.dataset.label = btn.textContent;
      btn.disabled = true;
      btn.textContent = "Sending\u2026";
    } else {
      btn.disabled = false;
      btn.textContent = btn.dataset.label || btn.textContent;
    }
  }

  function client() { return window.SiteCore.authClient(); }

  function currentUser() { return window.SiteCore.currentUser(); }

  function userId() {
    const user = currentUser();
    return user && user.id ? String(user.id) : "";
  }

  function isOperator() {
    return !!(window.ScrollAuth && window.ScrollAuth.isModerator && window.ScrollAuth.isModerator());
  }


  function still(gen, uid) {
    return gen === generation && uid === userId();
  }

  function setStatus(message) {
    if (!statusNode) return;
    statusNode.textContent = message || "";
  }

  let lockSeq = 0;

  function lock(key) {
    if (inflight[key]) return 0;
    lockSeq += 1;
    inflight[key] = lockSeq;
    return lockSeq;
  }

  function unlock(key, token) {
    if (!token || inflight[key] !== token) return;
    delete inflight[key];
    setSendBusy(key, false);
  }

  function readLocal() { return readLocalReceipts(LOCAL_KEY); }

  function writeLocal(next) { writeLocalReceipts(LOCAL_KEY, notices, next); }

  function findThread(id) {
    for (let i = 0; i < threads.length; i += 1) {
      if (threads[i].id === id) return threads[i];
    }
    return null;
  }

  function shownNotices() {
    const list = [];
    notices.forEach(function (row) {
      const state = receipts[row.id];
      if (state && state.hidden) return;
      list.push(row);
    });
    return list;
  }

  function unreadCount() {
    let count = 0;
    shownNotices().forEach(function (row) {
      const state = receipts[row.id];
      if (!state || !state.read) count += 1;
    });
    return count;
  }

  function inboxUnread() {
    let count = 0;
    threads.forEach(function (row) { if (row.unread) count += 1; });
    return count;
  }

  function paintBadge() {
    if (!countNode || !launcher) return;
    const notes = unreadCount();
    const inbox = inboxUnread();
    const count = notes + inbox;
    paintCount(countNode, count);
    paintCount(tabCounts.notices, notes);
    paintCount(tabCounts.inbox, inbox);
    launcher.setAttribute("aria-label", count ? "Messages, " + count + " unread" : "Messages");
  }

  const LOCK_PREFIX = { retract: "retract:", "drop-help": "help:" };

  function lockKeyFor(act, id) {
    return (LOCK_PREFIX[act] || "") + id;
  }

  function actionButton(label, act, id) {
    const btn = node("button", "desk-text");
    btn.type = "button";
    btn.textContent = label;
    btn.setAttribute("data-desk", act);
    btn.setAttribute("data-id", id);
    if (inflight[lockKeyFor(act, id)]) btn.disabled = true;
    return btn;
  }

  function paintNotices() {
    if (!listNode) return;
    clear(listNode);
    const rows = shownNotices();
    if (!rows.length) {
      line(listNode, "desk-empty", "No notes from us yet.");
    } else {
      const operator = isOperator();
      rows.forEach(function (row) {
        const state = receipts[row.id] || { read: false, hidden: false };
        listNode.appendChild(paintCard(row, state, operator, actionButton));
      });
    }
    paintBadge();
    paintRole();
  }

  function paintRole() {
    const signed = !!userId();
    if (guestLine) guestLine.hidden = signed;
    if (syncLine) syncLine.hidden = signed;
    if (helpForm) helpForm.hidden = !signed;
    const operator = isOperator();
    if (operator && !publishSection && writePane) {
      const built = buildPublishSection(submitNotice);
      publishSection = built.publishSection;
      publishForm = built.publishForm;
      publishSend = built.publishSend;
      writePane.appendChild(publishSection);
    }
    if (!operator && publishSection) {
      publishSection.remove();
      publishSection = null;
      publishForm = null;
      publishSend = null;
    }
  }

  function paintThread() {
    paintThreadView(
      { threadTitle, threadMeta, threadClear, threadList, replyForm },
      {
        row: findThread(threadId),
        operator: isOperator(),
        threadId,
        threadState,
        threadRows,
        clearDisabled: !!inflight[lockKeyFor("drop-help", threadId)]
      },
      actionButton
    );
  }

  function paintInbox() {
    if (!inboxList) return;
    const signed = !!userId();
    const operator = isOperator();
    const showThread = signed && !!threadId;
    inboxGuest.hidden = signed;
    inboxListView.hidden = !signed || showThread;
    threadView.hidden = !showThread;
    if (showThread) paintThread();
    else paintInboxList({ inboxHeading, inboxList }, threads, operator);
    paintBadge();
  }

  function adoptGuest() {
    receipts = Object.create(null);
    const local = readLocal();
    Object.keys(local).forEach(function (id) {
      const row = local[id];
      if (!isId(id) || !row) return;
      receipts[id] = { read: !!row.read, hidden: !!row.hidden };
    });
    paintNotices();
  }

  function loadReceipts(gen, uid) {
    const db = client();
    if (!db || typeof db.from !== "function") {
      paintNotices();
      return;
    }
    db.from("exhibit_notice_receipts")
      .select("notice_id,read_at,hidden_at")
      .then(function (res) {
        if (!still(gen, uid)) return;
        receipts = Object.create(null);
        const rows = res && !res.error && Array.isArray(res.data) ? res.data : [];
        rows.forEach(function (row) {
          if (!row || !isId(row.notice_id)) return;
          receipts[row.notice_id] = { read: !!row.read_at, hidden: !!row.hidden_at };
        });
        paintNotices();
      }, function () {
        if (!still(gen, uid)) return;
        receipts = Object.create(null);
        paintNotices();
      });
  }

  function loadInbox(gen, uid) {
    if (!uid) {
      threads = [];
      paintInbox();
      return;
    }
    const db = client();
    if (!db || typeof db.rpc !== "function") return;
    const operator = isOperator();
    db.rpc(operator ? "exhibit_help_inbox" : "exhibit_help_mine").then(function (res) {
      if (!still(gen, uid) || isOperator() !== operator) return;
      const rows = res && !res.error && Array.isArray(res.data) ? res.data : [];
      threads = [];
      rows.forEach(function (row) {
        const clean = cleanThread(row);
        if (clean) threads.push(clean);
      });
      if (threadId && !findThread(threadId)) closeThread();
      paintInbox();
    }, function () {
      if (!still(gen, uid)) return;
      threads = [];
      paintInbox();
    });
  }

  function loadThread(gen, uid, id) {
    const db = client();
    if (!db || typeof db.rpc !== "function") {
      threadState = "error";
      paintInbox();
      return;
    }
    db.rpc("exhibit_help_thread", { p_note: id }).then(function (res) {
      if (!still(gen, uid) || threadId !== id) return;
      if (!res || res.error) {
        threadState = "error";
        paintInbox();
        return;
      }
      threadRows = [];
      (Array.isArray(res.data) ? res.data : []).forEach(function (row) {
        const clean = cleanMessage(row);
        if (clean) threadRows.push(clean);
      });
      threadState = threadRows.length ? "" : "gone";
      paintInbox();
      if (threadRows.length) markSeen(gen, uid, id);
    }, function () {
      if (!still(gen, uid) || threadId !== id) return;
      threadState = "error";
      paintInbox();
    });
  }

  function markSeen(gen, uid, id) {
    const row = findThread(id);
    if (!row || !row.unread) return;
    const db = client();
    if (!db || typeof db.rpc !== "function") return;
    db.rpc("exhibit_help_seen", { p_note: id }).then(function (res) {
      if (!still(gen, uid) || !res || res.error) return;
      const current = findThread(id);
      if (current) current.unread = false;
      paintBadge();
    }, function () {});
  }

  function openThread(id) {
    if (!isId(id) || !userId()) return;
    if (replyForm) replyForm.reset();
    threadId = id;
    threadRows = [];
    threadState = "loading";
    paintInbox();
    if (threadBack) threadBack.focus();
    loadThread(generation, userId(), id);
  }

  function closeThread() {
    threadId = "";
    threadRows = [];
    threadState = "";
    if (replyForm) replyForm.reset();
  }

  function backToList() {
    const id = threadId;
    closeThread();
    paintInbox();
    const card = isId(id) && inboxList ? inboxList.querySelector('[data-id="' + id + '"]') : null;
    if (card) card.focus();
  }

  function loadNotices(gen, uid) {
    const db = client();
    if (!db || typeof db.from !== "function") {
      notices = [];
      setStatus("Messages are unavailable on this copy.");
      paintNotices();
      return;
    }
    db.from("exhibit_notices")
      .select("id,title,body,created_at")
      .order("created_at", { ascending: false })
      .limit(40)
      .then(function (res) {
        if (!still(gen, uid)) return;
        if (!res || res.error) {
          notices = [];
          setStatus("Could not load messages.");
          paintNotices();
          return;
        }
        notices = [];
        (Array.isArray(res.data) ? res.data : []).forEach(function (row) {
          const clean = cleanNotice(row);
          if (clean) notices.push(clean);
        });
        setStatus("");
        if (!uid) adoptGuest();
        else loadReceipts(gen, uid);
      }, function () {
        if (!still(gen, uid)) return;
        notices = [];
        setStatus("Could not load messages.");
        paintNotices();
      });
  }

  function refresh() {
    generation += 1;
    const gen = generation;
    const uid = userId();
    receipts = Object.create(null);
    threads = [];
    closeThread();
    Object.keys(inflight).forEach(function (key) {
      setSendBusy(key, false);
      delete inflight[key];
    });
    paintNotices();
    paintInbox();
    loadNotices(gen, uid);
    loadInbox(gen, uid);
  }

  function applyState(id, read, hidden) {
    if (!isId(id)) return;
    const held = lock(id);
    if (!held) return;
    const gen = generation;
    const uid = userId();
    if (!uid) {
      /* Guest marks stay on this device. They are not copied into an account. */
      const local = readLocal();
      local[id] = { read: !!read, hidden: !!hidden };
      writeLocal(local);
      receipts[id] = local[id];
      unlock(id, held);
      paintNotices();
      return;
    }
    const db = client();
    if (!db || typeof db.rpc !== "function") {
      unlock(id, held);
      disarmConfirms();
      setStatus("That could not be saved.");
      paintNotices();
      return;
    }
    db.rpc("exhibit_notice_receipt_set", { p_notice: id, p_read: !!read, p_hidden: !!hidden })
      .then(function (res) {
        unlock(id, held);
        if (!still(gen, uid)) return;
        if (!res || res.error) {
          disarmConfirms();
          setStatus(plainError(res && res.error));
          paintNotices();
          return;
        }
        receipts[id] = { read: !!read, hidden: !!hidden };
        setStatus(hidden ? "Removed from your desk." : "");
        paintNotices();
      }, function () {
        unlock(id, held);
        if (!still(gen, uid)) return;
        disarmConfirms();
        setStatus("That could not be saved.");
        paintNotices();
      });
  }

  function retractNotice(id) {
    if (!isOperator() || !isId(id)) return;
    const held = lock("retract:" + id);
    if (!held) return;
    const db = client();
    const gen = generation;
    const uid = userId();
    if (!db || typeof db.from !== "function") {
      unlock("retract:" + id, held);
      disarmConfirms();
      setStatus("That could not be saved.");
      paintNotices();
      return;
    }
    db.from("exhibit_notices").delete().eq("id", id).then(function (res) {
      unlock("retract:" + id, held);
      if (!still(gen, uid)) return;
      if (!res || res.error) {
        disarmConfirms();
        setStatus(plainError(res && res.error));
        paintNotices();
        return;
      }
      notices = notices.filter(function (row) { return row.id !== id; });
      setStatus("Removed for every reader.");
      paintNotices();
    }, function () {
      unlock("retract:" + id, held);
      if (!still(gen, uid)) return;
      disarmConfirms();
      setStatus("That could not be saved.");
      paintNotices();
    });
  }

  function dropHelp(id) {
    if (!isOperator() || !isId(id)) return;
    const held = lock("help:" + id);
    if (!held) return;
    const db = client();
    const gen = generation;
    const uid = userId();
    if (!db || typeof db.from !== "function") {
      unlock("help:" + id, held);
      disarmConfirms();
      setStatus("That could not be saved.");
      paintInbox();
      return;
    }
    db.from("exhibit_help_notes").delete().eq("id", id).then(function (res) {
      unlock("help:" + id, held);
      if (!still(gen, uid)) return;
      if (!res || res.error) {
        disarmConfirms();
        setStatus(plainError(res && res.error));
        paintInbox();
        return;
      }
      threads = threads.filter(function (row) { return row.id !== id; });
      if (threadId === id) closeThread();
      setStatus("Cleared for both sides.");
      paintInbox();
    }, function () {
      unlock("help:" + id, held);
      if (!still(gen, uid)) return;
      disarmConfirms();
      setStatus("That could not be saved.");
      paintInbox();
    });
  }

  function disarmConfirms() { disarmRootConfirms(root); }

  function onPanelClick(event) {
    const btn = event.target && event.target.closest ? event.target.closest("[data-desk]") : null;
    if (!btn || !root || !root.contains(btn)) return;
    const act = btn.getAttribute("data-desk");
    const id = btn.getAttribute("data-id") || "";
    if (act === "close") {
      closeDesk();
      return;
    }
    if (act === "tab") {
      selectTab(btn.getAttribute("data-tab"), false);
      return;
    }
    if (act === "back") {
      backToList();
      return;
    }
    if (!isId(id)) return;
    if (act === "thread" || act === "retry-thread") {
      openThread(id);
      return;
    }
    const state = receipts[id] || { read: false, hidden: false };
    if (act === "read") applyState(id, true, !!state.hidden);
    else if (act === "unread") applyState(id, false, !!state.hidden);
    else if (act === "hide") {
      if (confirmOr(btn, "Remove for you?")) applyState(id, !!state.read, true);
    } else if (act === "retract") {
      if (confirmOr(btn, "Remove for everyone?")) retractNotice(id);
    } else if (act === "drop-help") {
      if (confirmOr(btn, "Clear for both sides?")) dropHelp(id);
    }
  }

  function submitHelp(event) {
    event.preventDefault();
    if (!userId()) {
      setStatus("Sign in to write to us.");
      return;
    }
    const subject = clippedLine(helpForm.subject.value, TITLE_MAX);
    const body = clippedBlock(helpForm.body.value, BODY_MAX);
    if (!subject || !body) {
      setStatus("Add a subject and a message.");
      return;
    }
    const held = lock("help-send");
    if (!held) return;
    setSendBusy("help-send", true);
    const db = client();
    const gen = generation;
    const uid = userId();
    if (!db || typeof db.from !== "function") {
      unlock("help-send", held);
      setStatus("That could not be saved.");
      return;
    }
    db.from("exhibit_help_notes").insert({ subject: subject, body: body }).then(function (res) {
      unlock("help-send", held);
      if (!still(gen, uid)) return;
      if (!res || res.error) {
        setStatus(plainError(res && res.error));
        return;
      }
      helpForm.reset();
      setStatus("We have your note. Replies will appear in your inbox.");
      closeThread();
      selectTab("inbox", false);
      loadInbox(gen, uid);
    }, function () {
      unlock("help-send", held);
      if (still(gen, uid)) setStatus("That could not be saved.");
    });
  }

  function submitReply(event) {
    event.preventDefault();
    const id = threadId;
    if (!userId() || !isId(id)) return;
    const body = clippedBlock(replyForm.body.value, BODY_MAX);
    if (!body) {
      setStatus("Write a reply first.");
      return;
    }
    const held = lock("reply");
    if (!held) return;
    setSendBusy("reply", true);
    const db = client();
    const gen = generation;
    const uid = userId();
    if (!db || typeof db.rpc !== "function") {
      unlock("reply", held);
      setStatus("That could not be saved.");
      return;
    }
    db.rpc("exhibit_help_reply", { p_note: id, p_body: body }).then(function (res) {
      unlock("reply", held);
      if (!still(gen, uid)) return;
      if (!res || res.error) {
        setStatus(plainError(res && res.error));
        return;
      }
      if (threadId === id && replyForm) replyForm.reset();
      setStatus("Reply sent.");
      if (threadId === id) loadThread(gen, uid, id);
      loadInbox(gen, uid);
    }, function () {
      unlock("reply", held);
      if (still(gen, uid)) setStatus("That could not be saved.");
    });
  }

  function submitNotice(event) {
    event.preventDefault();
    if (!isOperator() || !publishForm) return;
    const title = clippedLine(publishForm.title.value, TITLE_MAX);
    const body = clippedBlock(publishForm.body.value, BODY_MAX);
    if (!title || !body) {
      setStatus("Add a title and a message.");
      return;
    }
    const held = lock("notice-send");
    if (!held) return;
    setSendBusy("notice-send", true);
    const db = client();
    const gen = generation;
    const uid = userId();
    if (!db || typeof db.from !== "function") {
      unlock("notice-send", held);
      setStatus("That could not be saved.");
      return;
    }
    db.from("exhibit_notices").insert({ title: title, body: body }).then(function (res) {
      unlock("notice-send", held);
      if (!still(gen, uid)) return;
      if (!res || res.error) {
        setStatus(plainError(res && res.error));
        return;
      }
      if (publishForm) publishForm.reset();
      setStatus("Published to every reader.");
      loadNotices(gen, uid);
    }, function () {
      unlock("notice-send", held);
      if (still(gen, uid)) setStatus("That could not be saved.");
    });
  }

  function selectTab(name, focus) {
    if (TABS.indexOf(name) < 0 || !tabButtons[name]) return;
    tab = name;
    TABS.forEach(function (key) {
      const on = key === name;
      tabButtons[key].setAttribute("aria-selected", on ? "true" : "false");
      tabButtons[key].tabIndex = on ? 0 : -1;
      tabPanes[key].hidden = !on;
    });
    if (focus) tabButtons[name].focus();
  }

  function onTabKey(event) {
    const at = TABS.indexOf(tab);
    let next = -1;
    if (event.key === "ArrowRight") next = (at + 1) % TABS.length;
    else if (event.key === "ArrowLeft") next = (at + TABS.length - 1) % TABS.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = TABS.length - 1;
    if (next < 0) return;
    event.preventDefault();
    selectTab(TABS[next], true);
  }

  function diagramOpen() {
    return !!document.querySelector(".mm.is-full, .chain.is-full");
  }

  function onKey(event) {
    if (!open || event.key !== "Escape") return;
    if (diagramOpen()) return;
    event.preventDefault();
    closeDesk();
  }

  function openDesk() {
    if (!panel || !launcher) return;
    returnFocus = document.activeElement;
    open = true;
    root.classList.add("is-open");
    panel.hidden = false;
    launcher.setAttribute("aria-expanded", "true");
    if (inboxUnread() && !unreadCount()) selectTab("inbox", false);
    const closeBtn = panel.querySelector(".desk-close");
    if (closeBtn) closeBtn.focus();
    const uid = userId();
    if (uid) loadInbox(generation, uid);
  }

  function closeDesk() {
    if (!panel || !launcher) return;
    open = false;
    root.classList.remove("is-open");
    panel.hidden = true;
    launcher.setAttribute("aria-expanded", "false");
    if (returnFocus && returnFocus.focus) returnFocus.focus();
    returnFocus = null;
  }

  function toggleDesk() {
    if (open) closeDesk();
    else openDesk();
  }

  function build() {
    const refs = buildDeskShell({
      toggleDesk, onTabKey, onPanelClick, submitHelp, submitReply, actionButton
    });
    root = refs.root;
    panel = refs.panel;
    launcher = refs.launcher;
    countNode = refs.countNode;
    listNode = refs.listNode;
    statusNode = refs.statusNode;
    helpForm = refs.helpForm;
    writePane = refs.writePane;
    inboxGuest = refs.inboxGuest;
    inboxListView = refs.inboxListView;
    inboxHeading = refs.inboxHeading;
    inboxList = refs.inboxList;
    threadView = refs.threadView;
    threadBack = refs.threadBack;
    threadTitle = refs.threadTitle;
    threadMeta = refs.threadMeta;
    threadList = refs.threadList;
    threadClear = refs.threadClear;
    replyForm = refs.replyForm;
    guestLine = refs.guestLine;
    syncLine = refs.syncLine;
    replySend = refs.replySend;
    helpSend = refs.helpSend;
    TABS.forEach(function (name) {
      tabButtons[name] = refs.tabButtons[name];
      tabPanes[name] = refs.tabPanes[name];
      if (refs.tabCounts[name]) tabCounts[name] = refs.tabCounts[name];
    });
    selectTab(tab, false);
  }

  function mount() {
    if (mounted || !document.body) return;
    mounted = true;
    build();
    document.addEventListener("keydown", onKey);
    window.addEventListener("pagehide", function () { generation += 1; });
    window.addEventListener("pageshow", function (event) {
      if (event.persisted) refresh();
    });
    const follow = function () {
      refresh();
      if (window.ScrollAuth && typeof window.ScrollAuth.onChange === "function") {
        window.ScrollAuth.onChange(function () { refresh(); });
      }
    };
    if (window.ScrollAuth && typeof window.ScrollAuth.ready === "function") {
      window.ScrollAuth.ready().then(follow, follow);
    } else {
      follow();
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
})();
