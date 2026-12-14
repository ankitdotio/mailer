import { describe, expect, it } from "vitest";
import { analyzeHtml, footerHtml, needsFooter, renderMergeTags, withFooter } from "@/lib/email";
import type { Contact } from "@/lib/api";

const ctx = (contact: Partial<Contact> | null = null) => ({ contact: contact as Contact | null, fields: [], org: { name: "Acme <Retail>", address: "Noida & NCR" }, useSamples: false });

describe("merge tags", () => {
  it("HTML-escapes contact and organization values", () => {
    const r = renderMergeTags("<p>Hi {{first_name}} from {{company_name}}, {{company_address}}</p>", ctx({ firstName: '<img src=x onerror="alert(1)">', fields: {} }));
    expect(r.html).not.toContain("<img");
    expect(r.html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
    expect(r.html).toContain("Acme &lt;Retail&gt;");
    expect(r.html).toContain("Noida &amp; NCR");
  });
  it("uses the fallback and reports missing values", () => {
    const r = renderMergeTags('{{first_name | default: "there"}} {{last_name}}', ctx({ firstName: null, lastName: null, fields: {} }));
    expect(r.html.trim()).toBe("there");
    expect(r.missing).toEqual(["last_name"]);
  });
  it("drops unknown tags and reports them", () => {
    const r = renderMergeTags("{{password}}", ctx());
    expect(r.html).toBe("");
    expect(r.unknown).toEqual(["password"]);
  });
});

describe("campaign footer", () => {
  it("is added when the email lacks an unsubscribe link or the address", () => {
    expect(needsFooter("<p>Hello</p>")).toBe(true);
    expect(needsFooter('<a href="{{unsubscribe_url}}">Unsubscribe</a>')).toBe(true);
    expect(needsFooter('<a href="{{unsubscribe_url}}">x</a> {{company_address}}')).toBe(false);
  });
  it("contains sender, address and unsubscribe; preference link only when enabled", () => {
    const off = footerHtml();
    expect(off).toContain("{{company_name}}");
    expect(off).toContain("{{company_address}}");
    expect(off).toContain("{{unsubscribe_url}}");
    expect(off).not.toContain("{{preferences_url}}");
    expect(footerHtml({ preferences: true })).toContain("{{preferences_url}}");
  });
  it("goes before </body> once", () => {
    const html = withFooter("<html><body><p>x</p></body></html>", { preferences: true });
    expect(html.match(/data-mailer-footer/g)).toHaveLength(1);
    expect(html.indexOf("data-mailer-footer")).toBeLessThan(html.indexOf("</body>"));
  });
});

describe("HTML analysis", () => {
  it("flags scripts, event handlers and broken links", () => {
    const a = analyzeHtml('<script>alert(1)</script><p onclick="x()">Hi</p><a href="javascript:alert(1)">x</a><a href="">y</a>', []);
    const ids = a.issues.map((i) => i.id);
    expect(ids).toContain("unsafe-elements");
    expect(ids).toContain("event-handlers");
    expect(ids).toContain("broken-links");
  });
  it("flags relative images and unknown merge tags", () => {
    const ids = analyzeHtml('<img src="logo.png" alt="Logo"> {{nope}}', []).issues.map((i) => i.id);
    expect(ids).toContain("relative-images");
    expect(ids).toContain("unknown-tags");
  });
});
