import type { Metadata } from "next";
import { Manrope, Playfair_Display } from "next/font/google";

import { LanguageSwitcher } from "@/components/language-switcher";
import { LanguageProvider } from "@/i18n/language-provider";

import "./globals.css";

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
});

const playfair = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Pet Grooming Marketplace",
  description: "Responsive marketplace MVP for pet grooming services",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${manrope.variable} ${playfair.variable} antialiased`}>
        <LanguageProvider>
          <div className="mx-auto flex w-full max-w-6xl justify-end px-6 pt-4 md:px-10">
            <LanguageSwitcher />
          </div>
          {children}
        </LanguageProvider>
      </body>
    </html>
  );
}
