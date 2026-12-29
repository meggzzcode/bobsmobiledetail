/**
 * Draft service areas (places around Hiram from U.S. Census data; bob-research/service-areas.md). Bob has not
 * confirmed them, so they show on the preview and staging sites only and a production build keeps to the
 * counties in business.json. `fee` marks places likely over 25 road miles (an estimate; the quote form's ZIP
 * table stays the authority). `cdp` marks places that are not incorporated cities.
 */
export interface AreaCounty {
  county: string;
  ring: 1 | 2;
  places: { name: string; fee?: boolean; cdp?: boolean }[];
}

// A production build replaces __PRODUCTION__ with true, so none of this is in its files.
export const DRAFT_AREAS: { nearTown: string; counties: AreaCounty[] } | null =
  typeof __PRODUCTION__ !== "undefined" && __PRODUCTION__
    ? null
    : {
        nearTown: "Douglasville",
        counties: [
          {
            county: "Paulding",
            ring: 1,
            places: [{ name: "Hiram" }, { name: "Dallas" }, { name: "Braswell" }],
          },
          {
            county: "Cobb",
            ring: 1,
            places: [
              { name: "Powder Springs" },
              { name: "Austell" },
              { name: "Mableton" },
              { name: "Fair Oaks", cdp: true },
              { name: "Kennesaw" },
              { name: "Acworth" },
              { name: "Marietta" },
              { name: "Smyrna" },
              { name: "Vinings", cdp: true },
            ],
          },
          {
            county: "Douglas",
            ring: 1,
            places: [
              { name: "Lithia Springs", cdp: true },
              { name: "Douglasville" },
              { name: "Villa Rica" },
              { name: "Fairplay", cdp: true },
            ],
          },
          {
            county: "Carroll",
            ring: 1,
            places: [
              { name: "Villa Rica" },
              { name: "Temple" },
              { name: "Fairfield Plantation", cdp: true },
              { name: "Bremen", fee: true },
              { name: "Carrollton", fee: true },
              { name: "Whitesburg", fee: true },
              { name: "Mount Zion", fee: true },
            ],
          },
          {
            county: "Bartow",
            ring: 1,
            places: [
              { name: "Emerson" },
              { name: "Taylorsville" },
              { name: "Cartersville", fee: true },
              { name: "Euharlee", fee: true },
              { name: "Kingston", fee: true },
              { name: "White", fee: true },
            ],
          },
          {
            county: "Polk",
            ring: 1,
            places: [
              { name: "Braswell" },
              { name: "Rockmart" },
              { name: "Taylorsville" },
              { name: "Aragon", fee: true },
              { name: "Cedartown", fee: true },
            ],
          },
          {
            county: "Fulton",
            ring: 2,
            places: [
              { name: "Chattahoochee Hills" },
              { name: "South Fulton" },
              { name: "Atlanta", fee: true },
              { name: "East Point", fee: true },
              { name: "Sandy Springs", fee: true },
              { name: "Union City", fee: true },
              { name: "College Park", fee: true },
              { name: "Palmetto", fee: true },
              { name: "Fairburn", fee: true },
              { name: "Hapeville", fee: true },
              { name: "Mountain Park", fee: true },
              { name: "Roswell", fee: true },
              { name: "Alpharetta", fee: true },
              { name: "Milton", fee: true },
            ],
          },
          {
            county: "Cherokee",
            ring: 2,
            places: [
              { name: "Woodstock", fee: true },
              { name: "Holly Springs", fee: true },
              { name: "Canton", fee: true },
            ],
          },
          {
            county: "Haralson",
            ring: 2,
            places: [
              { name: "Bremen", fee: true },
              { name: "Buchanan", fee: true },
              { name: "Waco", fee: true },
              { name: "Tallapoosa", fee: true },
            ],
          },
        ],
      };
