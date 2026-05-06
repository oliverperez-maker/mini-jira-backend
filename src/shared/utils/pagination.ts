export interface OffsetPaginationParams {
  page: number;
  limit: number;
}

export interface CursorPaginationParams {
  cursor?: string;
  limit: number;
}

export function parseOffsetPagination(query: {
  page?: string;
  limit?: string;
}): OffsetPaginationParams {
  const page = Math.max(1, parseInt(query.page ?? "1", 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit ?? "20", 10) || 20));
  return { page, limit };
}

export function parseCursorPagination(query: {
  cursor?: string;
  limit?: string;
}): CursorPaginationParams {
  const limit = Math.min(50, Math.max(1, parseInt(query.limit ?? "20", 10) || 20));
  return { cursor: query.cursor, limit };
}
