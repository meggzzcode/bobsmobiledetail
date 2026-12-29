/**
 * Photos for review only: Bob's Instagram posts (he has not yet given permission to publish them) and
 * stock pictures. They show on the preview and staging sites and never on the
 * live site (stock pictures carry a small "Sample" label; Our Work notes that Bob's need his OK); a production build also deletes public/review-photos from its output.
 * Sources and licences: bob-photos/SOURCES.md.
 */
export interface ReviewPhoto {
  image: string;
  alt: string;
  caption: string;
}

const dir = "/review-photos/";
const file = (name: string) => `${dir}${name}.webp`;
const photo = (name: string, alt: string, caption: string): ReviewPhoto => ({
  image: file(name),
  alt,
  caption,
});

function build() {
  const widths: Record<string, number> = {
    "bronco-sport": 1280,
    tacoma: 1080,
    "grand-cherokee": 1080,
    silverado: 1080,
    "audi-interior": 1056,
    "audi-grille": 1056,
    polishing: 1280,
    "door-spray": 1280,
    "dash-brush": 1280,
    "wheel-wipe": 1280,
    headlight: 1280,
    "clean-interior": 1280,
    "sports-car": 1280,
    "foam-bay": 1280,
    "driveway-foam": 1600,
  };
  const work = (
    [
      ["silverado", "Blue Silverado pickup, seen head on", "Silverado", "trucks-suvs"],
      ["grand-cherokee", "Grey Jeep Grand Cherokee in a driveway", "Grand Cherokee", "trucks-suvs"],
      ["bronco-sport", "Black Bronco Sport in a driveway", "Bronco Sport", "trucks-suvs"],
      ["tacoma", "Black Tacoma front end and wheel", "Tacoma", "trucks-suvs"],
      ["audi-interior", "Audi Q3 dashboard and steering wheel", "Audi Q3 interior", "interiors"],
      ["audi-grille", "Audi Q3 grille", "Audi Q3 grille", "exteriors"],
    ] as const
  ).map(([name, alt, caption, category]) => ({ ...photo(name, alt, caption), category }));
  return {
    /** From Bob's Instagram. */
    work,
    /** Stock pictures: never presented as Bob's work. */
    stock: [
      photo("foam-bay", "A sedan covered in foam", "Foam wash"),
      photo("clean-interior", "A clean car interior with the door open", "Finished interior"),
      photo("sports-car", "A glossy green sports car", "Gloss finish"),
    ],
    serviceImages: {
      "exterior-shine": photo("polishing", "Hands polishing a black car", ""),
      "interior-refresh": photo("door-spray", "A gloved hand spraying a door panel", ""),
      "thorough-clean": photo("dash-brush", "A gloved hand brushing a dashboard", ""),
      "express-detail": photo("wheel-wipe", "A cloth wiping a steering wheel", ""),
    } as Record<string, ReviewPhoto>,
    areasImage: photo("headlight", "A white SUV parked outside a house", ""),
    hero: {
      src: file("driveway-foam"),
      alt: "A car covered in foam during a wash in a driveway",
      narrow: `${dir}driveway-foam-narrow-640w.webp 640w, ${dir}driveway-foam-narrow.webp 1000w`,
      wide: `${dir}driveway-foam-800w.webp 800w, ${file("driveway-foam")} 1600w`,
    },
    /** Widths for responsive loading, in the shape of src/lib/image-variants.json. */
    sizes: Object.fromEntries(
      Object.entries(widths).map(([name, w]) => [file(name), { w, v: [480, 800] }]),
    ) as Record<string, { w: number; v: number[] }>,
  };
}

// A production build replaces __PRODUCTION__ with true, so none of this is in its files.
export const REVIEW_PHOTOS: ReturnType<typeof build> | null =
  typeof __PRODUCTION__ !== "undefined" && __PRODUCTION__ ? null : build();
