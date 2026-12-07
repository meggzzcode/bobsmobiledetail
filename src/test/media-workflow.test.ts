// @vitest-environment node
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

import { HAS_GIT, HAS_PIL, PIC_PY, REPO, SCRIPT, py } from "./media-helpers";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 120_000 });
const d = HAS_PIL && HAS_GIT ? describe : describe.skip;
const dirs: string[] = [];
afterAll(() => dirs.forEach((r) => rmSync(r, { recursive: true, force: true })));

const ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: "t",
  GIT_AUTHOR_EMAIL: "t@example.com",
  GIT_COMMITTER_NAME: "t",
  GIT_COMMITTER_EMAIL: "t@example.com",
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_SYSTEM: "/dev/null",
};
const git = (cwd: string, ...args: string[]) => {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", env: ENV });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")}: ${r.stderr}`);
  return r.stdout.trim();
};
const BRANCH = "deploy";

/** bare "GitHub" + two clones (the Action's checkout, and "Pages CMS" pushing around it). */
function world() {
  const base = mkdtempSync(join(tmpdir(), "media-wf-"));
  dirs.push(base);
  const remote = join(base, "remote.git");
  git(base, "init", "-q", "--bare", "-b", BRANCH, remote);
  const first = join(base, "first");
  git(base, "clone", "-q", remote, first);
  git(first, "checkout", "-q", "-b", BRANCH);
  for (const dir of ["src/content", "src/lib", "public/uploads"]) {
    mkdirSync(join(first, dir), { recursive: true });
    writeFileSync(join(first, dir, ".gitkeep"), "");
  }
  writeFileSync(join(first, "src/content/photos.json"), "{}\n");
  writeFileSync(
    join(base, "mk.py"),
    `${PIC_PY}\nimport sys\nd, n, k = sys.argv[1], sys.argv[2], int(sys.argv[3])\npic(2600, 1700, k, 3.0, k).save(d + "/public/uploads/" + n, "JPEG", quality=94)\n`,
  );
  git(first, "add", "-A");
  git(first, "commit", "-q", "-m", "init");
  git(first, "push", "-q", "origin", BRANCH);
  const clone = (name: string) => {
    const p = join(base, name);
    git(base, "clone", "-q", "-b", BRANCH, remote, p);
    return p;
  };
  return { base, remote, action: clone("action"), cms: clone("cms"), mk: join(base, "mk.py") };
}
const cmsUpload = (cms: string, name: string, shade: number) => {
  git(cms, "pull", "-q", "--rebase", "origin", BRANCH);
  py(
    `import subprocess,sys; subprocess.check_call(["python3", ${JSON.stringify(join(cms, "..", "mk.py"))}, ${JSON.stringify(cms)}, ${JSON.stringify(name)}, "${shade}"])`,
  );
  git(cms, "add", "-A");
  git(cms, "commit", "-q", "-m", `Update ${name} via Pages CMS`);
  git(cms, "push", "-q", "origin", BRANCH);
};
const commitMedia = (cwd: string, env: Record<string, string> = {}) =>
  spawnSync("bash", [join(REPO, "scripts/commit-media.sh"), BRANCH], {
    cwd,
    encoding: "utf8",
    env: {
      ...ENV,
      FETCH_ARGS: "",
      PROCESS_CMD: `python3 ${SCRIPT} --root .`,
      ...env,
    },
  });
const remoteLog = (remote: string) => git(remote, "log", "--format=%s", BRANCH).split("\n");
const remoteFiles = (remote: string) =>
  git(remote, "ls-tree", "-r", "--name-only", BRANCH).split("\n");

d("workflow script: scripts/commit-media.sh", () => {
  it("processes a CMS upload, pushes one [skip media] commit, and a second run is a no-op", () => {
    const w = world();
    cmsUpload(w.cms, "a.jpg", 10);
    git(w.action, "pull", "-q", "origin", BRANCH);
    const r = commitMedia(w.action);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    const log = remoteLog(w.remote);
    expect(log[0]).toBe("Process uploaded media [skip media]");
    expect(remoteFiles(w.remote)).toEqual(
      expect.arrayContaining(["public/uploads/a-480w.webp", "src/lib/media-state.json"]),
    );
    const head = git(w.remote, "rev-parse", BRANCH);
    const again = commitMedia(w.action);
    expect(again.status).toBe(0);
    expect(again.stdout).toContain("Nothing to push.");
    expect(git(w.remote, "rev-parse", BRANCH)).toBe(head); // no empty commit
    expect(existsSync(join(w.action, "src/lib/media-publishable.generated.json"))).toBe(false); // the bot never commits the gate file
  });

  it("someone pushes first (rapid second upload): rebases, processes both, never rewrites history", () => {
    const w = world();
    cmsUpload(w.cms, "one.jpg", 10);
    git(w.action, "pull", "-q", "origin", BRANCH);
    const cmsOneCommit = git(w.remote, "rev-parse", BRANCH);
    // the processor wrapper simulates Bob uploading a second photo while the first is being processed
    const wrapper = join(w.base, "proc.sh");
    writeFileSync(
      wrapper,
      `#!/usr/bin/env bash
