export const VEHICLES = [
  { id: "car", label: "Car / Sedan / Coupe" },
  { id: "suv", label: "SUV / Crossover" },
  { id: "truck", label: "Pickup truck" },
  { id: "large-suv", label: "Large SUV / Van" },
  { id: "other", label: "Other / Not sure" },
] as const;

export const CONCERNS = [
  { id: "exterior", label: "Exterior dirt, pollen or grime" },
  { id: "interior", label: "Dirty interior or everyday mess" },
  { id: "pet-hair", label: "Pet hair" },
  { id: "stains", label: "Stains or spills" },
  { id: "both", label: "Inside and outside" },
  { id: "everyday", label: "Everyday dirt" },
  { id: "unsure", label: "Not sure — I'd like some advice" },
] as const;

/** The concerns the public form offers, in display order ("everyday" is still accepted from older links). */
export const CONCERN_CHOICES = CONCERNS.filter((c) => c.id !== "everyday");

export const CONDITIONS = [
  { id: "light", label: "Light cleaning" },
  { id: "everyday", label: "Everyday use" },
  { id: "extra", label: "Needs extra attention" },
  { id: "unsure", label: "Not sure" },
] as const;
export type ConditionId = (typeof CONDITIONS)[number]["id"];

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
