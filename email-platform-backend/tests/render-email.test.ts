import { describe, expect, it } from 'vitest';
import { renderTemplate, sanitizeEmailHtml } from '../src/services/render-email.js';

describe('email template renderer', () => {
  it('renders escaped variables into HTML and text', () => {
    const rendered = renderTemplate({
      subject: 'Hello {{first_name}}',
      html_content: '<h1>Hello {{first_name}}</h1><p>{{message}}</p>',
      text_content: 'Hello {{first_name}}'
    }, { first_name: 'Ankit', message: '<script>alert(1)</script>' });
    expect(rendered.subject).toBe('Hello Ankit');
    expect(rendered.html).toContain('Hello Ankit');
    expect(rendered.html).not.toContain('<script>');
    expect(rendered.text).toBe('Hello Ankit');
  });

  it('removes scripts and unsafe URL schemes', () => {
    const html = sanitizeEmailHtml('<script>alert(1)</script><a href="javascript:alert(1)">click</a>');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('javascript:');
  });
});
