export type Notice = {
  id: string;
  title: string;
  detail: string;
  time: string;
  unread: boolean;
  kind: "arrival" | "delay" | "delivery" | "general";
  waybill?: string;
};
