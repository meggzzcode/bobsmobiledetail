#!/usr/bin/env node
/**
 * Stand-alone credential generator (the setup script does this for you: `npm run setup:staging`).
 * Prints the two access keys and the Worker secret values to YOUR terminal only. Do not paste output anywhere.
 */
import { generateStagingCredentials } from "./staging-credentials.mjs";

const g = await generateStagingCredentials();
console.log(`OWNER access key (keep private):    ${g.ownerKey}`);
console.log(`REVIEWER access key (keep private): ${g.reviewerKey}\n`);
for (const [k, v] of Object.entries(g.secrets)) console.log(`${k}=${v}`);
