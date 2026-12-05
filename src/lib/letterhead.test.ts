import { expect, test } from 'vitest';
import { emptyLetterhead, letterheadHtml, pageMarginCss } from './letterhead';
import { sanitizeRichHtml } from './rich-text.server';
test('Word kop takes precedence over manual kop', () => {
  const result = letterheadHtml({ ...emptyLetterhead, line1: 'Manual kop', template_html: '<p>Word kop</p>' });
  expect(result).toContain('Word kop');
  expect(result).not.toContain('Manual kop');
});
test('export margins remain 4 4 3 3 cm', () => expect(pageMarginCss).toBe('margin:4cm 3cm 3cm 4cm'));
test('imported Word content cannot persist scripts', () => expect(sanitizeRichHtml('<p>Kop</p><script>alert(1)</script><a href="javascript:alert(1)">link</a>')).not.toContain('javascript:'));