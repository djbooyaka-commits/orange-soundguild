export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      ad_campaigns: {
        Row: {
          amount_cents: number
          created_at: string
          dest_url: string | null
          ends_at: string | null
          headline: string | null
          id: string
          image_url: string | null
          mode: Database["public"]["Enums"]["ad_mode"]
          package: Database["public"]["Enums"]["ad_package"]
          paypal_order_id: string | null
          placements: string[]
          starts_at: string | null
          status: Database["public"]["Enums"]["ad_status"]
          track_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          dest_url?: string | null
          ends_at?: string | null
          headline?: string | null
          id?: string
          image_url?: string | null
          mode: Database["public"]["Enums"]["ad_mode"]
          package: Database["public"]["Enums"]["ad_package"]
          paypal_order_id?: string | null
          placements: string[]
          starts_at?: string | null
          status?: Database["public"]["Enums"]["ad_status"]
          track_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          dest_url?: string | null
          ends_at?: string | null
          headline?: string | null
          id?: string
          image_url?: string | null
          mode?: Database["public"]["Enums"]["ad_mode"]
          package?: Database["public"]["Enums"]["ad_package"]
          paypal_order_id?: string | null
          placements?: string[]
          starts_at?: string | null
          status?: Database["public"]["Enums"]["ad_status"]
          track_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ad_campaigns_track_id_fkey"
            columns: ["track_id"]
            isOneToOne: false
            referencedRelation: "tracks"
            referencedColumns: ["id"]
          },
        ]
      }
      artist_subscriptions: {
        Row: {
          amount: number
          expires_at: string
          from_wallet: string
          id: string
          network: string
          paid_at: string
          tier: string
          token: string
          tx_signature: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          expires_at: string
          from_wallet: string
          id?: string
          network?: string
          paid_at?: string
          tier?: string
          token: string
          tx_signature: string
          user_id: string
        }
        Update: {
          amount?: number
          expires_at?: string
          from_wallet?: string
          id?: string
          network?: string
          paid_at?: string
          tier?: string
          token?: string
          tx_signature?: string
          user_id?: string
        }
        Relationships: []
      }
      beta_playlist_auto_removals: {
        Row: {
          id: string
          playlist_id: string
          removed_at: string
          spotify_track_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          playlist_id: string
          removed_at?: string
          spotify_track_id: string
          user_id: string
        }
        Update: {
          id?: string
          playlist_id?: string
          removed_at?: string
          spotify_track_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "beta_playlist_auto_removals_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "beta_room_playlists"
            referencedColumns: ["id"]
          },
        ]
      }
      beta_playlist_member_links: {
        Row: {
          created_at: string
          facebook_name: string | null
          facebook_url: string | null
          id: string
          playlist_id: string
          spotify_artist_name: string | null
          spotify_artist_url: string | null
          track_name: string | null
          track_url: string | null
          track2_name: string | null
          track2_url: string | null
          track3_name: string | null
          track3_url: string | null
          track4_name: string | null
          track4_url: string | null
          track5_name: string | null
          track5_url: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          facebook_name?: string | null
          facebook_url?: string | null
          id?: string
          playlist_id: string
          spotify_artist_name?: string | null
          spotify_artist_url?: string | null
          track_name?: string | null
          track_url?: string | null
          track2_name?: string | null
          track2_url?: string | null
          track3_name?: string | null
          track3_url?: string | null
          track4_name?: string | null
          track4_url?: string | null
          track5_name?: string | null
          track5_url?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          facebook_name?: string | null
          facebook_url?: string | null
          id?: string
          playlist_id?: string
          spotify_artist_name?: string | null
          spotify_artist_url?: string | null
          track_name?: string | null
          track_url?: string | null
          track2_name?: string | null
          track2_url?: string | null
          track3_name?: string | null
          track3_url?: string | null
          track4_name?: string | null
          track4_url?: string | null
          track5_name?: string | null
          track5_url?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "beta_playlist_member_links_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "beta_room_playlists"
            referencedColumns: ["id"]
          },
        ]
      }
      beta_playlist_member_removals: {
        Row: {
          created_at: string
          id: string
          playlist_id: string
          removed_by: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          playlist_id: string
          removed_by: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          playlist_id?: string
          removed_by?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "beta_playlist_member_removals_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "beta_room_playlists"
            referencedColumns: ["id"]
          },
        ]
      }
      beta_playlist_member_targets: {
        Row: {
          created_at: string
          playlist_id: string
          target_min: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          playlist_id: string
          target_min: number
          user_id: string
        }
        Update: {
          created_at?: string
          playlist_id?: string
          target_min?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "beta_playlist_member_targets_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "beta_room_playlists"
            referencedColumns: ["id"]
          },
        ]
      }
      beta_playlist_tracking_sessions: {
        Row: {
          created_at: string
          id: string
          playlist_id: string
          started_at: string
          stopped_at: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          playlist_id: string
          started_at?: string
          stopped_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          playlist_id?: string
          started_at?: string
          stopped_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "beta_playlist_tracking_sessions_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "beta_room_playlists"
            referencedColumns: ["id"]
          },
        ]
      }
      beta_point_adjustments: {
        Row: {
          batch_id: string | null
          created_at: string
          curator_id: string
          delta: number
          id: string
          playlist_id: string
          reason: string | null
          room_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          batch_id?: string | null
          created_at?: string
          curator_id: string
          delta: number
          id?: string
          playlist_id: string
          reason?: string | null
          room_id: string
          user_id: string
        }
        Update: {
          batch_id?: string | null
          created_at?: string
          curator_id?: string
          delta?: number
          id?: string
          playlist_id?: string
          reason?: string | null
          room_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "beta_point_adjustments_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "beta_room_playlists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "beta_point_adjustments_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "beta_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      beta_room_lastfm_accounts: {
        Row: {
          created_at: string
          lastfm_username: string
          room_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          lastfm_username: string
          room_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          lastfm_username?: string
          room_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "beta_room_lastfm_accounts_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "beta_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      beta_room_links: {
        Row: {
          created_at: string
          id: string
          name: string
          position: number
          room_id: string
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          position?: number
          room_id: string
          updated_at?: string
          url: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          position?: number
          room_id?: string
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "beta_room_links_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "beta_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      beta_room_members: {
        Row: {
          created_at: string
          id: string
          last_polled_at: string | null
          room_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_polled_at?: string | null
          room_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          last_polled_at?: string | null
          room_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "beta_room_members_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "beta_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      beta_room_playlists: {
        Row: {
          accept_pool_submissions: boolean
          auto_remove_expired: boolean
          auto_remove_stars: number | null
          created_at: string
          curator_notice: string | null
          daily_submission_limit: number | null
          external_url: string | null
          genre: string | null
          helper_only: boolean
          id: string
          image_url: string | null
          is_team: boolean
          min_period_days: number
          name: string
          pass_last_run_at: string
          pass_slot_utc: number | null
          pass_utc_offset: number
          platform: string
          room_id: string
          spotify_playlist_id: string
          track_hold_days: number
          updated_at: string
          weekly_min: number
        }
        ComputedFields: never
        Insert: {
          accept_pool_submissions?: boolean
          auto_remove_expired?: boolean
          auto_remove_stars?: number | null
          created_at?: string
          curator_notice?: string | null
          daily_submission_limit?: number | null
          external_url?: string | null
          genre?: string | null
          helper_only?: boolean
          id?: string
          image_url?: string | null
          is_team?: boolean
          min_period_days?: number
          name: string
          pass_last_run_at?: string
          pass_slot_utc?: number | null
          pass_utc_offset?: number
          platform?: string
          room_id: string
          spotify_playlist_id: string
          track_hold_days?: number
          updated_at?: string
          weekly_min?: number
        }
        Update: {
          accept_pool_submissions?: boolean
          auto_remove_expired?: boolean
          auto_remove_stars?: number | null
          created_at?: string
          curator_notice?: string | null
          daily_submission_limit?: number | null
          external_url?: string | null
          genre?: string | null
          helper_only?: boolean
          id?: string
          image_url?: string | null
          is_team?: boolean
          min_period_days?: number
          name?: string
          pass_last_run_at?: string
          pass_slot_utc?: number | null
          pass_utc_offset?: number
          platform?: string
          room_id?: string
          spotify_playlist_id?: string
          track_hold_days?: number
          updated_at?: string
          weekly_min?: number
        }
        Relationships: [
          {
            foreignKeyName: "beta_room_playlists_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "beta_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      beta_room_tracks: {
        Row: {
          artist_name: string | null
          created_at: string
          id: string
          playlist_id: string | null
          room_id: string
          spotify_track_id: string
          track_name: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          artist_name?: string | null
          created_at?: string
          id?: string
          playlist_id?: string | null
          room_id: string
          spotify_track_id: string
          track_name?: string | null
          updated_at?: string
        }
        Update: {
          artist_name?: string | null
          created_at?: string
          id?: string
          playlist_id?: string | null
          room_id?: string
          spotify_track_id?: string
          track_name?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "beta_room_tracks_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "beta_room_playlists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "beta_room_tracks_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "beta_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      beta_rooms: {
        Row: {
          created_at: string
          daily_submission_limit: number
          description: string | null
          id: string
          invite_code: string
          links_tab_name: string | null
          name: string
          owner_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          daily_submission_limit?: number
          description?: string | null
          id?: string
          invite_code?: string
          links_tab_name?: string | null
          name: string
          owner_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          daily_submission_limit?: number
          description?: string | null
          id?: string
          invite_code?: string
          links_tab_name?: string | null
          name?: string
          owner_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      beta_stream_points: {
        Row: {
          created_at: string
          id: string
          play_ends_at: string | null
          played_at: string
          playlist_id: string | null
          room_id: string
          source: string | null
          spotify_track_id: string
          spotify_track_name: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          play_ends_at?: string | null
          played_at: string
          playlist_id?: string | null
          room_id: string
          source?: string | null
          spotify_track_id: string
          spotify_track_name?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          play_ends_at?: string | null
          played_at?: string
          playlist_id?: string | null
          room_id?: string
          source?: string | null
          spotify_track_id?: string
          spotify_track_name?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "beta_stream_points_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "beta_room_playlists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "beta_stream_points_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "beta_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      beta_submissions: {
        Row: {
          added_to_spotify: boolean
          cost_points: number
          created_at: string
          curator_note: string | null
          daily_pass: boolean
          id: string
          owner_id: string
          playlist_id: string
          reviewed_at: string | null
          room_id: string
          spotify_error: string | null
          spotify_track_id: string
          spotify_track_name: string | null
          spotify_track_url: string
          status: Database["public"]["Enums"]["curator_submission_status"]
          submitter_user_id: string
          via_pool: boolean
        }
        ComputedFields: never
        Insert: {
          added_to_spotify?: boolean
          cost_points?: number
          created_at?: string
          curator_note?: string | null
          daily_pass?: boolean
          id?: string
          owner_id: string
          playlist_id: string
          reviewed_at?: string | null
          room_id: string
          spotify_error?: string | null
          spotify_track_id: string
          spotify_track_name?: string | null
          spotify_track_url: string
          status?: Database["public"]["Enums"]["curator_submission_status"]
          submitter_user_id: string
          via_pool?: boolean
        }
        Update: {
          added_to_spotify?: boolean
          cost_points?: number
          created_at?: string
          curator_note?: string | null
          daily_pass?: boolean
          id?: string
          owner_id?: string
          playlist_id?: string
          reviewed_at?: string | null
          room_id?: string
          spotify_error?: string | null
          spotify_track_id?: string
          spotify_track_name?: string | null
          spotify_track_url?: string
          status?: Database["public"]["Enums"]["curator_submission_status"]
          submitter_user_id?: string
          via_pool?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "beta_submissions_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "beta_room_playlists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "beta_submissions_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "beta_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      comments: {
        Row: {
          body: string
          created_at: string
          edited_at: string | null
          id: string
          parent_id: string | null
          track_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          edited_at?: string | null
          id?: string
          parent_id?: string | null
          track_id: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          edited_at?: string | null
          id?: string
          parent_id?: string | null
          track_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "comments_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "comments"
            referencedColumns: ["id"]
          },
        ]
      }
      curator_invite_links: {
        Row: {
          created_at: string
          curator_id: string
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          curator_id: string
          token?: string
        }
        Update: {
          created_at?: string
          curator_id?: string
          token?: string
        }
        Relationships: []
      }
      curator_invites: {
        Row: {
          created_at: string
          curator_id: string
          id: string
          responded_at: string | null
          status: Database["public"]["Enums"]["curator_invite_status"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          curator_id: string
          id?: string
          responded_at?: string | null
          status?: Database["public"]["Enums"]["curator_invite_status"]
          user_id: string
        }
        Update: {
          created_at?: string
          curator_id?: string
          id?: string
          responded_at?: string | null
          status?: Database["public"]["Enums"]["curator_invite_status"]
          user_id?: string
        }
        Relationships: []
      }
      curator_playlist_ignores: {
        Row: {
          created_at: string
          curator_id: string
          spotify_playlist_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          curator_id: string
          spotify_playlist_id: string
        }
        Update: {
          created_at?: string
          curator_id?: string
          spotify_playlist_id?: string
        }
        Relationships: []
      }
      curator_playlists: {
        Row: {
          accept_pool_submissions: boolean
          auto_remove_expired: boolean
          auto_remove_stars: number | null
          created_at: string
          curator_id: string
          daily_submission_limit: number
          genre: string | null
          helper_only: boolean
          id: string
          image_url: string | null
          is_osg: boolean
          is_team: boolean
          min_period_days: number
          name: string
          pass_last_run_at: string
          pass_slot_utc: number | null
          pass_utc_offset: number
          spotify_playlist_id: string
          team_weekly_min: number
          track_hold_days: number
        }
        ComputedFields: never
        Insert: {
          accept_pool_submissions?: boolean
          auto_remove_expired?: boolean
          auto_remove_stars?: number | null
          created_at?: string
          curator_id: string
          daily_submission_limit?: number
          genre?: string | null
          helper_only?: boolean
          id?: string
          image_url?: string | null
          is_osg?: boolean
          is_team?: boolean
          min_period_days?: number
          name: string
          pass_last_run_at?: string
          pass_slot_utc?: number | null
          pass_utc_offset?: number
          spotify_playlist_id: string
          team_weekly_min?: number
          track_hold_days?: number
        }
        Update: {
          accept_pool_submissions?: boolean
          auto_remove_expired?: boolean
          auto_remove_stars?: number | null
          created_at?: string
          curator_id?: string
          daily_submission_limit?: number
          genre?: string | null
          helper_only?: boolean
          id?: string
          image_url?: string | null
          is_osg?: boolean
          is_team?: boolean
          min_period_days?: number
          name?: string
          pass_last_run_at?: string
          pass_slot_utc?: number | null
          pass_utc_offset?: number
          spotify_playlist_id?: string
          team_weekly_min?: number
          track_hold_days?: number
        }
        Relationships: []
      }
      curator_room_notices: {
        Row: {
          curator_id: string
          notice: string
          room_key: string
          scope: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          curator_id: string
          notice: string
          room_key: string
          scope: string
          updated_at?: string
        }
        Update: {
          curator_id?: string
          notice?: string
          room_key?: string
          scope?: string
          updated_at?: string
        }
        Relationships: []
      }
      curator_submissions: {
        Row: {
          added_to_spotify: boolean
          cost_points: number
          created_at: string
          curator_id: string
          curator_note: string | null
          curator_playlist_id: string
          daily_pass: boolean
          followed_all_artists: boolean
          id: string
          reviewed_at: string | null
          spotify_error: string | null
          spotify_track_id: string
          spotify_track_name: string | null
          spotify_track_url: string
          status: Database["public"]["Enums"]["curator_submission_status"]
          submitter_user_id: string
          via_pool: boolean
        }
        ComputedFields: never
        Insert: {
          added_to_spotify?: boolean
          cost_points: number
          created_at?: string
          curator_id: string
          curator_note?: string | null
          curator_playlist_id: string
          daily_pass?: boolean
          followed_all_artists?: boolean
          id?: string
          reviewed_at?: string | null
          spotify_error?: string | null
          spotify_track_id: string
          spotify_track_name?: string | null
          spotify_track_url: string
          status?: Database["public"]["Enums"]["curator_submission_status"]
          submitter_user_id: string
          via_pool?: boolean
        }
        Update: {
          added_to_spotify?: boolean
          cost_points?: number
          created_at?: string
          curator_id?: string
          curator_note?: string | null
          curator_playlist_id?: string
          daily_pass?: boolean
          followed_all_artists?: boolean
          id?: string
          reviewed_at?: string | null
          spotify_error?: string | null
          spotify_track_id?: string
          spotify_track_name?: string | null
          spotify_track_url?: string
          status?: Database["public"]["Enums"]["curator_submission_status"]
          submitter_user_id?: string
          via_pool?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "curator_submissions_curator_playlist_id_fkey"
            columns: ["curator_playlist_id"]
            isOneToOne: false
            referencedRelation: "curator_playlists"
            referencedColumns: ["id"]
          },
        ]
      }
      curator_team_auto_removals: {
        Row: {
          id: string
          playlist_id: string
          removed_at: string
          spotify_track_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          playlist_id: string
          removed_at?: string
          spotify_track_id: string
          user_id: string
        }
        Update: {
          id?: string
          playlist_id?: string
          removed_at?: string
          spotify_track_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "curator_team_auto_removals_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "curator_playlists"
            referencedColumns: ["id"]
          },
        ]
      }
      curator_team_member_links: {
        Row: {
          created_at: string
          curator_id: string
          facebook_name: string | null
          facebook_url: string | null
          id: string
          playlist_id: string
          spotify_artist_name: string | null
          spotify_artist_url: string | null
          track_urls: string[]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          curator_id: string
          facebook_name?: string | null
          facebook_url?: string | null
          id?: string
          playlist_id: string
          spotify_artist_name?: string | null
          spotify_artist_url?: string | null
          track_urls?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          curator_id?: string
          facebook_name?: string | null
          facebook_url?: string | null
          id?: string
          playlist_id?: string
          spotify_artist_name?: string | null
          spotify_artist_url?: string | null
          track_urls?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "curator_team_member_links_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "curator_playlists"
            referencedColumns: ["id"]
          },
        ]
      }
      curator_team_member_targets: {
        Row: {
          created_at: string
          playlist_id: string
          target_min: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          playlist_id: string
          target_min: number
          user_id: string
        }
        Update: {
          created_at?: string
          playlist_id?: string
          target_min?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "curator_team_member_targets_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "curator_playlists"
            referencedColumns: ["id"]
          },
        ]
      }
      curator_team_members: {
        Row: {
          created_at: string
          curator_id: string
          id: string
          playlist_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          curator_id: string
          id?: string
          playlist_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          curator_id?: string
          id?: string
          playlist_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "curator_team_members_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "curator_playlists"
            referencedColumns: ["id"]
          },
        ]
      }
      curator_team_point_adjustments: {
        Row: {
          batch_id: string | null
          created_at: string
          curator_id: string
          delta: number
          id: string
          playlist_id: string
          reason: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          batch_id?: string | null
          created_at?: string
          curator_id: string
          delta: number
          id?: string
          playlist_id: string
          reason?: string | null
          user_id: string
        }
        Update: {
          batch_id?: string | null
          created_at?: string
          curator_id?: string
          delta?: number
          id?: string
          playlist_id?: string
          reason?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "curator_team_point_adjustments_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "curator_playlists"
            referencedColumns: ["id"]
          },
        ]
      }
      direct_messages: {
        Row: {
          body: string | null
          created_at: string
          edited_at: string | null
          id: string
          image_url: string | null
          read_at: string | null
          recipient_id: string
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          edited_at?: string | null
          id?: string
          image_url?: string | null
          read_at?: string | null
          recipient_id: string
          sender_id: string
        }
        Update: {
          body?: string | null
          created_at?: string
          edited_at?: string | null
          id?: string
          image_url?: string | null
          read_at?: string | null
          recipient_id?: string
          sender_id?: string
        }
        Relationships: []
      }
      follows: {
        Row: {
          created_at: string
          follower_id: string
          following_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          follower_id: string
          following_id: string
        }
        Update: {
          created_at?: string
          follower_id?: string
          following_id?: string
        }
        Relationships: []
      }
      four_way_chess_rooms: {
        Row: {
          code: string
          created_at: string
          host_id: string
          id: string
          members: string[]
          revision: number
          seats: NonNullable<Json>
          started: boolean
          state: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          host_id: string
          id?: string
          members: string[]
          revision?: number
          seats: NonNullable<Json>
          started?: boolean
          state: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          host_id?: string
          id?: string
          members?: string[]
          revision?: number
          seats?: NonNullable<Json>
          started?: boolean
          state?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      friendships: {
        Row: {
          addressee_id: string
          created_at: string
          id: string
          requester_id: string
          status: Database["public"]["Enums"]["friend_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          addressee_id: string
          created_at?: string
          id?: string
          requester_id: string
          status?: Database["public"]["Enums"]["friend_status"]
          updated_at?: string
        }
        Update: {
          addressee_id?: string
          created_at?: string
          id?: string
          requester_id?: string
          status?: Database["public"]["Enums"]["friend_status"]
          updated_at?: string
        }
        Relationships: []
      }
      lastfm_connections: {
        Row: {
          created_at: string
          last_polled_at: string | null
          lastfm_username: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          last_polled_at?: string | null
          lastfm_username: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          last_polled_at?: string | null
          lastfm_username?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      osg_artist_follow_links: {
        Row: {
          created_at: string
          curator_id: string
          id: string
          spotify_artist_id: string | null
          spotify_artist_name: string | null
          spotify_artist_url: string | null
          track_urls: string[]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          curator_id: string
          id?: string
          spotify_artist_id?: string | null
          spotify_artist_name?: string | null
          spotify_artist_url?: string | null
          track_urls?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          curator_id?: string
          id?: string
          spotify_artist_id?: string | null
          spotify_artist_name?: string | null
          spotify_artist_url?: string | null
          track_urls?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "osg_artist_follow_links_curator_profile_fkey"
            columns: ["curator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "osg_artist_follow_links_curator_profile_fkey"
            columns: ["curator_id"]
            isOneToOne: false
            referencedRelation: "profiles_public"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "osg_artist_follow_links_user_profile_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "osg_artist_follow_links_user_profile_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles_public"
            referencedColumns: ["id"]
          },
        ]
      }
      osg_artist_picks: {
        Row: {
          artist_id: string
          created_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          artist_id: string
          created_at?: string
          id?: string
          user_id: string
        }
        Update: {
          artist_id?: string
          created_at?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      osg_member_targets: {
        Row: {
          created_at: string
          curator_id: string
          target_min: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          curator_id: string
          target_min: number
          user_id: string
        }
        Update: {
          created_at?: string
          curator_id?: string
          target_min?: number
          user_id?: string
        }
        Relationships: []
      }
      osg_point_adjustments: {
        Row: {
          batch_id: string | null
          created_at: string
          curator_id: string
          delta: number
          id: string
          reason: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          batch_id?: string | null
          created_at?: string
          curator_id: string
          delta: number
          id?: string
          reason?: string | null
          user_id: string
        }
        Update: {
          batch_id?: string | null
          created_at?: string
          curator_id?: string
          delta?: number
          id?: string
          reason?: string | null
          user_id?: string
        }
        Relationships: []
      }
      payout_requests: {
        Row: {
          admin_note: string | null
          amount_cents: number
          created_at: string
          destination: string
          id: string
          method: Database["public"]["Enums"]["payout_method"]
          processed_at: string | null
          status: Database["public"]["Enums"]["payout_status"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          amount_cents: number
          created_at?: string
          destination: string
          id?: string
          method: Database["public"]["Enums"]["payout_method"]
          processed_at?: string | null
          status?: Database["public"]["Enums"]["payout_status"]
          updated_at?: string
          user_id: string
        }
        Update: {
          admin_note?: string | null
          amount_cents?: number
          created_at?: string
          destination?: string
          id?: string
          method?: Database["public"]["Enums"]["payout_method"]
          processed_at?: string | null
          status?: Database["public"]["Enums"]["payout_status"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      pioneer_invites: {
        Row: {
          code: string
          created_at: string
          created_by: string
          id: string
          max_uses: number | null
          used_at: string | null
          used_by: string | null
          uses_count: number
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          created_by: string
          id?: string
          max_uses?: number | null
          used_at?: string | null
          used_by?: string | null
          uses_count?: number
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string
          id?: string
          max_uses?: number | null
          used_at?: string | null
          used_by?: string | null
          uses_count?: number
        }
        Relationships: []
      }
      playlist_submissions: {
        Row: {
          admin_note: string | null
          created_at: string
          id: string
          note: string | null
          platform: Database["public"]["Enums"]["playlist_platform"]
          playlist_url: string
          reviewed_at: string | null
          status: Database["public"]["Enums"]["playlist_submission_status"]
          track_url: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_note?: string | null
          created_at?: string
          id?: string
          note?: string | null
          platform: Database["public"]["Enums"]["playlist_platform"]
          playlist_url: string
          reviewed_at?: string | null
          status?: Database["public"]["Enums"]["playlist_submission_status"]
          track_url?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          admin_note?: string | null
          created_at?: string
          id?: string
          note?: string | null
          platform?: Database["public"]["Enums"]["playlist_platform"]
          playlist_url?: string
          reviewed_at?: string | null
          status?: Database["public"]["Enums"]["playlist_submission_status"]
          track_url?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      playlist_tracks: {
        Row: {
          added_at: string
          playlist_id: string
          position: number
          track_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          playlist_id: string
          position?: number
          track_id: string
        }
        Update: {
          added_at?: string
          playlist_id?: string
          position?: number
          track_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "playlist_tracks_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "playlists"
            referencedColumns: ["id"]
          },
        ]
      }
      playlists: {
        Row: {
          cover_art_url: string | null
          created_at: string
          id: string
          name: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cover_art_url?: string | null
          created_at?: string
          id?: string
          name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          cover_art_url?: string | null
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      post_likes: {
        Row: {
          created_at: string
          post_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          post_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_likes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      posts: {
        Row: {
          body: string
          created_at: string
          expires_at: string
          id: string
          parent_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          expires_at?: string
          id?: string
          parent_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          expires_at?: string
          id?: string
          parent_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "posts_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          account_type: Database["public"]["Enums"]["account_type"]
          avatar_url: string | null
          bio: string | null
          created_at: string
          credit_balance_cents: number
          facebook_name: string | null
          facebook_url: string | null
          id: string
          instagram_url: string | null
          is_banned: boolean
          osg_weekly_min: number
          referral_code: string | null
          referred_by: string | null
          royalty_test_override: boolean
          spotify_url: string | null
          tiktok_url: string | null
          tos_accepted: boolean
          tos_accepted_at: string | null
          twitter_url: string | null
          updated_at: string
          username: string | null
          website_url: string | null
          youtube_url: string | null
        }
        ComputedFields: never
        Insert: {
          account_type?: Database["public"]["Enums"]["account_type"]
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          credit_balance_cents?: number
          facebook_name?: string | null
          facebook_url?: string | null
          id: string
          instagram_url?: string | null
          is_banned?: boolean
          osg_weekly_min?: number
          referral_code?: string | null
          referred_by?: string | null
          royalty_test_override?: boolean
          spotify_url?: string | null
          tiktok_url?: string | null
          tos_accepted?: boolean
          tos_accepted_at?: string | null
          twitter_url?: string | null
          updated_at?: string
          username?: string | null
          website_url?: string | null
          youtube_url?: string | null
        }
        Update: {
          account_type?: Database["public"]["Enums"]["account_type"]
          avatar_url?: string | null
          bio?: string | null
          created_at?: string
          credit_balance_cents?: number
          facebook_name?: string | null
          facebook_url?: string | null
          id?: string
          instagram_url?: string | null
          is_banned?: boolean
          osg_weekly_min?: number
          referral_code?: string | null
          referred_by?: string | null
          royalty_test_override?: boolean
          spotify_url?: string | null
          tiktok_url?: string | null
          tos_accepted?: boolean
          tos_accepted_at?: string | null
          twitter_url?: string | null
          updated_at?: string
          username?: string | null
          website_url?: string | null
          youtube_url?: string | null
        }
        Relationships: []
      }
      referral_earnings: {
        Row: {
          amount_cents: number
          created_at: string
          id: string
          referred_user_id: string
          referrer_id: string
          subscription_id: string | null
          tier: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          id?: string
          referred_user_id: string
          referrer_id: string
          subscription_id?: string | null
          tier: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          id?: string
          referred_user_id?: string
          referrer_id?: string
          subscription_id?: string | null
          tier?: string
        }
        Relationships: [
          {
            foreignKeyName: "referral_earnings_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "artist_subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      remote_commands: {
        Row: {
          created_at: string
          device_id: string
          id: string
          kind: string
          owner_id: string
          payload: NonNullable<Json>
          result: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_id: string
          id?: string
          kind: string
          owner_id: string
          payload?: NonNullable<Json>
          result?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          device_id?: string
          id?: string
          kind?: string
          owner_id?: string
          payload?: NonNullable<Json>
          result?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "remote_commands_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "remote_devices"
            referencedColumns: ["id"]
          },
        ]
      }
      remote_devices: {
        Row: {
          created_at: string
          device_token_hash: string | null
          id: string
          last_frame: string | null
          last_seen: string | null
          name: string
          owner_id: string
          paired: boolean
          pairing_code: string
          pairing_expires_at: string
          screen_height: number
          screen_width: number
          watch_until: string | null
          webrtc_answer: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_token_hash?: string | null
          id?: string
          last_frame?: string | null
          last_seen?: string | null
          name?: string
          owner_id: string
          paired?: boolean
          pairing_code?: string
          pairing_expires_at?: string
          screen_height?: number
          screen_width?: number
          watch_until?: string | null
          webrtc_answer?: string | null
        }
        Update: {
          created_at?: string
          device_token_hash?: string | null
          id?: string
          last_frame?: string | null
          last_seen?: string | null
          name?: string
          owner_id?: string
          paired?: boolean
          pairing_code?: string
          pairing_expires_at?: string
          screen_height?: number
          screen_width?: number
          watch_until?: string | null
          webrtc_answer?: string | null
        }
        Relationships: []
      }
      remote_plays: {
        Row: {
          album: string | null
          app: string
          artist: string | null
          created_at: string
          device_id: string
          id: string
          owner_id: string
          package: string | null
          played_seconds: number
          playlist: string | null
          started_at: string
          title: string
        }
        ComputedFields: never
        Insert: {
          album?: string | null
          app: string
          artist?: string | null
          created_at?: string
          device_id: string
          id?: string
          owner_id: string
          package?: string | null
          played_seconds?: number
          playlist?: string | null
          started_at: string
          title: string
        }
        Update: {
          album?: string | null
          app?: string
          artist?: string | null
          created_at?: string
          device_id?: string
          id?: string
          owner_id?: string
          package?: string | null
          played_seconds?: number
          playlist?: string | null
          started_at?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "remote_plays_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "remote_devices"
            referencedColumns: ["id"]
          },
        ]
      }
      room_chat_messages: {
        Row: {
          body: string
          created_at: string
          edited_at: string | null
          id: string
          image_url: string | null
          reply_to: string | null
          room_key: string
          scope: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          edited_at?: string | null
          id?: string
          image_url?: string | null
          reply_to?: string | null
          room_key: string
          scope: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          edited_at?: string | null
          id?: string
          image_url?: string | null
          reply_to?: string | null
          room_key?: string
          scope?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "room_chat_messages_reply_to_fkey"
            columns: ["reply_to"]
            isOneToOne: false
            referencedRelation: "room_chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      royalty_payouts: {
        Row: {
          amount_cents: number
          artist_weighted_plays: number
          created_at: string
          id: string
          period_start: string
          pool_cents: number
          total_weighted_plays: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          artist_weighted_plays: number
          created_at?: string
          id?: string
          period_start: string
          pool_cents: number
          total_weighted_plays: number
          user_id: string
        }
        Update: {
          amount_cents?: number
          artist_weighted_plays?: number
          created_at?: string
          id?: string
          period_start?: string
          pool_cents?: number
          total_weighted_plays?: number
          user_id?: string
        }
        Relationships: []
      }
      scheduled_job_secrets: {
        Row: {
          created_at: string
          name: string
          secret: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          name: string
          secret: string
        }
        Update: {
          created_at?: string
          name?: string
          secret?: string
        }
        Relationships: []
      }
      site_content: {
        Row: {
          created_at: string
          key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          key: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Update: {
          created_at?: string
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      site_expenses: {
        Row: {
          amount_cents: number
          category: string
          created_at: string
          description: string
          id: string
          note: string | null
          spent_on: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          category?: string
          created_at?: string
          description: string
          id?: string
          note?: string | null
          spent_on?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_cents?: number
          category?: string
          created_at?: string
          description?: string
          id?: string
          note?: string | null
          spent_on?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      spotify_connections: {
        Row: {
          access_token: string
          auto_sync_until: string | null
          created_at: string
          expires_at: string
          last_polled_at: string | null
          last_view_sync_at: string | null
          refresh_token: string
          scope: string | null
          spotify_user_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          access_token: string
          auto_sync_until?: string | null
          created_at?: string
          expires_at: string
          last_polled_at?: string | null
          last_view_sync_at?: string | null
          refresh_token: string
          scope?: string | null
          spotify_user_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          access_token?: string
          auto_sync_until?: string | null
          created_at?: string
          expires_at?: string
          last_polled_at?: string | null
          last_view_sync_at?: string | null
          refresh_token?: string
          scope?: string | null
          spotify_user_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      spotify_helper_artist_catalog_cache: {
        Row: {
          album_ids: NonNullable<Json>
          artist_id: string
          complete: boolean
          next_album: number
          owner_id: string
          refreshed_at: string
          retry_at: string | null
          source_type: string
          tracks: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          album_ids?: NonNullable<Json>
          artist_id: string
          complete?: boolean
          next_album?: number
          owner_id: string
          refreshed_at?: string
          retry_at?: string | null
          source_type?: string
          tracks?: NonNullable<Json>
        }
        Update: {
          album_ids?: NonNullable<Json>
          artist_id?: string
          complete?: boolean
          next_album?: number
          owner_id?: string
          refreshed_at?: string
          retry_at?: string | null
          source_type?: string
          tracks?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "spotify_helper_artist_catalog_cache_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spotify_helper_artist_catalog_cache_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles_public"
            referencedColumns: ["id"]
          },
        ]
      }
      spotify_helper_artist_settings: {
        Row: {
          artist_id: string
          owner_id: string
        }
        ComputedFields: never
        Insert: {
          artist_id: string
          owner_id: string
        }
        Update: {
          artist_id?: string
          owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "spotify_helper_artist_settings_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spotify_helper_artist_settings_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: true
            referencedRelation: "profiles_public"
            referencedColumns: ["id"]
          },
        ]
      }
      spotify_helper_daily_rotations: {
        Row: {
          owner_id: string
          picks: NonNullable<Json>
          rotation_day: string
        }
        ComputedFields: never
        Insert: {
          owner_id: string
          picks?: NonNullable<Json>
          rotation_day: string
        }
        Update: {
          owner_id?: string
          picks?: NonNullable<Json>
          rotation_day?: string
        }
        Relationships: [
          {
            foreignKeyName: "spotify_helper_daily_rotations_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spotify_helper_daily_rotations_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles_public"
            referencedColumns: ["id"]
          },
        ]
      }
      spotify_helper_rotation_artists: {
        Row: {
          added_at: string
          artist_id: string
          artist_name: string
          excluded_playlist_ids: NonNullable<Json>
          owner_id: string
          source_type: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          artist_id: string
          artist_name?: string
          excluded_playlist_ids?: NonNullable<Json>
          owner_id: string
          source_type?: string
        }
        Update: {
          added_at?: string
          artist_id?: string
          artist_name?: string
          excluded_playlist_ids?: NonNullable<Json>
          owner_id?: string
          source_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "spotify_helper_rotation_artists_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "spotify_helper_rotation_artists_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles_public"
            referencedColumns: ["id"]
          },
        ]
      }
      spotify_user_apps: {
        Row: {
          client_id: string
          client_secret: string
          created_at: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          client_id: string
          client_secret: string
          created_at?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          client_id?: string
          client_secret?: string
          created_at?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      stream_points: {
        Row: {
          created_at: string
          curator_playlist_id: string
          id: string
          played_at: string
          spotify_track_id: string
          spotify_track_name: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          curator_playlist_id: string
          id?: string
          played_at: string
          spotify_track_id: string
          spotify_track_name?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          curator_playlist_id?: string
          id?: string
          played_at?: string
          spotify_track_id?: string
          spotify_track_name?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stream_points_curator_playlist_id_fkey"
            columns: ["curator_playlist_id"]
            isOneToOne: false
            referencedRelation: "curator_playlists"
            referencedColumns: ["id"]
          },
        ]
      }
      track_claim_codes: {
        Row: {
          claimed_at: string | null
          claimed_by: string | null
          code: string
          created_at: string
          created_by: string
          id: string
          track_id: string
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string | null
          claimed_by?: string | null
          code: string
          created_at?: string
          created_by: string
          id?: string
          track_id: string
        }
        Update: {
          claimed_at?: string | null
          claimed_by?: string | null
          code?: string
          created_at?: string
          created_by?: string
          id?: string
          track_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "track_claim_codes_track_id_fkey"
            columns: ["track_id"]
            isOneToOne: false
            referencedRelation: "tracks"
            referencedColumns: ["id"]
          },
        ]
      }
      track_collaborators: {
        Row: {
          created_at: string
          id: string
          position: number
          track_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          position?: number
          track_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          position?: number
          track_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "track_collaborators_track_id_fkey"
            columns: ["track_id"]
            isOneToOne: false
            referencedRelation: "tracks"
            referencedColumns: ["id"]
          },
        ]
      }
      track_durations: {
        Row: {
          audio_url: string
          measured_at: string
          seconds: number
          track_id: string
        }
        ComputedFields: never
        Insert: {
          audio_url: string
          measured_at?: string
          seconds: number
          track_id: string
        }
        Update: {
          audio_url?: string
          measured_at?: string
          seconds?: number
          track_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "track_durations_track_id_fkey"
            columns: ["track_id"]
            isOneToOne: true
            referencedRelation: "tracks"
            referencedColumns: ["id"]
          },
        ]
      }
      track_likes: {
        Row: {
          created_at: string
          track_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          track_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          track_id?: string
          user_id?: string
        }
        Relationships: []
      }
      track_plays: {
        Row: {
          created_at: string
          id: string
          sub_tier: string | null
          track_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          sub_tier?: string | null
          track_id: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          sub_tier?: string | null
          track_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "track_plays_track_id_fkey"
            columns: ["track_id"]
            isOneToOne: false
            referencedRelation: "tracks"
            referencedColumns: ["id"]
          },
        ]
      }
      track_purchases: {
        Row: {
          amount: number
          created_at: string
          id: string
          method: string
          price_cents: number
          track_id: string
          tx_ref: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          created_at?: string
          id?: string
          method: string
          price_cents?: number
          track_id: string
          tx_ref: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          method?: string
          price_cents?: number
          track_id?: string
          tx_ref?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "track_purchases_track_id_fkey"
            columns: ["track_id"]
            isOneToOne: false
            referencedRelation: "tracks"
            referencedColumns: ["id"]
          },
        ]
      }
      tracks: {
        Row: {
          album: string | null
          audio_url: string
          cover_art_url: string | null
          created_at: string
          download_gate: NonNullable<Json>
          download_lossless_url: string | null
          free_download: boolean
          free_download_count: number
          free_download_limit: number | null
          genre: string
          id: string
          plays_count: number
          price_cents: number | null
          title: string
          track_number: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          album?: string | null
          audio_url: string
          cover_art_url?: string | null
          created_at?: string
          download_gate?: NonNullable<Json>
          download_lossless_url?: string | null
          free_download?: boolean
          free_download_count?: number
          free_download_limit?: number | null
          genre: string
          id?: string
          plays_count?: number
          price_cents?: number | null
          title: string
          track_number?: number | null
          user_id: string
        }
        Update: {
          album?: string | null
          audio_url?: string
          cover_art_url?: string | null
          created_at?: string
          download_gate?: NonNullable<Json>
          download_lossless_url?: string | null
          free_download?: boolean
          free_download_count?: number
          free_download_limit?: number | null
          genre?: string
          id?: string
          plays_count?: number
          price_cents?: number | null
          title?: string
          track_number?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tracks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tracks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles_public"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      ad_campaigns_public: {
        Row: {
          dest_url: string | null
          ends_at: string | null
          headline: string | null
          id: string | null
          image_url: string | null
          mode: Database["public"]["Enums"]["ad_mode"] | null
          placements: string[] | null
          starts_at: string | null
          status: Database["public"]["Enums"]["ad_status"] | null
          track_id: string | null
        }
        ComputedFields: never
        Insert: {
          dest_url?: string | null
          ends_at?: string | null
          headline?: string | null
          id?: string | null
          image_url?: string | null
          mode?: Database["public"]["Enums"]["ad_mode"] | null
          placements?: string[] | null
          starts_at?: string | null
          status?: Database["public"]["Enums"]["ad_status"] | null
          track_id?: string | null
        }
        Update: {
          dest_url?: string | null
          ends_at?: string | null
          headline?: string | null
          id?: string | null
          image_url?: string | null
          mode?: Database["public"]["Enums"]["ad_mode"] | null
          placements?: string[] | null
          starts_at?: string | null
          status?: Database["public"]["Enums"]["ad_status"] | null
          track_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ad_campaigns_track_id_fkey"
            columns: ["track_id"]
            isOneToOne: false
            referencedRelation: "tracks"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles_public: {
        Row: {
          account_type: Database["public"]["Enums"]["account_type"] | null
          avatar_url: string | null
          bio: string | null
          created_at: string | null
          facebook_url: string | null
          id: string | null
          instagram_url: string | null
          spotify_url: string | null
          tiktok_url: string | null
          twitter_url: string | null
          updated_at: string | null
          username: string | null
          website_url: string | null
          youtube_url: string | null
        }
        ComputedFields: never
        Insert: {
          account_type?: Database["public"]["Enums"]["account_type"] | null
          avatar_url?: string | null
          bio?: string | null
          created_at?: string | null
          facebook_url?: string | null
          id?: string | null
          instagram_url?: string | null
          spotify_url?: string | null
          tiktok_url?: string | null
          twitter_url?: string | null
          updated_at?: string | null
          username?: string | null
          website_url?: string | null
          youtube_url?: string | null
        }
        Update: {
          account_type?: Database["public"]["Enums"]["account_type"] | null
          avatar_url?: string | null
          bio?: string | null
          created_at?: string | null
          facebook_url?: string | null
          id?: string | null
          instagram_url?: string | null
          spotify_url?: string | null
          tiktok_url?: string | null
          twitter_url?: string | null
          updated_at?: string | null
          username?: string | null
          website_url?: string | null
          youtube_url?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      accept_curator_invite_by_link:
        | { Args: { _curator_id: string }; Returns: string }
        | { Args: { _curator_id: string; _token: string }; Returns: string }
      add_osg_artist_pick: { Args: { _username: string }; Returns: string }
      admin_list_referrers: {
        Args: Record<PropertyKey, never>
        Returns: {
          referrer_id: string
          referrer_username: string
          user_id: string
        }[]
      }
      admin_royalty_pool_summary: {
        Args: { p_period_start?: string }
        Returns: {
          artist_pool_cents: number
          artist_subs: number
          eligible_artists: number
          paid_out_cents: number
          period_start: string
          pool_cents: number
          superfan_pool_cents: number
          superfan_subs: number
          total_weighted_plays: number
        }[]
      }
      admin_royalty_unpaid_total: {
        Args: Record<PropertyKey, never>
        Returns: {
          paid_cents: number
          pool_cents: number
          unpaid_cents: number
        }[]
      }
      admin_set_account_type: {
        Args: {
          _type: Database["public"]["Enums"]["account_type"]
          _user_id: string
        }
        Returns: undefined
      }
      admin_set_banned: {
        Args: { _banned: boolean; _user_id: string }
        Returns: undefined
      }
      admin_set_referrer: {
        Args: { _referrer: string; _user_id: string }
        Returns: boolean
      }
      admin_set_track_genre: {
        Args: { _genre: string; _track_id: string }
        Returns: undefined
      }
      admin_update_payout_status: {
        Args: {
          _new_status: Database["public"]["Enums"]["payout_status"]
          _note?: string
          _request_id: string
        }
        Returns: undefined
      }
      are_friends: { Args: { _a: string; _b: string }; Returns: boolean }
      artist_daily_pass_available: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      assert_track_hold_window: {
        Args: { _playlist_id: string; _spotify_track_id: string }
        Returns: undefined
      }
      beta_playlist_earned_points: {
        Args: { p_playlist_id: string }
        Returns: {
          points: number
          user_id: string
        }[]
      }
      beta_room_leaderboard: {
        Args: { _room: string }
        Returns: {
          points: number
          user_id: string
          username: string
        }[]
      }
      beta_room_points_by_playlist: {
        Args: { p_room_id: string; p_user_id: string }
        Returns: {
          adjust: number
          earned: number
          playlist_id: string
          spent: number
        }[]
      }
      beta_tracker_playlist_points: {
        Args: { p_playlist_ids: string[]; p_user_id: string }
        Returns: {
          playlist_id: string
          points: number
        }[]
      }
      can_use_osg_artists: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      cancel_curator_invite: {
        Args: { _invite_id: string }
        Returns: undefined
      }
      claim_referral: { Args: { _code: string }; Returns: boolean }
      claim_track_code: { Args: { _code: string }; Returns: string }
      confirm_spotify_helper_rotation: {
        Args: { _ids: string[]; _owner_id: string }
        Returns: number
      }
      create_pioneer_invite: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      credit_referral: {
        Args: {
          _referred_user: string
          _subscription_id: string
          _tier: string
        }
        Returns: undefined
      }
      credit_track_sale: {
        Args: { _amount_cents: number; _track_id: string }
        Returns: undefined
      }
      curator_adjust_playlist_points: {
        Args: {
          _delta: number
          _playlist_id: string
          _reason?: string
          _user_id: string
        }
        Returns: number
      }
      curator_member_balance: {
        Args: { _playlist_id: string; _user_id: string }
        Returns: number
      }
      curator_member_last_activity: {
        Args: { _playlist_id: string; _user_id: string }
        Returns: string
      }
      curator_playlist_member_balances: {
        Args: { _playlist_id: string }
        Returns: {
          balance: number
          user_id: string
        }[]
      }
      curator_pool_summary: {
        Args: { p_period_start: string }
        Returns: {
          curator_id: string
          placements: number
          pool_cents: number
          share_cents: number
          total_placements: number
          username: string
        }[]
      }
      curator_set_daily_submission_limit: {
        Args: { _limit: number; _playlist_id: string }
        Returns: number
      }
      curator_set_osg_artist_follow_link: {
        Args: {
          _artist_id: string
          _spotify_artist_id: string
          _spotify_artist_name?: string
          _spotify_artist_url: string
        }
        Returns: string
      }
      curator_set_osg_track_links: {
        Args: { _artist_id: string; _urls: string[] }
        Returns: string
      }
      curator_set_track_hold_days: {
        Args: { _days: number; _playlist_id: string }
        Returns: number
      }
      curator_team_add_member: {
        Args: { _playlist_id: string; _username: string }
        Returns: string
      }
      curator_team_adjust_points: {
        Args: {
          _delta: number
          _playlist_id: string
          _reason?: string
          _user_id: string
        }
        Returns: undefined
      }
      curator_team_remove_member: {
        Args: { _member_id: string }
        Returns: undefined
      }
      curator_team_roster: {
        Args: { _playlist_id: string }
        Returns: {
          account_type: Database["public"]["Enums"]["account_type"]
          avatar_url: string
          facebook_name: string
          facebook_url: string
          is_me: boolean
          last_deduction_at: string
          member_id: string
          points: number
          spotify_artist_name: string
          spotify_artist_url: string
          track_urls: string[]
          user_id: string
          username: string
          weekly_min: number
        }[]
      }
      curator_team_set_facebook: {
        Args: {
          _fb_name: string
          _fb_url: string
          _playlist_id: string
          _user_id: string
        }
        Returns: undefined
      }
      curator_team_set_links: {
        Args: {
          _artist_name: string
          _artist_url: string
          _playlist_id: string
          _urls: string[]
          _user_id: string
        }
        Returns: undefined
      }
      curator_team_set_min_period: {
        Args: { _days: number; _playlist_id: string }
        Returns: undefined
      }
      curator_team_set_weekly_min: {
        Args: { _min: number; _playlist_id: string }
        Returns: undefined
      }
      generate_referral_code: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      generate_track_codes: {
        Args: { _count: number; _track_id: string }
        Returns: string[]
      }
      get_curator_earned_points: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      get_monthly_listeners: { Args: { _artist_id: string }; Returns: number }
      get_my_curator_invite_token: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_my_referral_info: {
        Args: Record<PropertyKey, never>
        Returns: {
          account_type: Database["public"]["Enums"]["account_type"]
          balance_cents: number
          referral_code: string
          referred_count: number
        }[]
      }
      get_my_stream_points: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      get_playlist_available_points: {
        Args: { _playlist_id: string }
        Returns: number
      }
      get_playlist_earned_points: {
        Args: { _playlist_id: string }
        Returns: number
      }
      get_royalty_progress: {
        Args: { _user_id: string }
        Returns: {
          artist_referrals: number
          eligible: boolean
          followers: number
          superfan_referrals: number
        }[]
      }
      get_total_users: { Args: Record<PropertyKey, never>; Returns: number }
      get_track_share_ref: { Args: { _track_id: string }; Returns: string }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      invite_curator_user: { Args: { _username: string }; Returns: string }
      is_accepted_invitee: {
        Args: { _curator: string; _user: string }
        Returns: boolean
      }
      is_artist: { Args: { _user_id: string }; Returns: boolean }
      is_banned: { Args: { _user_id: string }; Returns: boolean }
      is_beta_room_member: {
        Args: { _room: string; _user: string }
        Returns: boolean
      }
      is_beta_room_owner: {
        Args: { _room: string; _user: string }
        Returns: boolean
      }
      is_room_chat_member: {
        Args: { _room_key: string; _scope: string; _user_id: string }
        Returns: boolean
      }
      is_royalty_eligible: { Args: { _user_id: string }; Returns: boolean }
      list_curator_invites_for_me: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          curator_avatar: string
          curator_id: string
          curator_username: string
          id: string
          status: Database["public"]["Enums"]["curator_invite_status"]
        }[]
      }
      list_curator_submissions_for_me: {
        Args: Record<PropertyKey, never>
        Returns: {
          added_to_spotify: boolean
          cost_points: number
          created_at: string
          curator_note: string
          curator_playlist_id: string
          followed_all_artists: boolean
          id: string
          playlist_name: string
          reviewed_at: string
          spotify_error: string
          spotify_track_id: string
          spotify_track_name: string
          spotify_track_url: string
          status: Database["public"]["Enums"]["curator_submission_status"]
          submitter_user_id: string
          submitter_username: string
        }[]
      }
      list_my_curator_invitees: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_url: string
          created_at: string
          id: string
          status: Database["public"]["Enums"]["curator_invite_status"]
          user_id: string
          username: string
        }[]
      }
      list_my_curator_team_rooms: {
        Args: Record<PropertyKey, never>
        Returns: {
          curator_id: string
          curator_username: string
          image_url: string
          is_owner: boolean
          name: string
          playlist_id: string
          spotify_playlist_id: string
          team_weekly_min: number
        }[]
      }
      list_my_osg_artist_picks: {
        Args: Record<PropertyKey, never>
        Returns: {
          account_type: Database["public"]["Enums"]["account_type"]
          artist_id: string
          avatar_url: string
          created_at: string
          id: string
          last_deduction_at: string
          username: string
          weekly_min: number
          weekly_points: number
        }[]
      }
      list_my_osg_rosters: {
        Args: Record<PropertyKey, never>
        Returns: {
          account_type: Database["public"]["Enums"]["account_type"]
          artist_id: string
          avatar_url: string
          curator_avatar_url: string
          curator_id: string
          curator_username: string
          is_me: boolean
          last_deduction_at: string
          username: string
          weekly_min: number
          weekly_points: number
        }[]
      }
      list_my_track_submissions: {
        Args: Record<PropertyKey, never>
        Returns: {
          cost_points: number
          created_at: string
          curator_note: string
          curator_playlist_id: string
          followed_all_artists: boolean
          id: string
          playlist_name: string
          reviewed_at: string
          spotify_track_id: string
          spotify_track_name: string
          spotify_track_url: string
          status: Database["public"]["Enums"]["curator_submission_status"]
        }[]
      }
      list_osg_artist_follow_links: {
        Args: Record<PropertyKey, never>
        Returns: {
          curator_id: string
          spotify_artist_id: string
          spotify_artist_name: string
          spotify_artist_url: string
          track_urls: string[]
          updated_at: string
          user_id: string
        }[]
      }
      list_osg_playlist_submissions: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          curator_id: string
          spotify_track_id: string
          spotify_track_name: string
          spotify_track_url: string
          status: Database["public"]["Enums"]["curator_submission_status"]
          submitter_user_id: string
        }[]
      }
      list_osg_playlists_for_submission: {
        Args: Record<PropertyKey, never>
        Returns: {
          available_points: number
          curator_id: string
          curator_username: string
          id: string
          image_url: string
          name: string
          spotify_playlist_id: string
        }[]
      }
      list_playlist_submissions_admin: {
        Args: Record<PropertyKey, never>
        Returns: {
          account_type: Database["public"]["Enums"]["account_type"]
          admin_note: string
          created_at: string
          id: string
          note: string
          platform: Database["public"]["Enums"]["playlist_platform"]
          playlist_url: string
          reviewed_at: string
          status: Database["public"]["Enums"]["playlist_submission_status"]
          track_url: string
          user_id: string
          username: string
        }[]
      }
      list_playlists_for_submission: {
        Args: Record<PropertyKey, never>
        Returns: {
          available_points: number
          curator_id: string
          curator_username: string
          daily_submission_limit: number
          id: string
          image_url: string
          name: string
          spotify_playlist_id: string
        }[]
      }
      list_pool_playlists: {
        Args: Record<PropertyKey, never>
        Returns: {
          available_points: number
          curator_id: string
          curator_username: string
          daily_submission_limit: number
          genre: string
          id: string
          image_url: string
          name: string
          spotify_playlist_id: string
          track_hold_days: number
        }[]
      }
      my_uploaded_track_count: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      osg_adjust_points: {
        Args: { _delta: number; _reason?: string; _user_id: string }
        Returns: string
      }
      osg_set_weekly_min: { Args: { _min: number }; Returns: number }
      pair_remote_device: { Args: { p_code: string }; Returns: string }
      pass_ends_at: {
        Args: { p_last: string; p_period: number; p_slot: number }
        Returns: string
      }
      pass_slot_start: {
        Args: { p_at: string; p_period: number; p_slot: number }
        Returns: string
      }
      purge_expired_posts: { Args: Record<PropertyKey, never>; Returns: number }
      record_track_play: { Args: { p_track_id: string }; Returns: undefined }
      request_payout: {
        Args: {
          _amount_cents: number
          _destination: string
          _method: Database["public"]["Enums"]["payout_method"]
        }
        Returns: string
      }
      reset_spotify_helper_rotation: {
        Args: { _day: string; _owner_id: string; _source_id?: string }
        Returns: Json
      }
      respond_curator_invite: {
        Args: { _accept: boolean; _invite_id: string }
        Returns: undefined
      }
      review_curator_submission: {
        Args: { _approve: boolean; _note?: string; _submission_id: string }
        Returns: undefined
      }
      review_playlist_submission: {
        Args: {
          _id: string
          _note?: string
          _status: Database["public"]["Enums"]["playlist_submission_status"]
        }
        Returns: undefined
      }
      run_monthly_royalty_payout: {
        Args: { p_period_start?: string }
        Returns: {
          paid_amount_cents: number
          paid_user_id: string
        }[]
      }
      run_team_pass_schedule: {
        Args: Record<PropertyKey, never>
        Returns: {
          kind: string
          passed: number
          room_id: string
        }[]
      }
      save_spotify_helper_rotation: {
        Args: { _day: string; _owner_id: string; _picks: Json }
        Returns: Json
      }
      search_profiles_by_username: {
        Args: { _q: string }
        Returns: {
          avatar_url: string
          id: string
          username: string
        }[]
      }
      set_curator_playlist_genre: {
        Args: { _genre: string; _playlist_id: string }
        Returns: undefined
      }
      set_curator_playlist_is_osg: {
        Args: { _is_osg: boolean; _playlist_id: string }
        Returns: undefined
      }
      set_curator_playlist_is_team: {
        Args: { _is_team: boolean; _playlist_id: string }
        Returns: undefined
      }
      set_curator_playlist_pool: {
        Args: { _on: boolean; _playlist_id: string }
        Returns: undefined
      }
      set_member_facebook: {
        Args: { _fb_name: string; _fb_url: string; _user_id: string }
        Returns: undefined
      }
      submit_curator_track: {
        Args: {
          _followed_all: boolean
          _playlist_id: string
          _spotify_track_id: string
          _spotify_track_name: string
          _spotify_track_url: string
        }
        Returns: string
      }
      submit_osg_curator_track: {
        Args: {
          _playlist_id: string
          _spotify_track_id: string
          _spotify_track_name: string
          _spotify_track_url: string
        }
        Returns: string
      }
      subscription_renewal_expiration: {
        Args: { _expires_at: string; _paid_at: string }
        Returns: string
      }
      team_day_streams: {
        Args: { p_id: string; p_kind: string; p_since: string }
        Returns: {
          day_index: number
          streams: number
          user_id: string
        }[]
      }
      team_pass_members: {
        Args: { p_id: string; p_kind: string }
        Returns: {
          joined_at: string
          last_pass_at: string
          min_points: number
          points: number
          user_id: string
        }[]
      }
      upsert_osg_artist_follow_link: {
        Args: {
          _curator_id: string
          _spotify_artist_id: string
          _spotify_artist_name?: string
          _spotify_artist_url: string
        }
        Returns: string
      }
    }
    Enums: {
      account_type: "fan" | "artist" | "superfan" | "pioneer"
      ad_mode: "track" | "custom"
      ad_package: "bronze" | "silver" | "gold"
      ad_status: "pending" | "active" | "expired" | "refunded"
      app_role: "admin" | "user"
      curator_invite_status: "pending" | "accepted" | "declined"
      curator_submission_status: "pending" | "approved" | "rejected"
      friend_status: "pending" | "accepted" | "declined"
      payout_method: "paypal" | "phantom"
      payout_status: "pending" | "processing" | "paid" | "rejected"
      playlist_platform: "spotify" | "apple_music" | "youtube" | "tidal"
      playlist_submission_status: "pending" | "approved" | "rejected"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      account_type: ["fan", "artist", "superfan", "pioneer"],
      ad_mode: ["track", "custom"],
      ad_package: ["bronze", "silver", "gold"],
      ad_status: ["pending", "active", "expired", "refunded"],
      app_role: ["admin", "user"],
      curator_invite_status: ["pending", "accepted", "declined"],
      curator_submission_status: ["pending", "approved", "rejected"],
      friend_status: ["pending", "accepted", "declined"],
      payout_method: ["paypal", "phantom"],
      payout_status: ["pending", "processing", "paid", "rejected"],
      playlist_platform: ["spotify", "apple_music", "youtube", "tidal"],
      playlist_submission_status: ["pending", "approved", "rejected"],
    },
  },
} as const
