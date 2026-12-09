ALTER TABLE public.curator_playlists ADD COLUMN helper_only boolean NOT NULL DEFAULT false;
ALTER TABLE public.beta_room_playlists ADD COLUMN helper_only boolean NOT NULL DEFAULT false;