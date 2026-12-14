"use client";

import * as React from "react";
import { DnsRecordTable, DomainVerificationStatus } from "@mailer/ui";

/** Sample domain-verification UI for marketing pages (sample data). */
export function DomainPreview() {
  const [checking, setChecking] = React.useState(false);
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,420px)_1fr]">
      <DomainVerificationStatus
        domain="mail.yourbrand.com"
        state="partial"
        lastChecked="2 min ago"
        rechecking={checking}
        onRecheck={() => {
          setChecking(true);
          setTimeout(() => setChecking(false), 1400);
        }}
        checks={[
          { key: "dkim", label: "DKIM", status: "verified", required: true, detail: "3 of 3 CNAME records found." },
          { key: "mf", label: "Custom MAIL FROM (SPF)", status: "pending", required: false, detail: "Waiting for bounce.mail.yourbrand.com records." },
          { key: "dmarc", label: "DMARC", status: "verified", required: true, detail: "p=none · reports enabled" },
        ]}
      />
      <div className="min-w-0">
        <DnsRecordTable
          records={[
            { type: "CNAME", host: "abcd1234._domainkey.mail.yourbrand.com", value: "abcd1234.dkim.amazonses.com", status: "verified", purpose: "DKIM (1 of 3)" },
            { type: "MX", host: "bounce.mail.yourbrand.com", value: "feedback-smtp.ap-south-1.amazonses.com", priority: 10, status: "pending", purpose: "MAIL FROM" },
            { type: "TXT", host: "bounce.mail.yourbrand.com", value: '"v=spf1 include:amazonses.com ~all"', status: "pending", purpose: "SPF" },
            { type: "TXT", host: "_dmarc.yourbrand.com", value: '"v=DMARC1; p=none; rua=mailto:dmarc@yourbrand.com"', status: "verified", purpose: "DMARC" },
          ]}
        />
        <p className="mt-2 text-xs text-fg-subtle">Example records. Mailer generates the exact values for your domain.</p>
      </div>
    </div>
  );
}

/** Sample OAuth connection card for mailbox integration pages. */
export { OAuthConnectionCard } from "@mailer/ui";
