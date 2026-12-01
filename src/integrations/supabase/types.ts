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
      app_records: {
        Row: {
          collection: string
          created_at: string
          created_date: string
          data: NonNullable<Json>
          id: string
          owner_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          collection: string
          created_at?: string
          created_date?: string
          data?: NonNullable<Json>
          id?: string
          owner_id?: string | null
          updated_at?: string
        }
        Update: {
          collection?: string
          created_at?: string
          created_date?: string
          data?: NonNullable<Json>
          id?: string
          owner_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      credit_ledger: {
        Row: {
          actor_id: string | null
          created_at: string
          id: string
          new_credits: number | null
          old_credits: number | null
          student_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          id?: string
          new_credits?: number | null
          old_credits?: number | null
          student_id: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          id?: string
          new_credits?: number | null
          old_credits?: number | null
          student_id?: string
        }
        Relationships: []
      }
      cron_tokens: {
        Row: {
          key: string
          token: string
        }
        ComputedFields: never
        Insert: {
          key: string
          token: string
        }
        Update: {
          key?: string
          token?: string
        }
        Relationships: []
      }
      financial_forecast_entries: {
        Row: {
          amount_cents: number
          created_at: string
          id: string
          installments: number
          kind: string
          month: string
          plan_key: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          created_at?: string
          id?: string
          installments?: number
          kind: string
          month: string
          plan_key?: string
          student_id: string
        }
        Update: {
          amount_cents?: number
          created_at?: string
          id?: string
          installments?: number
          kind?: string
          month?: string
          plan_key?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "financial_forecast_entries_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          active_plan_id: string | null
          avatar_url: string
          created_at: string
          credits_remaining: number
          data: NonNullable<Json>
          email: string
          full_name: string
          id: string
          is_active: boolean
          must_change_password: boolean
          phone: string
          plan_end_date: string | null
          plan_start_date: string | null
          plan_status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active_plan_id?: string | null
          avatar_url?: string
          created_at?: string
          credits_remaining?: number
          data?: NonNullable<Json>
          email: string
          full_name?: string
          id: string
          is_active?: boolean
          must_change_password?: boolean
          phone?: string
          plan_end_date?: string | null
          plan_start_date?: string | null
          plan_status?: string
          updated_at?: string
        }
        Update: {
          active_plan_id?: string | null
          avatar_url?: string
          created_at?: string
          credits_remaining?: number
          data?: NonNullable<Json>
          email?: string
          full_name?: string
          id?: string
          is_active?: boolean
          must_change_password?: boolean
          phone?: string
          plan_end_date?: string | null
          plan_start_date?: string | null
          plan_status?: string
          updated_at?: string
        }
        Relationships: []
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
      [_ in never]: never
    }
    Functions: {
      admin_adjust_student_credits: {
        Args: { _delta: number; _student_id: string }
        Returns: number
      }
      admin_place_from_waitlist: {
        Args: { _entry_id: string }
        Returns: {
          booking_id: string
          class_type_name: string
          session_date: string
          session_time: string
          student_email: string
          student_name: string
        }[]
      }
      expire_plan_credits: { Args: Record<PropertyKey, never>; Returns: number }
      expire_waitlist_holds: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      leave_waitlist: { Args: { _entry_id: string }; Returns: number }
      plan_paused_on: { Args: { _data: Json; _date: string }; Returns: boolean }
      promote_waitlist:
        | {
            Args: { _session_date: string; _session_id: string }
            Returns: {
              booking_id: string
              class_type_name: string
              session_date: string
              session_time: string
              student_email: string
              student_name: string
            }[]
          }
        | {
            Args: {
              _cancelled_booking_id: string
              _session_date: string
              _session_id: string
            }
            Returns: {
              booking_id: string
              class_type_name: string
              session_date: string
              session_time: string
              student_email: string
              student_name: string
            }[]
          }
      session_data_on_date: {
        Args: { _date: string; _session_id: string }
        Returns: Json
      }
      session_is_free:
        | { Args: { _session_id: string }; Returns: boolean }
        | { Args: { _date: string; _session_id: string }; Returns: boolean }
      waitlist_close_at: {
        Args: { _date: string; _time: string }
        Returns: string
      }
    }
    Enums: {
      app_role: "admin" | "teacher" | "student"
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
      app_role: ["admin", "teacher", "student"],
    },
  },
} as const
