#!/usr/bin/env node

import { Command } from "commander";
import {
  fetchBooks,
  fetchPassage,
  fetchPassageContext,
  fetchSection,
  fetchStatus,
  healthCheck,
  searchPassages,
  type Passage,
} from "./api.js";
import { loadConfig, resolveApiUrl, saveConfig } from "./config.js";
import { runMcpServer } from "./mcp.js";
import { installSkill, listSkills, removeSkill } from "./skills.js";

const DEFAULT_API_URL = "http://localhost:7777";

const program = new Command();

function getApiUrl(): string {
  const explicit = program.opts().apiUrl as string | undefined;
  if (explicit) return explicit;

  const envApiUrl = process.env.BOOK7_API_URL || process.env.RAG_API_URL;
  if (envApiUrl) return envApiUrl;

  return resolveApiUrl(loadConfig()) || DEFAULT_API_URL;
}

program
  .name("book7")
  .description("CLI and MCP client for your Book RAG library")
  .version("0.2.1")
  .option("--api-url <url>", "Book RAG server URL");

program
  .command("status")
  .description("Show library status")
  .action(async () => {
    const apiUrl = getApiUrl();
    try {
      const status = await fetchStatus(apiUrl);
      console.log(`Server: ${apiUrl}`);
      console.log(`Status: ${status.status}`);
      console.log(`Collection: ${status.collection_name}`);
      console.log(`Embedding: ${status.embedding_model}`);
      console.log(`Rerank enabled: ${status.rerank_enabled}`);
      console.log(`Books: ${status.books_count}`);
      console.log(`Chunks: ${status.chunks_count}`);
    } catch (error) {
      handleConnectionError(error, apiUrl);
    }
  });

program
  .command("books")
  .argument("[query]", "Optional title/source_stem filter")
  .description("List books in the library")
  .action(async (query?: string) => {
    const apiUrl = getApiUrl();
    try {
      const response = await fetchBooks(apiUrl, { query });
      if (response.books.length === 0) {
        console.log("No matching books found.");
        return;
      }
      console.log();
      for (const book of response.books) {
        console.log(`  ${book.book_title}`);
        console.log(`    ID: ${book.source_stem}  |  ${book.chunks} chunks`);
        console.log();
      }
    } catch (error) {
      handleConnectionError(error, apiUrl);
    }
  });

program
  .command("search")
  .argument("<query>", "What to search for in the books")
  .option("-n, --top-k <n>", "Number of results", "5")
  .option("-b, --book <stem>", "Filter by book ID (source_stem)")
  .option("--full-text", "Include full passage text")
  .description("Search structured passages across the library")
  .action(
    async (
      query: string,
      opts: { topK: string; book?: string; fullText?: boolean },
    ) => {
      const apiUrl = getApiUrl();
      try {
        const response = await searchPassages(apiUrl, {
          q: query,
          top_k: parseInt(opts.topK, 10),
          book: opts.book,
          include_text: Boolean(opts.fullText),
        });
        if (response.results.length === 0) {
          console.log("No passages found.");
          return;
        }

        for (const [index, result] of response.results.entries()) {
          printPassageSummary(index + 1, result, Boolean(opts.fullText));
        }
      } catch (error) {
        handleConnectionError(error, apiUrl);
      }
    },
  );

program
  .command("passage")
  .argument("<doc-id>", "Passage ID")
  .description("Fetch a single passage by doc_id")
  .action(async (docId: string) => {
    const apiUrl = getApiUrl();
    try {
      const response = await fetchPassage(apiUrl, docId);
      printPassageSummary(1, response.passage, true);
    } catch (error) {
      handleConnectionError(error, apiUrl);
    }
  });

program
  .command("context")
  .argument("<doc-id>", "Passage ID")
  .option("--before <n>", "Chunks before the center passage", "1")
  .option("--after <n>", "Chunks after the center passage", "1")
  .description("Expand passage context with neighboring chunks")
  .action(async (docId: string, opts: { before: string; after: string }) => {
    const apiUrl = getApiUrl();
    try {
      const response = await fetchPassageContext(apiUrl, {
        doc_id: docId,
        before: parseInt(opts.before, 10),
        after: parseInt(opts.after, 10),
      });
      console.log(`${response.book_title}${response.section ? ` > ${response.section}` : ""}`);
      console.log(
        `doc_id=${response.doc_id} | chunks=${response.chunk_count} | before=${response.before} | after=${response.after}`,
      );
      console.log();
      console.log(response.text);
    } catch (error) {
      handleConnectionError(error, apiUrl);
    }
  });

