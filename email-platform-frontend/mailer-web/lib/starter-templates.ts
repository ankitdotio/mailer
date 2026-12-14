import type { TemplateCategory } from "@/lib/api/types";

/** Mailer's built-in starter templates: table-based, inline styles, a small media query, no external images. */

export const categoryInfo: Record<TemplateCategory, { label: string; description: string }> = {
  newsletter: { label: "Newsletter", description: "Regular updates and stories" },
  announcement: { label: "Announcement", description: "News, events and changes" },
  promotion: { label: "Promotion", description: "Offers, sales and coupons" },
  welcome: { label: "Welcome", description: "First email after signup" },
  product_update: { label: "Product update", description: "Releases and improvements" },
  other: { label: "Other", description: "Everything else" },
};

const shell = (accent: string, title: string, body: string) => `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>
  body { margin: 0; padding: 0; background: #f3f4f6; }
  a { color: ${accent}; }
  @media (max-width: 620px) {
    .container { width: 100% !important; }
    .px { padding-left: 20px !important; padding-right: 20px !important; }
    .stack { display: block !important; width: 100% !important; }
  }
</style>
</head>
<body style="margin:0;padding:0;background:#f3f4f6">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6">
<tr>
<td align="center" style="padding:24px 12px">
<table role="presentation" class="container" width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:#111827">
<tr>
<td class="px" style="padding:24px 40px;background:${accent};color:#ffffff;font-size:18px;font-weight:bold">{{company_name}}</td>
</tr>
${body}
<tr>
<td class="px" style="padding:24px 40px;border-top:1px solid #e5e7eb;font-size:12px;line-height:18px;color:#6b7280;text-align:center">
You're receiving this because you subscribed to updates from {{company_name}}.<br>
{{company_address}}<br>
<a href="{{unsubscribe_url}}" style="color:#6b7280">Unsubscribe</a>
</td>
</tr>
</table>
</td>
</tr>
</table>
</body>
</html>
`;

const button = (accent: string, label: string, href: string) =>
  `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:8px;background:${accent}"><a href="${href}" style="display:inline-block;padding:12px 24px;font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none">${label}</a></td></tr></table>`;

export interface StarterTemplate {
  id: string;
  name: string;
  category: TemplateCategory;
  subject: string;
  previewText: string;
  html: string;
}

