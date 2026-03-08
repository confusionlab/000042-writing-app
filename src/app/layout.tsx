import type { Metadata } from "next";
import { EB_Garamond, IBM_Plex_Mono, Newsreader } from "next/font/google";

import { RootProviders } from "@/components/providers/root-providers";
import { WorkspaceAppBoundary } from "@/components/workspace/app-boundary";
import { publicServiceState } from "@/lib/env";
import { getAppServiceStatus } from "@/lib/service-status";

import "./globals.css";

const newsreader = Newsreader({
  subsets: ["latin"],
  variable: "--font-serif",
  weight: ["400", "500", "600", "700"],
});

const ebGaramond = EB_Garamond({
  subsets: ["latin"],
  variable: "--font-ui",
  weight: ["400", "500", "600", "700"],
});

const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  description: "Structured writing app for sections, points, beats, and embedded editorial AI workflows.",
  metadataBase: new URL("http://localhost:3000"),
  title: "Writing App",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const serviceStatus = getAppServiceStatus();

  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${newsreader.variable} ${ebGaramond.variable} ${plexMono.variable} min-h-screen bg-paper font-ui text-ink antialiased`}
      >
        <RootProviders clerkEnabled={publicServiceState.clerk}>
          <WorkspaceAppBoundary serviceStatus={serviceStatus}>{children}</WorkspaceAppBoundary>
        </RootProviders>
      </body>
    </html>
  );
}
