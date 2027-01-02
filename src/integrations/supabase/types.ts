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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      admins: {
        Row: {
          user_id: string
        }
        ComputedFields: never
        Insert: {
          user_id: string
        }
        Update: {
          user_id?: string
        }
        Relationships: []
      }
      devices: {
        Row: {
          device: string
          engine_health: NonNullable<Json>
          gpu: string | null
          last_seen: string
          license_id: string | null
          pc_name: string | null
          win_user: string | null
        }
        ComputedFields: never
        Insert: {
          device: string
          engine_health?: NonNullable<Json>
          gpu?: string | null
          last_seen?: string
          license_id?: string | null
          pc_name?: string | null
          win_user?: string | null
        }
        Update: {
          device?: string
          engine_health?: NonNullable<Json>
          gpu?: string | null
          last_seen?: string
          license_id?: string | null
          pc_name?: string | null
          win_user?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "devices_license_id_fkey"
            columns: ["license_id"]
            isOneToOne: false
            referencedRelation: "licenses"
            referencedColumns: ["id"]
          },
        ]
      }
      engine_access_codes: {
        Row: {
          bound_device_id: string | null
          code: string
          created_at: string | null
          engine_key: string
          id: string
          is_used: boolean | null
        }
        ComputedFields: never
        Insert: {
          bound_device_id?: string | null
          code: string
          created_at?: string | null
          engine_key: string
          id?: string
          is_used?: boolean | null
        }
        Update: {
          bound_device_id?: string | null
          code?: string
          created_at?: string | null
          engine_key?: string
          id?: string
          is_used?: boolean | null
        }
        Relationships: []
      }
      engine_coupons: {
        Row: {
          code: string
          created_at: string | null
          engine_id: string
          is_revoked: boolean
          memo: string | null
          used_at: string | null
          used_by_uuid: string | null
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string | null
          engine_id: string
          is_revoked?: boolean
          memo?: string | null
          used_at?: string | null
          used_by_uuid?: string | null
        }
        Update: {
          code?: string
          created_at?: string | null
          engine_id?: string
          is_revoked?: boolean
          memo?: string | null
          used_at?: string | null
          used_by_uuid?: string | null
        }
        Relationships: []
      }
      engines: {
        Row: {
          code: string | null
          created_at: string | null
          enabled: boolean
          fails: number
          id: string
          locked: boolean
          name: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          created_at?: string | null
          enabled?: boolean
          fails?: number
          id: string
          locked?: boolean
          name: string
          updated_at?: string | null
        }
        Update: {
          code?: string | null
          created_at?: string | null
          enabled?: boolean
          fails?: number
          id?: string
          locked?: boolean
          name?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      licenses: {
        Row: {
          allowed_engines: string[]
          created_at: string | null
          ends: string | null
          id: string
          key: string
          kind: string
          max_devices: number
          notice: string
          owner: string
          region: string
          starts: string
        }
        ComputedFields: never
        Insert: {
          allowed_engines?: string[]
          created_at?: string | null
          ends?: string | null
          id?: string
          key?: string
          kind?: string
          max_devices?: number
          notice?: string
          owner?: string
          region?: string
          starts?: string
        }
        Update: {
          allowed_engines?: string[]
          created_at?: string | null
          ends?: string | null
          id?: string
          key?: string
          kind?: string
          max_devices?: number
          notice?: string
          owner?: string
          region?: string
          starts?: string
        }
        Relationships: []
      }
      settings: {
        Row: {
          id: number
          manifest: NonNullable<Json>
          notice: string
          notice_on: boolean
          offline_days: number
          trial_days: number
        }
        ComputedFields: never
        Insert: {
          id?: number
          manifest?: NonNullable<Json>
          notice?: string
          notice_on?: boolean
          offline_days?: number
          trial_days?: number
        }
        Update: {
          id?: number
          manifest?: NonNullable<Json>
          notice?: string
          notice_on?: boolean
          offline_days?: number
          trial_days?: number
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      checkin: { Args: { p_device: string; p_key?: string }; Returns: Json }
      checkin_base: {
        Args: { p_device: string; p_key?: string }
        Returns: Json
      }
      engine_states: { Args: Record<PropertyKey, never>; Returns: Json }
      get_manifest: { Args: Record<PropertyKey, never>; Returns: Json }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      issue_engine_code:
        | { Args: { p_engine: string }; Returns: string }
        | { Args: { p_id: string; p_memo?: string }; Returns: string }
      list_engines: {
        Args: Record<PropertyKey, never>
        Returns: {
          code: string | null
          created_at: string | null
          enabled: boolean
          fails: number
          id: string
          locked: boolean
          name: string
          updated_at: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "engines"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      redeem_code:
        | { Args: { p_code: string; p_id: string }; Returns: boolean }
        | {
            Args: { p_code: string; p_id: string; p_uuid?: string }
            Returns: boolean
          }
      report_device: {
        Args: { p_device: string; p_gpu: string; p_pc: string; p_user: string }
        Returns: boolean
      }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
