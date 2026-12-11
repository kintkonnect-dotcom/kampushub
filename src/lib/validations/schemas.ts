import { z } from "zod";

export const selfAssignableRoleSchema = z.enum([
  "buyer",
  "seller",
]);

export const registerSchema = z.object({
  fullName: z.string().trim().min(2, "Full name must be at least 2 characters").max(100),
  email: z.string().trim().email("Enter a valid email address").toLowerCase(),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(128, "Password is too long"),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").toLowerCase(),
  password: z.string().min(1, "Password is required"),
});

export const onboardingSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  phone: z.string().trim().min(7, "Enter a valid phone number").max(20).optional().or(z.literal("")),
  bio: z.string().trim().max(400).optional().or(z.literal("")),
  universityId: z.string().uuid("Select your university or campus"),
  department: z.string().trim().min(2).max(100),
  faculty: z.string().trim().min(2).max(100),
  courseProgramme: z.string().trim().min(2).max(120),
  studyLevel: z.string().trim().min(2).max(60),
  roles: z.array(selfAssignableRoleSchema).min(1, "Select at least one role"),
  institutionalEmail: z.string().trim().email().optional().or(z.literal("")),
  idNumber: z.string().trim().max(50).optional().or(z.literal("")),
  requestVerification: z.boolean().optional(),
}).superRefine((data, ctx) => {
  if (data.requestVerification && !data.institutionalEmail && !data.idNumber) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["institutionalEmail"],
      message: "Provide an institutional email or student/staff ID to request verification.",
    });
  }
});

export const institutionSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(160),
  shortName: z.string().trim().min(2).max(40),
  institutionType: z.enum([
    "university",
    "polytechnic",
    "college_of_education",
    "college_of_health_technology",
    "other",
  ]),
  campusName: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(100),
  state: z.string().trim().min(2).max(100),
  emailDomain: z.string().trim().max(160).optional().or(z.literal("")),
});

export const productSchema = z.object({
  title: z.string().trim().min(3, "Title is too short").max(140),
  description: z.string().trim().min(15, "Provide a clear description (min 15 chars)").max(3000),
  categoryId: z.string().uuid("Select a valid category"),
  universityId: z.string().uuid("Select a campus").optional().nullable(),
  condition: z.enum(["new", "like_new", "used", "refurbished"]),
  priceNaira: z.coerce.number().int("Use whole Naira amounts").min(100, "Minimum price is ₦100").max(50000000),
  quantity: z.coerce.number().int().min(1).max(10000),
  status: z.enum(["draft", "pending", "active", "paused", "sold_out", "suspended", "rejected"]).default("active"),
  imageUrls: z.array(z.string().url()).max(5).default([]),
});

export const serviceSchema = z.object({
  title: z.string().trim().min(3).max(140),
  description: z.string().trim().min(15).max(3000),
  categoryId: z.string().uuid("Select a service category"),
  universityId: z.string().uuid().optional().nullable(),
  skills: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  pricingType: z.enum(["fixed", "range", "negotiable"]),
  priceMinNaira: z.coerce.number().int().min(100).max(50000000),
  priceMaxNaira: z.coerce.number().int().min(100).max(50000000).optional().nullable(),
  availabilityNote: z.string().trim().max(250).optional().or(z.literal("")),
  isAvailable: z.boolean().default(true),
  imageUrls: z.array(z.string().url()).max(5).default([]),
});

export const propertySchema = z.object({
  title: z.string().trim().min(5).max(140),
  description: z.string().trim().min(20).max(3000),
  propertyType: z.enum(["hostel", "shared_apartment", "single_room", "self_contained", "flat"]),
  universityId: z.string().uuid().optional().nullable(),
  location: z.string().trim().min(3).max(200),
  rentNaira: z.coerce.number().int().min(1000).max(50000000),
  billingPeriod: z.enum(["yearly", "semester", "monthly"]).default("yearly"),
  facilities: z.array(z.string().trim().min(1).max(40)).max(15).default([]),
  availabilityStatus: z.enum(["available", "reserved", "rented"]).default("available"),
  imageUrls: z.array(z.string().url()).max(6).default([]),
});

export const startConversationSchema = z.object({
  recipientId: z.string().uuid(),
  listingType: z.enum(["product", "service", "property", "general"]),
  listingId: z.string().uuid().optional().nullable(),
  subject: z.string().trim().min(2).max(140),
  initialMessage: z.string().trim().min(1).max(2000),
});

