"use client";

import { Field, Input, RadioGroup, Select, Textarea } from "@mailer/ui";
import type { Industry, OrgProfile, Volume } from "@/lib/api";

export const industries: { value: Industry; label: string }[] = [
  { value: "saas", label: "Software / SaaS" },
  { value: "ecommerce", label: "E-commerce / D2C" },
  { value: "education", label: "Education" },
  { value: "fintech", label: "Financial services" },
  { value: "healthcare", label: "Healthcare" },
  { value: "media", label: "Media and publishing" },
  { value: "agency", label: "Agency" },
  { value: "nonprofit", label: "Non-profit" },
  { value: "other", label: "Other" },
];

export const countries = [
  { value: "IN", label: "India" },
  { value: "AE", label: "United Arab Emirates" },
  { value: "SG", label: "Singapore" },
  { value: "GB", label: "United Kingdom" },
  { value: "US", label: "United States" },
  { value: "AU", label: "Australia" },
  { value: "CA", label: "Canada" },
  { value: "DE", label: "Germany" },
  { value: "OTHER", label: "Other" },
];

export const volumes: { value: Volume; label: string; description: string }[] = [
  { value: "lt_10k", label: "Under 10,000", description: "Small lists and occasional sends" },
  { value: "10k_50k", label: "10,000 – 50,000", description: "Regular newsletters" },
  { value: "50k_250k", label: "50,000 – 2,50,000", description: "Weekly campaigns and transactional" },
  { value: "250k_1m", label: "2,50,000 – 10,00,000", description: "High-volume programmes" },
  { value: "gt_1m", label: "Over 10,00,000", description: "We'll help you plan capacity" },
];

export const emptyProfile: OrgProfile = {
  name: "",
  website: "",
  industry: "" as Industry,
  country: "IN",
  gstin: "",
  monthlyVolume: "" as Volume,
  businessDescription: "",
  address: "",
};

const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function validateCompany(p: OrgProfile) {
  const e: Record<string, string> = {};
  if (p.name.trim().length < 2) e.name = "Enter your company's name.";
  if (!/^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(p.website.trim())) e.website = "Enter your website, like yourbrand.com.";
  if (!p.industry) e.industry = "Choose an industry.";
  if (!p.country) e.country = "Choose a country.";
  if (p.gstin && !GSTIN.test(p.gstin.trim().toUpperCase())) e.gstin = "GSTIN should be 15 characters, like 09AAACX1234F1Z5.";
  if ((p.address ?? "").trim().length < 10) e.address = "Enter your business address. It appears in campaign footers.";
  return e;
}

export function validateBusiness(p: OrgProfile) {
  const e: Record<string, string> = {};
  if (!p.monthlyVolume) e.monthlyVolume = "Choose your expected monthly volume.";
  if (p.businessDescription.trim().length < 30) e.businessDescription = "Tell us a bit more (at least 30 characters): what you send, to whom, and how they opted in.";
  return e;
}

export function normaliseWebsite(w: string) {
  const t = w.trim();
  return t && !/^https?:\/\//i.test(t) ? `https://${t}` : t;
}

type Setter = (update: (prev: OrgProfile) => OrgProfile) => void;

/** Updates are functional so quick successive edits never overwrite each other. */
export function CompanyFields({ value, onChange, errors }: { value: OrgProfile; onChange: Setter; errors: Record<string, string> }) {
  const set = <K extends keyof OrgProfile>(k: K, v: OrgProfile[K]) => onChange((prev) => ({ ...prev, [k]: v }));
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Company name" error={errors.name} className="sm:col-span-2">
        {(p) => <Input {...p} autoComplete="organization" value={value.name} onChange={(e) => set("name", e.target.value)} />}
      </Field>
      <Field label="Website" error={errors.website}>
        {(p) => <Input {...p} prefix="https://" value={value.website.replace(/^https?:\/\//i, "")} onChange={(e) => set("website", e.target.value)} placeholder="yourbrand.com" />}
      </Field>
      <Field label="Industry" error={errors.industry}>
        {(p) => <Select {...p} value={value.industry || undefined} onValueChange={(v) => set("industry", v as Industry)} placeholder="Choose an industry" options={industries} />}
      </Field>
      <Field label="Country" error={errors.country}>
        {(p) => <Select {...p} value={value.country} onValueChange={(v) => set("country", v)} options={countries} />}
      </Field>
      <Field label="GSTIN" optional error={errors.gstin} hint={value.country === "IN" ? "Add it to get GST invoices with input tax credit." : undefined}>
        {(p) => <Input {...p} value={value.gstin ?? ""} onChange={(e) => set("gstin", e.target.value.toUpperCase())} placeholder="09AAACX1234F1Z5" maxLength={15} />}
      </Field>
      <Field label="Business address" error={errors.address} hint="Required by anti-spam laws. Shown in the footer of your campaigns." className="sm:col-span-2">
        {(p) => <Textarea {...p} rows={2} autoComplete="street-address" value={value.address ?? ""} onChange={(e) => set("address", e.target.value)} />}
      </Field>
    </div>
  );
}

export function BusinessFields({ value, onChange, errors }: { value: OrgProfile; onChange: Setter; errors: Record<string, string> }) {
  return (
    <div className="space-y-6">
      <div>
        <p className="mb-2 text-sm font-medium text-fg" id="volume-label">
          Expected monthly email volume
        </p>
        <RadioGroup
          aria-labelledby="volume-label"
          name="volume"
          variant="card"
          className="sm:grid-cols-2"
          value={value.monthlyVolume ?? ""}
          onValueChange={(v) => onChange((prev) => ({ ...prev, monthlyVolume: v as Volume }))}
          options={volumes}
        />
        {errors.monthlyVolume && (
          <p role="alert" className="mt-1.5 text-xs font-medium text-danger-fg">
            {errors.monthlyVolume}
          </p>
        )}
      </div>
      <Field
        label="What will you send, and to whom?"
        error={errors.businessDescription}
        hint="For example: order updates and a monthly newsletter to customers who opted in at checkout. Our review team reads this."
      >
        {(p) => <Textarea {...p} rows={4} value={value.businessDescription} onChange={(e) => {
              const businessDescription = e.target.value;
              onChange((prev) => ({ ...prev, businessDescription }));
            }} />}
      </Field>
    </div>
  );
}
