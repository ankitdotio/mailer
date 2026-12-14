/**
 * Demo or real API. "demo" runs on in-memory sample data and every screen labels it; anything else calls the Mailer API.
 * Kept apart from lib/api/index.ts so the admin console and recipient pages never bundle the customer demo client.
 */
export const API_MODE: "http" | "demo" = process.env.NEXT_PUBLIC_API_MODE === "demo" ? "demo" : "http";
