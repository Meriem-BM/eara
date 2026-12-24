/** The Postgres error codes we act on. */
export const PG_ERROR = {
  /** Row-level security, or one of our functions, refused. */
  forbidden: '42501',
  /** One of our functions found nothing. */
  notFound: 'P0002',
  /** A unique constraint refused the row. */
  duplicate: '23505',
} as const;
