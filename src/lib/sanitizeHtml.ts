import DOMPurify from 'dompurify';

/**
 * Article bodies are attacker-controlled: anyone who publishes a feed, or who
 * compromises one you already subscribe to, chooses exactly what HTML lands
 * here. It is then rendered with dangerouslySetInnerHTML, so it has to be
 * sanitized rather than merely reformatted.
 *
 * `<script>` inserted via innerHTML does not execute, but event-handler
 * attributes do — `<img src=x onerror=…>`, `<svg onload=…>`,
 * `<details ontoggle=…>` — as do `javascript:` URLs. DOMPurify strips all of
 * them while leaving ordinary article markup intact.
 */

// Links out of a feed open in a new tab; without rel they would hand the
// opener reference to a page the feed author controls.
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A' && node.hasAttribute('href')) {
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer nofollow');
  }
});

export function cleanHtmlContent(html: string): string {
  if (!html) return '';

  // Presentation: feeds wrap everything in <p>, which renders with more
  // spacing than the reader wants. Done before sanitizing so the result of
  // this function is always sanitized output.
  let cleaned = html.replace(/<\/p>\s*<p>/gi, '<br><br>');
  cleaned = cleaned.replace(/<p>/gi, '');
  cleaned = cleaned.replace(/<\/p>/gi, '<br><br>');

  return DOMPurify.sanitize(cleaned, {
    USE_PROFILES: { html: true },
    ADD_ATTR: ['target', 'rel'],
    // Embedded frames and media are a feed author's code running in our
    // origin's frame tree; articles do not need them.
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe', 'object', 'embed'],
    FORBID_ATTR: ['style', 'srcset', 'formaction', 'ping'],
  });
}
