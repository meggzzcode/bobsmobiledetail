import { DEMO_MODE } from "@/config/demo";
import { demoOwnerScheduling, demoPublicScheduling } from "./demo";
import { liveOwnerScheduling, livePublicScheduling } from "./live";
import type { OwnerSchedulingClient, PublicSchedulingClient } from "./types";

/** Demo mode uses the in-memory twin; staging and production use the Worker API (same as the Manager). */
export const getOwnerScheduling = (): OwnerSchedulingClient =>
  DEMO_MODE ? demoOwnerScheduling : liveOwnerScheduling;
export const getPublicScheduling = (): PublicSchedulingClient =>
  DEMO_MODE ? demoPublicScheduling : livePublicScheduling;
