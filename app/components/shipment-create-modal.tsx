import { Plus, ShieldCheck, X } from "lucide-react";
import type { FormEvent } from "react";

type StationOption = {
  name: string;
  status: "Open" | "Busy" | "Closed";
};

export default function ShipmentCreateModal({
  stations,
  onClose,
  onSubmit,
}: {
  stations: StationOption[];
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="modal-card shipment-modal" role="dialog" aria-modal="true" aria-labelledby="create-shipment-title">
        <div className="modal-heading">
          <div>
            <span className="eyebrow">NEW SHIPMENT</span>
            <h2 id="create-shipment-title">Create a shipment</h2>
            <p>Capture consignment, route and payment details. The waybill and invoice are generated locally.</p>
          </div>
          <button className="icon-button" aria-label="Close" onClick={onClose}><X size={19} /></button>
        </div>
        <form onSubmit={onSubmit}>
          <div className="shipment-form-scroll">
            <fieldset className="shipment-form-section">
              <legend>Sender details</legend>
              <div className="form-grid">
                <label>Sender name<input name="sender" required placeholder="e.g. Amina Wanjiku" /></label>
                <label>Phone<input name="senderPhone" type="tel" required placeholder="+254 ..." /></label>
                <label>Email<input name="senderEmail" type="email" placeholder="sender@example.com" /></label>
                <label>Address<input name="senderAddress" placeholder="Street, city" /></label>
              </div>
            </fieldset>
            <fieldset className="shipment-form-section">
              <legend>Recipient details</legend>
              <div className="form-grid">
                <label>Recipient name<input name="recipient" required placeholder="e.g. Peter Mwangi" /></label>
                <label>Phone<input name="recipientPhone" type="tel" required placeholder="+254 ..." /></label>
                <label>Email<input name="recipientEmail" type="email" placeholder="recipient@example.com" /></label>
                <label>Delivery method<select name="deliveryMethod" defaultValue="Station pickup"><option>Station pickup</option><option>Home delivery</option></select></label>
                <label className="full-field">Delivery address<input name="deliveryAddress" placeholder="Required for home delivery" /></label>
              </div>
            </fieldset>
            <fieldset className="shipment-form-section">
              <legend>Route and consignment</legend>
              <div className="form-grid">
                <label>Origin city<input name="from" required placeholder="e.g. Nairobi" /></label>
                <label>Destination city<input name="to" required placeholder="e.g. Embu" /></label>
                <label>Origin station<select name="originStation" required defaultValue=""><option value="" disabled>Select station</option>{stations.map((station) => <option key={station.name} disabled={station.status === "Closed"}>{station.name}{station.status === "Closed" ? " · Closed" : ""}</option>)}</select></label>
                <label>Destination / pickup station<select name="destinationStation" required defaultValue=""><option value="" disabled>Select station</option>{stations.map((station) => <option key={station.name} disabled={station.status === "Closed"}>{station.name}{station.status === "Closed" ? " · Closed" : ""}</option>)}</select></label>
                <label>Service type<select name="service" defaultValue="Standard"><option>Standard</option><option>Express</option><option>Same day</option></select></label>
                <label>Parcel category<select name="category" defaultValue="Parcel"><option>Parcel</option><option>Documents</option><option>Fragile</option><option>Perishable</option><option>Electronics</option><option>Other</option></select></label>
                <label>Description<input name="description" placeholder="Parcel contents (non-sensitive)" /></label>
                <label>Quantity<input name="quantity" type="number" min="1" step="1" defaultValue="1" required /></label>
                <label>Weight (kg)<input name="weightKg" type="number" min="0" step="0.1" defaultValue="0" /></label>
                <label>Dimensions<input name="dimensions" placeholder="L × W × H cm" /></label>
                <label>Declared value (KES)<input name="declaredValue" type="number" min="0" step="0.01" defaultValue="0" /></label>
                <label>Expected delivery date<input name="expectedDeliveryDate" type="date" /></label>
                <label className="full-field">Special handling / internal notes<textarea name="internalNotes" rows={2} placeholder="Handling instructions for operations staff" /></label>
              </div>
            </fieldset>
            <fieldset className="shipment-form-section">
              <legend>Charges and payment</legend>
              <div className="form-grid">
                <label>Shipping charges (KES)<input name="shippingCharges" type="number" min="0.01" step="0.01" required placeholder="e.g. 350.00" /></label>
                <label>Additional charges (KES)<input name="additionalCharges" type="number" min="0" step="0.01" defaultValue="0" /></label>
                <label>Discount (KES)<input name="discount" type="number" min="0" step="0.01" defaultValue="0" /></label>
                <label>Tax rate (%)<input name="taxRate" type="number" min="0" max="100" step="0.01" defaultValue="0" /></label>
                <label>Payment method<select name="paymentMethod" defaultValue="M-Pesa"><option>M-Pesa</option><option>Cash</option><option>Mobile money</option><option>Card</option><option>Bank transfer</option><option>Corporate credit</option><option>Pay on collection</option></select></label>
                <label>Payment status<select name="paymentStatus" defaultValue="Awaiting payment"><option>Awaiting payment</option><option>Pay on collection</option><option>Paid — manually recorded</option></select></label>
              </div>
            </fieldset>
          </div>
          <div className="modal-info"><ShieldCheck size={16} /><span>A unique waybill and local invoice are generated. “Paid — manually recorded” is unverified and does not charge a payment method.</span></div>
          <div className="modal-actions">
            <button type="button" className="button button-outline" onClick={onClose}>Cancel</button>
            <button type="submit" className="button button-primary"><Plus size={16} /> Create shipment</button>
          </div>
        </form>
      </section>
    </div>
  );
}
