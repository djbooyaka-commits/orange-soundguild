CREATE TABLE public.spotify_helper_artist_catalog_cache (
 owner_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 artist_id text NOT NULL,
 album_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
 tracks jsonb NOT NULL DEFAULT '[]'::jsonb,
 next_album integer NOT NULL DEFAULT 0,
 complete boolean NOT NULL DEFAULT false,
 refreshed_at timestamptz NOT NULL DEFAULT now(),
 retry_at timestamptz
);
GRANT ALL ON public.spotify_helper_artist_catalog_cache TO service_role;
ALTER TABLE public.spotify_helper_artist_catalog_cache ENABLE ROW LEVEL SECURITY;