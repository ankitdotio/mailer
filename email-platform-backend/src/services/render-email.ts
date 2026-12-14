import Handlebars from 'handlebars';
import sanitizeHtml from 'sanitize-html';
import { badRequest } from '../lib/errors.js';

const sanitizeOptions: sanitizeHtml.IOptions = {
  allowedTags: [
    'a','abbr','address','article','b','blockquote','br','caption','center','code','div','em','font','h1','h2','h3','h4','h5','h6',
    'hr','i','img','li','ol','p','pre','s','small','span','strong','sub','sup','table','tbody','td','th','thead','tr','u','ul','html','head','body','meta','style','title','section','font','wbr'
  ],
  allowedAttributes: {
    '*': ['align','valign','width','height','style','class','role'],
    a: ['href','name','target','rel'],
    img: ['src','alt','width','height','style'],
    td: ['colspan','rowspan','bgcolor'],
    table: ['cellpadding','cellspacing','border','width','role']
  },
  allowedSchemes: ['http','https','mailto','tel','cid'],
  allowedSchemesByTag: { img: ['http','https','cid'] },
  allowProtocolRelative: false,
  transformTags: {
    a: (_tag, attribs) => ({ tagName: 'a', attribs: { ...attribs, rel: 'noopener noreferrer' } })
  }
};

export function sanitizeEmailHtml(html: string) {
  return sanitizeHtml(html, sanitizeOptions);
}

export function renderTemplate(template: { subject: string; html_content: string; text_content?: string | null }, variables: Record<string, unknown>) {
  try {
    const compileOptions = { strict: false, noEscape: false };
    const subject = Handlebars.compile(template.subject, compileOptions)(variables);
    const html = sanitizeEmailHtml(Handlebars.compile(template.html_content, compileOptions)(variables));
    const rawText = template.text_content
      ? Handlebars.compile(template.text_content, compileOptions)(variables)
      : html.replace(/<\/(p|div|h[1-6]|tr|li)>/gi, '\n').replace(/<br\s*\/?\s*>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    return { subject, html, text: rawText };
  } catch (error) {
    throw badRequest('Template rendering failed', error instanceof Error ? error.message : undefined);
  }
}
