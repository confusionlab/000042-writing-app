#!/usr/bin/env node

import fs from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import { spawnSync } from "node:child_process";

const COMMANDS = new Set(["plan", "apply"]);
const TARGETS = new Set(["dev", "prod", "all"]);
const SERVICES = ["local", "convex", "vercel", "clerk"];

async function main() {
  const { command, target, services } = parseArgs(process.argv.slice(2));
  const rootDir = process.cwd();
  const configPath = path.join(rootDir, "platform", "unified.config.json");
  const config = JSON.parse(await fs.readFile(configPath, "utf8"));
  const values = resolveValueMap(config.values ?? {});
  const context = {
    command,
    target,
    rootDir,
    services,
    values,
    config,
    results: {
      actions: [],
      skipped: [],
      warnings: [],
      manual: [],
    },
  };

  const applicableManualItems = getApplicableManualItems(config.manualRequired, target, services);
  context.results.manual = applicableManualItems;

  const blockingManualItems = applicableManualItems.filter(
    (item) => item.blocking && !item.done,
  );

  if (command === "apply" && blockingManualItems.length > 0) {
    printSummary(context);
    console.error("");
    console.error("Blocking manual steps must be completed before apply:");
    for (const item of blockingManualItems) {
      console.error(`- ${item.id}: ${item.title}`);
    }
    process.exit(1);
  }

  if (services.includes("local")) {
    await syncLocalEnv(context);
  }

  if (services.includes("convex")) {
    await syncConvex(context);
  }

  if (services.includes("vercel")) {
    await syncVercel(context);
  }

  if (services.includes("clerk")) {
    await syncClerk(context);
  }

  printSummary(context);
}

function parseArgs(argv) {
  const [command, ...rest] = argv;
  if (!COMMANDS.has(command)) {
    exitWithUsage(`Expected first argument to be one of: ${[...COMMANDS].join(", ")}`);
  }

  let target = "all";
  let services = [...SERVICES];

  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];
    if (arg === "--target") {
      const value = rest[index + 1];
      if (!TARGETS.has(value)) {
        exitWithUsage(`Invalid --target value: ${value ?? "<missing>"}`);
      }
      target = value;
      index += 1;
      continue;
    }

    if (arg === "--services") {
      const value = rest[index + 1];
      if (!value) {
        exitWithUsage("Missing --services value");
      }
      services = value
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);
      const invalid = services.filter((service) => !SERVICES.includes(service));
      if (invalid.length > 0) {
        exitWithUsage(`Invalid services: ${invalid.join(", ")}`);
      }
      index += 1;
      continue;
    }

    exitWithUsage(`Unknown argument: ${arg}`);
  }

  return { command, target, services };
}

function exitWithUsage(message) {
  console.error(message);
  console.error(
    "Usage: node scripts/platform-sync.mjs <plan|apply> [--target dev|prod|all] [--services local,convex,vercel,clerk]",
  );
  process.exit(1);
}

function getApplicableManualItems(items = [], target, services) {
  const targetScope = target === "all" ? new Set(["dev", "prod", "all"]) : new Set([target, "all"]);
  return items.filter((item) => {
    const appliesTo = Array.isArray(item.appliesTo) && item.appliesTo.length > 0 ? item.appliesTo : ["all"];
    const itemServices = item.service ? [item.service] : SERVICES;
    return appliesTo.some((entry) => targetScope.has(entry)) && itemServices.some((service) => services.includes(service));
  });
}

function getDevTargets(target) {
  if (target === "dev") {
    return ["dev"];
  }
  if (target === "prod") {
    return ["prod"];
  }
  return ["dev", "prod"];
}

function getVercelTargets(target) {
  if (target === "dev") {
    return ["development", "preview"];
  }
  if (target === "prod") {
    return ["production"];
  }
  return ["development", "preview", "production"];
}

function resolveNode(node, values) {
  if (typeof node === "string") {
    return node.replace(/\$\{([A-Z0-9_]+)\}/g, (_match, key) => {
      return key in values ? String(values[key] ?? "") : "";
    });
  }

  if (Array.isArray(node)) {
    return node.map((entry) => resolveNode(entry, values));
  }

  if (node && typeof node === "object") {
    return Object.fromEntries(
      Object.entries(node).map(([key, value]) => [key, resolveNode(value, values)]),
    );
  }

  return node;
}

