export const supportCategories = ["account", "billing", "shipment", "technical", "other"] as const;
export const supportPriorities = ["low", "normal", "high", "urgent"] as const;
export const supportStatuses = ["open", "in_progress", "awaiting_customer", "resolved", "closed"] as const;

export type SupportCategory = (typeof supportCategories)[number];
export type SupportPriority = (typeof supportPriorities)[number];
export type SupportStatus = (typeof supportStatuses)[number];
