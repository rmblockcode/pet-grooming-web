export type UserRole = "client" | "groomer" | "reporter" | "admin";

export type GroomerApplicationStatus =
  | "draft"
  | "submitted"
  | "in_review"
  | "approved"
  | "needs_changes"
  | "rejected"
  | "suspended";

export interface UserSession {
  id: string;
  role: UserRole;
  email: string;
  fullName: string;
  profilePhotoUrl: string;
  token: string;
}

export interface AuthLoginResponse {
  access_token: string;
  token_type: string;
  user: {
    id: string;
    email: string;
    full_name: string;
    first_name: string;
    middle_name?: string | null;
    last_name: string;
    second_last_name?: string | null;
    profile_photo_url: string;
    role: UserRole;
  };
}

export interface DashboardClientSummary {
  active_requests: number;
  upcoming_appointments: number;
  completed_appointments: number;
}

export interface DashboardGroomerSummary {
  application_status: string | null;
  pending_requests: number;
  today_schedule: number;
  completed_appointments: number;
}

export interface GroomerSearchItem {
  groomer_id: string;
  display_name: string;
  city: string;
  operation_mode: string;
  accepted_pet_types: string[];
  accepted_pet_sizes: string[];
  coverage_areas: string[];
  service_codes: string[];
  service_pricing: Array<{ service_code: string; price: number }>;
}

export interface AppointmentServiceItem {
  service_code: string;
  price: number;
}

export interface Appointment {
  id: string;
  client_id: string;
  groomer_id: string;
  client_name?: string | null;
  groomer_name?: string | null;
  status: string;
  scheduled_at: string;
  address: string;
  service_items: AppointmentServiceItem[];
  total_amount: number;
  deposit_amount: number;
}

export interface PaginatedResponse<T> {
  page: number;
  page_size: number;
  total: number;
  items: T[];
}

export interface AdminGroomerListItem {
  id: string;
  full_name: string;
  profile_photo_url?: string | null;
  email: string;
  role: UserRole;
  created_at: string;
  application_status?: string | null;
  city?: string | null;
  operation_mode?: string | null;
  average_rating: number;
  total_reviews: number;
}

export interface AdminCustomerListItem {
  id: string;
  full_name: string;
  profile_photo_url?: string | null;
  email: string;
  role: UserRole;
  created_at: string;
  total_appointments: number;
  total_reviews: number;
}

export interface AdminConversationListItem {
  conversation_id: string;
  client_id: string;
  client_name?: string | null;
  groomer_id: string;
  groomer_name?: string | null;
  last_message_at?: string | null;
  last_message_preview?: string | null;
  total_messages: number;
}

export interface AdminGroomerDetail {
  id: string;
  application_id?: string | null;
  full_name: string;
  profile_photo_url?: string | null;
  email: string;
  role: UserRole;
  created_at: string;
  legal_name?: string | null;
  national_id?: string | null;
  city?: string | null;
  base_address?: string | null;
  years_experience?: number | null;
  operation_mode?: string | null;
  application_status?: string | null;
  approval_count: number;
  accepted_pet_types: string[];
  accepted_pet_sizes: string[];
  coverage_areas: string[];
  application_photo_urls: string[];
  change_history: Array<Record<string, unknown>>;
  average_rating: number;
  total_reviews: number;
  service_pricing: Array<{ service_code: string; enabled: boolean; price: number }>;
  appointments: Appointment[];
  reviews: Array<{ id: string; rating: number; comment: string; created_at: string }>;
  conversations: AdminConversationListItem[];
}

export interface AdminCustomerDetail {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  created_at: string;
  appointments: Appointment[];
  reviews: Array<{ id: string; rating: number; comment: string; created_at: string }>;
  conversations: AdminConversationListItem[];
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  sender_name?: string | null;
  sender_photo_url?: string | null;
  body: string;
  attachment_type: string;
  attachment_url?: string | null;
  attachment_public_id?: string | null;
  created_at: string;
}

export interface ChatConversationSummary {
  conversation_id: string;
  client_id: string;
  client_name?: string | null;
  client_photo_url?: string | null;
  groomer_id: string;
  groomer_name?: string | null;
  groomer_photo_url?: string | null;
  latest_sender_id?: string | null;
  latest_message_at?: string | null;
  latest_message_preview?: string | null;
  total_messages: number;
}
