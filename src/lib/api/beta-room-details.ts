export type BetaRoomDetails = {
  name: string;
  description: string;
};

export function parseBetaRoomDetails(data: { name?: unknown; description?: unknown }): BetaRoomDetails {
  const name = String(data?.name ?? "").trim();
  if (name.length < 2 || name.length > 80) throw new Error("Room name must be 2–80 characters");
  const description = String(data?.description ?? "").trim().slice(0, 500);
  return { name, description };
}