program
  .command("section")
  .requiredOption("-b, --book <stem>", "Book source_stem")
  .requiredOption("-s, --section <name>", "Section title")
  .description("Fetch a full section")
  .action(async (opts: { book: string; section: string }) => {
    const apiUrl = getApiUrl();
    try {
      const response = await fetchSection(apiUrl, opts);
      console.log(`${response.book_title} > ${response.section}`);
      console.log(`book=${response.book} | chunks=${response.chunk_count}`);
      console.log();
      console.log(response.text);
    } catch (error) {
      handleConnectionError(error, apiUrl);
    }
  });

program
  .command("mcp")
  .description("Run the MCP stdio proxy against the configured Book RAG API")
  .action(() => {
    runMcpServer(getApiUrl());
  });

const skills = program.command("skills").description("Manage AI coding skills");

skills
  .command("install")
  .option("--claude", "Install for Claude Code")
  .option("--cursor", "Install for Cursor")
  .option("--global", "Install globally (~/.claude/skills/)")
  .description("Install the search-book skill")
  .action(async (opts) => {
    const apiUrl = getApiUrl();
    const ok = await healthCheck(apiUrl);
    if (!ok) {
      console.error(`Cannot reach Book RAG server at ${apiUrl}`);
      process.exitCode = 1;
      return;
    }

    console.log("Installing search-book skill...");
    await installSkill(apiUrl, opts);
    console.log();
    console.log(`Book RAG server URL: ${apiUrl}`);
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

program
  .command("setup")
  .option("--claude", "Set up for Claude Code")
  .option("--cursor", "Set up for Cursor")
  .option("--global", "Install globally")
  .description("Quick setup: verify API and install skill")
  .action(async (opts) => {
    const apiUrl = getApiUrl();

    console.log("book7 setup");
    console.log();

    process.stdout.write(`  Checking Book RAG server at ${apiUrl}... `);
    const ok = await healthCheck(apiUrl);
    if (!ok) {
      console.log("x");
      console.error();
      console.error(`  Book RAG server is not reachable at ${apiUrl}`);
      process.exitCode = 1;
      return;
    }
    console.log("ok");

    const books = await fetchBooks(apiUrl);
    console.log(`  Found ${books.total} book(s):`);
    for (const book of books.books) {
      console.log(`    - ${book.book_title} (${book.chunks} chunks)`);
    }
    console.log();

    console.log("  Installing skill...");
    await installSkill(apiUrl, opts);
    console.log();
    console.log("Done.");
  });

program
  .command("config")
  .argument("[url]", "Book RAG API URL to save")
  .description("Show or set the persistent API URL")
  .action((url?: string) => {
    if (url) {
      const normalized = normalizeUrl(url);
      saveConfig({ ...loadConfig(), apiUrl: normalized });
      console.log(`Saved API URL: ${normalized}`);
      return;
    }

    const config = loadConfig();
    const current = resolveApiUrl(config) || DEFAULT_API_URL;
    const source = resolveApiUrl(config) ? "~/.book7.json" : "default";
    console.log(`API URL: ${current} (${source})`);
  });

function normalizeUrl(url: string): string {
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    return `http://${url}`;
  }
  return url;
}

function printPassageSummary(
  index: number,
  passage: Passage,
  includeText: boolean,
): void {
  console.log(`\n[${index}] ${passage.book_title}`);
  console.log(`  doc_id: ${passage.doc_id}`);
  console.log(`  pages: ${passage.page_start}-${passage.page_end}`);
  if (passage.section) {
    console.log(`  section: ${passage.section}`);
  }
  console.log(`  score: ${passage.score.toFixed(3)}`);
  console.log();
  console.log(includeText ? passage.text ?? passage.snippet : passage.snippet);
}

function handleConnectionError(error: unknown, apiUrl: string): void {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("ECONNREFUSED") || message.includes("fetch failed")) {
    console.error(`Cannot connect to Book RAG server at ${apiUrl}`);
  } else {
    console.error(`Error: ${message}`);
  }
  process.exitCode = 1;
}

program.parse();
