"use client";

import { ArrowRight, Package, Printer, X } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";

export type ShipmentLabelDetails = {
  waybill: string;
  trackingUrl: string;
  tenantName: string;
  sender: string;
  senderPhone: string;
  recipient: string;
  recipientPhone: string;
  originStation: string;
  destinationStation: string;
  deliveryMethod: string;
  deliveryAddress: string;
  category: string;
  description: string;
  quantity: number;
  weightKg: number;
  createdAt: string;
};

export default function ShipmentLabelModal({
  shipment,
  onClose,
}: {
  shipment: ShipmentLabelDetails;
  onClose: () => void;
}) {
  const deliveryLocation = shipment.deliveryMethod === "Home delivery"
    ? shipment.deliveryAddress || shipment.destinationStation
    : shipment.destinationStation;
  const itemDescription = [
    shipment.quantity,
    shipment.weightKg ? `${shipment.weightKg} kg` : "",
    shipment.description || shipment.category,
  ].filter(Boolean).join(" × ");
  const createdAt = new Intl.DateTimeFormat("en-KE", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Nairobi",
  }).format(new Date(shipment.createdAt));

  return (
    <div
      className="modal-backdrop shipping-label-print-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section className="modal-card shipping-label-dialog" role="dialog" aria-modal="true" aria-labelledby="shipping-label-title">
        <div className="modal-heading shipping-label-heading">
          <div>
            <span className="eyebrow">SHIPMENT BOOKED</span>
            <h2 id="shipping-label-title">Shipping label ready</h2>
            <p>Waybill {shipment.waybill} is saved. Print the label and attach it to the parcel.</p>
          </div>
          <button className="icon-button" aria-label="Close label" onClick={onClose}><X size={19} /></button>
        </div>
        <div className="shipping-label-print-root">
          <article className="shipping-label" aria-label={`Shipping label for waybill ${shipment.waybill}`}>
            <header className="shipping-label-brand">
              <strong><Package aria-hidden="true" size={19} />{shipment.tenantName}</strong>
              <span>{shipment.quantity > 1 ? "BULK" : shipment.category}</span>
            </header>
            <div className="shipping-label-route">
              <strong>{shipment.originStation}</strong>
              <ArrowRight aria-hidden="true" size={23} />
              <strong>{shipment.destinationStation}</strong>
            </div>
            <div className="shipping-label-details">
              <div className="shipping-label-qr" aria-label="QR code for shipment tracking">
                <QRCodeSVG value={shipment.trackingUrl} size={136} level="M" includeMargin />
              </div>
              <div className="shipping-label-recipient">
                <span className="shipping-label-eyebrow">WAYBILL</span>
                <strong className="shipping-label-waybill">{shipment.waybill}</strong>
                <span className="shipping-label-eyebrow">DELIVER TO</span>
                <strong>{shipment.recipient}</strong>
                <span>{shipment.recipientPhone || "Not provided"}</span>
                <span className="shipping-label-eyebrow">
                  {shipment.deliveryMethod === "Home delivery" ? "DELIVERY ADDRESS" : "PICKUP STATION"}
                </span>
                <strong>{deliveryLocation}</strong>
              </div>
            </div>
            <div className="shipping-label-sender">
              <strong>FROM</strong>
              <div>
                <strong>{shipment.sender}</strong>
                <span>{shipment.senderPhone || "Not provided"}</span>
                <small>{shipment.originStation}</small>
              </div>
            </div>
            <footer className="shipping-label-parcel">
              <strong>PIECE 1 OF {shipment.quantity}</strong>
              <span>{itemDescription}</span>
            </footer>
            <div className="shipping-label-generated">
              <span>Scan QR to track · {createdAt}</span>
              <span>Generated · Ready to print</span>
            </div>
          </article>
        </div>
        <div className="modal-actions shipping-label-actions">
          <button type="button" className="button button-outline" onClick={onClose}>Done</button>
          <button type="button" className="button button-primary" onClick={() => window.print()}><Printer size={16} /> Print shipping label</button>
        </div>
      </section>
    </div>
  );
}
