export type UserRole =
  | "buyer"
  | "seller"
  | "service_provider"
  | "accommodation_agent"
  | "delivery_partner"
  | "university_staff"
  | "admin";

export type SelfAssignableRole = "buyer" | "seller";

export type VerificationStatus = "unverified" | "pending" | "verified" | "rejected";

export type ProductCondition = "new" | "like_new" | "used" | "refurbished";

export type ProductStatus =
  | "draft"
  | "pending"
  | "active"
  | "paused"
  | "sold_out"
  | "suspended"
  | "rejected";

export type PropertyType =
  | "hostel"
  | "shared_apartment"
  | "single_room"
  | "self_contained"
  | "flat";

export type OfferStatus = "pending" | "accepted" | "rejected" | "withdrawn" | "expired";

export type OrderStatus =
  | "pending_payment"
  | "paid"
  | "processing"
  | "ready_for_pickup"
  | "assigned_for_delivery"
  | "out_for_delivery"
  | "delivered"
  | "completed"
  | "cancelled"
  | "disputed";

export type PaymentStatus = "unpaid" | "pending" | "paid" | "failed" | "refunded";

export type DeliveryStatus =
  | "open"
  | "assigned"
  | "picked_up"
  | "out_for_delivery"
  | "delivered"
  | "cancelled";

export type BookingStatus = "pending" | "accepted" | "declined" | "completed" | "cancelled";

export type WithdrawalStatus = "pending" | "approved" | "rejected" | "simulated_paid";

export type SubscriptionPlanId = "free" | "seller_pro" | "business_pro";

export interface University {
  id: string;
  name: string;
  short_name: string;
  institution_type:
    | "university"
    | "polytechnic"
    | "college_of_education"
    | "college_of_health_technology"
    | "other";
  campus_name: string;
  city: string;
  state: string;
  email_domain: string | null;
}

export interface ProfileEducation {
  user_id: string;
  department: string;
  faculty: string;
  course_programme: string;
  study_level: string;
  updated_at: string;
}

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  avatar_url: string | null;
  bio: string | null;
  university_id: string | null;
  verification_status: VerificationStatus;
  verified_at: string | null;
  is_suspended: boolean;
  suspended_reason: string | null;
  onboarding_completed: boolean;
  created_at: string;
  updated_at: string;
  university?: University | null;
  education?: ProfileEducation | null;
  roles?: UserRole[];
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  kind: "product" | "service";
  icon: string | null;
}

export interface SellerBalanceSummary {
  pending_kobo: number;
  available_kobo: number;
  withdrawn_kobo: number;
}
