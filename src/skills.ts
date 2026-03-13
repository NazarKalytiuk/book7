/**
 * Skill installation/removal for Claude Code and Cursor.
 */

import { mkdir, writeFile, rm, readdir } from "fs/promises";
import { join } from "path";
import { existsSync } from "fs";

const SKILL_NAME = "search-book";

const SKILL_DIRS: Record<string, string> = {
  claude: ".claude/skills",
  cursor: ".cursor/skills",
};

function getSkillContent(ragUrl: string): string {
  return `---
name: search-book
description: >
  Search ingested books in the RAG knowledge base for relevant passages.
  Use when looking for definitions, concepts, patterns, architecture guidance,
  or any topic covered in the books. ALWAYS use this when the user asks about
  software design, architecture, refactoring, data systems, or coding practices.
argument-hint: <search query> [--top-k N] [--book STEM]
allowed-tools: Bash(curl:*)
---

# Book Search (book7)

Search the local book knowledge base and present results to the user.

## Available books

!\`curl -s ${ragUrl}/books | python3 -m json.tool\`

## Search results

!\`curl -s "${ragUrl}/context?q=$ARGUMENTS&top_k=5"\`

## Drill down into a section

If a result looks relevant but you need more context, fetch the full section:

!\`curl -s "${ragUrl}/section?book=SOURCE_STEM&section=SECTION_NAME"\`

Replace SOURCE_STEM and SECTION_NAME with values from the search results above.

## Instructions

1. Present the most relevant passages that answer the user's question
2. Synthesize findings across multiple results into actionable guidance
3. If a result snippet looks relevant but incomplete, use the /section endpoint to fetch the full section text
4. If results seem insufficient, suggest refined search terms
`;
}

interface InstallOptions {
  claude?: boolean;
  cursor?: boolean;
  global?: boolean;
}

function getTargetDirs(options: InstallOptions): { name: string; dir: string }[] {
  const cwd = process.cwd();
  const dirs: { name: string; dir: string }[] = [];

  if (options.global) {
    const home = process.env.HOME || process.env.USERPROFILE || "";
    dirs.push({ name: "Claude Code (global)", dir: join(home, SKILL_DIRS.claude) });
    return dirs;
  }

  if (options.claude) {
    dirs.push({ name: "Claude Code", dir: join(cwd, SKILL_DIRS.claude) });
  }
  if (options.cursor) {
    dirs.push({ name: "Cursor", dir: join(cwd, SKILL_DIRS.cursor) });
  }

  // Default: Claude Code in current directory
  if (dirs.length === 0) {
    dirs.push({ name: "Claude Code", dir: join(cwd, SKILL_DIRS.claude) });
  }

  return dirs;
}

export async function installSkill(ragUrl: string, options: InstallOptions): Promise<void> {
  const targets = getTargetDirs(options);
  const content = getSkillContent(ragUrl);

  for (const target of targets) {
    const skillDir = join(target.dir, SKILL_NAME);
    await mkdir(skillDir, { recursive: true });
    await writeFile(join(skillDir, "SKILL.md"), content);
    console.log(`  ✓ Installed "${SKILL_NAME}" skill → ${target.name} (${skillDir})`);
  }
}

export async function removeSkill(options: InstallOptions): Promise<void> {
  const targets = getTargetDirs(options);

  for (const target of targets) {
    const skillDir = join(target.dir, SKILL_NAME);
    if (existsSync(skillDir)) {
      await rm(skillDir, { recursive: true });
      console.log(`  ✓ Removed "${SKILL_NAME}" skill from ${target.name}`);
    } else {
      console.log(`  - "${SKILL_NAME}" not found in ${target.name}`);
    }
  }
}

export async function listSkills(options: InstallOptions): Promise<void> {
  const targets = getTargetDirs({
    ...options,
    // If no specific target, show all
    claude: options.claude || (!options.cursor),
    cursor: options.cursor || (!options.claude),
  });

  let found = false;
  for (const target of targets) {
    if (!existsSync(target.dir)) continue;
    const entries = await readdir(target.dir);
    if (entries.length > 0) {
      console.log(`${target.name} (${target.dir}):`);
      for (const entry of entries) {
        console.log(`  ${entry}`);
      }
      found = true;
    }
  }
  if (!found) {
    console.log("No skills installed.");
  }
}
