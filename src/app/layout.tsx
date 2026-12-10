import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { getCentreName } from "@/lib/data/centre";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  const name = (await getCentreName()) ?? "Student Dashboard";
  return {
    title: { default: name, template: `%s · ${name}` },
    description: `Courses, batch timings and free demo classes at ${name}.`,
  };
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
