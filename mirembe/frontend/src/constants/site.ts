/**
 * Public contact details come from configuration (frontend .env), never hardcoded.
 * When they are not set, the site says so instead of showing invented details.
 */
export const SITE = {
  contactEmail: import.meta.env.VITE_CONTACT_EMAIL?.trim() || null,
  contactPhone: import.meta.env.VITE_CONTACT_PHONE?.trim() || null,
  contactAddress: import.meta.env.VITE_CONTACT_ADDRESS?.trim() || null,
};
