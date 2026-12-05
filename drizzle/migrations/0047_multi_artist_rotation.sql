CREATE TABLE public.spotify_helper_rotation_artists (
 owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 artist_id text NOT NULL CHECK (artist_id ~ '^[A-Za-z0-9]{22}$'),
 artist_name text NOT NULL DEFAULT '',
 added_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (owner_id, artist_id)
);
GRANT ALL ON public.spotify_helper_rotation_artists TO service_role;
ALTER TABLE public.spotify_helper_rotation_artists ENABLE ROW LEVEL SECURITY;
INSERT INTO public.spotify_helper_rotation_artists(owner_id, artist_id, artist_name)
SELECT owner_id, artist_id, 'OM BooyakaMix' FROM public.spotify_helper_artist_settings ON CONFLICT DO NOTHING;
INSERT INTO public.spotify_helper_rotation_artists(owner_id, artist_id, artist_name)
VALUES ('768cac29-3014-4b97-b01c-9074cafb9f1e', '1UajYLxDGr4g3N9EIJJtvJ', 'OM BooyakaMix') ON CONFLICT DO NOTHING;
COMMENT ON TABLE public.spotify_helper_artist_settings IS 'DEPRECATED: replaced by spotify_helper_rotation_artists';
ALTER TABLE public.spotify_helper_artist_catalog_cache DROP CONSTRAINT spotify_helper_artist_catalog_cache_pkey;
ALTER TABLE public.spotify_helper_artist_catalog_cache ADD PRIMARY KEY (owner_id, artist_id);