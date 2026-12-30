"use client";
import ModuleAssistant from "@/components/module-assistant";
import { useState, type FormEvent } from "react";
import { categories, arrangements, applicationSchema } from "@/lib/marketplace";
import {
  Fields,
  MarketplaceLayout,
  buttonClass,
  secondaryClass,
  marketplaceCommand,
  type Field,
  type FormValue,
} from "@/components/marketplace/forms";

const steps = [
  "Company",
  "Contacts",
  "Inventory",
  "Fulfillment",
  "Billing",
  "Catalogue",
  "Review",
];
const company: Field[] = [
  { key: "legalName", label: "Legal business name", required: true },
  { key: "brandName", label: "Trading / brand name" },
  { key: "website", label: "Website", type: "url", required: true },
  { key: "year", label: "Year established", type: "number" },
  { key: "address1", label: "Address line 1", required: true },
  { key: "address2", label: "Address line 2" },
  { key: "city", label: "City", required: true },
  { key: "region", label: "State / province", required: true },
  { key: "postalCode", label: "ZIP / postal code", required: true },
  {
    key: "country",
    label: "Country",
    type: "select",
    options: [
      "United States",
      "Canada",
      "United Kingdom",
      "Australia",
      "New Zealand",
      "Ireland",
      "France",
      "Germany",
      "Italy",
      "Spain",
      "South Africa",
      "India",
      "Japan",
      "Mexico",
      "Brazil",
      "Other",
    ],
    required: true,
  },
  {
    key: "biography",
    label: "Company description / biography",
    type: "textarea",
    required: true,
  },
];
const contacts: Field[] = [
  { key: "firstName", label: "First name", required: true },
  { key: "lastName", label: "Last name", required: true },
  { key: "jobTitle", label: "Job title", required: true },
  {
    key: "contactEmail",
    label: "Business email",
    type: "email",
    required: true,
  },
  { key: "phone", label: "Phone number", required: true },
  { key: "secondaryName", label: "Secondary contact name" },
  { key: "secondaryEmail", label: "Secondary contact email", type: "email" },
  { key: "accountingName", label: "Accounting contact name" },
  { key: "accountingEmail", label: "Accounting contact email", type: "email" },
];
const inventory: Field[] = [
  {
    key: "categories",
    label: "Supplier categories",
    type: "multiselect",
    options: categories,
  },
  {
    key: "arrangements",
    label: "Inventory arrangements",
    type: "multiselect",
    options: arrangements,
  },
  {
    key: "overview",
    label: "Products / collections overview",
    type: "textarea",
    required: true,
  },
  {
    key: "updateFrequency",
    label: "Collection update frequency",
    type: "select",
    options: ["Monthly", "Quarterly", "Seasonally", "Annually", "As needed"],
    required: true,
  },
  { key: "serviceArea", label: "Geographic service area", type: "textarea" },
];
const physical: Field[] = [
  { key: "shippingOrigin", label: "Shipping origin", required: true },
  {
    key: "leadDays",
    label: "Minimum advance reservation notice in days",
    type: "number",
    required: true,
  },
  {
    key: "outboundPolicy",
    label: "Outbound shipping costs / policy",
    type: "textarea",
    required: true,
  },
  {
    key: "outboundPayer",
    label: "Who pays outbound shipping?",
    type: "select",
    options: ["supplier", "nonprofit", "other"],
    required: true,
  },
  {
    key: "returnPayer",
    label: "Who pays return shipping?",
    type: "select",
    options: ["supplier", "nonprofit", "other"],
    required: true,
  },
  {
    key: "returnDays",
    label: "Return deadline in days after auction",
    type: "number",
    required: true,
  },
  {
    key: "damagePolicy",
    label: "Damaged or missing merchandise policy",
    type: "textarea",
    required: true,
  },
];
const billing: Field[] = [
  { key: "billingName", label: "Billing organization name" },
  { key: "billingEmail", label: "Billing email", type: "email" },
  {
    key: "billingUseCompany",
    label: "Use company address for billing",
    type: "checkbox",
  },
  {
    key: "paymentMethods",
    label: "Accepted payment methods",
    type: "multiselect",
    options: [
      { value: "ach", label: "ACH" },
      { value: "card", label: "Credit card" },
      { value: "check", label: "Mailed paper check" },
      { value: "external", label: "Other / agreed external payment" },
    ],
  },
  {
    key: "paymentTerms",
    label: "Payment terms",
    type: "textarea",
    required: true,
  },
  {
    key: "billingInstructions",
    label: "Additional billing instructions",
    type: "textarea",
  },
];
const catalogue: Field[] = [
  { key: "catalogueUrl", label: "Existing public catalogue URL", type: "url" },
  {
    key: "materialsUrl",
    label: "Google Drive / Dropbox catalogue link",
    type: "url",
  },
  { key: "additionalInfo", label: "Additional information", type: "textarea" },
];
const consents: Field[] = [
  {
    key: "authorized",
    label: "I confirm that I am authorized to represent this company.",
    type: "checkbox",
    required: true,
  },
  {
    key: "accurate",
    label: "I confirm that the information provided is accurate.",
    type: "checkbox",
    required: true,
  },
  {
    key: "contactConsent",
    label:
      "I authorize Gather to contact me regarding this supplier application.",
    type: "checkbox",
    required: true,
  },
  {
    key: "publicConsent",
    label:
      "I authorize Gather to publicly display our approved company name, logo, website, biography and product photographs as part of its supplier partner directory.",
    type: "checkbox",
  },
];

