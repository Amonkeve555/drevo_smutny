import type { Metadata } from "next";
import "./globals.css";
import "./dashboard.css";
import "./inbox.css";
import "./auth.css";
import { CloudProvider } from "@/demo/cloud-provider";
import { cloudEnabled } from "@/server/supabase/config";
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Business Hub v0.8 | Dřevo Smutný",
  description: "Provozní pracovní prostor · ukázková data",
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="cs">
      <body>
        <CloudProvider enabled={cloudEnabled()}>{children}</CloudProvider>
      </body>
    </html>
  );
}
