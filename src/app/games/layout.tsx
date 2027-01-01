import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "互动实验室",
  description: "AWEI 数字实验室中的互动作品与小游戏。",
  manifest: "/games/app.webmanifest",
  appleWebApp: { capable: true, title: "墨客游戏", statusBarStyle: "default" },
  icons: { icon: "/games/icon-192.png", apple: "/games/icon-180.png" },
}

export default function GamesLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children
}
