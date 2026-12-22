import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const config = {
  repository: "ttokutake/weather-forecast",
  expected: {
    branch_includes: ["main"],
    branch_excludes: [],
    path_includes: ["*"],
    path_excludes: [],
    root_directory: "/",
    build_caching_enabled: true,
    build_command: "pnpm build",
    deploy_command: "npx wrangler deploy",
    previews_enabled: false,
  },
};

import {
  check as checkImpl,
  pushBaseline,
  validConfiguration,
} from "./check-workers-builds.mjs";

const check = (env, req, apply, loadBaseline) =>
  checkImpl(env, req, apply, loadBaseline, config);
test("an unenrolled weather baseline never makes a request", async () => {
  const enrolled = { ...config, expected: null };
  assert.equal(
    (await checkImpl({}, () => assert.fail(), false, undefined, enrolled)).code,
    2,
  );
});
test("candidate data must have the expected scope and typed fields", () => {
  assert.equal(validConfiguration(config), true);
  assert.equal(
    validConfiguration({ ...config, repository: "other/repo" }),
    false,
  );
  assert.equal(validConfiguration({ ...config, expected: {} }), false);
});

const tag = "a".repeat(32);
const env = {
  CLOUDFLARE_ACCOUNT_ID: "b".repeat(32),
  CLOUDFLARE_WORKER_TAG: tag,
  CLOUDFLARE_API_TOKEN: "fixture",
};
const legacy = structuredClone(config);
delete legacy.expected.previews_enabled;
const workerUrl = `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/builds/workers/${tag}`;
function fixture() {
  return {
    success: true,
    result: [
      {
        ...structuredClone(legacy.expected),
        external_script_id: tag,
        trigger_uuid: "12345678-1234-1234-1234-123456789abc",
        trigger_name: tag,
        repo_connection: {
          provider_type: "github",
          provider_account_name: "ttokutake",
          repo_name: "weather-forecast",
        },
      },
    ],
  };
}

test("uses a scoped read and compares nine fields", async () => {
  const result = await check(env, (url, options) => {
    assert.equal(options.method ?? "GET", "GET");
    assert.equal(options.redirect, "error");
    assert.ok(options.signal instanceof AbortSignal);
    if (url === workerUrl) return Response.json(workerSettings(false));
    assert.equal(url, `${workerUrl}/triggers`);
    return Response.json(fixture());
  });
  assert.deepEqual(result, {
    code: 0,
    message: "match: 9 fields; previews_enabled=false",
  });
});

test("only field names appear in drift output", async () => {
  const payload = fixture();
  Object.assign(payload.result[0], {
    branch_includes: ["release"],
    deploy_command: "private fixture",
  });
  assert.deepEqual(
    await check(env, (url) =>
      Response.json(url === workerUrl ? workerSettings(false) : payload),
    ),
    {
      code: 1,
      message: "drift: branch_includes, deploy_command",
    },
  );
});

for (const [name, change] of Object.entries({
  owner: (p) => {
    p.result[0].repo_connection.provider_account_name = "other";
  },
  repository: (p) => {
    p.result[0].repo_connection.repo_name = "other";
  },
  tag: (p) => {
    p.result[0].external_script_id = "other";
  },
  trigger: (p) => {
    p.result[0].trigger_name = "other";
  },
  deleted: (p) => {
    p.result[0].deleted_on = "today";
  },
  ambiguous: (p) => {
    p.result.push(p.result[0]);
  },
  type: (p) => {
    p.result[0].build_caching_enabled = 1;
  },
  missing: (p) => {
    delete p.result[0].path_excludes;
  },
  pagination: (p) => {
    p.result_info = { total_pages: 2 };
  },
  partial: (p) => {
    p.result_info = { total_count: 2 };
  },
  failed: (p) => {
    p.success = false;
  },
})) {
  test(`indeterminate: ${name}`, async () => {
    const payload = fixture();
    change(payload);
    assert.equal(
      (
        await check(env, (url) =>
          Response.json(url === workerUrl ? workerSettings(false) : payload),
        )
      ).code,
      2,
    );
  });
}

