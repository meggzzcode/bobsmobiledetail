/** Owner-only travel helpers: the start address and miles from it. The demonstration keeps nothing. */
import { ownerApi } from "./source";

export const DEFAULT_START = "Hiram, GA 30141";

export const getStartAddress = async () =>
  (await ownerApi<{ address: string }>("/api/owner/start-address")).address;

export const saveStartAddress = async (address: string) =>
  (
    await ownerApi<{ address: string }>("/api/owner/start-address", {
      method: "PUT",
      body: JSON.stringify({ address }),
    })
  ).address;

/** Estimated one-way miles (null when the address is not found) and the saved start address. */
export const travelMiles = (address: string) =>
  ownerApi<{ miles: number | null; start: string }>("/api/owner/travel-miles", {
    method: "POST",
    body: JSON.stringify({ address }),
  });

export const mapsLink = (origin: string, destination: string) =>
  `https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=${encodeURIComponent(origin || DEFAULT_START)}&destination=${encodeURIComponent(destination)}`;