function resolveValueMap(rawValues) {
  const resolvedValues = {};
  const resolving = new Set();

  function resolveKey(key) {
    if (key in resolvedValues) {
      return resolvedValues[key];
    }

    if (resolving.has(key)) {
      throw new Error(`Cyclic value interpolation detected for ${key}`);
    }

    resolving.add(key);
    const rawValue = rawValues[key];

    if (typeof rawValue !== "string") {
      resolvedValues[key] = rawValue;
      resolving.delete(key);
      return rawValue;
    }

    const resolvedValue = rawValue.replace(/\$\{([A-Z0-9_]+)\}/g, (_match, nestedKey) => {
      return nestedKey in rawValues ? String(resolveKey(nestedKey) ?? "") : "";
    });

    resolvedValues[key] = resolvedValue;
    resolving.delete(key);
    return resolvedValue;
  }

  for (const key of Object.keys(rawValues)) {
    resolveKey(key);
  }

  return resolvedValues;
}

function resolveEnvEntry(entry, values) {
  if (typeof entry === "string") {
    return {
      value: resolveNode(entry, values),
      sensitive: false,
    };
  }

  return {
    value: resolveNode(entry?.value ?? "", values),
    sensitive: Boolean(entry?.sensitive),
  };
}

function hasText(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function redactValue(value, sensitive) {
  if (!hasText(value)) {
    return "(empty)";
  }
  if (sensitive) {
    return "(hidden)";
  }
  return JSON.stringify(value);
}

function pushAction(context, message) {
  context.results.actions.push(message);
}

function pushSkipped(context, message) {
  context.results.skipped.push(message);
}

function pushWarning(context, message) {
  context.results.warnings.push(message);
}

function runCommand(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd,
    encoding: "utf8",
    input: options.input,
    stdio: ["pipe", "pipe", "pipe"],
    env: {
      ...process.env,
      ...(options.env ?? {}),
    },
  });

  if (result.status !== 0) {
    const stderr = result.stderr?.trim();
    const stdout = result.stdout?.trim();
    const details = stderr || stdout || "Command failed";
    throw new Error(`${command} ${args.join(" ")}: ${details}`);
  }

  return result.stdout?.trim() ?? "";
}

async function syncLocalEnv(context) {
  const entries = context.config.localEnvFiles ?? [];

  for (const entry of entries) {
    const filePath = path.resolve(context.rootDir, entry.path);
    const managedEntries = Object.entries(entry.values ?? {}).map(([key, rawValue]) => ({
      key,
      value: String(resolveNode(rawValue, context.values) ?? ""),
    }));

    if (context.command === "plan") {
      pushAction(
        context,
        `local ${path.relative(context.rootDir, filePath) || path.basename(filePath)}: ensure ${managedEntries.length} managed keys`,
      );
      continue;
    }

    await writeEnvFile(filePath, managedEntries);
    pushAction(
      context,
      `local ${path.relative(context.rootDir, filePath) || path.basename(filePath)}: wrote ${managedEntries.length} managed keys`,
    );
  }
}

async function writeEnvFile(filePath, managedEntries) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });

  let content = "";
  try {
    content = await fs.readFile(filePath, "utf8");
  } catch (error) {
    if (error?.code !== "ENOENT") {
      throw error;
    }
  }

  const managedMap = new Map(managedEntries.map((entry) => [entry.key, entry.value]));
  const seen = new Set();
  const outputLines = [];

  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/);
    if (!match) {
      outputLines.push(line);
      continue;
    }

    const key = match[1];
    if (!managedMap.has(key)) {
      outputLines.push(line);
      continue;
    }

    if (seen.has(key)) {
      continue;
    }

    outputLines.push(`${key}=${formatEnvValue(managedMap.get(key) ?? "")}`);
    seen.add(key);
  }

  if (outputLines.length > 0 && outputLines[outputLines.length - 1] !== "") {
    outputLines.push("");
  }

  for (const { key, value } of managedEntries) {
    if (seen.has(key)) {
      continue;
    }
    outputLines.push(`${key}=${formatEnvValue(value)}`);
  }

  const nextContent = `${trimTrailingEmptyLines(outputLines).join("\n")}\n`;
  await fs.writeFile(filePath, nextContent, "utf8");
}

function trimTrailingEmptyLines(lines) {
  const trimmed = [...lines];
  while (trimmed.length > 0 && trimmed[trimmed.length - 1] === "") {
    trimmed.pop();
  }
  return trimmed;
}

