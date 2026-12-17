import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import repositoryConfig from "../workers-builds.json" with { type: "json" };

const repository = "ttokutake/weather-forecast";
const fields = {
  branch_includes: "patterns",
  branch_excludes: "patterns",
  path_includes: "patterns",
  path_excludes: "patterns",
  root_directory: "string",
  build_caching_enabled: "boolean",
  build_command: "string",
  deploy_command: "string",
};

function valid(value, type) {
  return type === "patterns"
    ? Array.isArray(value) && value.every((item) => typeof item === "string")
    : typeof value === type;
}

export function validConfiguration(candidate) {
  return (
    candidate?.repository === repository &&
    candidate.expected != null &&
    typeof candidate.expected === "object" &&
    !Array.isArray(candidate.expected) &&
    Object.keys(candidate.expected).length === Object.keys(fields).length &&
    Object.entries(fields).every(([key, type]) =>
      valid(candidate.expected[key], type),
    )
  );
}

function complete(page, count) {
  if (page === undefined) return true;
  if (!page || typeof page !== "object" || Array.isArray(page)) return false;
  return (
    (page.page === undefined || page.page === 1) &&
    (page.total_pages === undefined || page.total_pages === 1) &&
    (page.count === undefined || page.count === count) &&
    (page.total_count === undefined || page.total_count === count) &&
    (page.total_pages === 1 ||
      page.total_count === count ||
      (Number.isInteger(page.per_page) && page.per_page > count))
  );
}

function pushBaseline(env) {
  const before = env.BUILDS_BEFORE_SHA;
  const after = env.GITHUB_SHA;
  if (
    ![before, after].every(
      (sha) =>
        typeof sha === "string" &&
        /^[0-9a-f]{40}$/.test(sha) &&
        !/^0+$/.test(sha),
    ) ||
    before === after
  )
    throw new Error();
  const git = (...args) =>
    execFileSync("git", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  if (git("rev-parse", "HEAD").trim() !== after) throw new Error();
  git("merge-base", "--is-ancestor", before, after);
  if (!git("ls-tree", before, "--", "workers-builds.json")) return null;
  const previous = JSON.parse(git("show", `${before}:workers-builds.json`));
  if (previous === null) throw new Error();
  return previous;
}

const identifier = /^[a-f0-9]{32}$/;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const unknown = (reason) => ({ code: 2, message: `indeterminate: ${reason}` });
const httpError = (status) =>
  unknown(
    Number.isInteger(status) && status >= 100 && status <= 599
      ? `HTTP ${status}`
      : "invalid response",
  );

async function list(request, account, token, path) {
  const response = await request(
    `https://api.cloudflare.com/client/v4/accounts/${account}/${path}`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    },
  );
  if (response.status !== 200) return httpError(response.status);
  const { success, result, result_info, errors } = await response.json();
  if (
    success !== true ||
    !Array.isArray(result) ||
    (errors !== undefined && (!Array.isArray(errors) || errors.length)) ||
    !complete(result_info, result.length)
  )
    return unknown("invalid or incomplete response");
  return result;
}

// Never print arbitrary shell commands or patterns in public Actions logs.
// This allowlist only filters observed values. It supplies no defaults.
function publishable(actual) {
  return (
    isDeepStrictEqual(actual.branch_includes, ["main"]) &&
    actual.branch_excludes.length === 0 &&
    (actual.path_includes.length === 0 ||
      isDeepStrictEqual(actual.path_includes, ["*"])) &&
    actual.path_excludes.length === 0 &&
    ["", ".", "/", "./"].includes(actual.root_directory) &&
    ["pnpm build", "pnpm run build"].includes(actual.build_command) &&
    [
      "npx wrangler deploy",
      "pnpm exec wrangler deploy",
      "pnpm wrangler deploy",
    ].includes(actual.deploy_command)
  );
}

function differences(left, right) {
  return Object.keys(fields).filter(
    (key) => !isDeepStrictEqual(left[key], right[key]),
  );
}

