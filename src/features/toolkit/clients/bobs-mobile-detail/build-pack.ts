/**
 * Builds pack.json for Bob's Mobile Detail from the shared detailing wording plus the researched
 * prospects file. Run from the repo root:
 *
 *   npx jiti src/features/toolkit/clients/bobs-mobile-detail/build-pack.ts <prospects.json | existing pack.json>
 *
 * Never imported by the app. The output (pack.json) is served only by the owner-authenticated Worker.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { detailingContent } from "../../content/mobile-detailing";
import { toolkitPackSchema, type ToolkitPack } from "../../types";

type Raw = Record<string, unknown> & {
  publicPhone: string | null;
  firstApproach: string;
  detailsToVerifyBeforeOutreach?: string[];
};

export function normalizeProspect(r: Raw) {
  const rawPhone = r.publicPhone;
  const conflict = !!rawPhone && /conflict/i.test(rawPhone);
  const single =
    rawPhone && !conflict ? /^\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/.exec(rawPhone) : null;
  const [head = "", ...rest] = r.firstApproach.split(/\s+-\s+/);
  const approach = /^phone/i.test(head) ? "phone" : /^email/i.test(head) ? "email" : "in-person";
  const { detailsToVerifyBeforeOutreach, ...others } = r;
  return {
    ...others,
    publicPhone: single ? single[0] : null,
    phoneNote: rawPhone && !single ? rawPhone : null,
    firstApproach: approach,
    firstApproachNote: rest.join(" - ") || null,
    detailsToVerify: detailsToVerifyBeforeOutreach ?? [],
  };
}

/** `prospects` may be the raw research list, or already-normalized prospects (re-generating from an existing pack). */
export function buildBobsPack(rawProspects: Raw[], normalized = false): ToolkitPack {
  const pack = {
    schemaVersion: 1,
    packId: "bobs-mobile-detail",
    isSample: false,
    label: "Bob's Mobile Detail Service",
    business: {
      name: "Bob's Mobile Detail Service",
      ownerFirstName: "Bob",
      phone: "(770) 546-4494",
      email: "bobsmobiledetailservice@gmail.com",
      instagram: "@bobsmobiledetailservice",
      serviceArea: "Paulding and Cobb counties and surrounding areas in Georgia",
      partnershipsUrl: "",
      reviewUrl: "",
      pricesConfirmed: false,
      services: [
        {
          name: "Exterior Shine",
          fromPrice: "from $75 [confirm price: staging price, owner approval pending]",
          note: "",
        },
        {
          name: "Interior Refresh",
          fromPrice: "from $125 [confirm price: staging price, owner approval pending]",
          note: "",
        },
        {
          name: "Thorough Clean",
          fromPrice: "from $175 [confirm price: staging price, owner approval pending]",
          note: "",
        },
      ],
    },
    ...detailingContent,
    prospects: normalized ? rawProspects : rawProspects.map(normalizeProspect),
  };
  return toolkitPackSchema.parse(pack);
}

if (process.argv[1] && process.argv[1].endsWith("build-pack.ts")) {
  const input = process.argv[2];
  if (!input) throw new Error("Usage: build-pack.ts <prospects.json>");
  const json = JSON.parse(readFileSync(input, "utf8")) as Raw[] | { prospects: Raw[] };
  const pack = Array.isArray(json) ? buildBobsPack(json) : buildBobsPack(json.prospects, true);
  const out = join(dirname(fileURLToPath(import.meta.url)), "pack.json");
  writeFileSync(out, JSON.stringify(pack, null, 2) + "\n");
  console.log(`wrote ${out} (${pack.prospects.length} prospects)`);
}
