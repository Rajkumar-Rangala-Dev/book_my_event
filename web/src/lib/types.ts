export type Choice = { value: string; label: string };

export type District = { id: number; name: string; name_te: string; state: "AP" | "TS"; slug: string; lat: number; lng: number };

export type Meta = {
  districts: District[];
  states: Choice[];
  event_types: Choice[];
  categories: Choice[];
  languages: Choice[];
  song_types: Choice[];
  rules: {
    hold_minutes: number;
    min_notice_hours: number;
    free_cancel_hours: number;
    balance_due_hours: number;
    advance_percent: string;
    service_fee_percent: string;
    artist_response_hours: number;
  };
};

export type User = {
  id: number;
  phone: string;
  full_name: string;
  email: string;
  role: "customer" | "artist" | "admin";
  preferred_language: "en" | "te";
  is_verified_customer: boolean;
  kyc_status: string;
  has_artist_profile: boolean;
  is_suspended: boolean;
};

export type Package = {
  id: number;
  name: string;
  event_types: string[];
  duration_minutes: number;
  price: string;
  inclusions: string;
  is_active: boolean;
  order: number;
};

export type Repertoire = { id: number; song_type: string; title: string; language: string };
export type Media = { id: number; kind: "image" | "audio" | "video" | "video_link"; file: string | null; url: string; caption: string; is_demo: boolean; order: number };
export type Rule = { id: number; weekday: number; start_time: string; end_time: string; note: string };

export type ArtistCard = {
  id: number;
  slug: string;
  stage_name: string;
  category: string;
  category_label: string;
  tagline: string;
  photo: string | null;
  base_city: string;
  district: string;
  state: string;
  languages: string[];
  event_types: string[];
  starting_price: string | null;
  reliability_score: string;
  rating_avg: string;
  rating_count: number;
  completed_bookings: number;
  years_experience: number;
  accepts_out_of_state: boolean;
  group_size: number;
  is_featured: boolean;
};

export type LatestReview = Review & { artist_name: string; artist_slug: string };

export type Review = {
  id: number;
  rating: number;
  punctuality: number | null;
  conduct: number | null;
  text: string;
  artist_reply: string;
  author_name: string;
  event_type: string;
  created_at: string;
};

export type ArtistDetail = ArtistCard & {
  bio: string;
  home_church: string;
  equipment_provided: string;
  biggest_event: string;
  biggest_audience: number | null;
  performed_with: string;
  achievements: string;
  packages: Package[];
  repertoire: Repertoire[];
  media: Media[];
  reviews: Review[];
  serves_all_districts: boolean;
  districts_served: string[];
  weekly_unavailability: Rule[];
  base_lat: string;
  base_lng: string;
};

export type Paged<T> = { count: number; next: string | null; previous: string | null; results: T[] };

export type Quote = {
  id: string;
  artist_slug: string;
  artist_name: string;
  package: number;
  package_name: string;
  event_type: string;
  start_at: string;
  end_at: string;
  venue_name: string;
  venue_address: string;
  venue_state: string;
  is_out_of_state: boolean;
  distance_km: string;
  travel_minutes: number;
  distance_source: string;
  per_km_rate: string;
  package_price: string;
  travel_charge: string;
  stay_charge: string;
  service_fee: string;
  total: string;
  advance_amount: string;
  balance_amount: string;
  expires_at: string;
  used: boolean;
};

export type PaymentOrder = {
  id: string;
  kind: string;
  amount: string;
  currency: string;
  status: string;
  provider: "razorpay" | "cashfree" | "fake";
  order_id: string;
  key_id: string;
  amount_paise: number;
  /** Cashfree only: payment_session_id for the checkout SDK, and which Cashfree environment issued it. */
  session_id?: string;
  mode?: "sandbox" | "production";
};

export type BookingStatus =
  | "held" | "expired" | "pending" | "closed" | "confirmed" | "fully_paid" | "in_progress" | "completed"
  | "paid_out" | "cancelled_by_customer" | "cancelled_by_artist" | "no_show_reported" | "no_show_confirmed"
  | "disputed" | "resolved";

