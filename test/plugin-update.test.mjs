import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { createPluginUpdater } from "../lib/plugin-update.mjs";

const run = promisify(execFile);
const CURRENT = "1.2.9";
const NEXT = "1.2.10";
const manifest = (version) => ({ name: "yuremote", version, dsh: { bundle: { patch: "./cordis.patch.yml" } } });
const SHA = "a".repeat(40);
const source = "github:tsukii12/dsh-YuRemote";

async function fixture(t, { linked = false, getManager = () => null, fetchRelease } = {}) {
  const root = await mkdtemp(join(tmpdir(), "yuremote-update-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const profileDir = join(root, "profile");
  const pluginDir = join(root, "plugin");
  await mkdir(pluginDir);
  await mkdir(join(profileDir, "node_modules"), { recursive: true });
  await writeFile(join(pluginDir, "package.json"), JSON.stringify(manifest(CURRENT)));
  await writeFile(join(profileDir, "package.json"), JSON.stringify({
    dependencies: { yuremote: linked ? `link:${pluginDir}` : source },
    dsh: { profile: { bundles: ["yuremote"] } },
  }));
  if (linked) await symlink(pluginDir, join(profileDir, "node_modules", "yuremote"), "junction");
  const options = { version: CURRENT, profileDir, pluginDir, getManager, fetchRelease };
  return { root, options, profileDir, pluginDir };
}

function releaseFixture(sha = SHA, { tag = `v${NEXT}`, components } = {}) {
  return async (url) => {
    assert.equal(new URL(url).origin, "https://api.github.com");
    const path = new URL(url).pathname;
    if (path.endsWith("/releases")) return Response.json([{ tag_name: tag }]);
    if (path.endsWith("/contents/yuremote-release.json") && new URL(url).searchParams.get("ref") === tag) {
      return components === undefined ? new Response(null, { status: 404 }) : Response.json(components);
    }
    if (path.endsWith(`/commits/${tag}`)) return Response.json({ sha });
    if (path.endsWith("/contents/package.json") && [tag, sha].includes(new URL(url).searchParams.get("ref"))) {
      return Response.json(manifest(NEXT));
    }
    throw new Error("Unexpected release request");
  };
}

test("release checks coalesce, compare numerical versions, and back off quietly offline", async (t) => {
  let calls = 0, clock = 0, offline = false;
  const { options } = await fixture(t, {
    fetchRelease: async (url) => {
      calls++;
      if (offline) throw new Error("offline");
      return releaseFixture()(url);
    },
  });
  const updater = createPluginUpdater({ ...options, now: () => clock });
  const [a, b] = await Promise.all([updater.check(), updater.check()]);
  assert.deepEqual(a, b);
  assert.equal(a.available, true);
  assert.equal(a.current, CURRENT);
  assert.equal(a.latest, NEXT);
  assert.equal(a.notesUrl, `https://github.com/tsukii12/dsh-YuRemote/releases/tag/v${NEXT}`);
  assert.equal(calls, 3);
  offline = true;
  clock += 60 * 60 * 1000;
  assert.equal((await updater.check()).available, false);
  assert.equal((await updater.check()).problem, null);
  assert.equal(calls, 4);
});

test("an App-only release does not prompt a plugin that's already current", async (t) => {
  const { options } = await fixture(t, {
    fetchRelease: releaseFixture(SHA, { tag: "v2.0.0", components: { plugin: CURRENT, app: "2.0.0", relay: CURRENT } }),
  });
  const updater = createPluginUpdater(options);
  const status = await updater.check();
  assert.equal(status.latest, CURRENT);
  assert.equal(status.available, false);
  await updater.update();
  assert.equal(updater.snapshot().problem, null);
});

test("a malformed component manifest does not fall back to the release tag", async (t) => {
  const { options } = await fixture(t, {
    fetchRelease: releaseFixture(SHA, { components: { app: NEXT } }),
  });
  const status = await createPluginUpdater(options).check();
  assert.equal(status.latest, null);
  assert.equal(status.available, false);
});

test("checks stable releases not marked Latest, skipping releases that don't update the plugin", async (t) => {
  const pluginRelease = releaseFixture(SHA, { components: { plugin: NEXT, app: CURRENT, relay: CURRENT } });
  const { options } = await fixture(t, {
    fetchRelease: (url) => {
      const { pathname, searchParams } = new URL(url);
      if (pathname.endsWith("/releases")) return Response.json([
        { tag_name: "v4.0.0", prerelease: true },
        { tag_name: "v3.0.0" }, { tag_name: "v2.0.0" }, { tag_name: `v${NEXT}` },
      ]);
      if (searchParams.get("ref") === "v3.0.0") {
        return Response.json({ plugin: CURRENT, app: "3.0.0", relay: CURRENT });
      }
      if (searchParams.get("ref") === "v2.0.0") {
        return pathname.endsWith("/contents/package.json") ? Response.json(manifest(CURRENT))
          : new Response(null, { status: 404 });
      }
      return pluginRelease(url);
    },
  });
  const status = await createPluginUpdater(options).check();
  assert.equal(status.latest, NEXT);
  assert.equal(status.available, true);
  assert.match(status.notesUrl, new RegExp(`/v${NEXT}$`));
});

test("linked installs refuse dirty and diverged checkouts, then fast-forward the official tag", async (t) => {
  const { root, options, pluginDir, profileDir } = await fixture(t, { linked: true });
  const git = async (cwd, args) => (await run("git", [
    "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "-c", "commit.gpgSign=false", ...args,
  ], { cwd })).stdout.trim();
  await git(pluginDir, ["init", "-b", "main"]);
  await git(pluginDir, ["add", "package.json"]);
  await git(pluginDir, ["commit", "-m", "Initial plugin"]);
  const start = await git(pluginDir, ["rev-parse", "HEAD"]);
  const repo = join(root, "release");
  await git(root, ["clone", pluginDir, repo]);
  await git(pluginDir, ["remote", "add", "not-origin", repo]);
  await writeFile(join(repo, "package.json"), JSON.stringify(manifest(NEXT)));
  await git(repo, ["commit", "-am", "Release"]);
  await git(repo, ["tag", "-am", "Release", `v${NEXT}`]);
  const sha = await git(repo, ["rev-parse", "HEAD"]);
  const updater = createPluginUpdater({
    ...options, fetchRelease: releaseFixture(sha, { tag: "v2.0.0", components: { plugin: NEXT, app: "2.0.0", relay: CURRENT } }),
    runGit: (cwd, args) => git(cwd, args.map((arg) => arg === "https://github.com/tsukii12/dsh-YuRemote.git" ? repo : arg)),
  });
  await git(repo, ["tag", "-am", "Components release", "v2.0.0"]);
  const status = await updater.check();
  assert.equal(status.supported, true);
  assert.equal(status.latest, NEXT);
  assert.match(status.notesUrl, /\/v2\.0\.0$/);
  const untracked = join(pluginDir, "local.txt");
  await writeFile(untracked, "keep my work");
  await updater.update();
  assert.equal(updater.snapshot().problem, "dirty");
  assert.equal(await readFile(untracked, "utf8"), "keep my work");
  assert.equal(await git(pluginDir, ["rev-parse", "HEAD"]), start);
  await rm(untracked);
  await git(pluginDir, ["switch", "-c", "local"]);
  await git(pluginDir, ["commit", "--allow-empty", "-m", "Local-only commit"]);
  await updater.update();
  assert.equal(updater.snapshot().problem, "diverged");
  await git(pluginDir, ["switch", "main"]);
  await updater.update();
  assert.deepEqual(updater.snapshot().installed, { version: NEXT, restart: true });
  assert.equal(await git(pluginDir, ["rev-parse", "HEAD"]), sha);
  assert.equal(JSON.parse(await readFile(join(profileDir, "package.json"), "utf8"))
    .dependencies.yuremote, `link:${pluginDir}`);
});

for (const pinned of [true, false]) {
  test(`managed ${pinned ? "pinned" : "unpinned"} Git installs use DSH's package manager and persist opt-in`, async (t) => {
    const calls = [];
    const manager = {
      listBundles: async () => [{
        name: "yuremote", version: CURRENT, installed: true, enabled: true, availability: "profile",
        source: pinned ? `${source}#${"b".repeat(40)}` : source, ...(pinned ? { update: "git" } : {}),
      }],
      updateBundle: async (...args) => {
        calls.push(args);
        return { result: { changed: true, application: "restart-required" } };
      },
      installBundle: async (...args) => {
        calls.push(args);
        return { changed: true, application: "applied" };
      },
    };
    const { options } = await fixture(t, { getManager: () => manager, fetchRelease: releaseFixture() });
    const before = createPluginUpdater(options);
    await before.tick();
    assert.deepEqual(calls, [], "automatic updates default off");
    await before.setAutoUpdate(true);
    const after = createPluginUpdater(options);
    await after.tick();
    await after.tick();
    assert.deepEqual(calls, pinned
      ? [["yuremote", NEXT, { spec: `${source}#${SHA}` }]]
      : [[`git+https://github.com/tsukii12/dsh-YuRemote.git#${SHA}`, { expected: { name: "yuremote", version: NEXT } }]]);
    assert.deepEqual(after.snapshot().installed, { version: NEXT, restart: pinned });
  });
}

test("a GitHub release whose plugin manifest carries another version is not installed", async (t) => {
  const { options } = await fixture(t, {
    getManager: () => ({ listBundles() {}, installBundle() {}, updateBundle() {} }),
    fetchRelease: (url) => new URL(url).pathname.endsWith("/contents/package.json")
      ? Promise.resolve(Response.json(manifest(CURRENT)))
      : releaseFixture(SHA, { components: { plugin: NEXT, app: CURRENT, relay: CURRENT } })(url),
  });
  const updater = createPluginUpdater(options);
  await updater.check();
  await updater.update();
  assert.equal(updater.snapshot().problem, "release-invalid");
  assert.equal(updater.snapshot().installed, null);
});
