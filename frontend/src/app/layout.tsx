import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import Navbar from "@/components/Navbar";
import { DisclaimerFooter } from "@/components/Disclaimer";
import "./globals.css";

export const metadata: Metadata = {
  title: "Virat Kohli Century Calculator — 100 international centuries ka statistical estimate",
  description:
    "Monte Carlo simulation se estimate karein ki Virat Kohli 100 international centuries tak pahunch payenge ya nahi. Venue, opposition, form aur what-if scenarios ke saath. Ye statistical estimate hai, guarantee nahi.",
  applicationName: "Virat Kohli Century Calculator",
};

export const viewport: Viewport = {
  themeColor: "#f3eee2",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">
        <Navbar />
        <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:py-8">{children}</main>
        <DisclaimerFooter />
      </body>
    </html>
  );
}
