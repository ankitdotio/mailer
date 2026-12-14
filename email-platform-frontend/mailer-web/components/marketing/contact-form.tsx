"use client";

import * as React from "react";
import Link from "next/link";
import { Send } from "lucide-react";
import { Alert, Button, Checkbox, Field, Input, Select, Textarea } from "@mailer/ui";
import { siteConfig } from "@/lib/site";

type Errors = Partial<Record<"name" | "email" | "topic" | "message" | "consent", string>>;

const topics = [
  { value: "sales", label: "Sales and pricing" },
  { value: "onboarding", label: "Onboarding help" },
  { value: "support", label: "Support for my account" },
  { value: "partnership", label: "Partnership" },
  { value: "other", label: "Something else" },
];

const subscribeNothing = () => () => {};
const readTopicParam = () => {
  const t = new URLSearchParams(window.location.search).get("topic");
  return t && topics.some((x) => x.value === t) ? t : "";
};

/**
 * Validates client-side, then opens the visitor's email app with the message
 * pre-filled. TODO: replace with a POST to the API's contact endpoint once it exists.
 */
export function ContactForm() {
  // A topic chosen in the form wins; until then, use the one in the link (?topic=sales).
  const urlTopic = React.useSyncExternalStore(subscribeNothing, readTopicParam, () => "");
  const [picked, setPicked] = React.useState<string | null>(null);
  const topic = picked ?? urlTopic;
  const [consent, setConsent] = React.useState(false);
  const [errors, setErrors] = React.useState<Errors>({});
  const [done, setDone] = React.useState(false);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const name = String(fd.get("name") ?? "").trim();
    const email = String(fd.get("email") ?? "").trim();
    const company = String(fd.get("company") ?? "").trim();
    const message = String(fd.get("message") ?? "").trim();
    const next: Errors = {};
    if (!name) next.name = "Enter your name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) next.email = "Enter a valid email address, like you@company.com.";
    if (!topic) next.topic = "Choose what this is about.";
    if (message.length < 10) next.message = "Tell us a little more (at least 10 characters).";
    if (!consent) next.consent = "Please agree so we can reply to you.";
    setErrors(next);
    if (Object.keys(next).length) {
      const first = e.currentTarget.querySelector<HTMLElement>("[aria-invalid='true']");
      first?.focus();
      return;
    }
    const to = topic === "sales" ? siteConfig.salesEmail : siteConfig.supportEmail;
    const subject = `[${topics.find((t) => t.value === topic)?.label}] ${company || name}`;
    const body = `${message}\n\n— ${name}${company ? `, ${company}` : ""}\n${email}`;
    window.location.href = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    setDone(true);
  }

  return (
    <form noValidate onSubmit={onSubmit} className="space-y-5">
      {done && (
        <Alert tone="success" title="Your email app should open with your message">
          If nothing happened, email us directly at {siteConfig.supportEmail}.
        </Alert>
      )}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Name" required error={errors.name}>
          {(p) => <Input {...p} name="name" autoComplete="name" />}
        </Field>
        <Field label="Work email" required error={errors.email}>
          {(p) => <Input {...p} name="email" type="email" autoComplete="email" />}
        </Field>
        <Field label="Company" optional>
          {(p) => <Input {...p} name="company" autoComplete="organization" />}
        </Field>
        <Field label="Topic" required error={errors.topic}>
          {(p) => <Select {...p} value={topic} onValueChange={setPicked} placeholder="Choose a topic" options={topics} />}
        </Field>
      </div>
      <Field label="Message" required error={errors.message} hint="Include expected monthly volume and which providers you use, if relevant.">
        {(p) => <Textarea {...p} name="message" rows={5} />}
      </Field>
      <div>
        <Checkbox
          checked={consent}
          onCheckedChange={(v) => setConsent(v === true)}
          invalid={!!errors.consent}
          label={
            <>
              I agree that Mailer may use these details to reply to me, as described in the{" "}
              <Link href="/legal/privacy" className="text-accent-fg underline">
                privacy policy
              </Link>
              .
            </>
          }
        />
        {errors.consent && (
          <p role="alert" className="mt-1.5 text-xs font-medium text-danger-fg">
            {errors.consent}
          </p>
        )}
      </div>
      <Button type="submit" size="lg" leadingIcon={<Send />}>
        Send message
      </Button>
    </form>
  );
}
