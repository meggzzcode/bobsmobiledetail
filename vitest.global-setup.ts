import { rmSync } from "node:fs";
import { resolve } from "node:path";

/**
 * `npm run build*` writes src/lib/media-publishable.generated.json (the publish gate's decision). While that file
 * exists the media runtime treats the gate as ACTIVE, which changes what the content helpers return and makes the
 * media unit tests fail for a reason unrelated to the code under test. Tests must start from the same state as a
 * fresh checkout (no file), so remove the leftover before every run. The file is gitignored and is rewritten at
 * the start of every real build, so deleting it is always safe.
 */
export default function setup() {
  rmSync(resolve(__dirname, "src/lib/media-publishable.generated.json"), { force: true });
}
