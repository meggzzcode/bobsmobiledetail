export const VEHICLES = [
  { id: "car", label: "Car / Sedan" },
  { id: "suv", label: "SUV / Crossover" },
  { id: "truck", label: "Truck / Van" },
  { id: "large-suv", label: "Large SUV / 3-row" },
  { id: "other", label: "Other" },
] as const;

export const CONCERNS = [
  { id: "interior", label: "Interior refresh" },
  { id: "exterior", label: "Exterior cleaning" },
  { id: "both", label: "Inside and outside" },
  { id: "pet-hair", label: "Pet hair" },
  { id: "stains", label: "Stains, spills and crumbs" },
  { id: "everyday", label: "Everyday dirt" },
  { id: "unsure", label: "Not sure — help me choose" },
] as const;

export type VehicleId = (typeof VEHICLES)[number]["id"];
export type ConcernId = (typeof CONCERNS)[number]["id"];

export function isConcern(v: unknown): v is ConcernId {
  return typeof v === "string" && CONCERNS.some((c) => c.id === v);
}
export function isVehicle(v: unknown): v is VehicleId {
  return typeof v === "string" && VEHICLES.some((c) => c.id === v);
}

export const PHOTO_TIPS: Record<string, string[]> = {
  "pet-hair": ["Back seats", "Floor mats and carpets", "Cargo area"],
  stains: ["Affected seats", "Affected carpets", "Close-up photos of the area"],
  exterior: ["Front and side of the vehicle", "Wheels and tires", "Areas needing extra attention"],
  everyday: [
    "Floors and floor mats",
    "Seats and door panels",
    "Exterior areas with heavy dirt or mud",
  ],
  interior: ["Front and back seats", "Floor mats and carpets", "Dashboard and cup holders"],
  both: ["Interior seats and floors", "Each side of the exterior", "Wheels and tires"],
  default: ["Relevant interior photos", "Relevant exterior photos"],
};

export function photoTips(concern: string): string[] {
  return PHOTO_TIPS[concern] ?? PHOTO_TIPS["default"] ?? [];
}
