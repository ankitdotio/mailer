import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { demoOrgForRecipient } from "@/lib/api/demo";
import { uploadAsset } from "@/lib/api/demo-campaigns";
import { footerHtml, highlightHtml, renderMergeTags } from "@/lib/email";

const org = () => demoOrgForRecipient("org_acme")!;
const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return "ok";
  } catch (e) {
    return (e as ApiError).code;
  }
};

describe("HTML escaping", () => {
  it("escapes the organization's name and address in the footer", () => {
    const out = renderMergeTags(footerHtml(), {
      contact: null,
      fields: [],
      org: { name: `<img src=x onerror="alert(1)">`, address: `<script>alert(2)</script>` },
      useSamples: true,
    }).html;
    expect(out).not.toContain("<img");
    expect(out).not.toContain("<script");
    expect(out).toContain("&lt;img");
  });

  it("the HTML editor's highlighter never emits the author's markup as markup", () => {
    const out = highlightHtml(`<img src=x onerror="alert(1)"><script>alert(2)</script>`);
    expect(out).not.toMatch(/<img|<script/i);
  });
});

describe("image uploads", () => {
  const file = (name: string, bytes = 10) => new File([new Uint8Array(bytes)], name);
  it("rejects SVG", async () => {
    expect(await code(uploadAsset(org(), file("logo.svg")))).toBe("validation");
  });
  it("rejects files that aren't images", async () => {
    expect(await code(uploadAsset(org(), file("page.html")))).toBe("validation");
  });
  it("rejects empty and oversized files", async () => {
    expect(await code(uploadAsset(org(), file("a.png", 0)))).toBe("validation");
    expect(await code(uploadAsset(org(), file("a.png", 2 * 1024 * 1024)))).toBe("validation");
  });
  it("accepts a PNG", async () => {
    expect(await code(uploadAsset(org(), file("a.png")))).toBe("ok");
  });
});
