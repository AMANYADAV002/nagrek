/**
 * Operators named by the product owner. The address is compared only to the
 * email on the signed-in Supabase user, never to a value sent from the browser.
 * Signing in still requires that account's own password or OAuth session.
 */
const ADMIN_EMAILS = new Set([
  "amann2rao@gmail.com",
  "trumbakeshwardatt123@gmail.com",
  "trumbakeshwardatt@gmail.com",
  "gtrgamma@gmail.com",
]);

export function isAllowlistedAdmin(email: string | null | undefined): boolean {
  return ADMIN_EMAILS.has((email ?? "").trim().toLowerCase());
}