for (const [name, request] of Object.entries({
  redirect: () => new Response(null, { status: 302 }),
  transport: () => {
    throw new Error("private fixture");
  },
  timeout: () => {
    throw new DOMException("private fixture", "TimeoutError");
  },
  forbidden: () => new Response("private fixture", { status: 403 }),
  malformed: () => new Response("private fixture"),
})) {
  test(name, async () =>
    assert.deepEqual(await check(env, request), {
      code: 2,
      message:
        "indeterminate: " +
        {
          redirect: "HTTP 302",
          forbidden: "HTTP 403",
          timeout: "timeout",
          transport: "request or response error",
          malformed: "invalid JSON",
        }[name],
    }),
  );
}

for (const mode of [
  "patch",
  "noop",
  "disabled",
  "bad-id",
  "replaced-before",
  "replaced-after",
  "denied",
  "unconfirmed",
  "unrelated",
  "third",
  "invalid-baseline",
  "restore",
]) {
  test(`apply: ${mode}`, async () => {
    const payload = fixture();
    const id = "12345678-1234-1234-1234-123456789abc";
    payload.result[0].trigger_uuid = mode === "bad-id" ? "../other" : id;
    if (mode !== "noop") payload.result[0].root_directory = "/old";
    const baseline = structuredClone(config);
    baseline.expected.root_directory = "/old";
    if (mode === "unrelated") payload.result[0].deploy_command = "other";
    if (mode === "third") payload.result[0].root_directory = "/third";
    if (mode === "invalid-baseline") delete baseline.expected.path_includes;
    if (mode === "restore") {
      baseline.expected.path_excludes = ["unused.txt"];
      payload.result[0].path_excludes = ["unused.txt"];
      payload.result[0].root_directory = config.expected.root_directory;
    }
    const methods = [];
    const result = await check(
      {
        ...env,
        BUILDS_EVENT_NAME: mode === "disabled" ? "workflow_dispatch" : "push",
        BUILDS_TRIGGER_UUID:
          mode === "replaced-before"
            ? "00000000-1111-2222-3333-444444444444"
            : id,
        BUILDS_REF_PROTECTED: "true",
        BUILDS_JOB: "apply",
        BUILDS_REF: "refs/heads/main",
        BUILDS_WORKFLOW_REF:
          "ttokutake/weather-forecast/.github/workflows/builds-apply.yml@refs/heads/main",
      },
      async (url, options) => {
        methods.push(options.method ?? "GET");
        if (url === workerUrl && options.method === "GET")
          return Response.json(workerSettings(false));
        if (options.method !== "PATCH") return Response.json(payload);
        assert.equal(
          url,
          `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/builds/triggers/${id}`,
        );
        assert.deepEqual(
          JSON.parse(options.body),
          mode === "restore"
            ? { path_excludes: config.expected.path_excludes }
            : {
                root_directory: config.expected.root_directory,
              },
        );
        assert.equal(options.redirect, "error");
        if (mode === "denied") return new Response(null, { status: 403 });
        if (mode === "restore")
          payload.result[0].path_excludes = config.expected.path_excludes;
        if (mode === "replaced-after")
          payload.result[0].trigger_uuid =
            "00000000-1111-2222-3333-444444444444";
        if (mode === "patch" || mode === "replaced-after")
          payload.result[0].root_directory = config.expected.root_directory;
        return Response.json({ success: true });
      },
      true,
      () => baseline,
    );
    const expected = {
      unrelated: [2, "GET GET"],
      third: [2, "GET GET"],
      "invalid-baseline": [2, ""],
      restore: [0, "GET GET PATCH GET GET"],
      patch: [0, "GET GET PATCH GET GET"],
      noop: [0, "GET GET"],
      disabled: [2, ""],
      "bad-id": [2, "GET"],
      "replaced-before": [2, "GET"],
      "replaced-after": [2, "GET GET PATCH GET"],
      denied: [2, "GET GET PATCH"],
      unconfirmed: [1, "GET GET PATCH GET GET"],
    };
    assert.deepEqual([result.code, methods.join(" ")], expected[mode]);
  });
}

const empty = { repository: config.repository, expected: null };
const noTag = { ...env, CLOUDFLARE_WORKER_TAG: "" };

