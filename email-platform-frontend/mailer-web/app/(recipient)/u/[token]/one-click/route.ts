/**
 * RFC 8058 one-click unsubscribe endpoint. Campaign emails carry:
 *
 *   List-Unsubscribe: <https://{host}/u/{token}/one-click/>, <mailto:unsubscribe+{token}@{unsub-domain}>
 *
 * (with the trailing slash: the site redirects slashless URLs, and a one-click POST must not rely
 * on the mailbox provider following a redirect)
 *   List-Unsubscribe-Post: List-Unsubscribe=One-Click
 *
 * both covered by the message's DKIM signature. Mailbox providers POST here with the body
 * "List-Unsubscribe=One-Click"; no cookies, no user interaction. A GET (link scanners, prefetching)
 * never unsubscribes: it only sends the person to the confirmation page.
 *
 * This handler checks the request shape and forwards it to the API, which validates the token's
 * signature, withdraws marketing consent and adds the address to the organization's suppression
 * list. That suppression applies before any sending route is chosen, including connected mailboxes.
 */
import { NextResponse, type NextRequest } from "next/server";

const API = (process.env.MAILER_API_INTERNAL_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "https://api.mailer.example").replace(/\/$/, "");
const DEMO = process.env.NEXT_PUBLIC_API_MODE === "demo";
const text = (body: string, status: number) => new NextResponse(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const type = req.headers.get("content-type") ?? "";
  if (!/^(application\/x-www-form-urlencoded|multipart\/form-data)/i.test(type)) return text("Unsupported content type.", 415);
  let ok = false;
  try {
    const form = await req.formData();
    ok = form.get("List-Unsubscribe") === "One-Click";
  } catch {
    ok = false;
  }
  if (!ok) return text("Expected List-Unsubscribe=One-Click.", 400);

  if (DEMO) {
    const { demoOneClick } = await import("@/lib/recipient/demo");
    try {
      demoOneClick(token);
      return text("Unsubscribed.", 200);
    } catch {
      return text("Unknown or expired link.", 404);
    }
  }

  try {
    const res = await fetch(`${API}/v1/public/recipients/${encodeURIComponent(token)}/one-click`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Forwarded-For": req.headers.get("x-forwarded-for") ?? "" },
      body: JSON.stringify({ listUnsubscribe: "One-Click", receivedAt: new Date().toISOString() }),
      cache: "no-store",
    });
    // Idempotent on the API side: repeating a one-click POST is a no-op that still answers 200.
    if (res.ok) return text("Unsubscribed.", 200);
    if (res.status === 404 || res.status === 410) return text("Unknown or expired link.", 404);
    return text("Try again later.", 503);
  } catch {
    return text("Try again later.", 503);
  }
}

/** Never unsubscribe on GET. Send people to the page where they confirm. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  void req;
  return new NextResponse(null, { status: 303, headers: { Location: `/u/${encodeURIComponent(token)}/`, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
