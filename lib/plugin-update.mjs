import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { devNull } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

export const PLUGIN_UPDATE_PATH = "/api/yuremote.update";
const NAME = "yuremote";
const REPO = "tsukii12/dsh-YuRemote";
const GIT_URL = `https://github.com/${REPO}.git`;
const API = `https://api.github.com/repos/${REPO}`;
const RAW_JSON = "application/vnd.github.raw+json";
const CHECK_MS = 60 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000;
const VERSION = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/;
const COMMIT = /^[a-f0-9]{40}$/i;
const MANAGED_SOURCE = /^(?:github:|(?:git\+)?https:\/\/github\.com\/|(?:git\+)?ssh:\/\/git@github\.com\/|git@github\.com:)tsukii12\/dsh-YuRemote(?:\.git)?\/?(?:#[^\s&]+)?$/i;
const run = promisify(execFile);

function newer(next, current) {
  if (!VERSION.test(next) || !VERSION.test(current)) return false;
  const a = next.split(".").map(BigInt);
  const b = current.split(".").map(BigInt);
  const diff = a.findIndex((part, index) => part !== b[index]);
  return diff !== -1 && a[diff] > b[diff];
}

function refusal(code) {
  return Object.assign(new Error(code), { updateCode: code });
}

async function readManifest(dir) {
  return JSON.parse((await readFile(join(dir, "package.json"), "utf8")).replace(/^\uFEFF/, ""));
}

async function git(cwd, args) {
  const { stdout } = await run("git", [
    "-c", `core.hooksPath=${devNull}`, "-c", "merge.autoStash=false", "-c", "submodule.recurse=false", ...args,
  ], {
    cwd, timeout: 90_000, windowsHide: true,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
  });
  return stdout.trim();
}

async function profileInstall(profileDir, pluginDir, manager) {
  const manifest = await readManifest(profileDir);
  const source = manifest.dependencies?.[NAME];
  if (typeof source !== "string" || !manifest.dsh?.profile?.bundles?.includes(NAME)) return null;
  if (source.startsWith("link:")) {
    const dir = await realpath(pluginDir);
    if (await realpath(resolve(profileDir, source.slice(5))) === dir &&
        await realpath(join(profileDir, "node_modules", NAME)) === dir) return { kind: "checkout", dir };
    return null;
  }
  if (MANAGED_SOURCE.test(source) && typeof manager?.listBundles === "function" &&
      typeof manager.installBundle === "function" && typeof manager.updateBundle === "function") {
    return { kind: "managed", manager };
  }
  return null;
}

async function updateCheckout(dir, release, commit, runGit) {
  const run = (args) => runGit(dir, args);
  let top, branch;
  try {
    top = await realpath(await run(["rev-parse", "--show-toplevel"]));
    branch = await run(["symbolic-ref", "HEAD"]);
  } catch {
    throw refusal("unsafe-checkout");
  }
  if (top !== dir || !branch.startsWith("refs/heads/")) throw refusal("unsafe-checkout");
  const clean = async () => {
    if (await run(["status", "--porcelain", "--untracked-files=all"])) throw refusal("dirty");
  };
  await clean();
  const head = await run(["rev-parse", "HEAD"]);
  await run(["fetch", "--no-tags", "--no-recurse-submodules", GIT_URL, `refs/tags/${release.tag}`]);
  if (await run(["rev-parse", "FETCH_HEAD^{commit}"]) !== commit) throw refusal("release-invalid");
  try {
    await run(["merge-base", "--is-ancestor", head, commit]);
  } catch (error) {
    if (error.code !== 1) throw error;
    throw refusal("diverged");
  }
  const target = JSON.parse(await run(["show", `${commit}:package.json`]));
  if (target.name !== NAME || target.version !== release.version || !target.dsh?.bundle) {
    throw refusal("release-invalid");
  }
  await clean();
  if (await run(["symbolic-ref", "HEAD"]) !== branch || await run(["rev-parse", "HEAD"]) !== head) {
    throw refusal("unsafe-checkout");
  }
  await run(["merge", "--ff-only", commit]);
}

async function updateManaged(manager, release, commit) {
  const bundle = (await manager.listBundles()).find((item) => item.name === NAME);
  if (!bundle?.installed || !bundle.enabled || bundle.availability !== "profile" || bundle.official || bundle.readOnlyReason ||
      !MANAGED_SOURCE.test(bundle.source) || !newer(release.version, bundle.version)) {
    throw refusal("unsupported");
  }
  const origin = bundle.update === "git" ? bundle.source.split("#")[0] : `git+${GIT_URL}`;
  const spec = `${origin}#${commit}`;
  const result = bundle.update === "git"
    ? (await manager.updateBundle(NAME, release.version, { spec })).result
    : await manager.installBundle(spec, { expected: { name: NAME, version: release.version } });
  if (!result?.changed || result.application === "failed" || result.application === "cancelled") {
    throw refusal("managed-failed");
  }
  return result.application !== "applied";
}

export function createPluginUpdater({
  version, pluginDir, profileDir, getManager, fetchRelease = globalThis.fetch, runGit = git, now = Date.now,
}) {
  const prefs = join(profileDir, "yuremote-update.json");
  let autoUpdate = false;
  let release = null;
  let checkAfter = 0;
  let checking, changing, applying;
  let problem = null;
  let installed = null;
  let attempted = null;
  let updating = false;
  let install = null;
  let disposed = false;

  const ready = (async () => {
    try { autoUpdate = JSON.parse(await readFile(prefs, "utf8")).autoUpdate === true; } catch { /* default off */ }
  })();

  function snapshot() {
    return {
      current: version, latest: release?.version ?? null, notesUrl: release?.notesUrl ?? null,
      available: Boolean(release && newer(release.version, version) && !installed),
      supported: install !== null, autoUpdate, updating, installed, problem,
    };
  }

  async function github(path, { accept = "application/vnd.github+json", optional = false } = {}) {
    const response = await fetchRelease(`${API}${path}`, {
      headers: { accept, "user-agent": NAME }, redirect: "error", signal: AbortSignal.timeout(8000),
    });
    if (optional && response.status === 404) return undefined;
    if (!response.ok) throw refusal("unavailable");
    return response.json();
  }

  async function findRelease() {
    let newest = null;
    const releases = await github("/releases?per_page=30");
    for (const data of releases) {
      const tag = data?.tag_name;
      if (typeof tag !== "string" || !tag.startsWith("v") || !VERSION.test(tag.slice(1)) ||
          data.draft || data.prerelease) continue;
      const components = await github(`/contents/yuremote-release.json?ref=${tag}`, {
        accept: RAW_JSON, optional: true,
      });
      const plugin = components === undefined ? tag.slice(1) : components?.plugin;
      if (typeof plugin !== "string" || !VERSION.test(plugin)) throw refusal("unavailable");
      if (components === undefined && newer(plugin, version)) {
        const pkg = await github(`/contents/package.json?ref=${tag}`, { accept: RAW_JSON, optional: true });
        if (pkg?.name !== NAME || pkg.version !== plugin || !pkg.dsh?.bundle) continue;
      }
      const candidate = { tag, version: plugin, notesUrl: `https://github.com/${REPO}/releases/tag/${tag}` };
      newest ??= candidate;
      if (newer(plugin, version)) return candidate;
    }
    return newest;
  }

  async function check() {
    await ready;
    if (checking) return checking;
    if (now() < checkAfter) return snapshot();
    checking = (async () => {
      try { install = await profileInstall(profileDir, pluginDir, getManager()); }
      catch { install = null; }
      try {
        release = await findRelease();
        checkAfter = now() + CHECK_MS;
      } catch {
        release = null;
        checkAfter = now() + RETRY_MS;
      }
      return snapshot();
    })().finally(() => { checking = null; });
    return checking;
  }

  async function update() {
    if (applying || disposed) return;
    const target = release;
    if (!snapshot().available) return;
    updating = true;
    problem = null;
    const operation = (async () => {
      try {
        const source = await profileInstall(profileDir, pluginDir, getManager());
        if (!source) throw refusal("unsupported");
        const loaded = await readManifest(pluginDir);
        if (loaded.version !== version) {
          if (newer(loaded.version, version)) { installed = { version: loaded.version, restart: true }; return; }
          throw refusal("unsafe-checkout");
        }
        const { sha } = await github(`/commits/${target.tag}`);
        if (typeof sha !== "string" || !COMMIT.test(sha)) throw refusal("release-invalid");
        if (disposed) return;
        if (source.kind === "checkout") {
          await updateCheckout(source.dir, target, sha, runGit);
          installed = { version: target.version, restart: true };
        } else {
          const manifest = await github(`/contents/package.json?ref=${sha}`, { accept: RAW_JSON });
          if (manifest.name !== NAME || manifest.version !== target.version || !manifest.dsh?.bundle) {
            throw refusal("release-invalid");
          }
          if (disposed) return;
          const restart = await updateManaged(source.manager, target, sha);
          installed = { version: target.version, restart };
        }
      } catch (error) {
        problem = error.updateCode || "update-failed";
      }
    })();
    applying = operation;
    await operation;
    applying = null;
    updating = false;
  }

  async function setAutoUpdate(enabled) {
    await ready;
    const temp = `${prefs}.${randomUUID()}`;
    const write = (changing || Promise.resolve()).catch(() => {}).then(async () => {
      try {
        await writeFile(temp, JSON.stringify({ autoUpdate: enabled }), { flag: "wx", mode: 0o600 });
        await rename(temp, prefs);
        autoUpdate = enabled;
      } finally {
        await rm(temp, { force: true }).catch(() => {});
      }
    });
    changing = write;
    try { await write; } finally { if (changing === write) changing = null; }
  }

  async function tick() {
    await ready;
    if (!autoUpdate || disposed) return;
    await check();
    if (autoUpdate && snapshot().available && install && (!attempted ||
        attempted.tag !== release.tag || now() - attempted.at >= CHECK_MS)) {
      attempted = { tag: release.tag, at: now() };
      await update();
    }
  }

  return { check, snapshot, update, setAutoUpdate, tick, dispose: () => { disposed = true; } };
}

export function registerPluginUpdate(ctx, options) {
  const updater = createPluginUpdater(options);
  ctx.connection.fetch.register({
    path: PLUGIN_UPDATE_PATH,
    methods: ["GET", "POST"],
    requestBody: "buffered",
    async fetch(request) {
      const respond = (body, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });
      if (request.method === "GET") return respond(await updater.check());
      if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
        return respond({ error: "invalid-request" }, 400);
      }
      const body = await request.json().catch(() => null);
      if (typeof body?.autoUpdate === "boolean") {
        try { await updater.setAutoUpdate(body.autoUpdate); }
        catch { return respond({ error: "save-failed" }, 500); }
        if (body.autoUpdate) void updater.tick();
      } else if (body?.update === true) {
        void updater.update();
      } else {
        return respond({ error: "invalid-request" }, 400);
      }
      return respond(updater.snapshot());
    },
  });
  ctx.effect(() => {
    const start = setTimeout(() => { void updater.tick(); }, 15_000);
    const timer = setInterval(() => { void updater.tick(); }, RETRY_MS);
    start.unref();
    timer.unref();
    return () => {
      clearTimeout(start);
      clearInterval(timer);
      updater.dispose();
    };
  }, "yuremote: plugin update scheduler");
}
