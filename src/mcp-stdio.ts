#!/usr/bin/env node

import { loadConfig, resolveApiUrl } from "./config.js";
import { runMcpServer } from "./mcp.js";

const envApiUrl = process.env.BOOK7_API_URL || process.env.RAG_API_URL;
const apiUrl = envApiUrl || resolveApiUrl(loadConfig()) || "http://localhost:7777";

runMcpServer(apiUrl);