export async function check(
  env,
  request = fetch,
  apply = false,
  loadBaseline = pushBaseline,
  config = repositoryConfig,
  { plan = false, candidate, verifyId } = {},
) {
  const enrolling =
    config?.repository === repository && config.expected === null;
  const pr = candidate !== undefined;
  if (pr && !validConfiguration(candidate))
    return unknown("invalid proposed production configuration");
  if (enrolling && (apply || (!plan && !pr)))
    return unknown("production baseline not enrolled");
  if (!enrolling && !validConfiguration(config))
    return unknown("invalid production configuration");
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = env;
  let tag = env.CLOUDFLARE_WORKER_TAG;
  if (
    typeof account !== "string" ||
    !identifier.test(account) ||
    !token ||
    (tag && (typeof tag !== "string" || !identifier.test(tag))) ||
    (apply && !tag)
  )
    return unknown("invalid input");
  if (
    apply &&
    (plan ||
      pr ||
      env.BUILDS_EVENT_NAME !== "push" ||
      env.BUILDS_REF_PROTECTED !== "true" ||
      env.BUILDS_JOB !== "apply" ||
      env.BUILDS_WORKFLOW_REF !==
        "ttokutake/weather-forecast/.github/workflows/builds-apply.yml@refs/heads/main" ||
      env.BUILDS_REF !== "refs/heads/main")
  )
    return unknown("untrusted apply context");
  try {
    const baseline = apply || plan ? loadBaseline(env) : null;
    if (enrolling && plan && baseline !== null)
      return unknown("baseline removal refused");
    const registered = validConfiguration(baseline);
    if (apply && !registered) return unknown("invalid baseline");
    if (
      plan &&
      baseline !== null &&
      !registered &&
      !(baseline.repository === repository && baseline.expected === null)
    )
      return unknown("invalid baseline");

    if (enrolling || !tag) {
      const scripts = await list(request, account, token, "workers/scripts");
      if (!Array.isArray(scripts)) return scripts;
      const targets = scripts.filter(
        (row) => row.id === "weather-forecast" && row.deleted_on == null,
      );
      const found = targets[0]?.tag;
      if (
        targets.length !== 1 ||
        typeof found !== "string" ||
        !identifier.test(found) ||
        (tag && tag !== found)
      )
        return unknown("worker mismatch");
      tag = found;
    }
    const triggers = await list(
      request,
      account,
      token,
      `builds/workers/${tag}/triggers`,
    );
    if (!Array.isArray(triggers)) return triggers;
    const matches = triggers.filter((row) => {
      const repo = row.repo_connection;
      return (
        row.deleted_on == null &&
        row.external_script_id === tag &&
        row.trigger_name === tag &&
        repo?.deleted_on == null &&
        repo?.provider_type === "github" &&
        `${repo.provider_account_name}/${repo.repo_name}` === repository
      );
    });
    if (matches.length !== 1) return unknown("target mismatch");
    const id = matches[0].trigger_uuid;
    if (
      (apply && env.BUILDS_TRIGGER_UUID !== id) ||
      typeof id !== "string" ||
      !uuid.test(id) ||
      (verifyId && verifyId !== id)
    )
      return unknown("invalid trigger identity");
    const actual = Object.fromEntries(
      Object.keys(fields).map((key) => [key, matches[0][key]]),
    );
    if (!validConfiguration({ repository, expected: actual }))
      return unknown("invalid live settings");
    if (enrolling && !publishable(actual))
      return unknown("settings outside public allowlist");
    if (enrolling && plan) {
      return { code: 0, message: JSON.stringify({ expected: actual }) };
    }
    const expected = enrolling ? candidate.expected : config.expected;
    const drift = differences(actual, expected);
    if (pr) {
      if (enrolling)
        return drift.length
          ? { code: 1, message: `enrollment mismatch: ${drift.join(", ")}` }
          : { code: 0, message: "enrollment matches live settings" };
      const proposal = differences(config.expected, candidate.expected);
      const liveProposal = differences(actual, candidate.expected);
      return {
        code: drift.length ? 1 : 0,
        message: `live/main: ${drift.join(", ") || "match"}; main/PR: ${proposal.join(", ") || "match"}; live/PR: ${liveProposal.join(", ") || "match"}`,
      };
    }
    if (plan && !registered && drift.length)
      return unknown("initial registration must match production");
    if (
      (apply || plan) &&
      drift.some(
        (field) => !isDeepStrictEqual(baseline.expected[field], actual[field]),
      )
    )
      return unknown("unexpected drift");
    if (plan && drift.length)
      return {
        code: 0,
        message: `plan: ${drift.join(", ")}`,
        update: { account, tag, trigger: id },
      };
    if (apply && drift.length) {
      const patch = Object.fromEntries(
        drift.map((field) => [field, config.expected[field]]),
      );
      const updated = await request(
        `https://api.cloudflare.com/client/v4/accounts/${account}/builds/triggers/${id}`,
        {
          method: "PATCH",
          redirect: "error",
          signal: AbortSignal.timeout(20000),
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(patch),
        },
      );
      if (updated.status !== 200) return httpError(updated.status);
      if ((await updated.json()).success !== true)
        return unknown("invalid response or configuration");
      const verified = await check(env, request, false, undefined, config, {
        verifyId: id,
      });
      if (verified.code === 0)
        verified.message = `applied: ${drift.join(", ")}; ${verified.message}`;
      return verified;
    }
    return drift.length
      ? { code: 1, message: `drift: ${drift.join(", ")}` }
      : { code: 0, message: "match: 8 fields" };
  } catch (error) {
    if (error?.name === "TimeoutError") return unknown("timeout");
    if (error instanceof SyntaxError) return unknown("invalid JSON");
    return unknown("request or response error");
  }
}

if (import.meta.main) {
  const [flag, path, extra] = process.argv.slice(2);
  let result;
  try {
    if (flag === "--pr-config" && path && !extra) {
      const candidate = JSON.parse(readFileSync(path, "utf8"));
      result = await check(
        process.env,
        fetch,
        false,
        pushBaseline,
        repositoryConfig,
        { candidate },
      );
    } else if (flag === "--plan" && path === undefined) {
      result = await check(
        process.env,
        fetch,
        false,
        pushBaseline,
        repositoryConfig,
        { plan: true },
      );
      if (result.update) {
        const { account, tag, trigger } = result.update;
        appendFileSync(
          process.env.GITHUB_OUTPUT,
          `account=${account}\ntag=${tag}\ntrigger=${trigger}\ndrift=true\n`,
        );
      }
    } else if (
      flag === undefined ||
      (flag === "--apply" && path === undefined)
    ) {
      result = await check(process.env, fetch, flag === "--apply");
    }
  } catch {
    result = {
      code: 2,
      message: "cannot read configuration or write plan outputs",
    };
  }
  const { code, message } = result ?? { code: 2, message: "invalid arguments" };
  console.log(message);
  process.exitCode = code;
}
