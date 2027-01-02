// Games with a landscape-first canvas use the dedicated immersive player.
export function isLandscapeGame(gameName: string) {
  return gameName === "astral-frontier"
}
