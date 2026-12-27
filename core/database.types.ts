
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "ai_labels": {
                  Row: {
                    "batch_id": string,"call": string,"confidence": number | null,"cost_usd": number,"created_at": string,"custom_id": string,"done_at": string | null,"id": string,"input_hash": string,"input_tokens": number | null,"model": string,"output": Json | null,"output_tokens": number | null,"prompt_version": string,"status": string,"topic_post_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id": string,"call"?: string,"confidence"?: number | null,"cost_usd": number,"created_at"?: string,"custom_id": string,"done_at"?: string | null,"id"?: string,"input_hash": string,"input_tokens"?: number | null,"model": string,"output"?: Json | null,"output_tokens"?: number | null,"prompt_version": string,"status": string,"topic_post_id": string,"workspace_id": string
                  }
                  Update: {
                    "batch_id"?: string,"call"?: string,"confidence"?: number | null,"cost_usd"?: number,"created_at"?: string,"custom_id"?: string,"done_at"?: string | null,"id"?: string,"input_hash"?: string,"input_tokens"?: number | null,"model"?: string,"output"?: Json | null,"output_tokens"?: number | null,"prompt_version"?: string,"status"?: string,"topic_post_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "ai_labels_topic_post_id_fkey"
      columns: ["topic_post_id"]
isOneToOne: false
      referencedRelation: "topic_posts"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor_user_id": string | null,"at": string,"details": NonNullable<Json>,"id": string,"target_id": string | null,"target_type": string,"workspace_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_user_id"?: string | null,"at"?: string,"details"?: NonNullable<Json>,"id"?: string,"target_id"?: string | null,"target_type": string,"workspace_id"?: string | null
                  }
                  Update: {
                    "action"?: string,"actor_user_id"?: string | null,"at"?: string,"details"?: NonNullable<Json>,"id"?: string,"target_id"?: string | null,"target_type"?: string,"workspace_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"feature_flags": {
                  Row: {
                    "enabled": boolean,"id": string,"key": string,"updated_at": string,"updated_by": string | null,"value": Json | null,"workspace_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "enabled"?: boolean,"id"?: string,"key": string,"updated_at"?: string,"updated_by"?: string | null,"value"?: Json | null,"workspace_id"?: string | null
                  }
                  Update: {
                    "enabled"?: boolean,"id"?: string,"key"?: string,"updated_at"?: string,"updated_by"?: string | null,"value"?: Json | null,"workspace_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "feature_flags_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"feedback": {
                  Row: {
                    "created_at": string,"id": string,"score_id": string | null,"topic_post_id": string,"updated_at": string,"user_id": string,"value": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"score_id"?: string | null,"topic_post_id": string,"updated_at"?: string,"user_id"?: string,"value": string,"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"score_id"?: string | null,"topic_post_id"?: string,"updated_at"?: string,"user_id"?: string,"value"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "feedback_score_id_fkey"
      columns: ["score_id"]
isOneToOne: false
      referencedRelation: "scores"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "feedback_topic_post_id_fkey"
      columns: ["topic_post_id"]
isOneToOne: false
      referencedRelation: "topic_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "feedback_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"job_locks": {
                  Row: {
                    "holder": string,"job": string,"locked_until": string
                  }
                  ComputedFields: never
                  Insert: {
                    "holder": string,"job": string,"locked_until": string
                  }
                  Update: {
                    "holder"?: string,"job"?: string,"locked_until"?: string
                  }
                  Relationships: [
                    
                  ]
                },"job_runs": {
                  Row: {
                    "correlation_id": string,"cost_usd": number,"created_at": string,"error": string | null,"finished_at": string | null,"id": string,"items_failed": number,"items_in": number,"items_out": number,"job": string,"source": string | null,"started_at": string,"status": string,"topic_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "correlation_id": string,"cost_usd"?: number,"created_at"?: string,"error"?: string | null,"finished_at"?: string | null,"id"?: string,"items_failed"?: number,"items_in"?: number,"items_out"?: number,"job": string,"source"?: string | null,"started_at"?: string,"status"?: string,"topic_id"?: string | null
                  }
                  Update: {
                    "correlation_id"?: string,"cost_usd"?: number,"created_at"?: string,"error"?: string | null,"finished_at"?: string | null,"id"?: string,"items_failed"?: number,"items_in"?: number,"items_out"?: number,"job"?: string,"source"?: string | null,"started_at"?: string,"status"?: string,"topic_id"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"ops_alerts": {
                  Row: {
                    "key": string,"sent_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "key": string,"sent_at"?: string
                  }
                  Update: {
                    "key"?: string,"sent_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"post_engagement": {
                  Row: {
                    "comments": number | null,"id": string,"likes": number | null,"observed_at": string,"post_id": string,"shares": number | null,"views": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "comments"?: number | null,"id"?: string,"likes"?: number | null,"observed_at"?: string,"post_id": string,"shares"?: number | null,"views"?: number | null
                  }
                  Update: {
                    "comments"?: number | null,"id"?: string,"likes"?: number | null,"observed_at"?: string,"post_id"?: string,"shares"?: number | null,"views"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "post_engagement_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "posts"
      referencedColumns: ["id"]
    }
                  ]
                },"posts": {
                  Row: {
                    "attempts": number,"author_handle": string | null,"body": string | null,"canonical_url": string | null,"created_at": string,"deleted_at_source": string | null,"external_id": string,"id": string,"language": string | null,"last_error": string | null,"locked_by": string | null,"locked_until": string | null,"next_attempt_at": string,"published_at": string | null,"raw_payload_id": string | null,"source": string,"stage": string,"status": string,"story_id": string | null,"title": string | null,"url_hash": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"author_handle"?: string | null,"body"?: string | null,"canonical_url"?: string | null,"created_at"?: string,"deleted_at_source"?: string | null,"external_id": string,"id"?: string,"language"?: string | null,"last_error"?: string | null,"locked_by"?: string | null,"locked_until"?: string | null,"next_attempt_at"?: string,"published_at"?: string | null,"raw_payload_id"?: string | null,"source": string,"stage"?: string,"status"?: string,"story_id"?: string | null,"title"?: string | null,"url_hash"?: string | null
                  }
                  Update: {
                    "attempts"?: number,"author_handle"?: string | null,"body"?: string | null,"canonical_url"?: string | null,"created_at"?: string,"deleted_at_source"?: string | null,"external_id"?: string,"id"?: string,"language"?: string | null,"last_error"?: string | null,"locked_by"?: string | null,"locked_until"?: string | null,"next_attempt_at"?: string,"published_at"?: string | null,"raw_payload_id"?: string | null,"source"?: string,"stage"?: string,"status"?: string,"story_id"?: string | null,"title"?: string | null,"url_hash"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "posts_raw_payload_id_fkey"
      columns: ["raw_payload_id"]
isOneToOne: false
      referencedRelation: "raw_payloads"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "posts_story_id_fkey"
      columns: ["story_id"]
isOneToOne: false
      referencedRelation: "stories"
      referencedColumns: ["id"]
    }
                  ]
                },"raw_payloads": {
                  Row: {
                    "content_hash": string,"fetched_at": string,"id": string,"job_run_id": string | null,"payload": NonNullable<Json>,"request_key": string,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "content_hash": string,"fetched_at"?: string,"id"?: string,"job_run_id"?: string | null,"payload": NonNullable<Json>,"request_key": string,"source": string
                  }
                  Update: {
                    "content_hash"?: string,"fetched_at"?: string,"id"?: string,"job_run_id"?: string | null,"payload"?: NonNullable<Json>,"request_key"?: string,"source"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "raw_payloads_job_run_id_fkey"
      columns: ["job_run_id"]
isOneToOne: false
      referencedRelation: "job_runs"
      referencedColumns: ["id"]
    }
                  ]
                },"scores": {
                  Row: {
                    "bucket": string,"created_at": string,"id": string,"inputs": NonNullable<Json>,"inputs_hash": string,"rules_only": boolean,"scoring_version": string,"signals": NonNullable<Json>,"topic_post_id": string,"total": number,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bucket": string,"created_at"?: string,"id"?: string,"inputs": NonNullable<Json>,"inputs_hash": string,"rules_only": boolean,"scoring_version": string,"signals": NonNullable<Json>,"topic_post_id": string,"total": number,"workspace_id": string
                  }
                  Update: {
                    "bucket"?: string,"created_at"?: string,"id"?: string,"inputs"?: NonNullable<Json>,"inputs_hash"?: string,"rules_only"?: boolean,"scoring_version"?: string,"signals"?: NonNullable<Json>,"topic_post_id"?: string,"total"?: number,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "scores_topic_post_id_fkey"
      columns: ["topic_post_id"]
isOneToOne: false
      referencedRelation: "topic_posts"
      referencedColumns: ["id"]
    }
                  ]
                },"source_state": {
                  Row: {
                    "breaker": string,"consecutive_failures": number,"last_error": string | null,"last_success_at": string | null,"next_probe_at": string | null,"opened_at": string | null,"requests_in_window": number,"source": string,"window_started_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "breaker"?: string,"consecutive_failures"?: number,"last_error"?: string | null,"last_success_at"?: string | null,"next_probe_at"?: string | null,"opened_at"?: string | null,"requests_in_window"?: number,"source": string,"window_started_at"?: string | null
                  }
                  Update: {
                    "breaker"?: string,"consecutive_failures"?: number,"last_error"?: string | null,"last_success_at"?: string | null,"next_probe_at"?: string | null,"opened_at"?: string | null,"requests_in_window"?: number,"source"?: string,"window_started_at"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"stories": {
                  Row: {
                    "created_at": string,"first_post_id": string | null,"id": string,"post_count": number,"title": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"first_post_id"?: string | null,"id"?: string,"post_count"?: number,"title"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"first_post_id"?: string | null,"id"?: string,"post_count"?: number,"title"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "stories_first_post_id_fkey"
      columns: ["first_post_id"]
isOneToOne: false
      referencedRelation: "posts"
      referencedColumns: ["id"]
    }
                  ]
                },"topic_posts": {
                  Row: {
                    "attempts": number,"bucket": string | null,"created_at": string,"current_score_id": string | null,"id": string,"inbox_at": string | null,"last_error": string | null,"locked_by": string | null,"locked_until": string | null,"matched_at": string,"next_attempt_at": string,"post_id": string,"published_at": string | null,"score_total": number | null,"stage": string,"status": string,"topic_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"bucket"?: string | null,"created_at"?: string,"current_score_id"?: string | null,"id"?: string,"inbox_at"?: string | null,"last_error"?: string | null,"locked_by"?: string | null,"locked_until"?: string | null,"matched_at"?: string,"next_attempt_at"?: string,"post_id": string,"published_at"?: string | null,"score_total"?: number | null,"stage"?: string,"status"?: string,"topic_id": string,"workspace_id": string
                  }
                  Update: {
                    "attempts"?: number,"bucket"?: string | null,"created_at"?: string,"current_score_id"?: string | null,"id"?: string,"inbox_at"?: string | null,"last_error"?: string | null,"locked_by"?: string | null,"locked_until"?: string | null,"matched_at"?: string,"next_attempt_at"?: string,"post_id"?: string,"published_at"?: string | null,"score_total"?: number | null,"stage"?: string,"status"?: string,"topic_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "topic_posts_current_score_id_fkey"
      columns: ["current_score_id"]
isOneToOne: false
      referencedRelation: "scores"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "topic_posts_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "topic_posts_topic_id_workspace_id_fkey"
      columns: ["topic_id","workspace_id"]
isOneToOne: false
      referencedRelation: "topics"
      referencedColumns: ["id","workspace_id"]
    }
                  ]
                },"topic_sources": {
                  Row: {
                    "attempts": number,"config": NonNullable<Json>,"config_hash": string,"created_at": string,"cursor": Json | null,"enabled": boolean,"etag": string | null,"id": string,"last_error": string | null,"last_modified": string | null,"last_success_at": string | null,"locked_by": string | null,"locked_until": string | null,"next_collect_at": string,"source": string,"status": string,"topic_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"config"?: NonNullable<Json>,"config_hash"?: never,"created_at"?: string,"cursor"?: Json | null,"enabled"?: boolean,"etag"?: string | null,"id"?: string,"last_error"?: string | null,"last_modified"?: string | null,"last_success_at"?: string | null,"locked_by"?: string | null,"locked_until"?: string | null,"next_collect_at"?: string,"source": string,"status"?: string,"topic_id": string,"workspace_id": string
                  }
                  Update: {
                    "attempts"?: number,"config"?: NonNullable<Json>,"config_hash"?: never,"created_at"?: string,"cursor"?: Json | null,"enabled"?: boolean,"etag"?: string | null,"id"?: string,"last_error"?: string | null,"last_modified"?: string | null,"last_success_at"?: string | null,"locked_by"?: string | null,"locked_until"?: string | null,"next_collect_at"?: string,"source"?: string,"status"?: string,"topic_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "topic_sources_topic_id_workspace_id_fkey"
      columns: ["topic_id","workspace_id"]
isOneToOne: false
      referencedRelation: "topics"
      referencedColumns: ["id","workspace_id"]
    }
                  ]
                },"topics": {
                  Row: {
                    "competitors": (string)[],"created_at": string,"deleted_at": string | null,"excludes": (string)[],"id": string,"keywords": (string)[],"kind": string,"name": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "competitors"?: (string)[],"created_at"?: string,"deleted_at"?: string | null,"excludes"?: (string)[],"id"?: string,"keywords"?: (string)[],"kind": string,"name": string,"workspace_id": string
                  }
                  Update: {
                    "competitors"?: (string)[],"created_at"?: string,"deleted_at"?: string | null,"excludes"?: (string)[],"id"?: string,"keywords"?: (string)[],"kind"?: string,"name"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "topics_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"workspace_invites": {
                  Row: {
                    "accepted_at": string | null,"accepted_by": string | null,"created_at": string,"email": string,"expires_at": string,"id": string,"invited_by": string | null,"role": string,"token_hash": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"email": string,"expires_at"?: string,"id"?: string,"invited_by"?: string | null,"role": string,"token_hash": string,"workspace_id": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"email"?: string,"expires_at"?: string,"id"?: string,"invited_by"?: string | null,"role"?: string,"token_hash"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "workspace_invites_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"workspace_members": {
                  Row: {
                    "created_at": string,"id": string,"role": string,"user_id": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"role": string,"user_id": string,"workspace_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"role"?: string,"user_id"?: string,"workspace_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "workspace_members_workspace_id_fkey"
      columns: ["workspace_id"]
isOneToOne: false
      referencedRelation: "workspaces"
      referencedColumns: ["id"]
    }
                  ]
                },"workspaces": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"is_system": boolean,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"is_system"?: boolean,"name": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"is_system"?: boolean,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "v_dead_letters": {
                  Row: {
                    "attempts": number,"config": NonNullable<Json>,"id": string,"last_error": string | null,"source": string,"stage": string | null,"topic": string,"workspace": string,"workspace_id": string
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                }
          }
          Functions: {
            "accept_invite":
{ Args: { "invite_token": string }; Returns: string
                           },
"claim_topic_sources":
{ Args: { "p_lease_s": number,"p_limit": number,"p_run": string }; Returns: {
              "attempts": number,"config": Json,"cursor": Json,"etag": string,"id": string,"last_modified": string,"source": string,"terms": (string)[],"workspace_id": string
            }[]
                           },
"dedupe_posts":
{ Args: { "p_limit": number }; Returns: number
                           },
"feed_counts":
{ Args: { "ws": string }; Returns: {
              "inbox": number,"review": number,"topic_id": string,"url": string
            }[]
                           },
"freshness_p95":
{ Args: { "p_since": string,"p_until"?: string }; Returns: {
              "p95": string,"posts": number,"source": string
            }[]
                           },
"invite_member":
{ Args: { "invitee_email": string,"invitee_role"?: string,"ws": string }; Returns: string
                           },
"invoke_job":
{ Args: { "p_job": string }; Returns: number
                           },
"is_member":
{ Args: { "min_role"?: string,"ws": string }; Returns: boolean
                           },
"label_inputs":
{ Args: { "p_limit": number,"p_now"?: string,"p_prompt_version": string }; Returns: {
              "body": string,"id": string,"keywords": (string)[],"kind": string,"name": string,"title": string,"topic_id": string,"topic_spent": number,"workspace_id": string,"workspace_spent": number
            }[]
                           },
"open_label_batches":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"ops_problems":
{ Args: { "p_now"?: string }; Returns: {
              "key": string,"message": string
            }[]
                           },
"posts_to_gate":
{ Args: { "p_limit": number }; Returns: {
              "body": string,"feed": string,"id": string,"source": string,"title": string
            }[]
                           },
"posts_to_refresh":
{ Args: { "p_limit": number,"p_now"?: string }; Returns: {
              "external_id": string,"id": string
            }[]
                           },
"preview_posts":
{ Args: { "ws": string }; Returns: {
              "body": string,"canonical_url": string,"published_at": string,"title": string
            }[]
                           },
"queue_rescores":
{ Args: { "p_now"?: string,"p_posts": (string)[] }; Returns: number
                           },
"release_job_lock":
{ Args: { "p_holder": string,"p_job": string }; Returns: undefined
                           },
"remove_member":
{ Args: { "target": string,"ws": string }; Returns: undefined
                           },
"replay_topic_source":
{ Args: { "p_actor": string,"p_id": string }; Returns: undefined
                           },
"run_retention":
{ Args: { "p_now"?: string }; Returns: number
                           },
"save_gate":
{ Args: { "p_matches": Json,"p_posts": (string)[] }; Returns: number
                           },
"save_label_requests":
{ Args: { "p_batch": string,"p_model": string,"p_prompt_version": string,"p_rows": Json }; Returns: number
                           },
"save_label_results":
{ Args: { "p_batch": string,"p_rows": Json }; Returns: number
                           },
"save_scores":
{ Args: { "p_scores": Json }; Returns: number
                           },
"score_inputs":
{ Args: { "p_limit": number,"p_now"?: string }; Returns: {
              "age_hours": number,"body": string,"competitors": (string)[],"excludes": (string)[],"id": string,"keywords": (string)[],"kind": string,"label": Json,"news": boolean,"reach": number,"replies": number,"source": string,"speed": number,"title": string
            }[]
                           },
"set_feedback":
{ Args: { "p_topic_post": string,"p_value": string }; Returns: number
                           },
"set_member_role":
{ Args: { "new_role": string,"target": string,"ws": string }; Returns: undefined
                           },
"silent_jobs":
{ Args: { "p_now"?: string }; Returns: {
              "job": string,"last_ok": string
            }[]
                           },
"source_status":
{ Args: Record<PropertyKey, never>; Returns: {
              "breaker": string,"rate_limited": boolean,"since": string,"source": string
            }[]
                           },
"store_fetch":
{ Args: { "p_fetched_at": string,"p_payload": Json,"p_posts": Json,"p_request_key": string,"p_run": string,"p_source": string }; Returns: number
                           },
"try_job_lock":
{ Args: { "p_holder": string,"p_job": string,"p_ttl_s": number }; Returns: boolean
                           },
"unmatch_topic_posts":
{ Args: { "p_ids": (string)[] }; Returns: number
                           },
"watchdog_last_ok":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"workspace_people":
{ Args: { "ws": string }; Returns: {
              "email": string,"joined_at": string,"role": string,"user_id": string
            }[]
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
