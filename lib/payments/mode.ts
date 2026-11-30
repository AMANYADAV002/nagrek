/**
 * Free preview: no Razorpay keys and NEXT_PUBLIC_FREE_PREVIEW=true. Plans and avatar items
 * activate instantly at ₹0 through the same server path. Adding Razorpay keys turns it off.
 * Safe on the client: both values are public.
 */
export function freePreview(): boolean {
  return !process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID && process.env.NEXT_PUBLIC_FREE_PREVIEW === "true";
}

/** Zero-rupee checkout. Razorpay keys always win. Free preview stays available when that flag is set. */
export function mockCheckoutAllowed(input: { razorpayConfigured: boolean; nodeEnv: string | undefined; freePreview: boolean }): boolean {
  return !input.razorpayConfigured && (input.nodeEnv === "development" || input.freePreview);
}
