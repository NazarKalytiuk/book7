/**
 * HTTP client for the RAG server.
 */

export interface BookInfo {
  source_stem: string;
  source: string;
  book_title: string;
  chunks: number;
}

export interface SearchResult {
  text: string;
  source_stem: string;
  book_title: string;
  page_start: number;
  page_end: number;
  section: string;
  score: number;
}

export async function fetchBooks(ragUrl: string): Promise<BookInfo[]> {
  const resp = await fetch(`${ragUrl}/books`);
  if (!resp.ok) {
    throw new Error(`RAG server error: ${resp.status} ${resp.statusText}`);
  }
  return resp.json() as Promise<BookInfo[]>;
}

export async function searchBooks(
  ragUrl: string,
  params: { q: string; top_k?: number; book?: string },
): Promise<SearchResult[]> {
  const url = new URL(`${ragUrl}/search`);
  url.searchParams.set("q", params.q);
  if (params.top_k) url.searchParams.set("top_k", String(params.top_k));
  if (params.book) url.searchParams.set("book", params.book);

  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`RAG server error: ${resp.status} ${resp.statusText}`);
  }
  return resp.json() as Promise<SearchResult[]>;
}

export async function fetchContext(
  ragUrl: string,
  params: { q: string; top_k?: number; book?: string },
): Promise<string> {
  const url = new URL(`${ragUrl}/context`);
  url.searchParams.set("q", params.q);
  if (params.top_k) url.searchParams.set("top_k", String(params.top_k));
  if (params.book) url.searchParams.set("book", params.book);

  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`RAG server error: ${resp.status} ${resp.statusText}`);
  }
  return resp.text();
}

export async function fetchSection(
  ragUrl: string,
  params: { book: string; section: string },
): Promise<string> {
  const url = new URL(`${ragUrl}/section`);
  url.searchParams.set("book", params.book);
  url.searchParams.set("section", params.section);

  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`RAG server error: ${resp.status} ${resp.statusText}`);
  }
  return resp.text();
}

export async function healthCheck(ragUrl: string): Promise<boolean> {
  try {
    const resp = await fetch(`${ragUrl}/health`);
    return resp.ok;
  } catch {
    return false;
  }
}
