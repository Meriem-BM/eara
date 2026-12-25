// The columns each of our types needs. Never the embedding or the search index, which are large.

export const PERSON_COLUMNS = [
  'id',
  'workspace_id',
  'user_id',
  'role',
  'display_name',
  'merged_into',
  'created_at',
  'is_member',
] as const;

export const THREAD_COLUMNS = [
  'id',
  'workspace_id',
  'connection_id',
  'channel',
  'external_id',
  'title',
  'series_key',
  'started_at',
  'audience_set_id',
  'shared_with_company',
] as const;

export const EPISODE_COLUMNS = [
  'id',
  'workspace_id',
  'thread_id',
  'channel',
  'author_id',
  'audience_set_id',
  'occurred_at',
  'ingested_at',
  'content',
  'content_hash',
  'raw_uri',
  'start_ms',
  'end_ms',
  'meta',
  'deleted_at',
] as const;

export const ENTITY_COLUMNS = [
  'id',
  'workspace_id',
  'kind',
  'canonical_name',
  'description',
  'merged_into',
  'created_at',
] as const;

export const RECORD_COLUMNS = [
  'id',
  'workspace_id',
  'kind',
  'content',
  'attrs',
  'asserted_by',
  'held_by',
  'commitment_state',
  'audience_set_id',
  'chain_id',
  'version',
  'valid_from',
  'valid_to',
  'recorded_at',
  'retracted_at',
  'confidence',
  'extractor',
] as const;