export const sendMessageSchema = z.object({
  conversationId: z.string().uuid(),
  body: z.string().trim().min(1, "Message cannot be empty").max(2000),
});

export const createOfferSchema = z.object({
  conversationId: z.string().uuid(),
  listingType: z.enum(["product", "service"]),
  listingId: z.string().uuid(),
  amountNaira: z.coerce.number().int().min(100).max(50000000),
  quantity: z.coerce.number().int().min(1).max(100).default(1),
  note: z.string().trim().max(400).optional().or(z.literal("")),
  parentOfferId: z.string().uuid().optional().nullable(),
});

export const respondOfferSchema = z.object({
  offerId: z.string().uuid(),
  action: z.enum(["accept", "reject", "withdraw"]),
});

export const createOrderSchema = z.object({
  productId: z.string().uuid(),
  quantity: z.coerce.number().int().min(1).max(100).default(1),
  acceptedOfferId: z.string().uuid().optional().nullable(),
  deliveryMethod: z.enum(["pickup", "campus_delivery"]).default("campus_delivery"),
  deliveryAddress: z.string().trim().max(300).optional().or(z.literal("")),
  buyerNote: z.string().trim().max(400).optional().or(z.literal("")),
});

export const createBookingSchema = z.object({
  bookingType: z.enum(["service", "inspection"]),
  serviceId: z.string().uuid().optional().nullable(),
  propertyId: z.string().uuid().optional().nullable(),
  acceptedOfferId: z.string().uuid().optional().nullable(),
  scheduledDate: z.string().optional().nullable(),
  locationNote: z.string().trim().max(250).optional().or(z.literal("")),
  requestNote: z.string().trim().min(5).max(800),
});

export const verifyDeliveryPinSchema = z.object({
  deliveryId: z.string().uuid(),
  pin: z.string().trim().regex(/^\d{6}$/, "Delivery PIN must be exactly 6 digits"),
});

export const withdrawalRequestSchema = z.object({
  amountNaira: z.coerce.number().int().min(500, "Minimum withdrawal is ₦500").max(10000000),
  bankName: z.string().trim().min(2).max(100),
  accountNumber: z.string().trim().regex(/^\d{10}$/, "Enter a valid 10-digit NUBAN account number"),
  accountName: z.string().trim().min(2).max(120),
});

export const reportSchema = z.object({
  targetType: z.enum(["user", "product", "service", "property", "conversation"]),
  targetId: z.string().uuid(),
  reason: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(1500),
});

export const commissionSettingsSchema = z.object({
  commissionBps: z.coerce.number().int().min(0).max(2500),
  buyerSurchargeEnabled: z.boolean(),
});

export const notificationReadSchema = z
  .object({
    notificationId: z.string().uuid().optional(),
    markAll: z.boolean().optional(),
  })
  .refine(
    (data) => Boolean(data.notificationId) !== Boolean(data.markAll),
    "Choose one notification or mark all notifications as read."
  );

export const aiDraftSchema = z.object({
  title: z.string().trim().min(3).max(140),
  category: z.string().trim().min(2).max(80),
  condition: z.enum(["new", "like_new", "used", "refurbished"]),
  priceNaira: z.coerce.number().int().min(100),
  keyFacts: z.string().trim().min(5).max(600),
});

export const aiAssistantSchema = z.object({
  query: z.string().trim().min(2, "Ask a question about KAMPUSHUB or campus listings").max(500),
});

export const createGroupRoomSchema = z.object({
  subject: z.string().trim().min(3, "Room name is too short").max(120),
  description: z.string().trim().max(300).optional().or(z.literal("")),
  topicType: z
    .enum(["product", "service", "property", "dispute", "campus_activity", "general"])
    .default("product"),
  isPublicRoom: z.boolean().default(true),
  universityId: z.string().uuid().optional().nullable(),
});

export const sendGroupOrChatMessageSchema = z.object({
  body: z.string().trim().min(1, "Message cannot be empty").max(2000),
  messageType: z.enum(["text", "product_ad", "file"]).default("text"),
  promotedProductId: z.string().uuid().optional().nullable(),
});

export const checkoutRequestSchema = z.object({
  paymentKind: z.enum(["order", "subscription"]),
  referenceId: z.string().min(1),
  provider: z.enum(["paystack", "stripe"]).default("paystack"),
});

export const walletTopupSchema = z.object({
  amountNaira: z.coerce.number().int().min(100, "Minimum top-up is ₦100").max(50000000),
  provider: z.enum(["paystack", "stripe"]).default("paystack"),
});