function discovery(change = () => {}) {
  const scripts = {
    success: true,
    result: [
      { id: "unrelated", tag: "c".repeat(32) },
      { id: "weather-forecast", tag },
    ],
  };
  const triggers = fixture();
  Object.assign(triggers.result[0], {
    build_token_uuid: "not public",
    environment_variables: { private: "must not print" },
  });
  change(scripts, triggers);
  const calls = [];
  const request = (url, options) => {
    calls.push([url, options.method, options.redirect]);
    if (url === workerUrl) return Response.json(workerSettings(false));
    return Response.json(calls.length === 1 ? scripts : triggers);
  };
  return { calls, request };
}

test("resolve the named Worker without logging any live values", async () => {
  const { request, calls } = discovery();
  const result = await checkImpl(noTag, request, false, undefined, config);
  assert.deepEqual(result, {
    code: 0,
    message: "match: 9 fields; previews_enabled=false",
  });
  const base = `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/`;
  assert.deepEqual(calls, [
    [`${base}workers/scripts`, "GET", "error"],
    [`${base}builds/workers/${tag}/triggers`, "GET", "error"],
    [workerUrl, "GET", "error"],
  ]);
});

for (const [name, change] of Object.entries({
  absent: (s) => {
    s.result.pop();
  },
  duplicate: (s) => {
    s.result.push(s.result[1]);
  },
  partial: (s) => {
    s.result_info = { total_pages: 2 };
  },
  badTag: (s) => {
    s.result[1].tag = "../private";
  },
  failed: (s) => {
    s.errors = [{ message: "private" }];
  },
  deletedConnection: (_, t) => {
    t.result[0].repo_connection.deleted_on = "yesterday";
  },
  ambiguous: (_, t) => {
    t.result.push(t.result[0]);
  },
  otherRepo: (_, t) => {
    t.result[0].repo_connection.repo_name = "other";
  },
  missing: (_, t) => {
    delete t.result[0].build_caching_enabled;
  },
})) {
  test(`discovery refuses ${name} without disclosing data`, async () => {
    const { request, calls } = discovery(change);
    const result = await checkImpl(noTag, request, false, undefined, config);
    assert.equal(result.code, 2);
    assert.equal(result.update, undefined);
    assert.doesNotMatch(result.message, /private|expected|not public/);
    assert.ok(calls.every(([, method]) => method === "GET"));
  });
}

test("drift reports field names without logging live commands or patterns", async () => {
  const { request } = discovery((_, t) => {
    t.result[0].deploy_command = "private";
    t.result[0].path_excludes = ["private"];
  });
  assert.deepEqual(await checkImpl(noTag, request, false, undefined, config), {
    code: 1,
    message: "drift: path_excludes, deploy_command",
  });
});

test("returning to null cannot trigger discovery", async () => {
  const { request, calls } = discovery();
  const result = await checkImpl(noTag, request, false, () => config, empty, {
    plan: true,
  });
  assert.equal(result.code, 2);
  assert.deepEqual(calls, []);
});

const changed = structuredClone(config);
changed.expected.build_caching_enabled = false;
for (const [label, proposal, status] of [
  ["match", config, 0],
  ["mismatch", changed, 2],
  [
    "enable",
    { ...config, expected: { ...config.expected, previews_enabled: true } },
    2,
  ],
]) {
  test(`first registration ${label}: push cannot request apply`, async () => {
    const plan = await checkImpl(
      noTag,
      discovery().request,
      false,
      () => legacy,
      proposal,
      { plan: true },
    );
    assert.equal(plan.code, status);
    assert.equal(plan.update, undefined);
  });
}

test("a missing previous declaration cannot trigger a plan", async () => {
  const { request, calls } = discovery();
  const result = await checkImpl(noTag, request, false, () => null, changed, {
    plan: true,
  });
  assert.equal(result.code, 2);
  assert.equal(result.update, undefined);
  assert.deepEqual(calls, []);
});

