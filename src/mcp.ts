import {
  fetchBooks,
  fetchPassage,
  fetchPassageContext,
  fetchSection,
  fetchStatus,
  searchPassages,
  type BooksResponse,
  type LibraryStatus,
  type PassageContextResponse,
  type PassageResponse,
  type SearchPassagesResponse,
  type SectionResponse,
} from "./api.js";

const TOOLS = [
  {
    name: "library_status",
    description:
      "Return collection metadata, number of books/chunks, active embedding model, and reranker status.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "list_books",
    description: "List books available in the library. Optionally filter by title or source_stem.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Optional title/source_stem filter.",
        },
      },
    },
  },
  {
    name: "search_passages",
    description:
      "Search for relevant passages. Returns doc_id, score, section, pages, snippet, and optionally full text.",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "What to search for in the library.",
        },
        book: {
          type: "string",
          description: "Optional source_stem filter.",
        },
        top_k: {
          type: "integer",
          description: "Number of results to return (default 5, max 20).",
          default: 5,
        },
        include_text: {
          type: "boolean",
          description: "Include full passage text in each result.",
          default: false,
        },
      },
      required: ["query"],
    },
  },
  {
    name: "get_passage",
    description: "Fetch a single passage by doc_id, including full text and metadata.",
    inputSchema: {
      type: "object",
      properties: {
        doc_id: {
          type: "string",
          description: "Exact passage ID returned by search_passages.",
        },
      },
      required: ["doc_id"],
    },
  },
  {
    name: "expand_passage_context",
    description:
      "Fetch neighboring chunks around a passage to recover more context when the initial snippet is too narrow.",
    inputSchema: {
      type: "object",
      properties: {
        doc_id: {
          type: "string",
          description: "Exact passage ID returned by search_passages.",
        },
        before: {
          type: "integer",
          description: "How many chunks before the center chunk to include.",
          default: 1,
        },
        after: {
          type: "integer",
          description: "How many chunks after the center chunk to include.",
          default: 1,
        },
      },
      required: ["doc_id"],
    },
  },
  {
    name: "get_section",
    description:
      "Fetch a full section by exact book source_stem and section title. Use this after search_passages.",
    inputSchema: {
      type: "object",
      properties: {
        book: {
          type: "string",
          description: "Exact source_stem of the book.",
        },
        section: {
          type: "string",
          description: "Exact section title.",
        },
      },
      required: ["book", "section"],
    },
  },
];

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

export function runMcpServer(apiUrl: string): void {
  let buffer: Buffer<ArrayBufferLike> = Buffer.alloc(0);

  process.stdin.on("data", (chunk: string | Buffer) => {
    const nextChunk = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    buffer = Buffer.concat([buffer, nextChunk]);
    buffer = processIncomingBuffer(buffer, apiUrl);
  });

  process.stdin.on("end", () => {
    process.exit(0);
  });
}

function processIncomingBuffer(
  buffer: Buffer<ArrayBufferLike>,
  apiUrl: string,
): Buffer<ArrayBufferLike> {
  while (true) {
    const headerEnd = buffer.indexOf("\r\n\r\n");
    if (headerEnd === -1) {
      return buffer;
    }

    const headerText = buffer.subarray(0, headerEnd).toString("ascii");
    const contentLength = parseContentLength(headerText);
    if (contentLength === null) {
      return Buffer.alloc(0);
    }

    const bodyStart = headerEnd + 4;
    const bodyEnd = bodyStart + contentLength;
    if (buffer.length < bodyEnd) {
      return buffer;
    }

    const body = buffer.subarray(bodyStart, bodyEnd).toString("utf-8");
    buffer = buffer.subarray(bodyEnd);
    void handleMessage(body, apiUrl);
  }
}

function parseContentLength(headerText: string): number | null {
  const lines = headerText.split("\r\n");
  for (const line of lines) {
    const [name, ...rest] = line.split(":");
    if (name?.toLowerCase() === "content-length") {
      const value = Number.parseInt(rest.join(":").trim(), 10);
      return Number.isFinite(value) ? value : null;
    }
  }
  return null;
}

async function handleMessage(rawBody: string, apiUrl: string): Promise<void> {
  let request: JsonRpcRequest;

  try {
    request = JSON.parse(rawBody) as JsonRpcRequest;
  } catch (error) {
    writeResponse({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: `Parse error: ${String(error)}` },
    });
    return;
  }

  const response = await dispatch(request, apiUrl);
  if (response !== null) {
    writeResponse(response);
  }
}

async function dispatch(
  request: JsonRpcRequest,
  apiUrl: string,
): Promise<JsonRpcResponse | null> {
  switch (request.method) {
    case "initialize":
      return {
        jsonrpc: "2.0",
        id: request.id ?? null,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: {
            name: "book7-mcp",
            version: "0.2.1",
          },
        },
      };

    case "notifications/initialized":
      return null;

    case "ping":
      return { jsonrpc: "2.0", id: request.id ?? null, result: {} };

    case "tools/list":
      return {
        jsonrpc: "2.0",
        id: request.id ?? null,
        result: { tools: TOOLS },
      };

    case "tools/call":
      return handleToolCall(request, apiUrl);

    default:
      return {
        jsonrpc: "2.0",
        id: request.id ?? null,
        error: { code: -32601, message: `Unknown method: ${request.method}` },
      };
  }
}

