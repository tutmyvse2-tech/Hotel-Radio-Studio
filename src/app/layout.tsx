import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Hotel Radio Studio — генерация и контроль музыки для отельного эфира",
  description:
    "Пакетная генерация композиций (lounge, relax, chillout, downtempo, ambient, indie, lo-fi) через Flow Music, прослушивание по кольцу, оценка 1–5, база и плейлисты.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body className="antialiased">{children}</body>
    </html>
  );
}
