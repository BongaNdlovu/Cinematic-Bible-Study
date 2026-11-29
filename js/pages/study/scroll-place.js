import { SCROLL_KEY } from '/js/pages/study/study-app.js';

    export function readScrollPlace() {
      try {
        const raw = JSON.parse(localStorage.getItem(SCROLL_KEY) || 'null');
        const sheet = raw && Number(raw.sheet);
        const top = raw && Number(raw.top);
        if (!Number.isFinite(sheet) || !Number.isFinite(top) || top < 0) return null;
        return { sheet: sheet, top: top };
      } catch (e) {
        return null;
      }
    }

    export function writeScrollPlace(sheet, top) {
      try {
        localStorage.setItem(SCROLL_KEY, JSON.stringify({
          sheet: sheet,
          top: Math.max(0, Math.round(top))
        }));
      } catch (e) {}
    }

    export function rememberSheetUrl(index, keepHash) {
      try {
        const params = new URLSearchParams(location.search);
        const prevSheet = params.get('sheet');
        const sameSheet = prevSheet === String(index) || (keepHash === true && prevSheet === null);
        params.delete('id');
        params.delete('section');
        params.set('sheet', String(index));
        const hash = sameSheet ? (location.hash || '') : '';
        const next = location.pathname + '?' + params.toString() + hash;
        if (next !== location.pathname + location.search + location.hash) {
          history.replaceState(null, '', next);
        }
      } catch (e) {}
    }
