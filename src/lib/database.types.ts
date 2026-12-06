export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
	graphql_public: {
		Tables: {
			[_ in never]: never;
		};
		Views: {
			[_ in never]: never;
		};
		Functions: {
			graphql: {
				Args: { extensions?: Json; operationName?: string; query?: string; variables?: Json };
				Returns: Json;
			};
		};
		Enums: {
			[_ in never]: never;
		};
		CompositeTypes: {
			[_ in never]: never;
		};
	};
	public: {
		Tables: {
			extraction_log: {
				Row: {
					created_at: string;
					id: number;
					input_tokens: number | null;
					model: string;
					ok: boolean;
					output_tokens: number | null;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					created_at?: string;
					id?: never;
					input_tokens?: number | null;
					model: string;
					ok: boolean;
					output_tokens?: number | null;
					user_id: string;
				};
				Update: {
					created_at?: string;
					id?: never;
					input_tokens?: number | null;
					model?: string;
					ok?: boolean;
					output_tokens?: number | null;
					user_id?: string;
				};
				Relationships: [];
			};
			giveaways: {
				Row: {
					aufgaben: string[];
					created_at: string;
					created_by: string | null;
					ends_at: string | null;
					ends_at_unsicher: boolean;
					gewinn: string | null;
					group_id: string;
					id: string;
					min_alter: number | null;
					regionen: string[];
					rohtext: string | null;
					shortcode: string | null;
					teilnahmebedingungen_url: string | null;
					updated_at: string;
					url: string;
					veranstalter: string | null;
					warnungen: string[];
				};
				ComputedFields: never;
				Insert: {
					aufgaben?: string[];
					created_at?: string;
					created_by?: string | null;
					ends_at?: string | null;
					ends_at_unsicher?: boolean;
					gewinn?: string | null;
					group_id: string;
					id?: string;
					min_alter?: number | null;
					regionen?: string[];
					rohtext?: string | null;
					shortcode?: string | null;
					teilnahmebedingungen_url?: string | null;
					updated_at?: string;
					url: string;
					veranstalter?: string | null;
					warnungen?: string[];
				};
				Update: {
					aufgaben?: string[];
					created_at?: string;
					created_by?: string | null;
					ends_at?: string | null;
					ends_at_unsicher?: boolean;
					gewinn?: string | null;
					group_id?: string;
					id?: string;
					min_alter?: number | null;
					regionen?: string[];
					rohtext?: string | null;
					shortcode?: string | null;
					teilnahmebedingungen_url?: string | null;
					updated_at?: string;
					url?: string;
					veranstalter?: string | null;
					warnungen?: string[];
				};
				Relationships: [
					{
						foreignKeyName: 'giveaways_group_id_fkey';
						columns: ['group_id'];
						isOneToOne: false;
						referencedRelation: 'groups';
						referencedColumns: ['id'];
					}
				];
			};
			groups: {
				Row: {
					created_at: string;
					created_by: string | null;
					id: string;
					invite_code: string;
					name: string;
				};
				ComputedFields: never;
				Insert: {
					created_at?: string;
					created_by?: string | null;
					id?: string;
					invite_code?: string;
					name: string;
				};
				Update: {
					created_at?: string;
					created_by?: string | null;
					id?: string;
					invite_code?: string;
					name?: string;
				};
				Relationships: [];
			};
			members: {
				Row: {
					group_id: string;
					joined_at: string;
					role: Database['public']['Enums']['member_role'];
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					group_id: string;
					joined_at?: string;
					role?: Database['public']['Enums']['member_role'];
					user_id: string;
				};
				Update: {
					group_id?: string;
					joined_at?: string;
					role?: Database['public']['Enums']['member_role'];
					user_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: 'members_group_id_fkey';
						columns: ['group_id'];
						isOneToOne: false;
						referencedRelation: 'groups';
						referencedColumns: ['id'];
					},
					{
						foreignKeyName: 'members_user_id_fkey';
						columns: ['user_id'];
						isOneToOne: false;
						referencedRelation: 'profiles';
						referencedColumns: ['user_id'];
					}
				];
			};
			participations: {
				Row: {
					giveaway_id: string;
					status: Database['public']['Enums']['participation_status'];
					updated_at: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					giveaway_id: string;
					status?: Database['public']['Enums']['participation_status'];
					updated_at?: string;
					user_id?: string;
				};
				Update: {
					giveaway_id?: string;
					status?: Database['public']['Enums']['participation_status'];
					updated_at?: string;
					user_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: 'participations_giveaway_id_fkey';
						columns: ['giveaway_id'];
						isOneToOne: false;
						referencedRelation: 'giveaways';
						referencedColumns: ['id'];
					}
				];
			};
			profiles: {
				Row: {
					created_at: string;
					display_name: string;
					geburtsjahr: number | null;
					land: string | null;
					updated_at: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					created_at?: string;
					display_name?: string;
					geburtsjahr?: number | null;
					land?: string | null;
					updated_at?: string;
					user_id: string;
				};
				Update: {
					created_at?: string;
					display_name?: string;
					geburtsjahr?: number | null;
					land?: string | null;
					updated_at?: string;
					user_id?: string;
				};
				Relationships: [];
			};
			push_subscriptions: {
				Row: {
					auth: string;
					created_at: string;
					endpoint: string;
					id: string;
					p256dh: string;
					user_agent: string | null;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					auth: string;
					created_at?: string;
					endpoint: string;
					id?: string;
					p256dh: string;
					user_agent?: string | null;
					user_id?: string;
				};
				Update: {
					auth?: string;
					created_at?: string;
					endpoint?: string;
					id?: string;
					p256dh?: string;
					user_agent?: string | null;
					user_id?: string;
				};
				Relationships: [];
			};
			reminders_sent: {
				Row: {
					giveaway_id: string;
					sent_at: string;
					user_id: string;
				};
				ComputedFields: never;
				Insert: {
					giveaway_id: string;
					sent_at?: string;
					user_id: string;
				};
				Update: {
					giveaway_id?: string;
					sent_at?: string;
					user_id?: string;
				};
				Relationships: [
					{
						foreignKeyName: 'reminders_sent_giveaway_id_fkey';
						columns: ['giveaway_id'];
						isOneToOne: false;
						referencedRelation: 'giveaways';
						referencedColumns: ['id'];
					}
				];
			};
		};
		Views: {
			[_ in never]: never;
		};
		Functions: {
			create_group: {
				Args: { _name: string };
				Returns: {
					created_at: string;
					created_by: string | null;
					id: string;
					invite_code: string;
					name: string;
				};
				SetofOptions: {
					from: '*';
					to: 'groups';
					isOneToOne: true;
					isSetofReturn: false;
				};
			};
			delete_account: { Args: Record<PropertyKey, never>; Returns: undefined };
			due_reminders: {
				Args: Record<PropertyKey, never>;
				Returns: {
					ends_at: string;
					gewinn: string;
					giveaway_id: string;
					user_id: string;
					veranstalter: string;
				}[];
			};
			generate_invite_code: { Args: Record<PropertyKey, never>; Returns: string };
			invoke_send_reminders: { Args: Record<PropertyKey, never>; Returns: undefined };
			is_member: { Args: { _group_id: string }; Returns: boolean };
			is_owner: { Args: { _group_id: string }; Returns: boolean };
			join_group: {
				Args: { _invite_code: string };
				Returns: {
					created_at: string;
					created_by: string | null;
					id: string;
					invite_code: string;
					name: string;
				};
				SetofOptions: {
					from: '*';
					to: 'groups';
					isOneToOne: true;
					isSetofReturn: false;
				};
			};
			shares_group_with: { Args: { _user_id: string }; Returns: boolean };
		};
		Enums: {
			member_role: 'owner' | 'member';
			participation_status: 'offen' | 'teilgenommen' | 'ignoriert';
		};
		CompositeTypes: {
			[_ in never]: never;
		};
	};
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
	DefaultSchemaTableNameOrOptions extends
		| keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
		| { schema: keyof DatabaseWithoutInternals },
	TableName extends (DefaultSchemaTableNameOrOptions extends {
		schema: keyof DatabaseWithoutInternals;
	}
		? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
				DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
		: never) = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
	? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
			DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
			Row: infer R;
		}
		? R
		: never
	: DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
		? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
				Row: infer R;
			}
			? R
			: never
		: never;

