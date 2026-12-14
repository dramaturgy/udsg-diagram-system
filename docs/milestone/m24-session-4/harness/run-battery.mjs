// M24 §4 — repo-only clean-room driver.
//
// Stages the built plugin in isolation (see `stage.mjs`), then drives the
// DETERMINISTIC (scripted) probes through the MCP server from an external workdir
// with zero repo access, recording telemetry + artifacts. Manual clean-room probes
// (natural-language asks) are listed for a human/external caller to run by hand.
//
// Usage:
//   node run-battery.mjs --check                 # stage + spawn + list tools (no probes)
//   node run-battery.mjs --list                  # list the prioritized slice (manual + scripted)
//   node run-battery.mjs --out <dir>             # run scripted probes, capture into <dir>
//
// NOT shipped; observational only (never wired into `npm test`).

import { cpSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { stagePlugin } from "./stage.mjs";
import { prioritizedSlice, PROBES } from "./probes.mjs";

const HERE = resolve(fileURLToPath(import.meta.url), "..");
const DEFAULT_OUT = resolve(HERE, "../m24-session-5/stress-test-v1.4.0");

function argValue(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function extractArtifacts(result) {
  if (result.isError) throw new Error(`MCP tool error: ${JSON.stringify(result.content)}`);
  const textBlock = result.content.find((b) => b.type === "text");
  const metadata = JSON.parse(textBlock.text);
  return { metadata };
}

async function connect(staged) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [staged.mcpServer],
    cwd: staged.workdir,
    stderr: "pipe",
  });
  const client = new Client({ name: "m24-s4-clean-room", version: "1.0.0" });
  await client.connect(transport);
  return client;
}

async function check() {
  const staged = stagePlugin();
  const client = await connect(staged);
  try {
    const tools = (await client.listTools()).tools.map((t) => t.name).sort();
    console.log("staged:", staged.stageRoot);
    console.log("tools:", tools.join(", "));
    if (tools.join(",") !== "create_diagram,inspect_tokens,patch_diagram,switch_theme") {
      throw new Error(`Unexpected tool surface: ${tools.join(", ")}`);
    }
    console.log("check: OK");
  } finally {
    await client.close();
    rmSync(staged.stageRoot, { recursive: true, force: true });
  }
}

function list() {
  for (const probe of prioritizedSlice()) {
    const kind = probe.manual ? "manual" : "scripted";
    console.log(`${probe.id}\t${kind}\t${probe.cell}\t${probe.ask ?? "(fixed input)"}`);
  }
}

async function run(outDir) {
  const scripted = PROBES.filter((p) => !p.manual);
  const staged = stagePlugin();
  mkdirSync(outDir, { recursive: true });
  const client = await connect(staged);
  const rows = [];
  try {
    for (const probe of scripted) {
      const createRes = await client.callTool({
        name: "create_diagram",
        arguments: { input: probe.input, outputPath: probe.id, formats: ["svg", "png"] },
      });
      const { metadata } = extractArtifacts(createRes);
      let patched = null;
      if (probe.cleanup) {
        const patchRes = await client.callTool({
          name: "patch_diagram",
          arguments: {
            udsgPath: resolve(staged.workdir, `${probe.id}.udsg.json`),
            patch: probe.cleanup,
            formats: ["svg", "png"],
          },
        });
        patched = extractArtifacts(patchRes).metadata;
      }
      // Copy captured artifacts into the output dir.
      for (const name of readdirSync(staged.workdir)) {
        if (name.startsWith(`${probe.id}.`)) {
          cpSync(join(staged.workdir, name), join(outDir, name));
        }
      }
      rows.push({
        id: probe.id,
        cell: probe.cell,
        warnings: metadata.warnings,
        patchedWarnings: patched ? patched.warnings : null,
        layout: metadata.layout,
      });
      console.log(`${probe.id}: warnings=${JSON.stringify(metadata.warnings)}${patched ? ` patchedWarnings=${JSON.stringify(patched.warnings)}` : ""}`);
    }
  } finally {
    await client.close();
    rmSync(staged.stageRoot, { recursive: true, force: true });
  }
  writeFileSync(join(outDir, "scripted-results.json"), JSON.stringify(rows, null, 2));
  console.log(`\nscripted results -> ${join(outDir, "scripted-results.json")}`);
  console.log("manual probes still to run by hand:", PROBES.filter((p) => p.manual).length);
}

const main = async () => {
  if (process.argv.includes("--check")) return check();
  if (process.argv.includes("--list")) return list();
  return run(argValue("--out") ?? DEFAULT_OUT);
};

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
