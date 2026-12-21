export const shipmentStatuses = [
  "Booked",
  "Received",
  "Processing",
  "Sorted",
  "Ready for dispatch",
  "Dispatched",
  "In transit",
  "Arrived at destination station",
  "Awaiting collection",
  "At pickup station",
  "Out for delivery",
  "Delivered",
  "Delivery attempted",
  "Delayed",
  "On hold",
  "Returned",
  "Cancelled",
  "Lost",
  "Damaged",
] as const;

export type ShipmentStatus = (typeof shipmentStatuses)[number];

export const shipmentStatusTransitions: Record<ShipmentStatus, readonly ShipmentStatus[]> = {
  Booked: ["Received", "Processing", "Cancelled", "On hold"],
  Received: ["Processing", "Sorted", "Damaged", "On hold"],
  Processing: ["Sorted", "Ready for dispatch", "Damaged", "On hold"],
  Sorted: ["Ready for dispatch", "Damaged", "On hold"],
  "Ready for dispatch": ["Dispatched", "In transit", "On hold"],
  Dispatched: ["In transit", "Arrived at destination station", "Delayed", "Lost", "Damaged", "On hold"],
  "In transit": ["Arrived at destination station", "Delayed", "Lost", "Damaged", "On hold"],
  "Arrived at destination station": ["At pickup station", "Awaiting collection", "Out for delivery", "On hold", "Damaged"],
  "Awaiting collection": ["At pickup station", "Delivered", "Returned", "On hold"],
  "At pickup station": ["Delivered", "Returned", "On hold", "Damaged"],
  "Out for delivery": ["Delivered", "Delivery attempted", "Returned", "Delayed", "On hold"],
  Delivered: [],
  "Delivery attempted": ["Out for delivery", "Delivered", "Returned", "On hold"],
  Delayed: ["In transit", "Arrived at destination station", "On hold", "Cancelled"],
  "On hold": ["Processing", "Sorted", "In transit", "Returned", "Cancelled"],
  Returned: [],
  Cancelled: [],
  Lost: [],
  Damaged: ["On hold", "Returned", "Cancelled"],
};

export type ShipmentEvent = {
  status: string;
  detail: string;
  location: string;
  time: string;
  actor?: string;
};

export type Shipment = {
  id: string;
  sender: string;
  recipient: string;
  from: string;
  to: string;
  service: string;
  status: ShipmentStatus;
  date: string;
  amount: number;
  station: string;
  events: ShipmentEvent[];
  senderPhone?: string;
  senderEmail?: string;
  senderAddress?: string;
  recipientPhone?: string;
  recipientEmail?: string;
  deliveryAddress?: string;
  originStation?: string;
  destinationStation?: string;
  category?: string;
  description?: string;
  quantity?: number;
  weightKg?: number;
  dimensions?: string;
  declaredValue?: number;
  deliveryMethod?: "Station pickup" | "Home delivery";
  expectedDeliveryDate?: string;
  shippingCharges?: number;
  additionalCharges?: number;
  discount?: number;
  tax?: number;
  paymentMethod?: string;
  paymentStatus?: "Paid — manually recorded" | "Awaiting payment" | "Pay on collection";
  internalNotes?: string;
  manifestId?: string;
  deliveryAssignmentId?: string;
  recipientConfirmed?: string;
  proofNotes?: string;
};

export type ManifestStatus = "Draft" | "Dispatched" | "Arrived" | "Closed";

export type DispatchVehicle = {
  registration: string;
  driverName: string;
  driverPhone: string;
};

export type StationBulkAction = "receive" | "collect";

export type StationBulkItem = {
  waybill: string;
  recipientName?: string;
};

export type DispatchManifest = {
  id: string;
  destination: string;
  shipmentIds: string[];
  vehicle: string;
  driver: string;
  driverPhone?: string;
  route: string;
  departureAt?: string;
  expectedArrival?: string;
  status: ManifestStatus;
  createdAt: string;
  receivedBy?: string;
  discrepancyNotes?: string;
};

export type DeliveryStatus = "Assigned" | "Out for delivery" | "Delivered" | "Delivery attempted" | "Returned to station";

export type DeliveryAssignment = {
  id: string;
  waybill: string;
  rider: string;
  riderPhone?: string;
  route: string;
  instructions: string;
  scheduledAt: string;
  status: DeliveryStatus;
  attemptCount: number;
  recipientName?: string;
  proofNotes?: string;
  completedAt?: string;
};
