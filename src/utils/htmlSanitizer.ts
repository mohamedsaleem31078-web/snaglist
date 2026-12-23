/**
 * Pure HTML sanitizer for frozen report/IR snapshots before rendering into DOM.
 * Works identically in browser and Node.js test environments without external DOM dependencies.
 */

const BLOCK_ELEMENT_TAGS = [
  'script',
  'iframe',
  'object',
  'embed',
  'applet',
  'form',
  'svg',
  'math',
  'style',
];

const VOID_OR_STANDALONE_UNSAFE_TAGS = ['meta', 'link', 'base', 'input', 'button', 'textarea', 'select'];

export function sanitizeReportHtml(rawHtml: string): string {
  if (typeof rawHtml !== 'string' || !rawHtml) return '';

  let html = rawHtml;

  // 1. Remove dangerous paired blocks and all inner content (case-insensitive, multiline)
  for (const tag of BLOCK_ELEMENT_TAGS) {
    const pairedRx = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`, 'gi');
    html = html.replace(pairedRx, '');
    const selfOrOpenRx = new RegExp(`<\\/?${tag}\\b[^>]*>`, 'gi');
    html = html.replace(selfOrOpenRx, '');
  }

  // 2. Remove unsafe standalone/void tags
  for (const tag of VOID_OR_STANDALONE_UNSAFE_TAGS) {
    const rx = new RegExp(`<\\/?${tag}\\b[^>]*>`, 'gi');
    html = html.replace(rx, '');
  }

  // 3. Remove HTML comments (can conceal conditional scripts or payloads)
  html = html.replace(/<!--[\s\S]*?-->/g, '');

  // 4. Strip inline event handler attributes (onClick, onError, onLoad, etc.)
  html = html.replace(/\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');

  // 5. Strip unsafe URI schemes in href, src, action, formaction, poster, xlink:href
  html = html.replace(
    /\s+(href|src|action|formaction|poster|xlink:href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    (fullMatch, attrName: string, dq?: string, sq?: string, uq?: string) => {
      const val = String(dq ?? sq ?? uq ?? '').trim();
      // Remove control chars/whitespace before evaluating scheme
      const normalized = val.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
      const isUnsafe =
        normalized.startsWith('javascript:') ||
        normalized.startsWith('vbscript:') ||
        normalized.startsWith('data:text/html') ||
        normalized.startsWith('data:application/') ||
        normalized.startsWith('data:image/svg+xml');
      if (isUnsafe) {
        return ` ${attrName}="#"`;
      }
      return fullMatch;
    }
  );

  // 6. Strip CSS expression() / behavior / javascript url() inside inline style attributes
  html = html.replace(
    /\s+style\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
    (_fullMatch, dq?: string, sq?: string) => {
      const styleVal = String(dq ?? sq ?? '');
      const cleaned = styleVal
        .replace(/expression\s*\([^)]*\)/gi, '')
        .replace(/behavior\s*:[^;"]+;?/gi, '')
        .replace(/url\s*\(\s*['"]?\s*(?:javascript|vbscript|data:text\/html)[^)]*\)/gi, 'none');
      return ` style="${cleaned.replace(/"/g, '&quot;')}"`;
    }
  );

  return html;
}
