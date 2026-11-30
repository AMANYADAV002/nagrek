import { AppFrame } from "@/components/layout/app-frame";
import { Guard } from "@/components/guard";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Guard need="plan">
      <AppFrame>{children}</AppFrame>
    </Guard>
  );
}
