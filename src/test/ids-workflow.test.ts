// @vitest-environment node
/**
 * Permanent-id automation, end to end on temp copies: the REAL scripts/ensure-service-ids.mjs run through the REAL
 * scripts/commit-media.sh retry loop against a local bare repository that stands in for GitHub, with a second clone
 * standing in for Pages CMS and a third commit author standing in for the media job.
 * Hosted behaviour (does the bot commit trigger a Workers Build?) is NOT provable here: docs/FINAL-WEBSITE.md.
 */
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { assignMissingIds, ID_PATTERN } from "../../scripts/lib/ids.mjs";
import { ensureIds } from "../../scripts/ensure-service-ids.mjs";
import { HAS_GIT, REPO } from "./media-helpers";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });
const d = HAS_GIT ? describe : describe.skip;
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
const IDS_SCRIPT = join(REPO, "scripts/ensure-service-ids.mjs");

type Svc = { id?: string; name: string; visible?: boolean; image?: string };
type Files = {
  services: { pricesConfirmed: boolean; services: Svc[] };
  extras: { extras: { id?: string; name: string }[] };
};

const SEED: Files = {
  services: {
    pricesConfirmed: false,
    services: [
      { id: "exterior-shine", name: "Exterior Shine", visible: true },
      { id: "interior-refresh", name: "Interior Refresh", visible: true },
      { id: "thorough-clean", name: "Thorough Clean", visible: true },
    ],
  },
  extras: { extras: [{ id: "pet-hair", name: "Pet hair" }] },
};

function world() {
  const base = mkdtempSync(join(tmpdir(), "ids-wf-"));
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
  writeFileSync(
    join(first, "src/content/services.json"),
    JSON.stringify(SEED.services, null, 2) + "\n",
  );
  writeFileSync(
    join(first, "src/content/extras.json"),
    JSON.stringify(SEED.extras, null, 2) + "\n",
  );
  writeFileSync(
    join(first, "src/content/gallery.json"),
    JSON.stringify({ items: [{ image: "/uploads/a.jpg", service: "exterior-shine" }] }, null, 2) +
      "\n",
  );
  git(first, "add", "-A");
  git(first, "commit", "-q", "-m", "init");
  git(first, "push", "-q", "origin", BRANCH);
  const clone = (name: string) => {
    const p = join(base, name);
    git(base, "clone", "-q", "-b", BRANCH, remote, p);
    return p;
  };
  return { base, remote, action: clone("action"), cms: clone("cms"), media: clone("media") };
}
type W = ReturnType<typeof world>;

const readJson = (dir: string, f: string) => JSON.parse(readFileSync(join(dir, f), "utf8"));
const remoteJson = (w: W, f: string) => JSON.parse(git(w.remote, "show", `${BRANCH}:${f}`));
const remoteLog = (w: W) => git(w.remote, "log", "--format=%s", BRANCH).split("\n");

/** What Pages CMS does: pull the tip, rewrite the JSON file(s), commit, push. */
function cmsSave(
  repo: string,
  msg: string,
  edit: (f: { services: Files["services"]; extras: Files["extras"] }) => void,
  author = "Pages CMS",
) {
  git(repo, "pull", "-q", "--rebase", "origin", BRANCH);
  const f = {
    services: readJson(repo, "src/content/services.json"),
    extras: readJson(repo, "src/content/extras.json"),
  };
  edit(f);
  writeFileSync(
    join(repo, "src/content/services.json"),
    JSON.stringify(f.services, null, 2) + "\n",
  );
  writeFileSync(join(repo, "src/content/extras.json"), JSON.stringify(f.extras, null, 2) + "\n");
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", `${msg} (${author})`);
  git(repo, "push", "-q", "origin", BRANCH);
}

/** The workflow's step: scripts/commit-media.sh with the id job's environment. */
const runIds = (cwd: string, env: Record<string, string> = {}) =>
  spawnSync("bash", [join(REPO, "scripts/commit-media.sh"), BRANCH], {
    cwd,
    encoding: "utf8",
    env: {
      ...ENV,
      FETCH_ARGS: "",
      PROCESS_CMD: `node ${IDS_SCRIPT}`,
      COMMIT_MESSAGE: "Add permanent ids [skip ids]",
      COMMIT_PATHS: "src/content/services.json src/content/extras.json",
      ...env,
    },
  });

