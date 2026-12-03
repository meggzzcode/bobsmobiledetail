/**
 * Business Manager brand strings. A future client changes this one object (plus the business
 * details in src/content/business.json); nothing in the Manager's components hardcodes a name.
 * The logo image itself is separate and only appears once the owner has approved it
 * (business.logo + media.json approvedUploads).
 */
import { business } from "@/content";

/** "Bob's Mobile Detail" -> "BOB'S": the first word of the wordmark wording, upper-cased. */
const firstWord = (business.logoWording || business.name).split(/\s+/)[0] ?? business.name;

export const managerBrand = {
  /** What the app is called, e.g. in the header next to an approved logo and in page titles. */
  productName: "Business Manager",
  /** Text wordmark used while no approved logo exists: two stacked lines. */
  wordmark: { top: firstWord.toUpperCase(), bottom: "BUSINESS MANAGER" },
  /** Greeting on Home: "Good to see you, <ownerName>". */
  ownerName: "Bob",
  /** Possessive used in browser tab titles: "Home — <titleOwner> Business Manager". */
  titleOwner: `${firstWord.replace(/'s$/i, "")}'s`,
  /** Short business name for descriptions. */
  businessName: business.name,
} as const;
