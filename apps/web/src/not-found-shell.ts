// T-11-895e 없는 주소의 셸. 워커가 404 셸 <body> 맨 앞에 없는 화면(결과 틀과 같은 .rs 모양)을 정적으로 넣는다.
// SPA 첫 화면 번들(예산 149KB)에 코드를 더하지 않으려고 워커에서 그린다. 홈으로는 / 링크, 하단 메뉴를 누르면
// 작은 인라인 스크립트가 덮개를 걷고 주소를 /로 바꾼다. 언어는 Accept-Language로 고른다(셸에 화면 언어가 없다).
import { resultStateText as ko } from '@offside/app-core/i18n/ko/resultState';
import { resultState as en } from '@offside/app-core/i18n/en/resultState';
import { resultState as ja } from '@offside/app-core/i18n/ja/resultState';
import { resultState as zh } from '@offside/app-core/i18n/zh/resultState';

const TEXT = { ko, en, ja, zh } as const;
type Lang = keyof typeof TEXT;

export function notFoundLang(acceptLanguage: string | null): Lang {
  for (const part of (acceptLanguage ?? '').toLowerCase().split(',')) {
    const tag = part.trim().split(';')[0] ?? '';
    const base = tag.split('-')[0] ?? '';
    if (base in TEXT) return base as Lang;
  }
  return 'ko';
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// 하단 메뉴(nav [data-act])를 누르면 덮개를 걷는다. 홈 탭은 화면이 이미 홈이라 SPA가 다시 그리지 않으므로 여기서 걷는다.
const SCRIPT =
  "(function(){var a=document.getElementById('app');if(a)a.inert=true;addEventListener('click',function e(v){var t=v.target;if(!t||!t.closest||!t.closest('nav [data-act]'))return;var n=document.getElementById('nf');if(n)n.remove();if(a)a.inert=false;history.replaceState(history.state,'','/');removeEventListener('click',e,true)},true)})()";

export function notFoundMarkup(lang: Lang): string {
  const T = TEXT[lang];
  return (
    `<div id="nf" class="nf-layer" data-not-found-screen><div class="wrap"><div class="rs" data-result-state="not-found">` +
    `<span class="rs-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2M9 9l4 4M13 9l-4 4"/></svg></span>` +
    `<h1 class="rs-title">${esc(T.notFoundTitle)}</h1><p class="rs-body">${esc(T.notFoundBody)}</p>` +
    `<div class="rs-actions"><a class="btn btn-primary" href="/" data-act="not-found-home">${esc(T.notFoundHome)}</a></div>` +
    `</div></div></div><script>${SCRIPT}</script>`
  );
}

/** 셸 html에 없는 화면 표시를 단다(<html data-not-found> + <body> 맨 앞 덮개). */
export function notFoundShell(html: string, lang: Lang): string {
  return html
    .replace(/<html(?=[\s>])/i, '<html data-not-found="1"')
    .replace(/<body([^>]*)>/i, (m) => m + notFoundMarkup(lang));
}
