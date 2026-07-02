export type PendingAudioScope = "home" | "batch" | "studio" | "voices";

export function pendingScopeFromPath(pathname: string): PendingAudioScope | null {
  if (pathname === "/") return "home";
  if (pathname.startsWith("/batch")) return "batch";
  if (pathname.startsWith("/studio")) return "studio";
  if (pathname.startsWith("/voices")) return "voices";
  return null;
}