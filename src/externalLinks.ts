import {invoke} from '@tauri-apps/api/core';

function webAddress(value: string): URL {
  const url = new URL(value);
  if (!['https:', 'http:'].includes(url.protocol) || !url.hostname || url.username || url.password) {
    throw new Error('Use an HTTP or HTTPS link without embedded credentials.');
  }
  return url;
}

function reportFailure(error: unknown) {
  let notice = document.getElementById('external-link-error');
  if (!notice) {
    notice = document.createElement('button');
    notice.id = 'external-link-error';
    notice.setAttribute('role', 'alert');
    notice.title = 'Dismiss';
    notice.addEventListener('click', () => document.getElementById('external-link-error')?.remove());
    document.body.append(notice);
  }
  notice.textContent = 'Could not open link. ' + (error instanceof Error ? error.message : String(error));
}

export function openLink(value: string): void {
  try {
    const url = webAddress(value).href;
    if ('__TAURI_INTERNALS__' in window) {
      void invoke('open_link', {url}).catch(reportFailure);
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  } catch (error) {
    reportFailure(error);
  }
}

// Delegation also covers links supplied by imported packs and links mounted by lazy views.
export function installExternalLinks() {
  const follow = (event: MouseEvent) => {
    if (event.defaultPrevented || (event.type === 'auxclick' ? event.button !== 1 : event.button !== 0)) return;
    const anchor = (event.target instanceof Element ? event.target : null)?.closest<HTMLAnchorElement>('a[href]');
    if (!anchor) return;
    if (anchor.origin === location.origin || (anchor.hasAttribute('download') && ['blob:', 'data:'].includes(anchor.protocol))) return;
    if (!('__TAURI_INTERNALS__' in window) && ['https:', 'http:'].includes(anchor.protocol) && !anchor.username && !anchor.password) return;
    event.preventDefault();
    openLink(anchor.href);
  };
  document.addEventListener('click', follow);
  document.addEventListener('auxclick', follow);
  return () => {
    document.removeEventListener('click', follow);
    document.removeEventListener('auxclick', follow);
  };
}
