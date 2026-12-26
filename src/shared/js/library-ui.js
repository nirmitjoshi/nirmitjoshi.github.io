// Shared Library item, Ask AI panel, and tag-strip fade renderer.
// Used by both the public blog library and the private cockpit library.

import { toDmy } from './ist.js';
import { esc, safeHttpsUrl } from './format.js';
import { icon } from './icons.js';

export const LIBRARY_IDLE_COPY = 'Press enter to search, or click ask ai to ask in plain language.';
export const LIBRARY_EMPTY_COPY = 'no matching items found.';
export const LIBRARY_LOADING_COPY = 'searching...';

export const LIBRARY_KINDS = Object.freeze([
  { id: 'all', label: 'all' },
  { id: 'paper', label: 'papers' },
  { id: 'article', label: 'articles' },
  { id: 'repo', label: 'repos' },
  { id: 'video', label: 'videos' },
  { id: 'book', label: 'books' },
]);

function normalizeTags(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const t of raw) {
    const clean = String(t || '').trim().toLowerCase();
    if (clean && !out.includes(clean)) out.push(clean);
  }
  return out;
}

export function renderLibraryItem(item, { editable = false, reason = '' } = {}) {
  if (!item || typeof item !== 'object') return '';

  const title = String(item.title || item.url || 'untitled').trim();
  const safeUrl = safeHttpsUrl(item.url || '');
  const kind = String(item.kind || '').trim().toLowerCase();
  const addedRaw = item.added || item.created_at || '';
  const addedLabel = addedRaw ? toDmy(addedRaw) : '';
  const summary = String(item.summary || '').trim();
  const reasonText = String(reason || '').trim();
  const tags = normalizeTags(item.tags);

  const titleHtml = safeUrl
    ? `<a class="vault-item-title" href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer"><span>${esc(title)}</span>${icon('arrow-up-right', 10, 'ico--arrow')}</a>`
    : `<span class="vault-item-title"><span>${esc(title)}</span></span>`;

  const kindHtml = kind ? `<span class="badge">${esc(kind)}</span>` : '';
  const dateHtml = addedLabel && addedLabel !== '-'
    ? `<span class="vault-date">${esc(addedLabel)}</span>`
    : '';
  const editHtml = editable && item.id
    ? `<button type="button" class="icon-btn" data-vault-edit="${esc(item.id)}" aria-label="Edit item">${icon('edit', 14)}</button>`
    : '';

  const summaryHtml = summary
    ? `<p class="vault-item-summary">${esc(summary)}</p>`
    : '';

  const reasonHtml = reasonText
    ? `<div class="vault-ask-reason">${icon('arrow-right', 10, 'ico--arrow')}<span>${esc(reasonText)}</span></div>`
    : '';

  const tagsHtml = tags.length
    ? `<div class="tag-strip"><div class="tag-scroll">${tags
        .map((t) => `<button type="button" class="vault-tag" data-vault-tag="${esc(t)}">#${esc(t)}</button>`)
        .join('')}</div></div>`
    : '';

  return `<article class="vault-item"${item.id ? ` data-vault-id="${esc(item.id)}"` : ''}>
  <div class="vault-item-head">
    ${titleHtml}
    <div class="vault-item-meta">${kindHtml}${dateHtml}${editHtml}</div>
  </div>
  ${summaryHtml}
  ${reasonHtml}
  ${tagsHtml}
</article>`;
}

export function renderAskPanel({
  note = '',
  picks = [],
  error = '',
  loading = false,
  editable = false,
} = {}) {
  const headerHtml = `<div class="pbox-header">
  <span class="pbox-title"><span class="pbox-pip pbox-pip--iris"></span><span>ask ai</span></span>
  <div class="pbox-actions">
    <button type="button" class="icon-btn" data-ask-close aria-label="Close ask ai">${icon('close', 14)}</button>
  </div>
</div>`;

  let bodyHtml = '';

  if (loading) {
    bodyHtml = '<div class="state-loading">thinking...</div>';
  } else if (error) {
    bodyHtml = `<div class="pbox-body">
  <div class="state-error">
    <span>${esc(error)}</span>
    <button type="button" class="btn btn--sm" data-ask-retry>${icon('renew', 14)} retry</button>
  </div>
</div>`;
  } else {
    const cleanNote = String(note || '').trim();
    const list = Array.isArray(picks) ? picks : [];
    const noteHtml = cleanNote ? `<p class="vault-ask-note">${esc(cleanNote)}</p>` : '';
    const itemsHtml = list.length
      ? `<div class="vault-list">${list
          .map((p) => {
            const item = p && p.item ? p.item : p;
            const reason = p && p.reason ? p.reason : '';
            return renderLibraryItem(item, { editable, reason });
          })
          .join('')}</div>`
      : `<div class="state-empty">${esc(LIBRARY_EMPTY_COPY)}</div>`;

    bodyHtml = `<div class="pbox-body">${noteHtml}${itemsHtml}</div>`;
  }

  return `${headerHtml}${bodyHtml}`;
}

export function updateTagStripFades(root) {
  const scope = root && typeof root.querySelectorAll === 'function' ? root : document;
  if (!scope) return;
  const strips = scope.querySelectorAll('.tag-strip');
  for (let i = 0; i < strips.length; i++) {
    const strip = strips[i];
    const scroll = strip.querySelector('.tag-scroll');
    if (!scroll) {
      strip.classList.remove('has-more');
      continue;
    }
    const overflow = scroll.scrollWidth > scroll.clientWidth + 2;
    strip.classList.toggle('has-more', overflow);
  }
}
