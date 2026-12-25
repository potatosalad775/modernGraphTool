/**
 * Pin the UI language for component tests. Chromium takes the host's locale, so on a non-English
 * machine every query for an English string times out.
 *
 * Written to `localStorage` because Playwright's `context.locale` does not reach the page in
 * browser mode, and importing `setLocale` here would cache the real Paraglide runtime before a
 * spec's `vi.mock` can intercept it. So key and value are literals: they must match
 * `localStorageKey` and `baseLocale` in `src/lib/paraglide/runtime.js`.
 */
localStorage.setItem('PARAGLIDE_LOCALE', 'en');
