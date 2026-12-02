(function () {
  "use strict";

  function greeting() {
    const pace = window.ReadingPace;
    const back = pace ? pace.welcome() : null;
    if (back) return back;
    return { title: "Welcome. The Prologue is open.", href: "study.html?sheet=0", action: "Begin the Prologue" };
  }

  function render() {
    const host = document.getElementById("shelf-welcome");
    if (!host) return;
    if (!window.SiteCore.signedIn() || !window.ReadingPace) {
      host.hidden = true;
      return;
    }
    const g = greeting();
    host.querySelector(".sh-welcome-title").textContent = g.title;
    const go = host.querySelector(".sh-welcome-go");
    go.href = g.href;
    go.querySelector("span").textContent = g.action;
    window.ReadingPace.mount(host.querySelector(".sh-welcome-pace"));
    const more = host.querySelector(".sh-welcome-more");
    if (more && host.getAttribute("data-opened") !== "1") {
      const wide = !window.matchMedia || window.matchMedia("(min-width: 700px)").matches;
      more.open = wide && !window.ReadingPace.get();
      host.setAttribute("data-opened", "1");
    }
    host.hidden = false;
  }

  function start() {
    render();
    const a = window.ScrollAuth;
    if (a && typeof a.ready === "function") a.ready().then(render, function () {});
    if (a && typeof a.onChange === "function") a.onChange(render);
    window.addEventListener("ba-progress-synced", render);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
