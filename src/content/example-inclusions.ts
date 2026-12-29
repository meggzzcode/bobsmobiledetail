/**
 * Placeholder "what's included" lists for review only. Bob has not confirmed them: they show on the
 * preview and staging sites with an "Example" label and never on the live site. A real list typed into
 * the service in the website editor replaces the example.
 */
// A production build replaces __PRODUCTION__ with true, so these lists are not even in its files.
export const EXAMPLE_INCLUSIONS: Record<string, string[]> =
  typeof __PRODUCTION__ !== "undefined" && __PRODUCTION__
    ? {}
    : {
        "exterior-shine": [
          "Two-step foam wash and towel dry",
          "Wheels cleaned and tires shined",
          "Outside windows cleaned",
          "Door jambs wiped",
          "Hand wax",
        ],
        "interior-refresh": [
          "Thorough interior vacuum",
          "Dashboard and surfaces wiped down",
          "Cup holders and A/C vents cleaned",
          "Inside windows cleaned",
          "Floor mats cleaned",
        ],
        "thorough-clean": [
          "Everything in Interior Refresh",
          "Seats and carpet spot-cleaned",
          "Leather cleaned and conditioned",
          "Button crevices cleaned",
          "Trunk detailed",
        ],
      };
