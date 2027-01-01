"use client";
import { OrganizerModule, StandaloneModuleHeader } from "@/components/organizer-module";

import type { ReactNode } from "react";

export type FormValue = string | number | boolean | null | string[];
export type Field = {
  key: string;
  label: string;
  type?:
    | "text"
    | "textarea"
    | "email"
    | "url"
    | "number"
    | "checkbox"
    | "select"
    | "multiselect"
    | "datetime-local";
  options?: readonly (string | { value: string; label: string })[];
  required?: boolean;
  help?: string;
};
export const inputClass =
  "mt-2 min-h-12 w-full rounded-lg border border-[#bdcec4] bg-white px-3 py-2 text-base text-[#173e32] outline-none focus:border-[#175b47] focus:ring-2 focus:ring-[#175b47]/20";
export const buttonClass =
  "inline-flex min-h-12 items-center justify-center rounded-lg bg-[#175b47] px-5 py-3 text-base font-semibold text-white hover:bg-[#104533] disabled:opacity-50";
export const secondaryClass =
  "inline-flex min-h-12 items-center justify-center rounded-lg border border-[#bdcec4] bg-white px-4 py-2 text-base font-semibold text-[#175b47] hover:bg-[#edf4ef] disabled:opacity-50";
export function Fields({
  fields,
  values,
  onChange,
  errors = {},
}: {
  fields: Field[];
  values: Record<string, FormValue>;
  onChange: (key: string, value: FormValue) => void;
  errors?: Record<string, string[]>;
}) {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      {fields.map((field) => {
        const fieldId = `field-${field.key}`;
        const value = values[field.key];
        const options = (field.options || []).map((option) =>
          typeof option === "string"
            ? { value: option, label: option.replaceAll("_", " ") }
            : option,
        );
        const common = {
          id: fieldId,
          name: field.key,
          required: field.required,
          "aria-invalid": Boolean(errors[field.key]),
          "aria-describedby": errors[field.key]
            ? `${fieldId}-error`
            : undefined,
        };
        return (
          <div
            key={field.key}
            className={
              field.type === "textarea" || field.type === "multiselect"
                ? "sm:col-span-2"
                : ""
            }
          >
            {field.type === "checkbox" ? (
              <label className="flex min-h-12 items-start gap-3">
                <input
                  {...common}
                  type="checkbox"
                  className="mt-1 size-5"
                  checked={Boolean(value)}
                  onChange={(event) =>
                    onChange(field.key, event.target.checked)
                  }
                />
                <span>{field.label}</span>
              </label>
            ) : (
              <>
                <label htmlFor={fieldId} className="font-medium">
                  {field.label}
                  {field.required ? " *" : ""}
                </label>
                {field.type === "textarea" ? (
                  <textarea
                    {...common}
                    className={`${inputClass} min-h-28`}
                    value={String(value ?? "")}
                    onChange={(event) =>
                      onChange(field.key, event.target.value)
                    }
                  />
                ) : field.type === "select" ? (
                  <select
                    {...common}
                    className={inputClass}
                    value={String(value ?? "")}
                    onChange={(event) =>
                      onChange(field.key, event.target.value)
                    }
                  >
                    <option value="">Choose</option>
                    {options.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                ) : field.type === "multiselect" ? (
                  <fieldset className="mt-2 flex flex-wrap gap-3">
                    <legend className="sr-only">{field.label}</legend>
                    {options.map((option) => (
                      <label
                        key={option.value}
                        className="flex min-h-12 items-center gap-2 rounded-lg border px-3"
                      >
                        <input
                          type="checkbox"
                          checked={
                            Array.isArray(value) && value.includes(option.value)
                          }
                          onChange={(event) =>
                            onChange(
                              field.key,
                              event.target.checked
                                ? [
                                    ...(Array.isArray(value) ? value : []),
                                    option.value,
                                  ]
                                : (Array.isArray(value) ? value : []).filter(
                                    (item) => item !== option.value,
                                  ),
                            )
                          }
                        />
                        {option.label}
                      </label>
                    ))}
                  </fieldset>
                ) : (
                  <input
                    {...common}
                    className={inputClass}
                    type={field.type || "text"}
                    step={field.type === "number" ? "1" : undefined}
                    value={String(value ?? "")}
                    onChange={(event) =>
                      onChange(
                        field.key,
                        field.type === "number"
                          ? event.target.value === ""
                            ? null
                            : Number(event.target.value)
                          : event.target.value,
                      )
                    }
                  />
                )}
              </>
            )}
            {field.help && (
              <p className="mt-1 text-sm leading-6 text-[#526b5e]">
                {field.help}
              </p>
            )}
            {errors[field.key] && (
              <p
                id={`${fieldId}-error`}
                role="alert"
                className="mt-2 text-sm text-red-800"
              >
                {errors[field.key].join(" ")}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}
export function MarketplaceLayout({
  children,
  title,
  description,
}: {
  children: ReactNode;
  title: string;
  description?: string;
}) {
  return (
    <OrganizerModule className="min-h-screen bg-[#f5f8f6] text-[#173e32]" standaloneTag="div">
      <StandaloneModuleHeader className="border-b bg-white">
        <nav className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-5">
          <a
            href="/"
            className="text-3xl font-semibold tracking-tight text-[#175b47]"
          >
            gather.
          </a>
          <div className="flex flex-wrap gap-5 text-base font-medium">
            <a href="/partners">Our partners</a>
            <a href="/marketplace">Marketplace</a>
            <a href="/vendors">Vendor Portal</a>
            <a href="/suppliers/onboarding">Become a supplier</a>
            <a href="/account">Account</a>
          </div>
        </nav>
      </StandaloneModuleHeader>
      <OrganizerModule className="mx-auto max-w-7xl px-5 py-10">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          {title}
        </h1>
        {description && (
          <p className="mt-3 max-w-3xl text-lg leading-8 text-[#526b5e]">
            {description}
          </p>
        )}
        <div className="mt-8">{children}</div>
      </OrganizerModule>
    </OrganizerModule>
  );
}
export type CommandResult = {
  error?: string;
  fields?: Record<string, string[]>;
  id?: string;
  url?: string;
  [key: string]: unknown;
};
export async function marketplaceCommand(
  action: string,
  input: Record<string, unknown> = {},
): Promise<CommandResult> {
  const response = await fetch("/api/marketplace", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key: crypto.randomUUID(), action, ...input }),
  });
  const body = (await response.json()) as CommandResult;
  if (!response.ok)
    throw Object.assign(
      new Error(body.error || "Unable to complete this action."),
      { fields: body.fields },
    );
  return body;
}