const sync = (w: W) => git(w.action, "pull", "-q", "origin", BRANCH);
const names = (j: { services: Svc[] }) => j.services.map((s) => s.name);

d("permanent ids: hosted publishing sequence, simulated locally", () => {
  it("initial creation: new service and extra are appended, get opaque ids, existing ids are untouched; the second run is a no-op", () => {
    const w = world();
    cmsSave(w.cms, "Add services", (f) => {
      f.services.services.push({ name: "Ceramic Boost", visible: true });
      f.extras.extras.push({ name: "Odor treatment" });
    });
    sync(w);
    const r = runIds(w.action);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    const s = remoteJson(w, "src/content/services.json").services as Svc[];
    expect(s.slice(0, 3).map((x) => x.id)).toEqual([
      "exterior-shine",
      "interior-refresh",
      "thorough-clean",
    ]);
    expect(s[3]!.name).toBe("Ceramic Boost");
    expect(s[3]!.id).toMatch(/^svc-[0-9a-f]{12}$/);
    expect(remoteJson(w, "src/content/extras.json").extras[1].id).toMatch(/^extra-[0-9a-f]{12}$/);
    expect(remoteLog(w)[0]).toBe("Add permanent ids [skip ids]");
    const head = git(w.remote, "rev-parse", BRANCH);
    expect(runIds(w.action).stdout).toContain("Nothing to push.");
    expect(git(w.remote, "rev-parse", BRANCH)).toBe(head);
  });

  it("duplicate names get distinct ids; rename, hide and reorder never change an id; later runs write nothing", () => {
    const w = world();
    cmsSave(w.cms, "Add two with one name", (f) => {
      f.services.services.push({ name: "Wash" }, { name: "Wash" });
    });
    sync(w);
    expect(runIds(w.action).status).toBe(0);
    const before = remoteJson(w, "src/content/services.json").services as Svc[];
    const washIds = before.filter((x) => x.name === "Wash").map((x) => x.id!);
    expect(new Set(washIds).size).toBe(2);
    const byId = new Map(before.map((x) => [x.id, x.name]));

    // consecutive owner edits: rename, hide, reorder (reverse the list), edit again
    cmsSave(w.cms, "Rename and hide", (f) => {
      f.services.services[3]!.name = "Wash (full)";
      f.services.services[4]!.visible = false;
    });
    cmsSave(w.cms, "Reorder", (f) => f.services.services.reverse());
    sync(w);
    const head = git(w.remote, "rev-parse", BRANCH);
    const r = runIds(w.action);
    expect(r.stdout).toContain("Nothing to push.");
    expect(git(w.remote, "rev-parse", BRANCH)).toBe(head);
    const after = remoteJson(w, "src/content/services.json").services as Svc[];
    for (const s of after) expect(byId.has(s.id)).toBe(true); // same identities, only fields differ
    expect(after.find((x) => x.id === washIds[0])!.name).toBe("Wash (full)");
    expect(after.find((x) => x.id === washIds[1])!.visible).toBe(false);
    expect(after.map((x) => x.id)).toEqual(before.map((x) => x.id).reverse()); // order is the list, not identity
  });

  it("historical references (gallery photo, existing ids) survive new ids and a rename of the referenced service", () => {
    const w = world();
    cmsSave(w.cms, "Rename referenced service and add one", (f) => {
      f.services.services[0]!.name = "Exterior Shine Plus";
      f.services.services.push({ name: "New one" });
    });
    sync(w);
    expect(runIds(w.action).status).toBe(0);
    const s = remoteJson(w, "src/content/services.json").services as Svc[];
    expect(s[0]).toMatchObject({ id: "exterior-shine", name: "Exterior Shine Plus" });
    expect(remoteJson(w, "src/content/gallery.json").items[0].service).toBe("exterior-shine");
  });

  it("the owner saves again while the job is running: both new services get ids, nothing is lost, no force-push", () => {
    const w = world();
    cmsSave(w.cms, "Add first", (f) => f.services.services.push({ name: "First new" }));
    sync(w);
    const wrapper = join(w.base, "ids-once.sh");
    writeFileSync(
      wrapper,
      `#!/usr/bin/env bash
set -e
if [ ! -f "${w.base}/once" ]; then
  touch "${w.base}/once"
  cd "${w.cms}"
  git pull -q --rebase origin ${BRANCH}
  node -e 'const fs=require("fs");const p="src/content/services.json";const j=JSON.parse(fs.readFileSync(p));j.services.push({name:"Second new"});j.services[0].name="Exterior Shine (edited)";fs.writeFileSync(p,JSON.stringify(j,null,2)+"\\n")'
  git add -A; git commit -q -m "Second save (Pages CMS)"; git push -q origin ${BRANCH}
  cd - >/dev/null
fi
node ${IDS_SCRIPT}
`,
    );
    chmodSync(wrapper, 0o755);
    const r = runIds(w.action, { PROCESS_CMD: wrapper });
    expect(r.status, r.stdout + r.stderr).toBe(0);
    const s = remoteJson(w, "src/content/services.json").services as Svc[];
    expect(names({ services: s })).toEqual([
      "Exterior Shine (edited)",
      "Interior Refresh",
      "Thorough Clean",
      "First new",
      "Second new",
    ]);
    expect(s.every((x) => ID_PATTERN.test(x.id ?? ""))).toBe(true);
    expect(new Set(s.map((x) => x.id)).size).toBe(5);
    expect(remoteLog(w)).toEqual(expect.arrayContaining(["Second save (Pages CMS)"]));
    expect(runIds(w.action).stdout).toContain("Nothing to push.");
  });

  it("a media-processing commit lands first on other files: ids are added on top, media commit preserved", () => {
    const w = world();
    cmsSave(w.cms, "Add new", (f) => f.services.services.push({ name: "Brand new" }));
    sync(w);
    git(w.media, "pull", "-q", "--rebase", "origin", BRANCH);
    mkdirSync(join(w.media, "public/uploads"), { recursive: true });
    writeFileSync(join(w.media, "public/uploads/p.jpg"), "processed");
    writeFileSync(join(w.media, "src/lib/media-state.json"), '{"/uploads/p.jpg":"x"}\n');
    git(w.media, "add", "-A");
    git(w.media, "commit", "-q", "-m", "Process uploaded media [skip media]");
    git(w.media, "push", "-q", "origin", BRANCH);
    const r = runIds(w.action);
    expect(r.status, r.stdout + r.stderr).toBe(0);
    expect(r.stdout).toContain("Push rejected");
    expect(remoteLog(w).slice(0, 2)).toEqual([
      "Add permanent ids [skip ids]",
      "Process uploaded media [skip media]",
    ]);
    expect(git(w.remote, "ls-tree", "-r", "--name-only", BRANCH)).toContain("public/uploads/p.jpg");
    expect((remoteJson(w, "src/content/services.json").services as Svc[])[3]!.id).toMatch(/^svc-/);
  });

  it("a media-processing commit edits the SAME file (a converted photo path in services.json): redone from the new tip, both changes kept", () => {
    const w = world();
    cmsSave(w.cms, "Add new", (f) => {
      f.services.services[0]!.image = "/uploads/phone.heic";
      f.services.services.push({ name: "Brand new" });
    });
    sync(w);
    const wrapper = join(w.base, "ids-media.sh");
    writeFileSync(
      wrapper,
      `#!/usr/bin/env bash
set -e
if [ ! -f "${w.base}/once" ]; then
  touch "${w.base}/once"
  cd "${w.media}"
  git pull -q --rebase origin ${BRANCH}
  sed -i 's#/uploads/phone.heic#/uploads/phone.jpg#' src/content/services.json
  git add -A; git commit -q -m "Process uploaded media [skip media]"; git push -q origin ${BRANCH}
  cd - >/dev/null
fi
node ${IDS_SCRIPT}
`,
    );
    chmodSync(wrapper, 0o755);
    const r = runIds(w.action, { PROCESS_CMD: wrapper });
    expect(r.status, r.stdout + r.stderr).toBe(0);
    const s = remoteJson(w, "src/content/services.json").services as Svc[];
    expect(s[0]!.image).toBe("/uploads/phone.jpg"); // the media job's change survives
    expect(s[3]!.id).toMatch(/^svc-/); // and the new service still got its id
    expect(remoteLog(w)).toContain("Process uploaded media [skip media]");
  });

  it("failure and recovery: an unreadable services.json fails visibly with nothing pushed; once fixed the same job succeeds", () => {
    const w = world();
    git(w.cms, "pull", "-q", "--rebase", "origin", BRANCH);
    writeFileSync(join(w.cms, "src/content/services.json"), '{"services": [ {"name": "Oops" ');
    git(w.cms, "add", "-A");
    git(w.cms, "commit", "-q", "-m", "Broken save (Pages CMS)");
    git(w.cms, "push", "-q", "origin", BRANCH);
    sync(w);
    const before = git(w.remote, "rev-parse", BRANCH);
    const bad = runIds(w.action);
    expect(bad.status).not.toBe(0);
    expect(bad.stderr).toMatch(/not valid JSON/);
    expect(git(w.remote, "rev-parse", BRANCH)).toBe(before);
    git(w.cms, "pull", "-q", "--rebase", "origin", BRANCH);
    const fixed = JSON.parse(JSON.stringify(SEED.services));
    fixed.services.push({ name: "Recovered" });
    writeFileSync(join(w.cms, "src/content/services.json"), JSON.stringify(fixed, null, 2) + "\n");
    git(w.cms, "add", "-A");
    git(w.cms, "commit", "-q", "-m", "Fixed save (Pages CMS)");
    git(w.cms, "push", "-q", "origin", BRANCH);
    sync(w); // a new workflow run starts from a fresh checkout of the branch tip
    const ok = runIds(w.action);
    expect(ok.status, ok.stdout + ok.stderr).toBe(0);
    expect((remoteJson(w, "src/content/services.json").services as Svc[])[3]!.id).toMatch(/^svc-/);
  });

  it("failure and recovery: four rejected pushes fail the job visibly; re-running later (workflow_dispatch or the next save) succeeds", () => {
    const w = world();
    cmsSave(w.cms, "Add", (f) => f.services.services.push({ name: "Late" }));
    sync(w);
    const hook = join(w.remote, "hooks", "pre-receive");
    writeFileSync(hook, "#!/bin/sh\necho no >&2\nexit 1\n");
    chmodSync(hook, 0o755);
    const before = git(w.remote, "rev-parse", BRANCH);
    const bad = runIds(w.action);
    expect(bad.status).toBe(1);
    expect(git(w.remote, "rev-parse", BRANCH)).toBe(before);
    rmSync(hook);
    const again = runIds(w.action);
    expect(again.status, again.stdout + again.stderr).toBe(0);
    expect((remoteJson(w, "src/content/services.json").services as Svc[])[3]!.id).toMatch(/^svc-/);
  });

  it("a duplicated id (a copied list item) is repaired: the original keeps its id, the copy gets a new one", () => {
    const w = world();
    cmsSave(w.cms, "Copy item", (f) =>
      f.services.services.push({ ...f.services.services[1]!, name: "Interior Refresh copy" }),
    );
    sync(w);
    expect(runIds(w.action).status).toBe(0);
    const s = remoteJson(w, "src/content/services.json").services as Svc[];
    expect(s[1]!.id).toBe("interior-refresh");
    expect(s[3]!.id).not.toBe("interior-refresh");
    expect(s[3]!.id).toMatch(/^svc-/);
  });
});

