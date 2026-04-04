/**
 * Structured HTTP client for the Book RAG server.
 */

export interface BookInfo {
  source_stem: string;
  source: string;
  book_title: string;
  chunks: number;
}

export interface LibraryStatus {
  status: string;
  collection_name: string;
  embedding_model: string;
  rerank_enabled: boolean;
  books_count: number;
  chunks_count: number;
  books: BookInfo[];
}

export interface BooksResponse {
  query?: string | null;
  total: number;
  books: BookInfo[];
}

export interface Passage {
  doc_id: string;
  source_stem: string;
  book_title: string;
  section: string;
  page_start: number;
  page_end: number;
  chunk_index: number;
  document_id: string;
  chapter_id: string;
  chapter_title: string;
  chapter_path: string;
  heading_level: number;
  epub_item_href: string;
  score: number;
  snippet: string;
  text?: string;
}

export interface SearchPassagesResponse {
  query: string;
  book?: string | null;
  top_k: number;
  count: number;
  results: Passage[];
}

export interface PassageResponse {
  passage: Passage;
}

export interface PassageContextResponse {
  doc_id: string;
  before: number;
  after: number;
  book: string;
  book_title: string;
  section: string;
  chunk_count: number;
  text: string;
  chunks: Passage[];
}

export interface SectionResponse {
  book: string;
  book_title: string;
  section: string;
  chunk_count: number;
  chunk_ids: string[];
  text: string;
  chunks: Passage[];
}

async function fetchJson<T>(url: URL | string): Promise<T> {
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Book RAG server error: ${resp.status} ${resp.statusText}`);
  }
  return resp.json() as Promise<T>;
}

export async function fetchStatus(apiUrl: string): Promise<LibraryStatus> {
  return fetchJson<LibraryStatus>(`${apiUrl}/api/status`);
}

export async function fetchBooks(
  apiUrl: string,
  params: { query?: string } = {},
): Promise<BooksResponse> {
  const url = new URL(`${apiUrl}/api/books`);
  if (params.query) {
    url.searchParams.set("query", params.query);
  }
  return fetchJson<BooksResponse>(url);
}

export async function searchPassages(
  apiUrl: string,
  params: { q: string; top_k?: number; book?: string; include_text?: boolean },
): Promise<SearchPassagesResponse> {
  const url = new URL(`${apiUrl}/api/passages/search`);
  url.searchParams.set("q", params.q);
  if (params.top_k !== undefined) {
    url.searchParams.set("top_k", String(params.top_k));
  }
  if (params.book) {
    url.searchParams.set("book", params.book);
  }
  if (params.include_text !== undefined) {
    url.searchParams.set("include_text", String(params.include_text));
  }
  return fetchJson<SearchPassagesResponse>(url);
}

export async function fetchPassage(
  apiUrl: string,
  docId: string,
): Promise<PassageResponse> {
  return fetchJson<PassageResponse>(`${apiUrl}/api/passages/${encodeURIComponent(docId)}`);
}

export async function fetchPassageContext(
  apiUrl: string,
  params: { doc_id: string; before?: number; after?: number },
): Promise<PassageContextResponse> {
  const url = new URL(
    `${apiUrl}/api/passages/${encodeURIComponent(params.doc_id)}/context`,
  );
  if (params.before !== undefined) {
    url.searchParams.set("before", String(params.before));
  }
  if (params.after !== undefined) {
    url.searchParams.set("after", String(params.after));
  }
  return fetchJson<PassageContextResponse>(url);
}

export async function fetchSection(
  apiUrl: string,
  params: { book: string; section: string },
): Promise<SectionResponse> {
  const url = new URL(`${apiUrl}/api/sections`);
  url.searchParams.set("book", params.book);
  url.searchParams.set("section", params.section);
  return fetchJson<SectionResponse>(url);
}

export async function healthCheck(apiUrl: string): Promise<boolean> {
  try {
    const resp = await fetch(`${apiUrl}/health`);
    return resp.ok;
  } catch {
    return false;
  }
}