export default function SupplierApplicationForm({
  submissionKey,
  submissionToken,
}: {
  submissionKey: string;
  submissionToken: string;
}) {
  const [step, setStep] = useState(0);
  const [values, setValues] = useState<Record<string, FormValue>>({
    categories: [],
    arrangements: [],
    paymentMethods: [],
    billingUseCompany: true,
  });
  const key = submissionKey;
  const token = submissionToken;
  const [assets, setAssets] = useState<{ id: string; name: string }[]>([]);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState("");
  const change = (name: string, value: FormValue) =>
    setValues((previous) => ({ ...previous, [name]: value }));
  const isPhysical =
    Array.isArray(values.arrangements) &&
    values.arrangements.includes("physical_consignment");
  let fields: Field[] = [
    company,
    contacts,
    inventory,
    [
      ...(isPhysical ? physical : []),
      {
        key: "fulfillment",
        label: isPhysical
          ? "Fulfillment and return instructions"
          : "Fulfillment / redemption instructions",
        type: "textarea" as const,
        required: true,
      },
    ],
    billing,
    catalogue,
    consents,
  ][step];
  if (step === 2)
    fields = [
      ...fields,
      ...(Array.isArray(values.categories) &&
      values.categories.includes("Other")
        ? [{ key: "otherCategory", label: "Other category", required: true }]
        : []),
      ...(Array.isArray(values.arrangements) &&
      values.arrangements.includes("other")
        ? [
            {
              key: "otherArrangement",
              label: "Other inventory arrangement",
              required: true,
            },
          ]
        : []),
    ];
  if (step === 4)
    fields = [
      ...fields,
      ...(!values.billingUseCompany
        ? [
            {
              key: "billingAddress",
              label: "Billing address",
              type: "textarea" as const,
            },
          ]
        : []),
      ...(Array.isArray(values.paymentMethods) &&
      values.paymentMethods.includes("check")
        ? [
            { key: "checkPayee", label: "Check payable to", required: true },
            {
              key: "checkAddress",
              label: "Check mailing address",
              type: "textarea" as const,
              required: true,
            },
          ]
        : []),
    ];
  async function upload(file: File, purpose: string) {
    setBusy(true);
    setMessage("");
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("applicationKey", key);
      form.set("token", token);
      form.set("purpose", purpose);
      const response = await fetch("/api/marketplace/assets", {
        method: "POST",
        body: form,
      });
      const result = (await response.json()) as {
        id: string;
        name: string;
        error?: string;
      };
      if (!response.ok) throw Error(result.error);
      setAssets((previous) => [...previous, result]);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    if (step < 6) {
      setStep(step + 1);
      return;
    }
    const parsed = applicationSchema.safeParse({
      ...values,
      assetIds: assets.map((asset) => asset.id),
    });
    if (!parsed.success) {
      setErrors(parsed.error.flatten().fieldErrors);
      setMessage(
        "Review the highlighted fields in the earlier steps. Your entries have been preserved.",
      );
      return;
    }
    setBusy(true);
    setErrors({});
    try {
      const result = await marketplaceCommand("apply", {
        key,
        data: { application: parsed.data, token },
      });
      setSubmitted(String(result.id));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Submission failed.");
      if (error && typeof error === "object" && "fields" in error)
        setErrors(error.fields as Record<string, string[]>);
    } finally {
      setBusy(false);
    }
  }
  return (
    <MarketplaceLayout
      title="Become a Gather Supplier Partner"
      description="Partner with Gather to make your products, experiences and services available to nonprofit organizations. Our supplier programme is designed to connect qualified nonprofit organizations with trusted suppliers."
    >
      <div className="mb-5 flex justify-end"><ModuleAssistant selection={{module:"supplier_onboarding",draft:{legalName:String(values.legalName||""),brandName:String(values.brandName||""),website:String(values.website||"")}}} label="Get AI help with your application"/></div>
      {submitted ? (
        <section className="rounded-2xl border bg-white p-8">
          <h2 className="text-2xl font-semibold">Application received</h2>
          <p className="mt-4 leading-7">
            Thank you for your interest in partnering with Gather. Your supplier
            application has been received and is pending review. Our team will
            contact you regarding the next steps.
          </p>
          <p className="mt-4 text-sm">Application reference {submitted}</p>
        </section>
      ) : (
        <>
          <nav
            aria-label="Application progress"
            className="mb-6 flex flex-wrap gap-2"
          >
            {steps.map((label, index) => (
              <button
                key={label}
                type="button"
                aria-current={step === index ? "step" : undefined}
                className={step === index ? buttonClass : secondaryClass}
                onClick={() => setStep(index)}
              >
                {label}
              </button>
            ))}
          </nav>
          <progress
            className="mb-5 h-2 w-full accent-[#175b47]"
            value={step + 1}
            max={7}
            aria-label="Application progress"
          />
          <form
            onSubmit={submit}
            className="max-w-4xl rounded-2xl border bg-white p-5 sm:p-8"
          >
            <h2 className="mb-6 text-2xl font-semibold">{steps[step]}</h2>
            {step === 6 && (
              <dl className="mb-8 grid gap-4 border-b pb-6 sm:grid-cols-2">
                {Object.entries(values)
                  .filter(
                    ([name]) => !consents.some((field) => field.key === name),
                  )
                  .map(([name, value]) => (
                    <div key={name}>
                      <dt className="text-sm font-medium text-[#526b5e]">
                        {[
                          ...company,
                          ...contacts,
                          ...inventory,
                          ...physical,
                          ...billing,
                          ...catalogue,
                        ].find((field) => field.key === name)?.label || name}
                      </dt>
                      <dd className="mt-1 whitespace-pre-wrap break-words">
                        {Array.isArray(value)
                          ? value.join(", ").replaceAll("_", " ")
                          : typeof value === "boolean"
                            ? value
                              ? "Yes"
                              : "No"
                            : String(value ?? "")}
                      </dd>
                    </div>
                  ))}
              </dl>
            )}
            {step === 5 && (
              <p className="mb-6 rounded-xl bg-amber-50 p-4 leading-7 text-amber-950">
                Confidential supplier pricing must not be submitted through this
                public form or included in public catalogue materials.
                Authorized suppliers will be able to manage confidential pricing
                securely after onboarding.
              </p>
            )}
            {step === 4 && (
              <p className="mb-6 leading-7 text-[#526b5e]">
                Provide billing preferences and agreed instructions. Banking
                credentials, card details, and tax identification numbers are
                collected through secure payment-provider onboarding after
                approval.
              </p>
            )}
            <Fields
              fields={fields}
              values={values}
              onChange={change}
              errors={errors}
            />
            {[0, 3, 5].includes(step) && (
              <div className="mt-6">
                <label className="block font-medium" htmlFor="supplier-upload">
                  {step === 0
                    ? "Company logo"
                    : step === 3
                      ? "Existing consignment agreement (PDF)"
                      : "Product photographs or catalogue document"}
                </label>
                <input
                  id="supplier-upload"
                  className="mt-3 block max-w-full"
                  type="file"
                  accept={
                    step === 3
                      ? "application/pdf"
                      : "image/jpeg,image/png,image/webp,application/pdf"
                  }
                  disabled={busy || assets.length >= 20}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file)
                      void upload(
                        file,
                        step === 0
                          ? "logo"
                          : step === 3
                            ? "agreement"
                            : "catalogue",
                      );
                    event.target.value = "";
                  }}
                />
                <p className="mt-2 text-sm text-[#526b5e]">
                  Private uploads. JPEG, PNG, WebP or PDF, up to 8 MB per file.
                </p>
              </div>
            )}
            {assets.length > 0 && (
              <ul className="mt-5 space-y-2">
                {assets.map((asset) => (
                  <li
                    key={asset.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#f0f5f2] px-3 py-2"
                  >
                    <span>{asset.name}</span>
                    <button
                      type="button"
                      className="underline"
                      onClick={() =>
                        setAssets((previous) =>
                          previous.filter((value) => value.id !== asset.id),
                        )
                      }
                    >
                      Remove from application
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="hidden" aria-hidden="true">
              <label>
                Leave blank
                <input
                  name="websiteTrap"
                  tabIndex={-1}
                  autoComplete="off"
                  value={String(values.websiteTrap || "")}
                  onChange={(event) =>
                    change("websiteTrap", event.target.value)
                  }
                />
              </label>
            </div>
            {message && (
              <p
                role="alert"
                className="mt-5 rounded-lg bg-amber-50 p-4 text-amber-950"
              >
                {message}
              </p>
            )}
            <div className="mt-8 flex flex-wrap justify-between gap-3">
              <button
                type="button"
                className={secondaryClass}
                disabled={step === 0 || busy}
                onClick={() => setStep(step - 1)}
              >
                Back
              </button>
              <button className={buttonClass} disabled={busy || !key}>
                {busy
                  ? "Saving…"
                  : step === 6
                    ? "Submit Supplier Application"
                    : "Continue"}
              </button>
            </div>
          </form>
        </>
      )}
    </MarketplaceLayout>
  );
}
