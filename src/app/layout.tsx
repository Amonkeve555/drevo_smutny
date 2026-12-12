import type { Metadata } from "next";
import "./globals.css";
import "./dashboard.css";
import "./inbox.css";
export const metadata: Metadata = {
  title: "Business Hub v0.8 | Dřevo Smutný",
  description: "Provozní pracovní prostor · ukázková data",
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="cs">
      <body>{children}</body>
    </html>
  );
}
