import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { McpServer } from "@modelcontextprotocol/server";
import { GUIDE, GUIDE_POINTER } from "../guide";
import { registerTools, SERVER_INSTRUCTIONS } from "../server";

/**
 * Keeps what agents are told in step with the tools that exist. Agents act on
 * these texts, so a tool that was renamed or never mentioned is a real bug.
 */

type Config = { description: string; annotations: { idempotentHint: boolean } };

const tools = new Map<string, Config>();
registerTools({
  server: { registerCapabilities() {} },
  registerTool: (name: string, config: Config) => void tools.set(name, config),
} as unknown as McpServer);

/** Words shaped like one of our tool names: a verb the tools use, then snake_case. */
const verbs = [...new Set([...tools.keys()].map((n) => n.split("_")[0]))].join("|");
const toolNames = (text: string) => text.match(new RegExp(`\\b(?:${verbs})_[a-z_]+\\b`, "g")) ?? [];

test("the guide, the instructions and the descriptions only name tools that exist", () => {
  const texts = [JSON.stringify(GUIDE), GUIDE_POINTER, SERVER_INSTRUCTIONS, ...[...tools.values()].map((t) => t.description)];
  const unknown = texts.flatMap(toolNames).filter((n) => !tools.has(n));
  assert.deepEqual(unknown, []);
});

test("docs/MCP.md covers every tool", () => {
  const doc = readFileSync(new URL("../../../../docs/MCP.md", import.meta.url), "utf8");
  assert.deepEqual([...tools.keys()].filter((n) => !doc.includes(`\`${n}\``)), []);
});

test("tools that act again when repeated are not marked idempotent", () => {
  for (const name of ["log_activities", "add_plan_sessions", "scale_plan_weeks", "add_photo", "add_test_result"]) {
    assert.equal(tools.get(name)?.annotations.idempotentHint, false, name);
  }
});