test("PR reports proposed fields separately from unexpected production drift", async () => {
  const read = (url) =>
    Response.json(url === workerUrl ? workerSettings(false) : fixture());
  const proposal = await checkImpl(env, read, false, undefined, config, {
    candidate: changed,
  });
  assert.deepEqual(proposal, {
    code: 0,
    message:
      "live/main: match; main/PR: build_caching_enabled; live/PR: build_caching_enabled",
  });
  const drift = await checkImpl(env, read, false, undefined, changed, {
    candidate: config,
  });
  assert.equal(drift.code, 1);
  assert.match(drift.message, /live\/main: build_caching_enabled/);
});

test("plan requests apply only for changes from a verified previous declaration", async () => {
  const { request, calls } = discovery();
  const result = await checkImpl(noTag, request, false, () => config, changed, {
    plan: true,
  });
  assert.deepEqual(result.update, {
    account: env.CLOUDFLARE_ACCOUNT_ID,
    tag,
    trigger: fixture().result[0].trigger_uuid,
  });
  assert.deepEqual(
    calls.map(([, method]) => method),
    ["GET", "GET", "GET"],
  );
  const drift = await checkImpl(
    env,
    (url) =>
      Response.json(url === workerUrl ? workerSettings(false) : fixture()),
    false,
    () => changed,
    changed,
    { plan: true },
  );
  assert.equal(drift.code, 2);
  assert.equal(drift.update, undefined);
});

test("plan reads the preceding declaration and skips unchanged settings", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "weather-builds-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) =>
    execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  git("init", "-q", "-b", "main");
  const commit = (file, data) => {
    writeFileSync(join(cwd, file), JSON.stringify(data));
    git("add", file);
    git(
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "-qm",
      "fixture",
    );
    return git("rev-parse", "HEAD");
  };
  const path = "infra/workers-builds/workers-builds.json";
  const baseline = (before, after) =>
    pushBaseline({ BUILDS_BEFORE_SHA: before, GITHUB_SHA: after }, cwd);
  mkdirSync(join(cwd, "infra/workers-builds"), { recursive: true });
  const initial = commit(path, config);
  const unchanged = commit("other.json", {});
  const calls = [];
  const result = await checkImpl(
    env,
    (url, options) => {
      calls.push(options.method);
      return Response.json(
        url === workerUrl ? workerSettings(false) : fixture(),
      );
    },
    false,
    () => baseline(initial, unchanged),
    config,
    { plan: true },
  );
  assert.deepEqual(result, {
    code: 0,
    message: "match: 9 fields; previews_enabled=false",
  });
  assert.deepEqual(calls, ["GET", "GET"]);
  const edited = commit(path, changed);
  assert.throws(() => baseline(initial, unchanged));
  assert.deepEqual(baseline(unchanged, edited), config);
  const restored = commit(path, config);
  assert.deepEqual(baseline(edited, restored), changed);
  const invalid = commit(path, null);
  const repaired = commit(path, config);
  assert.throws(() => baseline(invalid, repaired));
});

function workerSettings(enabled) {
  return {
    success: true,
    result: {
      script_tag: tag,
      git_repository: fixture().result[0].repo_connection,
      previews_enabled: enabled,
      production_settings: { environment_variables: { value: "private" } },
    },
  };
}

for (const [label, value] of Object.entries({
  disabled: false,
  enabled: true,
  missing: undefined,
  invalid: "false",
  forbidden: 403,
  wrongRepo: false,
  wrongTag: false,
  stale: false,
  combined: false,
  failed: false,
})) {
  test(`register previews read-only: ${label}`, async () => {
    const proposal = structuredClone(config);
    const payload = fixture();
    const settings = workerSettings(value);
    if (label === "wrongRepo")
      settings.result.git_repository.repo_name = "other";
    if (label === "wrongTag") settings.result.script_tag = "c".repeat(32);
    if (label === "failed") settings.errors = [{ message: "private" }];
    if (label === "stale") payload.result[0].build_command = "private";
    if (label === "combined") proposal.expected.build_command = "private";
    const calls = [];
    const result = await checkImpl(
      env,
      (url, options) => {
        calls.push([url, options.method, options.redirect]);
        if (url.endsWith("/triggers")) return Response.json(payload);
        if (value === 403) return new Response("private", { status: 403 });
        return Response.json(settings);
      },
      false,
      () => legacy,
      proposal,
      { plan: true },
    );
    assert.equal(result.code, label === "disabled" ? 0 : 2);
    assert.doesNotMatch(result.message, /private|fixture/);
    assert.equal(result.update, undefined);
    assert.ok(
      calls.every(
        ([, method, redirect]) => method === "GET" && redirect === "error",
      ),
    );
    if (label === "disabled") {
      assert.equal(calls.length, 2);
      assert.equal(calls[1][0], workerUrl);
    }
  });
}

