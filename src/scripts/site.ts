/**
 * Site-wide behaviour, loaded once per page as a module: theme toggle, language menu niceties,
 * and the analytics loader (production host only). Pages work fully without it.
 */
import { THEME_STORAGE_KEY } from '../lib/csp.ts';
import { loadAnalytics } from './analytics-loader.ts';

type ThemeChoice = 'auto' | 'light' | 'dark';
const ORDER: readonly ThemeChoice[] = ['auto', 'light', 'dark'];

function readTheme(): ThemeChoice {
  try {
    const v = localStorage.getItem(THEME_STORAGE_KEY);
    return v === 'light' || v === 'dark' ? v : 'auto';
  } catch {
    return 'auto';
  }
}

function applyTheme(choice: ThemeChoice): void {
  const root = document.documentElement;
  if (choice === 'auto') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', choice);
  try {
    if (choice === 'auto') localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    /* Private mode: the choice lasts for this page only. */
  }
}

function initThemeToggle(): void {
  const button = document.querySelector<HTMLButtonElement>('[data-theme-toggle]');
  if (!button) return;
  const label = button.querySelector<HTMLElement>('.theme-label');
  const render = (choice: ThemeChoice) => {
    const text = button.dataset[`label${choice[0].toUpperCase()}${choice.slice(1)}` as 'labelAuto'] ?? choice;
    if (label) label.textContent = text;
    button.setAttribute('aria-label', `${button.dataset.labelTheme ?? ''}: ${text}`);
    button.dataset.choice = choice;
  };
  render(readTheme());
  button.addEventListener('click', () => {
    const next = ORDER[(ORDER.indexOf(readTheme()) + 1) % ORDER.length];
    applyTheme(next);
    render(next);
  });
}

function initLanguageMenu(): void {
  const menu = document.querySelector<HTMLDetailsElement>('.lang-menu');
  if (!menu) return;
  const summary = menu.querySelector('summary');
  document.addEventListener('click', (e) => {
    if (menu.open && e.target instanceof Node && !menu.contains(e.target)) menu.open = false;
  });
  menu.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menu.open) {
      menu.open = false;
      summary?.focus();
    }
  });
}

function initCopyButtons(): void {
  for (const pre of document.querySelectorAll<HTMLElement>('[data-copy-target]')) {
    pre.addEventListener('click', async () => {
      const target = document.getElementById(pre.dataset.copyTarget ?? '');
      if (!target) return;
      const ok = await navigator.clipboard?.writeText(target.textContent ?? '').then(
        () => true,
        () => false,
      );
      const original = pre.dataset.labelCopy ?? pre.textContent ?? '';
      pre.textContent = ok ? (pre.dataset.labelCopied ?? original) : (pre.dataset.labelFailed ?? original);
      window.setTimeout(() => {
        pre.textContent = original;
      }, 1600);
    });
  }
}

initThemeToggle();
initLanguageMenu();
initCopyButtons();
loadAnalytics();
