/**
 * WHAT BOB IS ASKED. To ask for something new, add it here with the next round number and publish
 * staging: the same link then shows it at the top with a "New" badge, and earlier answers stay.
 * Never reuse or rename an id (answers are stored under it).
 */
export interface IntakeQuestion {
  id: string;
  round: number;
  text: string;
}

export const INTAKE_QUESTIONS: IntakeQuestion[] = [
  { id: "utilities", round: 1, text: "Do you need the customer's water or power?" },
  { id: "home", round: 1, text: "Does the customer need to be home?" },
  { id: "rain", round: 1, text: "What happens if it rains?" },
  { id: "towns", round: 1, text: "Which towns do you go to?" },
  { id: "travel", round: 1, text: "Do you charge for travel? How does it work?" },
  { id: "deals", round: 1, text: "Any deals or specials?" },
  { id: "other", round: 1, text: "Anything else?" },
];

/** Services or add-ons first asked about after round 1, by content id (everything else is round 1). */
export const SERVICE_ROUNDS: Record<string, number> = {};