export type TablesInsert<
	DefaultSchemaTableNameOrOptions extends
		keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
	TableName extends (DefaultSchemaTableNameOrOptions extends {
		schema: keyof DatabaseWithoutInternals;
	}
		? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
		: never) = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
	? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
			Insert: infer I;
		}
		? I
		: never
	: DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
		? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
				Insert: infer I;
			}
			? I
			: never
		: never;

export type TablesUpdate<
	DefaultSchemaTableNameOrOptions extends
		keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
	TableName extends (DefaultSchemaTableNameOrOptions extends {
		schema: keyof DatabaseWithoutInternals;
	}
		? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
		: never) = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
	? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
			Update: infer U;
		}
		? U
		: never
	: DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
		? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
				Update: infer U;
			}
			? U
			: never
		: never;

export type Enums<
	DefaultSchemaEnumNameOrOptions extends
		keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
	EnumName extends (DefaultSchemaEnumNameOrOptions extends {
		schema: keyof DatabaseWithoutInternals;
	}
		? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
		: never) = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
	? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
	: DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
		? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
		: never;

export type CompositeTypes<
	PublicCompositeTypeNameOrOptions extends
		keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
	CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
		schema: keyof DatabaseWithoutInternals;
	}
		? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
		: never) = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
	? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
	: PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
		? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
		: never;

export const Constants = {
	graphql_public: {
		Enums: {}
	},
	public: {
		Enums: {
			member_role: ['owner', 'member'],
			participation_status: ['offen', 'teilgenommen', 'ignoriert']
		}
	}
} as const;