const enabledConfig = structuredClone(config);
enabledConfig.expected.previews_enabled = true;
test("PR checks live previews against main independently of the proposal", async () => {
  const read = (url) =>
    Response.json(url === workerUrl ? workerSettings(false) : fixture());
  for (const [main, candidate, code] of [
    [config, enabledConfig, 0],
    [enabledConfig, config, 1],
    [config, legacy, 2],
  ]) {
    const result = await checkImpl(env, read, false, undefined, main, {
      candidate,
    });
    assert.equal(result.code, code);
    if (code !== 2) assert.match(result.message, /main\/PR: previews_enabled/);
    assert.doesNotMatch(result.message, /private/);
  }
});

for (const mode of [
  "disable",
  "enable",
  "both",
  "unverified",
  "denied",
  "unexpected",
  "legacy",
  "noop",
  "partial",
  "ambiguous",
  "unchanged-field-drift",
]) {
  test(`apply preview settings: ${mode}`, async () => {
    const target = mode === "enable" ? enabledConfig : config;
    const baseline = structuredClone(
      mode === "enable" ? config : enabledConfig,
    );
    if (mode === "unchanged-field-drift")
      baseline.expected.previews_enabled = false;
    const triggers = fixture();
    const settings = workerSettings(mode !== "enable" && mode !== "noop");
    const both = mode === "both" || mode === "partial";
    if (both) baseline.expected.build_caching_enabled = false;
    if (both || mode === "unexpected")
      triggers.result[0].build_caching_enabled = false;
    const id = triggers.result[0].trigger_uuid;
    const context = {
      ...env,
      BUILDS_EVENT_NAME: "push",
      BUILDS_TRIGGER_UUID: id,
      BUILDS_REF_PROTECTED: "true",
      BUILDS_JOB: "apply",
      BUILDS_REF: "refs/heads/main",
      BUILDS_WORKFLOW_REF:
        "ttokutake/weather-forecast/.github/workflows/builds-apply.yml@refs/heads/main",
    };
    const writes = [];
    const request = (url, options) => {
      if (options.method === "GET")
        return Response.json(url === workerUrl ? settings : triggers);
      writes.push([url, options.method, JSON.parse(options.body)]);
      if (mode === "denied") return new Response("private", { status: 403 });
      if (mode === "ambiguous")
        return Response.json({
          success: true,
          errors: [{ message: "private" }],
        });
      if (mode !== "unverified" && mode !== "partial")
        Object.assign(
          url === workerUrl ? settings.result : triggers.result[0],
          JSON.parse(options.body),
        );
      return Response.json({ success: true });
    };
    const before = () => (mode === "legacy" ? legacy : baseline);
    const plan = await checkImpl(env, request, false, before, target, {
      plan: true,
    });
    assert.deepEqual(writes, []);
    const refused = ["unexpected", "legacy", "unchanged-field-drift"].includes(
      mode,
    );
    assert.equal(plan.code, refused ? 2 : 0);
    assert.equal(Boolean(plan.update), !refused && mode !== "noop");
    const result = await checkImpl(context, request, true, before, target);
    const expected = [];
    if (both)
      expected.push([
        `https://api.cloudflare.com/client/v4/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/builds/triggers/${id}`,
        "PATCH",
        { build_caching_enabled: true },
      ]);
    if (!refused && mode !== "noop" && mode !== "partial")
      expected.push([
        workerUrl,
        "PATCH",
        { previews_enabled: mode === "enable" },
      ]);
    assert.deepEqual(writes, expected);
    assert.equal(
      result.code,
      refused || mode === "denied" || mode === "ambiguous"
        ? 2
        : mode === "unverified" || mode === "partial"
          ? 1
          : 0,
    );
    assert.doesNotMatch(result.message, /private|fixture/);
  });
}
