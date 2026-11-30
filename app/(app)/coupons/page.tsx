import type { Metadata } from "next";
import { CouponVault } from "@/components/rewards/coupon-vault";

export const metadata: Metadata = { title: "Coupons" };

export default function CouponsPage() {
  return <CouponVault />;
}