function formatEnvValue(value) {
  if (value === "") {
    return "";
  }

  if (/^[A-Za-z0-9_./:@+-]+$/.test(value)) {
    return value;
  }

  return JSON.stringify(value);
}

async function syncConvex(context) {
  const provider = context.config.providers?.convex;
  if (!provider?.environments) {
    pushSkipped(context, "convex: no provider config");
    return;
  }

  for (const envName of getDevTargets(context.target)) {
    const envConfig = provider.environments[envName];
    if (!envConfig?.env) {
      pushSkipped(context, `convex ${envName}: no env entries`);
      continue;
    }

    for (const [key, rawEntry] of Object.entries(envConfig.env)) {
      const resolved = resolveEnvEntry(rawEntry, context.values);
      if (!hasText(resolved.value)) {
        pushSkipped(context, `convex ${envName}: skipped ${key} because value is empty`);
        continue;
      }

      if (context.command === "plan") {
        pushAction(
          context,
          `convex ${envName}: ensure ${key} ${redactValue(resolved.value, resolved.sensitive)}`,
        );
        continue;
      }

      const args = ["convex", "env", "set", ...getConvexSelectorArgs(envConfig.selector), key];
      runCommand("pnpm", args, {
        cwd: context.rootDir,
        input: resolved.value,
      });
      pushAction(context, `convex ${envName}: synced ${key}`);
    }
  }
}

function getConvexSelectorArgs(selector = {}) {
  if (!selector?.kind || selector.kind === "default") {
    return [];
  }

  if (selector.kind === "prod") {
    return ["--prod"];
  }

  if (selector.kind === "preview-name") {
    return ["--preview-name", String(selector.value ?? "")];
  }

  if (selector.kind === "deployment-name") {
    return ["--deployment-name", String(selector.value ?? "")];
  }

  throw new Error(`Unsupported Convex selector kind: ${selector.kind}`);
}

async function syncVercel(context) {
  const provider = context.config.providers?.vercel;
  if (!provider) {
    pushSkipped(context, "vercel: no provider config");
    return;
  }

  const cwd = path.resolve(context.rootDir, resolveNode(provider.cwd ?? ".", context.values));
  const scope = resolveNode(provider.scope ?? "", context.values);
  const projectName = resolveNode(provider.projectName ?? "", context.values);
  const token = hasText(provider.token) ? resolveNode(provider.token, context.values) : "";
  const baseArgs = [
    ...(hasText(scope) ? ["--scope", scope] : []),
    ...(hasText(token) ? ["--token", token] : []),
  ];
  const projectExists = await vercelProjectExists({ cwd, scope, token, projectName });

  if (context.command === "plan") {
    if (!projectExists && provider.createIfMissing) {
      pushAction(context, `vercel: create project ${projectName}`);
    } else if (!projectExists) {
      pushWarning(context, `vercel: project ${projectName} does not exist and createIfMissing=false`);
    } else {
      pushAction(context, `vercel: project ${projectName} exists`);
    }

    if (provider.link) {
      pushAction(context, `vercel: link ${cwd} to project ${projectName}`);
    }
  } else {
    if (!projectExists) {
      if (!provider.createIfMissing) {
        throw new Error(`Vercel project ${projectName} does not exist and createIfMissing is disabled`);
      }
      runCommand("vercel", ["project", "add", projectName, ...baseArgs], { cwd });
      pushAction(context, `vercel: created project ${projectName}`);
    }

    if (provider.link) {
      runCommand("vercel", ["link", "--yes", "--project", projectName, ...baseArgs], { cwd });
      pushAction(context, `vercel: linked ${cwd} to ${projectName}`);
    }
  }

  for (const environmentName of getVercelTargets(context.target)) {
    const envConfig = provider.environments?.[environmentName];
    if (!envConfig) {
      continue;
    }

    for (const [key, rawEntry] of Object.entries(envConfig)) {
      const resolved = resolveEnvEntry(rawEntry, context.values);
      if (!hasText(resolved.value)) {
        pushSkipped(context, `vercel ${environmentName}: skipped ${key} because value is empty`);
        continue;
      }

      if (context.command === "plan") {
        pushAction(
          context,
          `vercel ${environmentName}: ensure ${key} ${redactValue(resolved.value, resolved.sensitive)}`,
        );
        continue;
      }

      const args = [
        "env",
        "add",
        key,
        environmentName,
        "--force",
        ...(resolved.sensitive ? ["--sensitive"] : []),
        ...baseArgs,
      ];
      runCommand("vercel", args, {
        cwd,
        input: `${resolved.value}\n`,
      });
      pushAction(context, `vercel ${environmentName}: synced ${key}`);
    }
  }
}

