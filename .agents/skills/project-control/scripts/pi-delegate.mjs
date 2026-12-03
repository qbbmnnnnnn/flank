#!/usr/bin/env node
/**
 * Portable single-layer Pi worker dispatcher bundled with `project-control`.
 *
 * Guarantees:
 * 1. Enforces non-Gemini CPA model allowlist (`CPA/deepseek-flash`, `CPA/qwen4-max`, `CPA/kimi-k3.1-pro`) at `high` thinking.
 * 2. Strips `subagent*` tools via `--exclude-tools` to prevent 3-tier nested spawning,
 *    while preserving `pi-mcp-adapter`, `pi-web-access`, and global + project skills.
 * 3. Protects `.devflow/*`, `PROGRESS.md`, and `AGENTS.md`, and audits git write-scope
 *    via pre/post content hashes so pre-existing dirty files are never misreported.
 */

import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_ALLOWED_MODELS = ["CPA/deepseek-flash", "CPA/qwen4-max", "CPA/kimi-k3.1-pro"];
const BLOCKED_SUBAGENT_TOOLS = ["subagent*", "contact_supervisor", "bg_wait"];
const PROTECTED_LEDGER_PATTERNS = ["AGENTS.md", "PROGRESS.md", ".devflow", ".devflow/**"];

const ROLE_PRESETS = {
  scout: {
    model: "CPA/deepseek-flash",
    tools: "read,grep,find,ls",
    canWrite: false,
    description: "Fast read-only codebase exploration, audit, and call-graph search",
  },
  verify: {
    model: "CPA/deepseek-flash",
    tools: null,
    canWrite: false,
    description: "Read-only test/build/smoke execution and log triage with zero repo mutations",
  },
  fast: {
    model: "CPA/deepseek-flash",
    tools: null,
    canWrite: true,
    description: "Single-file routine edits, boilerplate, unit tests, and U0/U1 tweaks",
  },
  coder: {
    model: "CPA/qwen4-max",
    tools: null,
    canWrite: true,
    description: "Primary multi-file vertical slices, strict-schema MCP tasks, and standard complex logic",
  },
  deep: {
    model: "CPA/kimi-k3.1-pro",
    tools: null,
    canWrite: true,
    description: "Heavyweight Stage 2 fine visual/CSS geometry restyles, tricky async/native races, and escalation fallback",
  },
};

function printUsage() {
  console.log(`Usage:
  node <path-to>/pi-delegate.mjs --role <scout|verify|fast|coder|deep> [options] [prompt]

Options:
  --role <name>           Worker preset: scout | verify | fast | coder | deep (default: scout)
  --model <provider/id>   Override model (must be in allowed non-Gemini CPA pool)
  --thinking <level>      Thinking level (default: high across all CPA models)
  --allow <patterns>      Comma-separated relative file/dir/glob write allowlist (repeatable)
  --allow-any             Allow modifying any non-ledger repo file (for fast/coder)
  --use-skill <name>      Force-invoke a discovered global/project skill via /skill:<name> (repeatable)
  --skill-path <path>     Load an extra skill file/dir via pi --skill (repeatable)
  --file <path>           Attach file/image reference via @<path> (repeatable)
  --prompt <text>         Task prompt string
  --prompt-file <path>    Read task prompt from UTF-8 file (avoids shell quoting issues)
  --exclude-tools <list>  Additional tools to exclude alongside subagent*
  --pure                  Pass --no-extensions --no-mcp for zero-extension micro-tasks
  --cwd <dir>             Project working directory (default: current directory)
  --init-pi-settings      Create/merge <cwd>/.pi/settings.json from skill template and exit
  -h, --help              Show this help message`);
}