describe("id helpers (no git needed)", () => {
  it("a malformed id (which fails every build) is replaced; valid ids and their order are kept", () => {
    const list = [{ id: "ok-1", name: "A" }, { id: "Bad Id!", name: "B" }, { name: "C" }];
    expect(assignMissingIds(list, "svc")).toEqual({ assigned: 1, repaired: 1 });
    expect(list[0]!.id).toBe("ok-1");
    expect(list[1]!.id).toMatch(/^svc-/);
    expect(new Set(list.map((x) => x.id)).size).toBe(3);
  });
  it("a non-string id is treated as missing", () => {
    const list = [{ id: 42 as unknown as string, name: "A" }];
    assignMissingIds(list, "svc");
    expect(list[0]!.id).toMatch(/^svc-/);
  });
  it("invalid JSON throws instead of reporting 'all ids present'; a missing file is skipped", () => {
    expect(() => ensureIds(() => "{not json")).toThrow(/not valid JSON/);
    const enoent = Object.assign(new Error("nope"), { code: "ENOENT" });
    expect(
      ensureIds(() => {
        throw enoent;
      }),
    ).toBe(0);
  });
});

d("the first build before the id job has run (what visitors and the build see)", () => {
  /** Runs the real build validator (scripts/check-content.mjs) over a copy of the content. */
  const check = (mutate: (dir: string) => void) => {
    const dir = mkdtempSync(join(tmpdir(), "ids-build-"));
    dirs.push(dir);
    cpSync(join(REPO, "src/content"), join(dir, "src/content"), { recursive: true });
    mutate(dir);
    const r = spawnSync(
      "node",
      [
        "-e",
        `import(${JSON.stringify(join(REPO, "scripts/check-content.mjs"))}).then(m=>{const r=m.checkContent();console.log(JSON.stringify({e:r.errors,w:r.warnings}))})`,
      ],
      { cwd: dir, encoding: "utf8" },
    );
    expect(r.status, r.stderr).toBe(0);
    return JSON.parse(r.stdout.trim().split("\n").pop()!) as { e: string[]; w: string[] };
  };
  const edit = (dir: string, fn: (j: { services: Svc[] }) => void) => {
    const p = join(dir, "src/content/services.json");
    const j = JSON.parse(readFileSync(p, "utf8"));
    fn(j);
    writeFileSync(p, JSON.stringify(j, null, 2));
  };

  it("an id-less new service only WARNS (the build publishes it as pending: listed, unpriced, not requestable)", () => {
    const r = check((dir) =>
      edit(dir, (j) => j.services.push({ name: "Brand new", visible: true })),
    );
    expect(r.e).toEqual([]);
    expect(r.w.some((m) => /Brand new.*no permanent id/.test(m))).toBe(true);
  });
  it("a duplicated id FAILS the first build (the previous deployment stays live); after the id job repairs it the build passes", () => {
    const mutate = (dir: string) =>
      edit(dir, (j) => j.services.push({ ...j.services[0]!, name: "Copy of first" }));
    expect(check(mutate).e.some((m) => /already used/.test(m))).toBe(true);
    // what the id job does to that same content, then the build again:
    const fixed = check((dir) => {
      mutate(dir);
      const p = join(dir, "src/content/services.json");
      const j = JSON.parse(readFileSync(p, "utf8"));
      assignMissingIds(j.services, "svc");
      writeFileSync(p, JSON.stringify(j, null, 2));
    });
    expect(fixed.e).toEqual([]);
  });
});

