#!/usr/bin/env node

import { Command } from "commander";
import { fetchBooks, searchBooks, fetchContext, healthCheck } from "./api.js";
import { loadConfig, saveConfig } from "./config.js";
import { installSkill, removeSkill, listSkills } from "./skills.js";

const DEFAULT_RAG_URL = "http://localhost:7777";

function getRagUrl(): string {
  const explicit = program.opts().ragUrl;
  if (explicit) return explicit;
  return loadConfig().ragUrl || DEFAULT_RAG_URL;
}

const program = new Command();

program
  .name("book7")
  .description("Search your local book knowledge base — like Context7 but for books")
  .version("0.1.0")
  .option("--rag-url <url>", "RAG server URL");

// --- books ---
program
  .command("books")
  .description("List all ingested books")
  .action(async () => {
    const ragUrl = getRagUrl();
    try {
      const books = await fetchBooks(ragUrl);
      if (books.length === 0) {
        console.log("No books ingested yet.");
        console.log("Use: rag ingest-epub <file.epub> --title <title>");
        return;
      }
      console.log();
      for (const b of books) {
        console.log(`  ${b.book_title}`);
        console.log(`    ID: ${b.source_stem}  |  ${b.chunks} chunks`);
        console.log();
      }
    } catch (err) {
      handleConnectionError(err, ragUrl);
    }
  });

// --- search ---
program
  .command("search")
  .argument("<query>", "What to search for in the books")
  .option("-n, --top-k <n>", "Number of results", "5")
  .option("-b, --book <stem>", "Filter by book ID (source_stem)")
  .description("Search across ingested books")
  .action(async (query: string, opts: { topK: string; book?: string }) => {
    const ragUrl = getRagUrl();
    try {
      const text = await fetchContext(ragUrl, {
        q: query,
        top_k: parseInt(opts.topK),
        book: opts.book,
      });
      console.log();
      console.log(text);
    } catch (err) {
      handleConnectionError(err, ragUrl);
    }
  });

// --- skills ---
const skills = program
  .command("skills")
  .description("Manage AI coding skills");

skills
  .command("install")
  .option("--claude", "Install for Claude Code")
  .option("--cursor", "Install for Cursor")
  .option("--global", "Install globally (~/.claude/skills/)")
  .description("Install the search-book skill")
  .action(async (opts) => {
    const ragUrl = getRagUrl();

    // Verify server is reachable
    const ok = await healthCheck(ragUrl);
    if (!ok) {
      console.error(`Cannot reach RAG server at ${ragUrl}`);
      console.error("Start it first: rag serve --port 7777");
      process.exitCode = 1;
      return;
    }

    console.log("Installing search-book skill...");
    await installSkill(ragUrl, opts);
    console.log();
    console.log("The skill will activate when you ask about topics in your books.");
    console.log(`RAG server URL: ${ragUrl}`);
  });

skills
  .command("remove")
  .option("--claude", "Remove from Claude Code")
  .option("--cursor", "Remove from Cursor")
  .option("--global", "Remove globally")
  .description("Remove the search-book skill")
  .action(async (opts) => {
    await removeSkill(opts);
  });

skills
  .command("list")
  .option("--claude", "List Claude Code skills")
  .option("--cursor", "List Cursor skills")
  .description("List installed skills")
  .action(async (opts) => {
    await listSkills(opts);
  });

// --- setup (shortcut) ---
program
  .command("setup")
  .option("--claude", "Set up for Claude Code")
  .option("--cursor", "Set up for Cursor")
  .option("--global", "Install globally")
  .description("Quick setup: verify server and install skill")
  .action(async (opts) => {
    const ragUrl = getRagUrl();

    console.log("book7 setup");
    console.log();

    // Check server
    process.stdout.write(`  Checking RAG server at ${ragUrl}... `);
    const ok = await healthCheck(ragUrl);
    if (!ok) {
      console.log("✗");
      console.error();
      console.error("  RAG server is not running. Start it:");
      console.error("    rag serve --port 7777");
      process.exitCode = 1;
      return;
    }
    console.log("✓");

    // List books
    const books = await fetchBooks(ragUrl);
    console.log(`  Found ${books.length} book(s):`);
    for (const b of books) {
      console.log(`    - ${b.book_title} (${b.chunks} chunks)`);
    }
    console.log();

    // Install skill
    console.log("  Installing skill...");
    await installSkill(ragUrl, opts);
    console.log();
    console.log("Done! Try asking your AI assistant about topics from your books.");
  });

// --- config ---
program
  .command("config")
  .argument("[url]", "RAG server URL to save")
  .description("Show or set the persistent RAG server URL")
  .action((url?: string) => {
    if (url) {
      // Normalize: add http:// if missing
      if (!url.startsWith("http://") && !url.startsWith("https://")) {
        url = `http://${url}`;
      }
      saveConfig({ ...loadConfig(), ragUrl: url });
      console.log(`Saved RAG URL: ${url}`);
    } else {
      const config = loadConfig();
      const current = config.ragUrl || DEFAULT_RAG_URL;
      const source = config.ragUrl ? "~/.book7.json" : "default";
      console.log(`RAG URL: ${current} (${source})`);
    }
  });

function handleConnectionError(err: unknown, ragUrl: string): void {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes("ECONNREFUSED") || msg.includes("fetch failed")) {
    console.error(`Cannot connect to RAG server at ${ragUrl}`);
    console.error("Make sure the server is running: rag serve --port 7777");
  } else {
    console.error(`Error: ${msg}`);
  }
  process.exitCode = 1;
}

program.parse();
