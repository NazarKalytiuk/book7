# book7

`book7` is the client-side companion for Book RAG.

It gives you:

- a human CLI for searching a remote book library
- an MCP stdio proxy for Codex / Claude Code / other MCP-compatible tools

The actual indexed data lives in the Book RAG server. `book7` talks to that server over HTTP.

## Install

Latest release:

```bash
curl -fsSL https://raw.githubusercontent.com/NazarKalytiuk/book7/main/install.sh | sh
```

From a local checkout:

```bash
./install.sh
```

Custom install location:

```bash
BOOK7_INSTALL_DIR="$HOME/.local/bin" \
BOOK7_INSTALL_ROOT="$HOME/.local/share/book7" \
curl -fsSL https://raw.githubusercontent.com/NazarKalytiuk/book7/main/install.sh | sh
```

The installer builds the client locally and installs two wrappers:

- `book7`
- `book7-mcp`

For GitHub installs, `install.sh` downloads the latest release artifact `book7-package.tar.gz`, verifies `book7-checksums.txt` when available, installs runtime dependencies, and writes the wrappers.

## Configure

```bash
book7 config http://192.168.1.10:7777
book7 status
```

You can also use env vars:

```bash
BOOK7_API_URL=http://192.168.1.10:7777
RAG_API_URL=http://192.168.1.10:7777
```

## CLI usage

```bash
book7 status
book7 books
book7 books distributed
book7 search "bounded context strategic design"
book7 search "event sourcing" --book "Building event-driven microservices _ leveraging -- Adam Bellemare -- First edition, Sebastopol, CA, 2020"
book7 passage "<doc-id>"
book7 context "<doc-id>" --before 1 --after 2
book7 section --book "<source_stem>" --section "Introduction to Domain-Driven Design and Bounded Contexts"
```

## MCP usage

The dedicated MCP binary is:

```bash
book7-mcp
```

Typical MCP config:

```json
{
  "mcpServers": {
    "book7": {
      "command": "book7-mcp",
      "args": [],
      "env": {
        "BOOK7_API_URL": "http://192.168.1.10:7777"
      }
    }
  }
}
```

Available tools:

- `library_status`
- `list_books`
- `search_passages`
- `get_passage`
- `expand_passage_context`
- `get_section`

## Model

Recommended deployment model:

- run `rag` on one machine in your LAN or on your server
- install `book7` on every client machine
- point each `book7` / `book7-mcp` instance at the shared API URL

## Releases

Push a tag like `v0.2.0` to trigger the release workflow:

```bash
git tag v0.2.0
git push origin v0.2.0
```

That workflow publishes:

- `book7-package.tar.gz`
- `book7-checksums.txt`
