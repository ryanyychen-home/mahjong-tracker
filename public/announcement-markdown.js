import { marked } from './vendor/marked.js';
import createDOMPurify from './vendor/dompurify.js';
import { escapeHtml as esc } from './ui.js';

const sanitizers = new WeakMap();
const renderer = new marked.Renderer();
// Announcements support Markdown, not arbitrary HTML or remote image requests.
renderer.html = ({ text }) => esc(text);
renderer.image = ({ text }) => esc(text);

export function announcementMarkdown(message, view = globalThis.window) {
  let purify = sanitizers.get(view);
  if (!purify) {
    purify = createDOMPurify(view);
    sanitizers.set(view, purify);
  }
  const html = marked.parse(String(message ?? ''), { renderer, gfm: true, breaks: true });
  const template = view.document.createElement('template');
  template.innerHTML = purify.sanitize(html, {
    ALLOWED_TAGS: [
      'p',
      'br',
      'strong',
      'em',
      'del',
      'a',
      'ul',
      'ol',
      'li',
      'blockquote',
      'code',
      'pre',
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'hr',
      'table',
      'thead',
      'tbody',
      'tr',
      'th',
      'td',
    ],
    ALLOWED_ATTR: ['href', 'title', 'start'],
    ALLOW_DATA_ATTR: false,
  });
  for (const link of template.content.querySelectorAll('a')) {
    let safe = false;
    try {
      const href = link.getAttribute('href');
      safe = Boolean(
        href && ['https:', 'http:'].includes(new URL(href, 'https://mahjong.uuchen.dev/').protocol),
      );
    } catch {}
    if (!safe) {
      link.replaceWith(...link.childNodes);
      continue;
    }
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
  return template.innerHTML;
}

export function announcementExcerpt(message, view = globalThis.window) {
  const template = view.document.createElement('template');
  template.innerHTML = announcementMarkdown(message, view);
  for (const block of template.content.querySelectorAll(
    'p,li,br,h1,h2,h3,h4,h5,h6,pre,tr,blockquote',
  ))
    block.append(view.document.createTextNode(' '));
  return template.content.textContent.replace(/\s+/g, ' ').trim();
}
