export const SALES_EMAIL = "sales@zenops.io";

export const ANNUAL_DISCOUNT_LABEL = "Save 15% billed annually";
export const ANNUAL_DISCOUNT_MULTIPLIER = 0.85;

export const CONTACT_TOPICS = [
  "Upgrade",
  "Add-on",
  "Custom feature",
  "Pricing",
] as const;

export type ContactSalesTopic = (typeof CONTACT_TOPICS)[number];

export const ENTERPRISE_CUSTOM_CAPABILITIES = [
  "Custom connectors & bespoke discovery adapters",
  "Enterprise SSO / SAML 2.0 & SCIM directory sync",
  "Custom RBAC roles & four-eyes SoD enforcement",
  "Dedicated solutions engineer & priority support",
  "99.99% uptime SLA & extended audit retention",
] as const;