function splitPatterns(raw) {
  return raw
    .split(/[,;]/)
    .map((item) => item.trim().replace(/\\/g, "/").replace(/^\.\//, ""))
    .filter(Boolean);
}

function parseArgs(argv) {
  const opts = {
    role: "scout",
    model: null,
    thinking: "high",
    allow: [],
    allowAny: false,
    useSkills: [],
    skillPaths: [],
    files: [],
    prompt: null,
    promptFile: null,
    extraExcludeTools: [],
    pure: false,
    cwd: process.cwd(),
    initPiSettings: false,
    help: false,
    positional: [],
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      if (i + 1 >= argv.length) {
        throw new Error(`Missing value for ${arg}`);
      }
      i += 1;
      return argv[i];
    };

    if (arg === "-h" || arg === "--help") opts.help = true;
    else if (arg === "--init-pi-settings") opts.initPiSettings = true;
    else if (arg === "--allow-any") opts.allowAny = true;
    else if (arg === "--pure") opts.pure = true;
    else if (arg === "--role") opts.role = next();
    else if (arg === "--model") opts.model = next();
    else if (arg === "--thinking") opts.thinking = next();
    else if (arg === "--allow") opts.allow.push(...splitPatterns(next()));
    else if (arg === "--use-skill" || arg === "--skill") opts.useSkills.push(next());
    else if (arg === "--skill-path") opts.skillPaths.push(next());
    else if (arg === "--file") opts.files.push(next());
    else if (arg === "--prompt") opts.prompt = next();
    else if (arg === "--prompt-file") opts.promptFile = next();
    else if (arg === "--exclude-tools") opts.extraExcludeTools.push(...splitPatterns(next()));
    else if (arg === "--cwd") opts.cwd = path.resolve(next());
    else if (arg === "--") {
      opts.positional.push(...argv.slice(i + 1));
      break;
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      opts.positional.push(arg);
    }
  }

  return opts;
}

function initProjectPiSettings(cwd) {
  const templatePath = path.resolve(__dirname, "..", "assets", "templates", "pi-settings.json");
  const template = JSON.parse(fs.readFileSync(templatePath, "utf8"));
  const targetDir = path.join(cwd, ".pi");
  const targetPath = path.join(targetDir, "settings.json");
  fs.mkdirSync(targetDir, { recursive: true });

  let merged = template;
  if (fs.existsSync(targetPath)) {
    const existing = JSON.parse(fs.readFileSync(targetPath, "utf8"));
    merged = {
      ...existing,
      defaultProvider: template.defaultProvider,
      defaultModel: template.defaultModel,
      enabledModels: template.enabledModels,
      modelThinkingLevels: {
        ...(existing.modelThinkingLevels ?? {}),
        ...template.modelThinkingLevels,
      },
    };
  }

  fs.writeFileSync(targetPath, `${JSON.stringify(merged, null, 2)}\n`, "utf8");
  console.log(`[pi-delegate] Synced ${targetPath}`);
}

function resolvePiLauncher() {
  const envBin = process.env.PI_BIN?.trim();
  if (envBin) {
    if (/\.(c?m?js)$/i.test(envBin)) {
      return { command: process.execPath, prefixArgs: [envBin], shell: false };
    }
    return {
      command: envBin,
      prefixArgs: [],
      shell: process.platform === "win32" && /\.(cmd|bat)$/i.test(envBin),
    };
  }

  const managedLauncher = path.join(os.homedir(), ".pi", "agent", "bin", "pi-launcher.js");
  if (fs.existsSync(managedLauncher)) {
    return { command: process.execPath, prefixArgs: [managedLauncher], shell: false };
  }

  const managedBin = path.join(
    os.homedir(),
    ".pi",
    "agent",
    "bin",
    process.platform === "win32" ? "pi.cmd" : "pi"
  );
  if (fs.existsSync(managedBin)) {
    return {
      command: managedBin,
      prefixArgs: [],
      shell: process.platform === "win32",
    };
  }

  return { command: "pi", prefixArgs: [], shell: process.platform === "win32" };
}

function validateModel(model) {
  if (process.env.PI_ALLOW_GEMINI !== "1" && /gemini/i.test(model)) {
    throw new Error(
      `Blocked model "${model}": Gemini models are forbidden in delegated Pi workers. Use CPA/deepseek-flash, CPA/qwen4-max, or CPA/kimi-k3.1-pro.`
    );
  }
  const allowed = process.env.PI_ALLOWED_MODELS
    ? splitPatterns(process.env.PI_ALLOWED_MODELS)
    : DEFAULT_ALLOWED_MODELS;
  if (!allowed.includes(model)) {
    throw new Error(`Model "${model}" is not in allowed pool: ${allowed.join(", ")}`);
  }
}

function hashFileOrMissing(absPath) {
  try {
    const stat = fs.lstatSync(absPath);
    if (stat.isSymbolicLink()) {
      return `symlink:${fs.readlinkSync(absPath)}`;
    }
    if (!stat.isFile()) {
      return `nonfile:${stat.mode}`;
    }
    const content = fs.readFileSync(absPath);
    return crypto.createHash("sha1").update(content).digest("hex");
  } catch {
    return "<missing>";
  }
}

function snapshotGitStatus(cwd) {
  const probe = spawnSync("git", ["rev-parse", "--show-toplevel"], {
    cwd,
    encoding: "utf8",
    windowsHide: true,
  });
  if (probe.status !== 0) {
    return null;
  }
  const repoRoot = probe.stdout.trim();
  const status = spawnSync("git", ["status", "--porcelain=v1", "-z", "-uall"], {
    cwd: repoRoot,
    encoding: "buffer",
    windowsHide: true,
  });
  if (status.status !== 0) {
    return null;
  }

  const map = new Map();
  const tokens = status.stdout.toString("utf8").split("\0").filter(Boolean);
  for (let i = 0; i < tokens.length; i += 1) {
    const entry = tokens[i];
    const xy = entry.slice(0, 2);
    const relPath = entry.slice(3).replace(/\\/g, "/");
    map.set(relPath, `${xy}:${hashFileOrMissing(path.join(repoRoot, relPath))}`);
    if (xy[0] === "R" || xy[0] === "C") {
      i += 1;
      if (i < tokens.length) {
        const origRel = tokens[i].replace(/\\/g, "/");
        map.set(origRel, `${xy}-from:${hashFileOrMissing(path.join(repoRoot, origRel))}`);
      }
    }
  }
  return { repoRoot, map };
}

function diffSnapshots(before, after) {
  if (!before || !after) return [];
  const touched = new Set();
  for (const [relPath, sig] of after.map.entries()) {
    if (before.map.get(relPath) !== sig) {
      touched.add(relPath);
    }
  }
  for (const [relPath, sig] of before.map.entries()) {
    if (!after.map.has(relPath)) {
      const currentSig = `<clean>:${hashFileOrMissing(path.join(after.repoRoot, relPath))}`;
      if (sig !== currentSig) {
        touched.add(relPath);
      }
    }
  }
  return [...touched].sort();
}

function globToRegExp(pattern) {
  let clean = pattern.replace(/\\/g, "/").replace(/^\.\//, "");
  if (clean.endsWith("/")) {
    clean += "**";
  }
  let regex = "^";
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (ch === "*") {
      if (clean[i + 1] === "*") {
        if (clean[i + 2] === "/") {
          regex += "(?:.*/)?";
          i += 2;
        } else {
          regex += ".*";
          i += 1;
        }
      } else {
        regex += "[^/]*";
      }
    } else if (ch === "?") {
      regex += "[^/]";
    } else if ("+.^$|()[]{}\\".includes(ch)) {
      regex += `\\${ch}`;
    } else {
      regex += ch;
    }
  }
  regex += "$";
  return new RegExp(regex);
}

function matchesAny(relPath, patterns) {
  const normalized = relPath.replace(/\\/g, "/").replace(/^\.\//, "");
  return patterns.some((pattern) => {
    const clean = pattern.replace(/\\/g, "/").replace(/\/+$/, "");
    if (normalized === clean || normalized.startsWith(`${clean}/`)) {
      return true;
    }
    return globToRegExp(pattern).test(normalized);
  });
}

function resolvePromptText(opts) {
  const chunks = [];
  if (opts.promptFile) {
    chunks.push(fs.readFileSync(path.resolve(opts.cwd, opts.promptFile), "utf8").trim());
  }
  if (opts.prompt) {
    chunks.push(opts.prompt.trim());
  }
  if (opts.positional.length === 1 && opts.positional[0] === "-") {
    chunks.push(fs.readFileSync(0, "utf8").trim());
  } else if (opts.positional.length > 0) {
    chunks.push(opts.positional.join(" ").trim());
  }

  const body = chunks.filter(Boolean).join("\n\n");
  if (!body) {
    throw new Error("Missing task prompt. Pass --prompt-file <path>, --prompt <text>, or positional prompt.");
  }

  if (opts.useSkills.length === 0) {
    return body;
  }
  if (opts.useSkills.length === 1) {
    return `/skill:${opts.useSkills[0]} ${body}`;
  }
  const extraSkills = opts.useSkills.slice(1).map((name) => `\`${name}\``).join(", ");
  return `/skill:${opts.useSkills[0]} Also load and follow skill(s): ${extraSkills}.\n\n${body}`;
}

function buildWorkerGuardrailPrompt(role, allowPatterns, allowAny) {
  const scopeNote = !ROLE_PRESETS[role].canWrite
    ? "STRICT READ-ONLY MODE: Do NOT create, edit, format, or delete any repository files. Direct any temporary outputs to $TEMP."
    : allowAny
      ? `Permitted write scope: repository source/test files needed for the task, EXCEPT protected control files (${PROTECTED_LEDGER_PATTERNS.join(", ")}).`
      : `Permitted write scope ONLY: ${allowPatterns.join(", ")}. Touch ZERO files outside this list.`;

  return [
    "You are a single-layer execution worker dispatched by the Lead Architect.",
    scopeNote,
    "Never modify PROGRESS.md, AGENTS.md, or .devflow/* unless explicitly listed in Permitted write scope.",
    "Never attempt to spawn subagents; execute directly using your built-in, skill, and MCP tools.",
    "Keep your final reply concise (<45 lines) with: (1) Inspected/Changed files, (2) Commands run & pass/fail counts, (3) Key findings or remaining risks.",
  ].join("\n");
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printUsage();
    process.exit(0);
  }
  if (opts.initPiSettings) {
    initProjectPiSettings(opts.cwd);
    process.exit(0);
  }

  const preset = ROLE_PRESETS[opts.role];
  if (!preset) {
    throw new Error(`Invalid --role "${opts.role}". Expected one of: ${Object.keys(ROLE_PRESETS).join(", ")}`);
  }
  if (preset.canWrite && opts.allow.length === 0 && !opts.allowAny) {
    throw new Error(
      `Role "${opts.role}" modifies code and requires explicit --allow "<paths>" (or --allow-any) so the Lead Model bounds write scope.`
    );
  }

  const model = opts.model ?? preset.model;
  validateModel(model);
  const promptText = resolvePromptText(opts);
  const launcher = resolvePiLauncher();
  const excludedTools = [...new Set([...BLOCKED_SUBAGENT_TOOLS, ...opts.extraExcludeTools])].join(",");

  const piArgs = [
    ...launcher.prefixArgs,
    "-p",
    "--no-session",
    "-a",
    "--model",
    model,
    "--thinking",
    opts.thinking,
    "--exclude-tools",
    excludedTools,
    "--append-system-prompt",
    buildWorkerGuardrailPrompt(opts.role, opts.allow, opts.allowAny),
  ];

  if (preset.tools) {
    piArgs.push("--tools", preset.tools);
  }
  if (opts.pure) {
    piArgs.push("--no-extensions", "--no-mcp");
  }
  for (const skillPath of opts.skillPaths) {
    piArgs.push("--skill", path.resolve(opts.cwd, skillPath));
  }

  piArgs.push("--");
  for (const fileRef of opts.files) {
    piArgs.push(fileRef.startsWith("@") ? fileRef : `@${fileRef}`);
  }
  piArgs.push(promptText);

  const beforeGit = snapshotGitStatus(opts.cwd);
  const startedAt = Date.now();
  const result = spawnSync(launcher.command, piArgs, {
    cwd: opts.cwd,
    stdio: ["ignore", "inherit", "inherit"],
    shell: launcher.shell,
    windowsHide: true,
    env: process.env,
  });
  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);

  if (result.error) {
    throw result.error;
  }

  const afterGit = snapshotGitStatus(opts.cwd);
  const touchedFiles = diffSnapshots(beforeGit, afterGit);

  // Convert cwd-relative allow patterns to repo-root-relative if cwd is a subdirectory
  const repoRelAllows =
    beforeGit && path.resolve(opts.cwd) !== path.resolve(beforeGit.repoRoot)
      ? opts.allow.map((pattern) => {
          const prefix = path.relative(beforeGit.repoRoot, opts.cwd).replace(/\\/g, "/");
          return prefix ? `${prefix}/${pattern}` : pattern;
        })
      : opts.allow;

  const violations = touchedFiles.filter((relPath) => {
    const explicitlyAllowed = matchesAny(relPath, repoRelAllows);
    if (matchesAny(relPath, PROTECTED_LEDGER_PATTERNS) && !explicitlyAllowed) {
      return true;
    }
    if (!preset.canWrite) {
      return true;
    }
    if (opts.allowAny) {
      return false;
    }
    return !explicitlyAllowed;
  });

  console.error(
    `\n[pi-delegate] role=${opts.role} model=${model} elapsed=${elapsedSec}s touched=${
      touchedFiles.length > 0 ? touchedFiles.join(", ") : "(none)"
    }`
  );

  if (violations.length > 0) {
    console.error(
      `[pi-delegate] SCOPE VIOLATION — unauthorized file modifications detected:\n  - ${violations.join(
        "\n  - "
      )}\nReview \`git diff\` immediately and revert unintended edits.`
    );
    process.exit(2);
  }

  process.exit(result.status ?? 0);
}

try {
  main();
} catch (error) {
  console.error(`[pi-delegate] Error: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
