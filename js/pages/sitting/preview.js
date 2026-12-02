function isMember() {
  return Boolean(window.SiteCore && typeof window.SiteCore.signedIn === 'function' && window.SiteCore.signedIn());
}

function authReady() {
  const auth = window.ScrollAuth;
  if (!auth || typeof auth.ready !== 'function') return Promise.resolve();
  return Promise.resolve(auth.ready()).catch(function () {});
}

function openStudyLink(link) {
  const index = Number(link.dataset.sitting);
  if (!Number.isInteger(index)) return;
  link.href = 'study.html?sheet=' + index;
  link.textContent = 'Open the study';
}

function showMemberLinks() {
  if (!isMember()) return;
  document.querySelectorAll('[data-sp-cta]').forEach(openStudyLink);
}

document.addEventListener('DOMContentLoaded', function () {
  if (window.BAJourney) window.BAJourney.load();
  authReady().then(showMemberLinks);
});
