-- 060_mood_playlists.sql
-- Mood player playlists. Document-first JSONB collection (peer_game_sessions shape).
-- Profile /profile/songs writes this table. Postgres does not create it on demand.

CREATE TABLE IF NOT EXISTS public.mood_playlists (
    id character varying(255) PRIMARY KEY DEFAULT (gen_random_uuid())::text,
    data jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamp with time zone NOT NULL DEFAULT now(),
    updated_at timestamp with time zone NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.mood_playlists IS
  'Mood player playlists — ownerId, visibility, songs[]; profile /profile/songs';

CREATE INDEX IF NOT EXISTS idx_mood_playlists_owner
  ON public.mood_playlists ((data->>'ownerId'));
CREATE INDEX IF NOT EXISTS idx_mood_playlists_visibility
  ON public.mood_playlists ((data->>'visibility'));
CREATE INDEX IF NOT EXISTS idx_mood_playlists_username
  ON public.mood_playlists ((data->>'username'));
CREATE INDEX IF NOT EXISTS idx_mood_playlists_updated_at
  ON public.mood_playlists ((data->>'updatedAt'));
CREATE INDEX IF NOT EXISTS idx_mood_playlists_data_gin
  ON public.mood_playlists USING gin (data);

INSERT INTO schema_versions (version, description, applied_by)
SELECT '060',
       'mood_playlists: JSONB collection for profile mood player playlists',
       current_user
WHERE NOT EXISTS (
  SELECT 1 FROM schema_versions WHERE version = '060'
);
