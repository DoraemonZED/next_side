import { GamesClient } from "./GamesClient"
import { gameService } from "@/lib/gameService"

// The mounted content repository changes independently of the application build.
export const dynamic = 'force-dynamic'

export default async function GamesPage() {
  const games = await gameService.getGames()
  return <GamesClient initialGames={games} />
}