async function vercelProjectExists({ cwd, scope, token, projectName }) {
  if (!hasText(projectName)) {
    throw new Error("Vercel projectName is required");
  }

  const args = [
    "project",
    "inspect",
    projectName,
    ...(hasText(scope) ? ["--scope", scope] : []),
    ...(hasText(token) ? ["--token", token] : []),
  ];

  const result = spawnSync("vercel", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });

  if (result.status === 0) {
    return true;
  }

  const stderr = `${result.stderr ?? ""}${result.stdout ?? ""}`;
  if (stderr.includes("There is no project")) {
    return false;
  }

  throw new Error(`vercel ${args.join(" ")}: ${stderr.trim() || "Command failed"}`);
}

async function syncClerk(context) {
  const provider = context.config.providers?.clerk;
  if (!provider) {
    pushSkipped(context, "clerk: no provider config");
    return;
  }

  const rawInstances = provider.instances
    ? provider.instances
    : Object.fromEntries(getDevTargets(context.target).map((name) => [name, provider]));

  const selectedInstanceNames = new Set(getDevTargets(context.target));
  const instances = Object.entries(rawInstances).filter(([name]) => selectedInstanceNames.has(name));

  if (instances.length === 0) {
    pushSkipped(context, "clerk: no matching instances for target");
    return;
  }

  if (context.command === "plan") {
    for (const [name, rawInstance] of instances) {
      const secretKey = String(resolveNode(rawInstance.secretKey ?? "", context.values) ?? "");
      if (!hasText(secretKey)) {
        pushSkipped(context, `clerk ${name}: skipped because secretKey is empty`);
        continue;
      }

      if (rawInstance.instance) {
        pushAction(context, `clerk ${name}: ensure instance settings`);
      }

      for (const redirectUrl of resolveNode(rawInstance.redirectUrls ?? [], context.values)) {
        pushAction(context, `clerk ${name}: ensure redirect URL ${JSON.stringify(redirectUrl)}`);
      }

      for (const domain of resolveNode(rawInstance.domains ?? [], context.values)) {
        pushAction(context, `clerk ${name}: ensure domain ${domain.name}`);
      }

      for (const template of resolveNode(rawInstance.jwtTemplates ?? [], context.values)) {
        pushAction(context, `clerk ${name}: ensure JWT template ${template.name}`);
      }
    }
    return;
  }

  const { createClerkClient } = await import("@clerk/backend");

  for (const [name, rawInstance] of instances) {
    const instanceConfig = resolveNode(rawInstance, context.values);
    const secretKey = String(instanceConfig.secretKey ?? "");
    if (!hasText(secretKey)) {
      pushSkipped(context, `clerk ${name}: skipped because secretKey is empty`);
      continue;
    }

    const clerkClient = createClerkClient({ secretKey });

    if (instanceConfig.instance && Object.keys(instanceConfig.instance).length > 0) {
      await clerkClient.instance.update(instanceConfig.instance);
      pushAction(context, `clerk ${name}: synced instance settings`);
    }

    await syncClerkRedirectUrls(context, name, clerkClient, instanceConfig);
    await syncClerkDomains(context, name, clerkClient, instanceConfig);
    await syncClerkJwtTemplates(context, name, clerkClient, instanceConfig);
  }
}

async function syncClerkRedirectUrls(context, instanceName, clerkClient, instanceConfig) {
  const desiredRedirectUrls = Array.isArray(instanceConfig.redirectUrls)
    ? instanceConfig.redirectUrls.filter(hasText)
    : [];

  if (desiredRedirectUrls.length === 0) {
    return;
  }

  const existing = await clerkClient.redirectUrls.getRedirectUrlList();
  const existingByUrl = new Map(existing.data.map((entry) => [entry.url, entry]));

  for (const url of desiredRedirectUrls) {
    if (existingByUrl.has(url)) {
      pushAction(context, `clerk ${instanceName}: redirect URL already present ${url}`);
      continue;
    }
    await clerkClient.redirectUrls.createRedirectUrl({ url });
    pushAction(context, `clerk ${instanceName}: created redirect URL ${url}`);
  }

  if (instanceConfig.redirectUrlsPrune) {
    const desired = new Set(desiredRedirectUrls);
    for (const entry of existing.data) {
      if (desired.has(entry.url)) {
        continue;
      }
      await clerkClient.redirectUrls.deleteRedirectUrl(entry.id);
      pushAction(context, `clerk ${instanceName}: removed redirect URL ${entry.url}`);
    }
  }
}