set -e
if [ ! -f "${w.base}/once" ]; then
  touch "${w.base}/once"
  cd "${w.cms}"
  git pull -q --rebase origin ${BRANCH}
  python3 "${w.mk}" "${w.cms}" two.jpg 40
  git add -A; git commit -q -m "Update two.jpg via Pages CMS"; git push -q origin ${BRANCH}
  cd - >/dev/null
fi
python3 ${SCRIPT} --root .
`,
    );
    chmodSync(wrapper, 0o755);
    const r = commitMedia(w.action, { PROCESS_CMD: wrapper });
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(r.stdout).toContain("Push rejected");
    const files = remoteFiles(w.remote);
    for (const f of ["one.jpg", "one-480w.webp", "two.jpg", "two-480w.webp"])
      expect(files).toContain(`public/uploads/${f}`);
    const state = JSON.parse(git(w.remote, "show", `${BRANCH}:src/lib/media-state.json`));
    expect(Object.keys(state).sort()).toEqual(["/uploads/one.jpg", "/uploads/two.jpg"]);
    // history only grew: the earlier CMS commit is still an ancestor (nothing was force-pushed)
    expect(
      spawnSync("git", ["merge-base", "--is-ancestor", cmsOneCommit, BRANCH], {
        cwd: w.remote,
        env: ENV,
      }).status,
    ).toBe(0);
    expect(remoteLog(w.remote).filter((s) => s.includes("Pages CMS"))).toHaveLength(2);
    // a final run has nothing left to do
    expect(commitMedia(w.action).stdout).toContain("Nothing to push.");
  });

  it("a conflicting change to the same file is redone from the new tip, still without force-pushing", () => {
    const w = world();
    cmsUpload(w.cms, "same.jpg", 10);
    git(w.action, "pull", "-q", "origin", BRANCH);
    const wrapper = join(w.base, "proc2.sh");
    writeFileSync(
      wrapper,
      `#!/usr/bin/env bash
set -e
if [ ! -f "${w.base}/once" ]; then
  touch "${w.base}/once"
  cd "${w.cms}"
  git pull -q --rebase origin ${BRANCH}
  python3 "${w.mk}" "${w.cms}" same.jpg 70
  git add -A; git commit -q -m "Replace same.jpg via Pages CMS"; git push -q origin ${BRANCH}
  cd - >/dev/null
fi
python3 ${SCRIPT} --root .
`,
    );
    chmodSync(wrapper, 0o755);
    const r = commitMedia(w.action, { PROCESS_CMD: wrapper });
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(r.stdout).toContain("Rebase conflicted");
    // the published file is the processed version of the REPLACEMENT (state hash matches the file in the tree)
    const state = JSON.parse(git(w.remote, "show", `${BRANCH}:src/lib/media-state.json`));
    const blob = spawnSync("git", ["show", `${BRANCH}:public/uploads/same.jpg`], {
      cwd: w.remote,
      env: ENV,
      encoding: "buffer",
    }).stdout;
    expect(createHash("sha256").update(blob).digest("hex")).toBe(state["/uploads/same.jpg"]);
    expect(remoteLog(w.remote)).toEqual(expect.arrayContaining(["Replace same.jpg via Pages CMS"]));
  });

  it("gives up visibly after 4 rejected pushes (exit 1), and keeps nothing half-pushed", () => {
    const w = world();
    cmsUpload(w.cms, "a.jpg", 10);
    git(w.action, "pull", "-q", "origin", BRANCH);
    const hook = join(w.remote, "hooks", "pre-receive");
    writeFileSync(hook, "#!/bin/sh\necho rejected-by-test >&2\nexit 1\n");
    chmodSync(hook, 0o755);
    const before = git(w.remote, "rev-parse", BRANCH);
    const r = commitMedia(w.action);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/Could not push after 4 attempts/);
    expect((r.stdout.match(/== attempt/g) ?? []).length).toBe(4);
    expect(git(w.remote, "rev-parse", BRANCH)).toBe(before);
  });
});

d("workflow file", () => {
  const yml = readFileSync(join(REPO, ".github/workflows/process-media.yml"), "utf8");
  it("has the reliability settings the design depends on", () => {
    expect(yml).toMatch(/cancel-in-progress: false/);
    expect(yml).toMatch(/permissions:\n {2}contents: write\n/);
    expect(yml).toMatch(/\[skip media\]/);
    expect(yml).toMatch(/github\.actor != 'github-actions\[bot\]'/);
    expect(yml).toMatch(/timeout-minutes: \d+/);
    expect(yml).toMatch(/workflow_dispatch/);
    expect(yml).toMatch(/- "public\/uploads\/\*\*"/);
    expect(yml).toMatch(/- "src\/content\/\*\*"/);
    expect(yml).toMatch(/actions\/checkout@v4/);
    expect(yml).toMatch(/actions\/setup-python@v5/);
    expect(yml).toMatch(/pillow>=\d/);
    expect(yml).not.toMatch(/--force|push -f|force-with-lease/);
    expect(readFileSync(join(REPO, "scripts/commit-media.sh"), "utf8")).not.toMatch(
      /push[^\n]*(--force|-f\b|\+HEAD)/,
    );
  });
});