export const starterTemplates: StarterTemplate[] = [
  {
    id: "starter_newsletter",
    name: "Monthly newsletter",
    category: "newsletter",
    subject: "What's new this month at {{company_name}}",
    previewText: "Three stories worth your time",
    html: shell(
      "#4F46E5",
      "Monthly newsletter",
      `<tr>
<td class="px" style="padding:32px 40px 8px">
<h1 style="margin:0 0 12px;font-size:24px;line-height:32px">Hi {{first_name | default: "there"}}, here's this month's roundup</h1>
<p style="margin:0;font-size:15px;line-height:24px;color:#374151">A quick look at what we've been working on, and a few things we think you'll like.</p>
</td>
</tr>
<tr>
<td class="px" style="padding:16px 40px">
<h2 style="margin:0 0 6px;font-size:17px">1. The big story</h2>
<p style="margin:0 0 16px;font-size:15px;line-height:24px;color:#374151">Two or three sentences that make people want to read more.</p>
<h2 style="margin:0 0 6px;font-size:17px">2. From the team</h2>
<p style="margin:0 0 16px;font-size:15px;line-height:24px;color:#374151">A short update, tip or behind-the-scenes note.</p>
<h2 style="margin:0 0 6px;font-size:17px">3. Worth a look</h2>
<p style="margin:0;font-size:15px;line-height:24px;color:#374151">A link to something useful from this month.</p>
</td>
</tr>
<tr>
<td class="px" style="padding:16px 40px 32px">${button("#4F46E5", "Read the full issue", "https://example.com/newsletter")}</td>
</tr>`,
    ),
  },
  {
    id: "starter_announcement",
    name: "Event announcement",
    category: "announcement",
    subject: "You're invited: {{company_name}} live session",
    previewText: "Save your seat. It's free.",
    html: shell(
      "#0F766E",
      "Announcement",
      `<tr>
<td class="px" style="padding:32px 40px 16px">
<p style="margin:0 0 8px;font-size:12px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:#0F766E">Announcement</p>
<h1 style="margin:0 0 12px;font-size:26px;line-height:34px">Join us live on Thursday</h1>
<p style="margin:0;font-size:15px;line-height:24px;color:#374151">Hi {{first_name | default: "there"}}, we're hosting a 30-minute session on what's coming next. Bring your questions.</p>
</td>
</tr>
<tr>
<td class="px" style="padding:8px 40px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f0fdfa;border-radius:8px">
<tr><td style="padding:16px 20px;font-size:14px;line-height:22px;color:#134e4a"><strong>When:</strong> Thursday, 6:00 pm IST<br><strong>Where:</strong> Online, link after you register</td></tr>
</table>
</td>
</tr>
<tr>
<td class="px" style="padding:8px 40px 32px">${button("#0F766E", "Save my seat", "https://example.com/register")}</td>
</tr>`,
    ),
  },
  {
    id: "starter_promotion",
    name: "Seasonal offer",
    category: "promotion",
    subject: "{{first_name | default: \"Hey\"}}, 20% off ends Sunday",
    previewText: "Use code FESTIVE20 at checkout",
    html: shell(
      "#D97706",
      "Offer",
      `<tr>
<td class="px" style="padding:40px 40px 16px;text-align:center">
<p style="margin:0 0 8px;font-size:14px;color:#92400e">Limited time</p>
<h1 style="margin:0 0 12px;font-size:36px;line-height:42px">20% off everything</h1>
<p style="margin:0 0 20px;font-size:15px;line-height:24px;color:#374151">Thanks for being with us, {{first_name | default: "friend"}}. Here's a little something.</p>
<table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:0 auto 24px;border:2px dashed #D97706;border-radius:8px"><tr><td style="padding:12px 24px;font-size:20px;font-weight:bold;letter-spacing:2px;color:#92400e">FESTIVE20</td></tr></table>
</td>
</tr>
<tr>
<td align="center" class="px" style="padding:0 40px 32px">${button("#D97706", "Shop the sale", "https://example.com/sale")}
<p style="margin:16px 0 0;font-size:12px;color:#6b7280">Offer ends Sunday at midnight IST. One use per customer.</p>
</td>
</tr>`,
    ),
  },
  {
    id: "starter_welcome",
    name: "Welcome email",
    category: "welcome",
    subject: "Welcome to {{company_name}}, {{first_name | default: \"friend\"}}",
    previewText: "Here's how to get started",
    html: shell(
      "#4F46E5",
      "Welcome",
      `<tr>
<td class="px" style="padding:32px 40px 8px">
<h1 style="margin:0 0 12px;font-size:26px;line-height:34px">Welcome aboard, {{first_name | default: "friend"}}!</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:24px;color:#374151">We're glad you're here. Three things to do first:</p>
</td>
</tr>
<tr>
<td class="px" style="padding:0 40px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td style="padding:10px 0;font-size:15px;line-height:22px;color:#374151;border-bottom:1px solid #f3f4f6"><strong style="color:#4F46E5">1.</strong> Complete your profile</td></tr>
<tr><td style="padding:10px 0;font-size:15px;line-height:22px;color:#374151;border-bottom:1px solid #f3f4f6"><strong style="color:#4F46E5">2.</strong> Explore the guides</td></tr>
<tr><td style="padding:10px 0;font-size:15px;line-height:22px;color:#374151"><strong style="color:#4F46E5">3.</strong> Reply to this email if you need anything</td></tr>
</table>
</td>
</tr>
<tr>
<td class="px" style="padding:8px 40px 32px">${button("#4F46E5", "Get started", "https://example.com/start")}</td>
</tr>`,
    ),
  },
  {
    id: "starter_product_update",
    name: "Product update",
    category: "product_update",
    subject: "New in {{company_name}}: faster, simpler, better",
    previewText: "What changed and why it matters",
    html: shell(
      "#111827",
      "Product update",
      `<tr>
<td class="px" style="padding:32px 40px 8px">
<p style="margin:0 0 8px;font-size:12px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:#4F46E5">Product update</p>
<h1 style="margin:0 0 12px;font-size:24px;line-height:32px">What's new this release</h1>
<p style="margin:0;font-size:15px;line-height:24px;color:#374151">Hi {{first_name | default: "there"}}, here's what changed, in under a minute.</p>
</td>
</tr>
<tr>
<td class="px" style="padding:16px 40px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr>
<td class="stack" width="50%" valign="top" style="padding:0 8px 16px 0;font-size:14px;line-height:22px;color:#374151"><strong style="display:block;font-size:15px;color:#111827">Faster search</strong>Results appear as you type.</td>
<td class="stack" width="50%" valign="top" style="padding:0 0 16px 8px;font-size:14px;line-height:22px;color:#374151"><strong style="display:block;font-size:15px;color:#111827">Simpler settings</strong>Everything in one place.</td>
</tr>
</table>
</td>
</tr>
<tr>
<td class="px" style="padding:8px 40px 32px">${button("#111827", "See what's new", "https://example.com/changelog")}</td>
</tr>`,
    ),
  },
];

export const blankTemplateHtml = shell(
  "#4F46E5",
  "Email",
  `<tr>
<td class="px" style="padding:32px 40px">
<h1 style="margin:0 0 12px;font-size:24px;line-height:32px">Hi {{first_name | default: "there"}},</h1>
<p style="margin:0;font-size:15px;line-height:24px;color:#374151">Write your message here.</p>
</td>
</tr>`,
);

/** Snippets for the editor's Tools panel. */
export const snippets: { id: string; label: string; html: string }[] = [
  { id: "heading", label: "Heading", html: '<h2 style="margin:0 0 12px;font-family:Arial,Helvetica,sans-serif;font-size:20px;line-height:28px;color:#111827">Heading</h2>' },
  { id: "paragraph", label: "Paragraph", html: '<p style="margin:0 0 16px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:24px;color:#374151">Your text here.</p>' },
  { id: "button", label: "Button", html: button("#4F46E5", "Call to action", "https://example.com") },
  { id: "image", label: "Image", html: '<img src="https://" alt="Describe the image" width="520" style="display:block;width:100%;max-width:520px;height:auto;border:0">' },
  { id: "divider", label: "Divider", html: '<hr style="border:0;border-top:1px solid #e5e7eb;margin:24px 0">' },
  { id: "spacer", label: "Spacer", html: '<div style="height:24px;line-height:24px">&nbsp;</div>' },
  {
    id: "columns",
    label: "Two columns",
    html: '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td class="stack" width="50%" valign="top" style="padding:0 8px 0 0">Left</td><td class="stack" width="50%" valign="top" style="padding:0 0 0 8px">Right</td></tr></table>',
  },
  { id: "footer", label: "Footer with unsubscribe", html: '<p style="margin:24px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;color:#6b7280;text-align:center">{{company_name}} · {{company_address}}<br><a href="{{unsubscribe_url}}" style="color:#6b7280">Unsubscribe</a></p>' },
];
