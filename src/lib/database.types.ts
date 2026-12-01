export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

type Table<Row, Insert, Update> = {
  Row: Row
  Insert: Insert
  Update: Update
  Relationships: []
}

export type Database = {
  public: {
    Tables: {
      profiles: Table<
        { id: string; email: string; full_name: string; telegram: string; role: 'user' | 'admin'; active: boolean; created_at: string },
        { id: string; email: string; full_name?: string; telegram?: string; role?: 'user' | 'admin'; active?: boolean; created_at?: string },
        { email?: string; full_name?: string; telegram?: string; role?: 'user' | 'admin'; active?: boolean }
      >
      games: Table<
        { id: string; home: string; away: string; league: string; kickoff: string; match_date: string; price: number; home_logo: string | null; away_logo: string | null; home_color: string; away_color: string; published: boolean; archived: boolean; created_at: string },
        { id: string; home: string; away: string; league: string; kickoff: string; match_date: string; price: number; home_logo?: string | null; away_logo?: string | null; home_color: string; away_color: string; published?: boolean; archived?: boolean; created_at?: string },
        { home?: string; away?: string; league?: string; kickoff?: string; match_date?: string; price?: number; home_logo?: string | null; away_logo?: string | null; home_color?: string; away_color?: string; published?: boolean; archived?: boolean }
      >
      predictions: Table<
        { game_id: string; score: string; created_at: string },
        { game_id: string; score: string; created_at?: string },
        { score?: string }
      >
      orders: Table<
        { id: string; user_id: string; game_ids: string[]; game_snapshots: Json; total: number; currency: string; status: 'Pending Payment' | 'Paid' | 'Processing' | 'Completed' | 'Cancelled'; created_at: string },
        { id: string; user_id: string; game_ids: string[]; total?: number; currency?: string; status?: 'Pending Payment' | 'Paid' | 'Processing' | 'Completed' | 'Cancelled'; created_at?: string },
        { status?: 'Pending Payment' | 'Paid' | 'Processing' | 'Completed' | 'Cancelled' }
      >
      bookings: Table<
        { id: string; user_id: string; order_id: string | null; game_ids: string[]; game_snapshots: Json; created_at: string; status: string },
        { id: string; user_id: string; order_id?: string | null; game_ids: string[]; created_at?: string; status?: string },
        { status?: string }
      >
      announcements: Table<
        { id: string; text: string; created_at: string; pinned: boolean; image: string | null },
        { id: string; text: string; created_at?: string; pinned?: boolean; image?: string | null },
        { text?: string; pinned?: boolean; image?: string | null }
      >
      platform_settings: Table<
        { id: string; currency: string },
        { id: string; currency: string },
        { currency?: string }
      >
    }
    Views: Record<string, never>
    Functions: {
      request_admin_registration: {
        Args: { p_email: string; p_key: string }
        Returns: boolean
      }
      create_booking_from_order_reference: {
        Args: { p_order_reference: string }
        Returns: string
      }
    }
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}