describe("workflow files", () => {
  const ids = readFileSync(join(REPO, ".github/workflows/ensure-ids.yml"), "utf8");
  const media = readFileSync(join(REPO, ".github/workflows/process-media.yml"), "utf8");
  const branches = (y: string) =>
    [...(y.match(/branches:\n((?:\s+(?:#.*|- .+)\n)+)/)?.[1] ?? "").matchAll(/- (\S+)/g)].map(
      (m) => m[1],
    );
  it("both jobs watch the same deploy branches, never cancel a running job and never force-push", () => {
    expect(branches(ids)).toEqual(branches(media));
    expect(branches(ids)).toContain("main");
    for (const y of [ids, media]) {
      expect(y).toMatch(/cancel-in-progress: false/);
      expect(y).not.toMatch(/--force|push -f|force-with-lease/);
    }
  });
  it("the id job only commits the two id files, tags its commit, and skips its own commit", () => {
    expect(ids).toMatch(
      /COMMIT_PATHS: "src\/content\/services\.json src\/content\/extras\.json src\/content\/gallery\.json src\/content\/comparisons\.json"/,
    );
    expect(ids).toMatch(/\[skip ids\]/);
    expect(ids).toMatch(/workflow_dispatch/);
    expect(ids).toMatch(/bash scripts\/commit-media\.sh/);
  });
});
