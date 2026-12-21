---
name: footage-honesty-and-captions
description: Keep every photo, clip and sample honest and accessible: provenance record, labels, alt text, captions (WebVTT) and privacy checks. Use whenever media is added, edited, graded or described.
---

# footage-honesty-and-captions

The site sells trust. One misleading image costs more than any effect earns.

## Provenance record

Every media file has a row in `docs/MEDIA-PROVENANCE.md` (create it if absent): file path, source (Bob's phone / sample / AI atmosphere), date shot or made, what edits were applied (crop, stabilise, grade, upscale), and who approved. No row, no publish.

## Rules

- **Real work stays real.** No retouching that changes the result: no removed scratches, no added shine, no exaggerated before/after. Allowed: crop, straighten, exposure and white-balance match, stabilise.
- **Before/after** only from one visit, same angle, same light, verified by Bob. Otherwise the pair is "illustrative sample" and says so.
- **Samples** are labelled on the page where they appear, not only in a footer.
- **No staged reviews or fake customers.** Reviews are verbatim and owner-supplied.
- **Privacy:** plates, faces, house numbers, street signs, children, screens: crop or blur before the file leaves the machine. Strip EXIF (location!): `exiftool -all= file`.
- **Generated atmosphere:** see `generated-atmosphere-honesty`. Never mixed in here.

## Alt text and captions

- Alt describes what a person would need: "Black SUV hood after paint correction, window reflected in clear paint". Not "image of car". Decorative effects: `alt=""`.
- A sample says so in the visible caption.
- Any clip with speech needs captions; ambient clips with no audio track need none but a text alternative nearby. WebVTT:
  ```
  WEBVTT

  00:00.000 --> 00:03.000
  Foam on the hood before the rinse.
  ```
  `<track kind="captions" src="..." srclang="en" label="English">`. Scrub clips are muted, no audio: say what they show in the section copy.

## Verify

Provenance row exists for every `approvedUploads` entry and sample; EXIF stripped (`exiftool` shows no GPS); every `<img>` has correct alt; every sample has a visible label.