async function handleToolCall(
  request: JsonRpcRequest,
  apiUrl: string,
): Promise<JsonRpcResponse> {
  const params = request.params ?? {};
  const toolName = asOptionalString(params.name) ?? "";
  const argumentsObject = asObject(params.arguments);

  try {
    const payload = await dispatchTool(toolName, argumentsObject, apiUrl);
    return {
      jsonrpc: "2.0",
      id: request.id ?? null,
      result: {
        content: [{ type: "text", text: summarizePayload(toolName, payload) }],
        structuredContent: payload,
      },
    };
  } catch (error) {
    return {
      jsonrpc: "2.0",
      id: request.id ?? null,
      result: {
        content: [{ type: "text", text: `Error: ${formatError(error)}` }],
        isError: true,
      },
    };
  }
}

async function dispatchTool(
  toolName: string,
  args: Record<string, unknown>,
  apiUrl: string,
): Promise<
  | LibraryStatus
  | BooksResponse
  | SearchPassagesResponse
  | PassageResponse
  | PassageContextResponse
  | SectionResponse
> {
  switch (toolName) {
    case "library_status":
      return fetchStatus(apiUrl);

    case "list_books":
      return fetchBooks(apiUrl, { query: asOptionalString(args.query) ?? undefined });

    case "search_passages":
      return searchPassages(apiUrl, {
        q: requiredString(args.query, "query"),
        top_k: clampInt(args.top_k, 5, 1, 20),
        book: asOptionalString(args.book) ?? undefined,
        include_text: asBoolean(args.include_text, false),
      });

    case "get_passage":
      return fetchPassage(apiUrl, requiredString(args.doc_id, "doc_id"));

    case "expand_passage_context":
      return fetchPassageContext(apiUrl, {
        doc_id: requiredString(args.doc_id, "doc_id"),
        before: clampInt(args.before, 1, 0, 10),
        after: clampInt(args.after, 1, 0, 10),
      });

    case "get_section":
      return fetchSection(apiUrl, {
        book: requiredString(args.book, "book"),
        section: requiredString(args.section, "section"),
      });

    default:
      throw new Error(`Unknown tool: ${toolName}`);
  }
}

function writeResponse(response: JsonRpcResponse): void {
  const body = Buffer.from(JSON.stringify(response), "utf-8");
  const header = Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, "ascii");
  process.stdout.write(header);
  process.stdout.write(body);
}

function summarizePayload(
  toolName: string,
  payload:
    | LibraryStatus
    | BooksResponse
    | SearchPassagesResponse
    | PassageResponse
    | PassageContextResponse
    | SectionResponse,
): string {
  if (toolName === "library_status") {
    const status = payload as LibraryStatus;
    return `Library ready: ${status.books_count} books, ${status.chunks_count} chunks, collection=${status.collection_name}, embedding=${status.embedding_model}, rerank_enabled=${status.rerank_enabled}`;
  }

  if (toolName === "list_books") {
    const books = (payload as BooksResponse).books;
    if (books.length === 0) {
      return "No matching books found.";
    }
    return [
      `Found ${books.length} book(s):`,
      ...books.map(
        (book) =>
          `- ${book.book_title} | source_stem=${book.source_stem} | chunks=${book.chunks}`,
      ),
    ].join("\n");
  }

  if (toolName === "search_passages") {
    const search = payload as SearchPassagesResponse;
    if (search.results.length === 0) {
      return "No passages found.";
    }
    const lines = [`Found ${search.results.length} passage(s) for query: ${search.query}`];
    for (const [index, result] of search.results.entries()) {
      const section = result.section ? ` | section=${result.section}` : "";
      lines.push(
        `${index + 1}. ${result.doc_id} | ${result.book_title} | pp. ${result.page_start}-${result.page_end}${section} | score=${result.score.toFixed(3)}`,
      );
      lines.push(result.snippet);
    }
    return lines.join("\n");
  }

  if (toolName === "get_passage") {
    const passage = (payload as PassageResponse).passage;
    const section = passage.section ? ` > ${passage.section}` : "";
    return `${passage.book_title}${section}\ndoc_id=${passage.doc_id} | pp. ${passage.page_start}-${passage.page_end}\n\n${passage.text ?? passage.snippet}`;
  }

  if (toolName === "expand_passage_context") {
    const context = payload as PassageContextResponse;
    return `Expanded context for ${context.doc_id} with ${context.chunk_count} chunk(s).\n\n${context.text}`;
  }

  const section = payload as SectionResponse;
  return `${section.book_title} > ${section.section}\n\n${section.text}`;
}

function asObject(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

function requiredString(value: unknown, key: string): string {
  const text = asOptionalString(value);
  if (!text) {
    throw new Error(`Missing required argument: ${key}`);
  }
  return text;
}

function asOptionalString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function clampInt(
  value: unknown,
  defaultValue: number,
  min: number,
  max: number,
): number {
  const raw =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number.parseInt(value, 10)
        : defaultValue;
  if (!Number.isFinite(raw)) {
    return defaultValue;
  }
  return Math.min(max, Math.max(min, Math.trunc(raw)));
}

function asBoolean(value: unknown, defaultValue: boolean): boolean {
  if (typeof value === "boolean") {
    return value;
  }
  if (typeof value === "string") {
    if (value === "true") return true;
    if (value === "false") return false;
  }
  return defaultValue;
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