async function syncClerkDomains(context, instanceName, clerkClient, instanceConfig) {
  const desiredDomains = Array.isArray(instanceConfig.domains)
    ? instanceConfig.domains.filter((entry) => hasText(entry?.name))
    : [];

  if (desiredDomains.length === 0) {
    return;
  }

  const existing = await clerkClient.domains.list();
  const existingByName = new Map(existing.data.map((entry) => [entry.name, entry]));

  for (const domain of desiredDomains) {
    const match = existingByName.get(domain.name);
    if (!match) {
      await clerkClient.domains.add({
        name: domain.name,
        is_satellite: Boolean(domain.isSatellite),
        proxy_url: domain.proxyUrl ?? undefined,
      });
      pushAction(context, `clerk ${instanceName}: created domain ${domain.name}`);
      continue;
    }

    await clerkClient.domains.update({
      domainId: match.id,
      name: domain.name,
      proxy_url: domain.proxyUrl ?? undefined,
    });
    pushAction(context, `clerk ${instanceName}: synced domain ${domain.name}`);
  }

  if (instanceConfig.domainsPruneMissingSatellites) {
    const desired = new Set(desiredDomains.map((entry) => entry.name));
    for (const entry of existing.data) {
      if (!entry.isSatellite || desired.has(entry.name)) {
        continue;
      }
      await clerkClient.domains.delete(entry.id);
      pushAction(context, `clerk ${instanceName}: removed domain ${entry.name}`);
    }
  }
}

async function syncClerkJwtTemplates(context, instanceName, clerkClient, instanceConfig) {
  const desiredTemplates = Array.isArray(instanceConfig.jwtTemplates)
    ? instanceConfig.jwtTemplates.filter((entry) => hasText(entry?.name))
    : [];

  if (desiredTemplates.length === 0) {
    return;
  }

  const existing = await clerkClient.jwtTemplates.list();
  const existingByName = new Map(existing.data.map((entry) => [entry.name, entry]));

  for (const template of desiredTemplates) {
    const match = existingByName.get(template.name);
    if (!match) {
      await clerkClient.jwtTemplates.create(template);
      pushAction(context, `clerk ${instanceName}: created JWT template ${template.name}`);
      continue;
    }

    await clerkClient.jwtTemplates.update({
      templateId: match.id,
      ...template,
    });
    pushAction(context, `clerk ${instanceName}: synced JWT template ${template.name}`);
  }

  if (instanceConfig.jwtTemplatesPrune) {
    const desired = new Set(desiredTemplates.map((entry) => entry.name));
    for (const entry of existing.data) {
      if (desired.has(entry.name)) {
        continue;
      }
      await clerkClient.jwtTemplates.delete(entry.id);
      pushAction(context, `clerk ${instanceName}: removed JWT template ${entry.name}`);
    }
  }
}

function printSummary(context) {
  console.log(`Mode: ${context.command}`);
  console.log(`Target: ${context.target}`);
  console.log(`Services: ${context.services.join(", ")}`);

  console.log("");
  console.log(context.command === "plan" ? "Planned changes" : "Applied changes");
  if (context.results.actions.length === 0) {
    console.log("- None");
  } else {
    for (const message of context.results.actions) {
      console.log(`- ${message}`);
    }
  }

  console.log("");
  console.log("Skipped");
  if (context.results.skipped.length === 0) {
    console.log("- None");
  } else {
    for (const message of context.results.skipped) {
      console.log(`- ${message}`);
    }
  }

  console.log("");
  console.log("Manual required");
  const remainingManual = context.results.manual.filter((item) => !item.done);
  if (remainingManual.length === 0) {
    console.log("- None");
  } else {
    for (const item of remainingManual) {
      console.log(`- ${item.service}:${item.id} ${item.title}`);
      console.log(`  Why: ${item.why}`);
      console.log(`  Do: ${item.instructions}`);
    }
  }

  if (context.results.warnings.length > 0) {
    console.log("");
    console.log("Warnings");
    for (const message of context.results.warnings) {
      console.log(`- ${message}`);
    }
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