export type Booking = {
  id: string;
  reference: string;
  status: BookingStatus;
  status_label: string;
  verification_status: string;
  artist_response: string;
  event_type: string;
  event_type_label: string;
  package_name: string;
  start_at: string;
  end_at: string;
  venue_name: string;
  venue_address: string;
  district_name: string | null;
  venue_state: string;
  venue_lat: string;
  venue_lng: string;
  is_out_of_state: boolean;
  audience_size: number | null;
  notes: string;
  local_contact: { name: string; phone: string | null };
  hold_expires_at: string | null;
  artist_deadline: string | null;
  verification_deadline: string | null;
  balance_due_at: string | null;
  confirmed_at: string | null;
  checked_in_at: string | null;
  completed_at: string | null;
  package_price: string;
  travel_charge: string;
  stay_charge: string;
  service_fee: string;
  total: string;
  advance_amount: string;
  balance_amount: string;
  amount_paid: string;
  amount_refunded: string;
  cancellation_fee: string;
  amount_due: string;
  cancellation_reason: string;
  close_reason: string;
  artist: { slug: string; stage_name: string; category: string; photo: string | null; reliability_score: string; phone?: string };
  customer: { name: string; verified: boolean; phone?: string };
  timeline: { to: string; from: string; reason: string; actor: string; at: string }[];
  payments: { id: string; kind: string; amount: string; status: string; created_at: string }[];
  has_review: boolean;
  open_dispute: boolean;
  created_at: string;
  payment?: PaymentOrder;
  order: { id: string; reference: string; plan: "advance" | "full" } | null;
};

export type OrderQuoteItem = { artist: string; package: number; quote: Quote | null; error: { code: string; message: string } | null };
export type OrderQuote = { items: OrderQuoteItem[]; totals: { total: string; advance: string; balance: string } };

export type OrderBooking = {
  id: string;
  reference: string;
  status: BookingStatus;
  status_label: string;
  artist_response: string;
  verification_status: string;
  artist: { slug: string; stage_name: string; category: string; category_label: string; photo: string | null };
  package_name: string;
  start_at: string;
  end_at: string;
  package_price: string;
  travel_charge: string;
  stay_charge: string;
  service_fee: string;
  total: string;
  advance_amount: string;
  amount_paid: string;
  amount_refunded: string;
  hold_expires_at: string | null;
  balance_due_at: string | null;
};

export type Order = {
  id: string;
  reference: string;
  payment_plan: "advance" | "full";
  plan_label: string;
  event_type: string;
  event_type_label: string;
  start_at: string;
  venue_name: string;
  venue_address: string;
  district_name: string | null;
  bookings: OrderBooking[];
  totals: { total: string; advance: string; paid: string; refunded: string; due_now: string; hold_expires_at: string | null };
  created_at: string;
  payment?: PaymentOrder;
};

export type EventRequest = {
  id: number;
  event_type: string;
  start_at: string;
  end_at: string;
  venue_name: string;
  venue_city: string;
  venue_state_name: string;
  status: string;
  status_label: string;
  review_notes: string;
  quotes: Quote[];
  created_at: string;
};

export type Notification = { id: number; template: string; title: string; body: string; link: string; is_read: boolean; created_at: string };

export type MyProfile = {
  id: number;
  slug: string;
  stage_name: string;
  category: string;
  tagline: string;
  bio: string;
  languages: string[];
  event_types: string[];
  group_size: number;
  home_church: string;
  years_experience: number;
  equipment_provided: string;
  biggest_event: string;
  biggest_audience: number | null;
  performed_with: string;
  achievements: string;
  photo: string | null;
  base_city: string;
  base_district: number;
  base_lat: string;
  base_lng: string;
  districts_served: number[];
  serves_all_districts: boolean;
  accepts_out_of_state: boolean;
  buffer_minutes: number;
  max_bookings_per_day: number;
  is_listed: boolean;
  per_km_rate: string | null;
  verification_status: string;
  review_notes: string;
  verified_at: string | null;
  reliability_score: string;
  deposit_required: boolean;
  deposit_balance: string;
  required_deposit: string;
  deposit_ok: boolean;
  active_strikes: number;
  rating_avg: string;
  rating_count: number;
  completed_bookings: number;
  has_id_document: boolean;
};
