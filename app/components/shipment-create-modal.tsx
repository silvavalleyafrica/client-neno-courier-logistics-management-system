import { ArrowLeft, ArrowRight, Check, ChevronDown, Plus, Search, ShieldCheck, X } from "lucide-react";
import { getCountries, getCountryCallingCode } from "libphonenumber-js";
import { createPortal } from "react-dom";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { formatKenyanCurrency } from "../data/kenya";

type StationOption = {
  name: string;
  status: "Open" | "Busy" | "Closed";
};

export type ShipmentSelectOption = {
  value: string;
  label: string;
  displayValue?: string;
  disabled?: boolean;
};

type ShipmentMenuPosition = {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  optionsMaxHeight: number;
};

type ShipmentReviewDetails = {
  sender: string;
  senderPhone: string;
  recipient: string;
  recipientPhone: string;
  originStation: string;
  destinationStation: string;
  deliveryMethod: string;
  deliveryAddress: string;
  category: string;
  quantity: string;
  weightKg: string;
  description: string;
  shippingCharges: string;
  paymentMethod: string;
  paymentStatus: string;
};

const countryNames = new Intl.DisplayNames(["en"], { type: "region" });
const phoneCountryOptions: ShipmentSelectOption[] = getCountries()
  .map((country) => {
    const callingCode = `+${getCountryCallingCode(country)}`;
    return {
      value: country,
      label: `${callingCode} ${countryNames.of(country) ?? country}`,
      displayValue: callingCode,
    };
  })
  .sort((a, b) => a.value === "KE" ? -1 : b.value === "KE" ? 1 : a.label.localeCompare(b.label));

export function SearchableSelect({
  name,
  label,
  options,
  defaultValue = "",
  placeholder = "Choose an option",
  required = false,
  validationAttempt = 0,
  hideLabel = false,
  className = "",
  disabled = false,
  value,
  onChange,
}: {
  name: string;
  label: string;
  options: ShipmentSelectOption[];
  defaultValue?: string;
  placeholder?: string;
  required?: boolean;
  validationAttempt?: number;
  hideLabel?: boolean;
  className?: string;
  value?: string;
  disabled?: boolean;
  onChange?: (value: string) => void;
}) {
  const [selectedValue, setSelectedValue] = useState(value ?? defaultValue);
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [menuPosition, setMenuPosition] = useState<ShipmentMenuPosition | null>(null);
  const [nativeValidationError, setNativeValidationError] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const id = `shipment-select-${name.replace(/[^a-z0-9-]/gi, "-")}`;
  const activeValue = value ?? selectedValue;
  const selectedOption = options.find((option) => option.value === activeValue);
  const filteredOptions = options.filter((option) => (
    `${option.label} ${option.value}`.toLowerCase().includes(searchQuery.trim().toLowerCase())
  ));
  const showError = required && !selectedOption && validationAttempt > 0;

  useEffect(() => {
    function closeOnOutsideClick(event: PointerEvent) {
      const target = event.target as Node;
      if (!containerRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setIsOpen(false);
        setMenuPosition(null);
      }
    }

    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    function updateMenuPosition() {
      const trigger = triggerRef.current;
      if (!trigger) return;

      const rect = trigger.getBoundingClientRect();
      const margin = 10;
      const spaceBelow = window.innerHeight - rect.bottom - margin;
      const spaceAbove = rect.top - margin;
      const openAbove = spaceBelow < 290 && spaceAbove > spaceBelow;
      const availableSpace = openAbove ? spaceAbove : spaceBelow;
      const maxHeight = Math.max(120, Math.min(300, availableSpace - 8));
      const width = Math.min(Math.max(rect.width, 250), window.innerWidth - margin * 2);
      const top = openAbove
        ? Math.max(margin, rect.top - maxHeight - 7)
        : Math.min(rect.bottom + 7, window.innerHeight - maxHeight - margin);
      const left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin));

      setMenuPosition({
        top,
        left,
        width,
        maxHeight,
        optionsMaxHeight: Math.max(64, maxHeight - 74),
      });
    }

    updateMenuPosition();
    window.addEventListener("resize", updateMenuPosition);
    window.addEventListener("scroll", updateMenuPosition, true);
    return () => {
      window.removeEventListener("resize", updateMenuPosition);
      window.removeEventListener("scroll", updateMenuPosition, true);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && menuPosition && document.activeElement === triggerRef.current) {
      searchRef.current?.focus();
    }
  }, [isOpen, menuPosition]);

  function chooseOption(option: ShipmentSelectOption) {
    if (option.disabled) return;
    if (value === undefined) setSelectedValue(option.value);
    setNativeValidationError(false);
    setSearchQuery("");
    setActiveIndex(0);
    setIsOpen(false);
    setMenuPosition(null);
    onChange?.(option.value);
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  }

  function moveActiveOption(direction: 1 | -1) {
    const enabledOptions = filteredOptions
      .map((option, index) => ({ option, index }))
      .filter(({ option }) => !option.disabled);
    if (!enabledOptions.length) return;

    const currentPosition = enabledOptions.findIndex(({ index }) => index === activeIndex);
    const nextPosition = currentPosition < 0
      ? direction === 1 ? 0 : enabledOptions.length - 1
      : (currentPosition + direction + enabledOptions.length) % enabledOptions.length;
    setActiveIndex(enabledOptions[nextPosition].index);
  }

  return (
    <div
      className={`shipment-custom-select ${className}`.trim()}
      data-required-select={required ? "true" : undefined}
      data-empty={selectedOption ? "false" : "true"}
      ref={containerRef}
    >
      {!hideLabel && <span className="shipment-custom-select-label" id={`${id}-label`}>{label}</span>}
      <button
        aria-controls={`${id}-options`}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-invalid={showError || nativeValidationError}
        aria-label={hideLabel ? label : undefined}
        aria-labelledby={hideLabel ? undefined : `${id}-label`}
        aria-required={required || undefined}
        className="shipment-custom-select-trigger"
        disabled={disabled}
        id={`${id}-trigger`}
        onClick={() => {
          setIsOpen((open) => !open);
          setMenuPosition(null);
          setSearchQuery("");
          setActiveIndex(0);
        }}
        ref={triggerRef}
        role="combobox"
        type="button"
      >
        <span>{selectedOption?.displayValue ?? selectedOption?.label ?? placeholder}</span>
        <ChevronDown aria-hidden="true" size={15} />
      </button>
      <select
        aria-hidden="true"
        className="shipment-custom-select-native"
        name={name}
        onChange={() => undefined}
        onInvalid={(event) => {
          event.preventDefault();
          setNativeValidationError(true);
          triggerRef.current?.focus();
        }}
        required={required}
        tabIndex={-1}
        value={selectedOption?.value ?? ""}
      >
        <option value="" />
        {options.map((option) => <option disabled={option.disabled} key={option.value} value={option.value}>{option.label}</option>)}
      </select>
      {(showError || nativeValidationError) && <span className="shipment-custom-select-error">{label} is required.</span>}
      {isOpen && menuPosition && typeof document !== "undefined" && createPortal(
        <div
          className="shipment-custom-select-menu"
          ref={menuRef}
          style={{
            left: menuPosition.left,
            maxHeight: menuPosition.maxHeight,
            top: menuPosition.top,
            width: menuPosition.width,
          }}
        >
          <div className="shipment-custom-select-search">
            <Search aria-hidden="true" size={15} />
            <input
              aria-activedescendant={filteredOptions[activeIndex] ? `${id}-option-${activeIndex}` : undefined}
              aria-autocomplete="list"
              aria-controls={`${id}-options`}
              aria-label={`Search ${label}`}
              autoComplete="off"
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                  event.preventDefault();
                  moveActiveOption(event.key === "ArrowDown" ? 1 : -1);
                } else if (event.key === "Enter") {
                  event.preventDefault();
                  const option = filteredOptions[activeIndex];
                  if (option) chooseOption(option);
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  setIsOpen(false);
                  setMenuPosition(null);
                  triggerRef.current?.focus();
                }
              }}
              placeholder={`Search ${label.toLowerCase()}...`}
              ref={searchRef}
              type="search"
              value={searchQuery}
            />
          </div>
          <div
            aria-label={label}
            className="shipment-custom-select-options"
            id={`${id}-options`}
            role="listbox"
            style={{ maxHeight: menuPosition.optionsMaxHeight }}
          >
            {filteredOptions.length ? filteredOptions.map((option, index) => (
              <button
                aria-disabled={option.disabled || undefined}
                aria-selected={option.value === activeValue}
                className={index === activeIndex ? "active" : ""}
                disabled={option.disabled}
                id={`${id}-option-${index}`}
                key={option.value}
                onClick={() => chooseOption(option)}
                onMouseEnter={() => setActiveIndex(index)}
                role="option"
                type="button"
              >
                <span>{option.label}</span>
                {option.value === activeValue && <Check aria-hidden="true" size={15} />}
              </button>
            )) : <p className="shipment-custom-select-empty">No matching options.</p>}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

export default function ShipmentCreateModal({
  stations,
  isSubmitting,
  fixedOriginStation,
  stationAssignmentRequired = false,
  onClose,
  onSubmit,
}: {
  stations: StationOption[];
  isSubmitting: boolean;
  fixedOriginStation?: string;
  stationAssignmentRequired?: boolean;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
}) {
  const steps = ["Contact details", "Shipping details", "Payment details", "Final verification"];
  const [currentStep, setCurrentStep] = useState(0);
  const [deliveryMethod, setDeliveryMethod] = useState("Station pickup");
  const [validationAttempts, setValidationAttempts] = useState<Record<number, number>>({});
  const [reviewDetails, setReviewDetails] = useState<ShipmentReviewDetails | null>(null);
  const stepRefs = useRef<Array<HTMLFieldSetElement | null>>([]);
  const formRef = useRef<HTMLFormElement>(null);

  function firstInvalidControl(step: number) {
    const fieldset = stepRefs.current[step];
    if (!fieldset) return null;
    return fieldset.querySelector<HTMLElement>('[data-required-select="true"][data-empty="true"]')
      ?? fieldset.querySelector<HTMLElement>("input:invalid, select:invalid, textarea:invalid");
  }

  function reportInvalidControl(control: HTMLElement) {
    if (control.matches("[data-required-select]")) {
      control.querySelector<HTMLButtonElement>(".shipment-custom-select-trigger")?.focus();
      return;
    }
    if (control instanceof HTMLInputElement || control instanceof HTMLSelectElement || control instanceof HTMLTextAreaElement) {
      const collapsedDetails = control.closest("details:not([open])");
      if (collapsedDetails instanceof HTMLDetailsElement) collapsedDetails.open = true;
      window.requestAnimationFrame(() => control.reportValidity());
    }
  }

  function validateStep(step: number) {
    const invalidControl = firstInvalidControl(step);
    if (!invalidControl) return true;

    if (invalidControl.matches("[data-required-select]")) {
      setValidationAttempts((attempts) => ({ ...attempts, [step]: (attempts[step] ?? 0) + 1 }));
    }
    reportInvalidControl(invalidControl);
    return false;
  }

  function continueToNextStep() {
    if (!validateStep(currentStep)) return;
    if (currentStep === steps.length - 2 && formRef.current) {
      const formData = new FormData(formRef.current);
      const text = (name: string) => String(formData.get(name) ?? "").trim();
      const phone = (name: "sender" | "recipient") => {
        const value = text(`${name}Phone`);
        if (!value) return "Not provided";
        const country = getCountries().find((code) => code === text(`${name}PhoneCountry`)) ?? "KE";
        return `+${getCountryCallingCode(country)} ${value}`;
      };

      setReviewDetails({
        sender: text("sender"),
        senderPhone: phone("sender"),
        recipient: text("recipient"),
        recipientPhone: phone("recipient"),
        originStation: text("originStation"),
        destinationStation: text("destinationStation"),
        deliveryMethod: text("deliveryMethod"),
        deliveryAddress: text("deliveryAddress"),
        category: text("category"),
        quantity: text("quantity") || "1",
        weightKg: text("weightKg"),
        description: text("description"),
        shippingCharges: text("shippingCharges"),
        paymentMethod: text("paymentMethod"),
        paymentStatus: text("paymentStatus"),
      });
    }
    setCurrentStep((step) => Math.min(step + 1, steps.length - 1));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    if (currentStep < steps.length - 1) {
      continueToNextStep();
      return;
    }

    for (let step = 0; step < steps.length; step += 1) {
      const invalidControl = firstInvalidControl(step);
      if (!invalidControl) continue;

      if (invalidControl.matches("[data-required-select]")) {
        setValidationAttempts((attempts) => ({ ...attempts, [step]: (attempts[step] ?? 0) + 1 }));
      }
      if (step !== currentStep) {
        setCurrentStep(step);
        window.requestAnimationFrame(() => reportInvalidControl(invalidControl));
      } else {
        reportInvalidControl(invalidControl);
      }
      return;
    }

    void onSubmit(event);
  }

  const stationOptions = stations.map((station) => ({
    value: station.name,
    label: station.status === "Closed" ? `${station.name} · Closed` : station.name,
    disabled: station.status === "Closed",
  }));
  const parcelCategories = ["Parcel", "Documents", "Fragile", "Perishable", "Electronics", "Other"]
    .map((category) => ({ value: category, label: category }));

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (!isSubmitting && event.target === event.currentTarget) onClose(); }}>
      <section className="modal-card shipment-modal" role="dialog" aria-modal="true" aria-labelledby="create-shipment-title" aria-busy={isSubmitting}>
        <div className="modal-heading">
          <div>
            <span className="eyebrow">NEW SHIPMENT</span>
            <h2 id="create-shipment-title">Create a shipment</h2>
            <p>Enter the sender, recipient and route, then confirm the shipment charge.</p>
          </div>
          <button className="icon-button" aria-label="Close" disabled={isSubmitting} onClick={onClose}><X size={19} /></button>
        </div>
        <nav className="shipment-wizard-progress" aria-label="Shipment creation steps">
          <ol>
            {steps.map((step, index) => {
              const status = index < currentStep ? "Completed" : index === currentStep ? "In progress" : "Pending";
              return (
              <li className={index === currentStep ? "active" : index < currentStep ? "complete" : ""} key={step}>
                <span className="shipment-wizard-status">{status}</span>
                <span className="shipment-wizard-marker" aria-current={index === currentStep ? "step" : undefined}>
                  {index < currentStep ? <Check aria-hidden="true" size={14} /> : index + 1}
                </span>
                <small>Step {index + 1}</small>
                <strong>{step}</strong>
              </li>
              );
            })}
          </ol>
        </nav>
        <form noValidate onSubmit={handleSubmit} ref={formRef}>
          <div className="shipment-form-scroll">
            <fieldset className="shipment-form-section" hidden={currentStep !== 0} ref={(element) => { stepRefs.current[0] = element; }}>
              <legend>Sender and recipient</legend>
              <div className="form-grid">
                <label>Sender name<input name="sender" autoComplete="name" required placeholder="e.g. Amina Wanjiku" /></label>
                <div className="phone-number-field">
                  <label htmlFor="sender-phone-number">Sender phone</label>
                  <div className="phone-number-controls">
                    <SearchableSelect
                      className="phone-country-select"
                      defaultValue="KE"
                      hideLabel
                      label="Sender phone country"
                      name="senderPhoneCountry"
                      options={phoneCountryOptions}
                      placeholder="+254"
                    />
                    <input className="phone-number-input" id="sender-phone-number" name="senderPhone" type="tel" autoComplete="tel-national" inputMode="tel" required placeholder="e.g. 712 345 678" />
                  </div>
                </div>
                <label>Recipient name<input name="recipient" required placeholder="e.g. Peter Mwangi" /></label>
                <div className="phone-number-field">
                  <label htmlFor="recipient-phone-number">Recipient phone</label>
                  <div className="phone-number-controls">
                    <SearchableSelect
                      className="phone-country-select"
                      defaultValue="KE"
                      hideLabel
                      label="Recipient phone country"
                      name="recipientPhoneCountry"
                      options={phoneCountryOptions}
                      placeholder="+254"
                    />
                    <input className="phone-number-input" id="recipient-phone-number" name="recipientPhone" type="tel" autoComplete="tel-national" inputMode="tel" required placeholder="e.g. 712 345 678" />
                  </div>
                </div>
              </div>
              <details className="shipment-optional-details">
                <summary>Additional contact details (optional)</summary>
                <div className="form-grid">
                  <label>Sender email<input name="senderEmail" type="email" autoComplete="email" placeholder="sender@example.com" /></label>
                  <label>Recipient email<input name="recipientEmail" type="email" placeholder="recipient@example.com" /></label>
                  <label className="full-field">Sender address<input name="senderAddress" autoComplete="street-address" placeholder="Street, town or city" /></label>
                </div>
              </details>
            </fieldset>
            <fieldset className="shipment-form-section" hidden={currentStep !== 1} ref={(element) => { stepRefs.current[1] = element; }}>
              <legend>Route and parcel</legend>
              <div className="form-grid">
                <SearchableSelect
                  defaultValue={fixedOriginStation}
                  disabled={Boolean(fixedOriginStation) || stationAssignmentRequired}
                  label="Origin station"
                  name="originStation"
                  options={stationOptions}
                  placeholder="Select sending station"
                  required
                  validationAttempt={validationAttempts[1] ?? 0}
                />
                {stationAssignmentRequired && <p className="form-error full-field" role="alert">This station account is not assigned to a station. Ask a workspace administrator to assign one before creating shipments.</p>}
                <SearchableSelect
                  label="Destination station"
                  name="destinationStation"
                  options={stationOptions}
                  placeholder="Select destination station"
                  required
                  validationAttempt={validationAttempts[1] ?? 0}
                />
                <SearchableSelect
                  defaultValue="Station pickup"
                  label="Delivery method"
                  name="deliveryMethod"
                  onChange={setDeliveryMethod}
                  options={[
                    { value: "Station pickup", label: "Station pickup" },
                    { value: "Home delivery", label: "Home delivery" },
                  ]}
                  validationAttempt={validationAttempts[1] ?? 0}
                />
                <SearchableSelect
                  defaultValue="Parcel"
                  label="Parcel category"
                  name="category"
                  options={parcelCategories}
                  validationAttempt={validationAttempts[1] ?? 0}
                />
              </div>
              {deliveryMethod === "Home delivery" && <label className="shipment-delivery-address">Delivery address<input name="deliveryAddress" autoComplete="street-address" required placeholder="Enter the delivery address" /></label>}
              <details className="shipment-optional-details">
                <summary>Additional parcel information (optional)</summary>
                <div className="form-grid">
                  <SearchableSelect
                    defaultValue="Standard"
                    label="Service type"
                    name="service"
                    options={["Standard", "Express", "Same day"].map((service) => ({ value: service, label: service }))}
                    validationAttempt={validationAttempts[1] ?? 0}
                  />
                  <label>Quantity<input name="quantity" type="number" min="1" max="10000" step="1" defaultValue="1" /></label>
                  <label>Weight (kg)<input name="weightKg" type="number" min="0" step="0.1" /></label>
                  <label>Dimensions<input name="dimensions" placeholder="Length × width × height" /></label>
                  <label>Declared value (KES)<input name="declaredValue" type="number" min="0" step="0.01" /></label>
                  <label>Expected delivery date<input name="expectedDeliveryDate" type="date" /></label>
                  <label className="full-field">Parcel description<input name="description" placeholder="Parcel contents (non-sensitive)" /></label>
                  <label className="full-field">Special handling / internal notes<textarea name="internalNotes" rows={2} placeholder="Handling instructions for operations staff" /></label>
                </div>
              </details>
            </fieldset>
            <fieldset className="shipment-form-section" hidden={currentStep !== 2} ref={(element) => { stepRefs.current[2] = element; }}>
              <legend>Charges and payment</legend>
              <div className="form-grid">
                <label>Shipping charges (KES)<input name="shippingCharges" type="number" min="0.01" step="0.01" required placeholder="e.g. 350.00" /></label>
                <SearchableSelect
                  defaultValue="M-Pesa"
                  label="Payment method"
                  name="paymentMethod"
                  options={["M-Pesa", "Cash", "Mobile money", "Card", "Bank transfer", "Corporate credit", "Pay on collection"].map((method) => ({ value: method, label: method }))}
                  validationAttempt={validationAttempts[2] ?? 0}
                />
                <SearchableSelect
                  defaultValue="Awaiting payment"
                  label="Payment status"
                  name="paymentStatus"
                  options={["Awaiting payment", "Pay on collection", "Paid — manually recorded"].map((status) => ({ value: status, label: status }))}
                  validationAttempt={validationAttempts[2] ?? 0}
                />
              </div>
              <div className="modal-info shipment-payment-info"><ShieldCheck size={16} /><span>A waybill and invoice are assigned when saved. “Paid — manually recorded” does not charge or verify a payment method.</span></div>
            </fieldset>
            <fieldset className="shipment-form-section" hidden={currentStep !== 3} ref={(element) => { stepRefs.current[3] = element; }}>
              <legend>Final verification</legend>
              <p className="shipment-review-intro">Review the shipment details before saving. You can go back to any step to make changes.</p>
              {reviewDetails && (
                <div className="shipment-review-grid">
                  <section className="shipment-review-card">
                    <span>CONTACT DETAILS</span>
                    <div><small>Sender</small><strong>{reviewDetails.sender}</strong><small>{reviewDetails.senderPhone}</small></div>
                    <div><small>Recipient</small><strong>{reviewDetails.recipient}</strong><small>{reviewDetails.recipientPhone}</small></div>
                  </section>
                  <section className="shipment-review-card">
                    <span>SHIPPING</span>
                    <div><small>Route</small><strong>{reviewDetails.originStation} <ArrowRight aria-hidden="true" size={13} /> {reviewDetails.destinationStation}</strong></div>
                    <div><small>Delivery</small><strong>{reviewDetails.deliveryMethod}</strong></div>
                    {reviewDetails.deliveryAddress && <div><small>Address</small><strong>{reviewDetails.deliveryAddress}</strong></div>}
                    <div><small>Parcel</small><strong>{reviewDetails.category} · {reviewDetails.quantity} piece{reviewDetails.quantity === "1" ? "" : "s"}</strong></div>
                    {(reviewDetails.description || reviewDetails.weightKg) && (
                      <div><small>Details</small><strong>{[reviewDetails.description, reviewDetails.weightKg ? `${reviewDetails.weightKg} kg` : ""].filter(Boolean).join(" · ")}</strong></div>
                    )}
                  </section>
                  <section className="shipment-review-card shipment-review-payment">
                    <span>PAYMENT</span>
                    <div><small>Shipping charge</small><strong>{formatKenyanCurrency(Number(reviewDetails.shippingCharges))}</strong></div>
                    <div><small>Method</small><strong>{reviewDetails.paymentMethod}</strong></div>
                    <div><small>Status</small><strong>{reviewDetails.paymentStatus}</strong></div>
                  </section>
                </div>
              )}
            </fieldset>
          </div>
          <div className="modal-actions shipment-wizard-actions">
            <button type="button" className="button button-outline" disabled={isSubmitting} onClick={onClose}>Cancel</button>
            <div>
              {currentStep > 0 && <button type="button" className="button button-outline" disabled={isSubmitting} onClick={() => setCurrentStep((step) => step - 1)}><ArrowLeft size={15} /> Back</button>}
              <button
                type="button"
                className="button button-primary"
                disabled={isSubmitting}
                onClick={() => {
                  if (currentStep < steps.length - 1) {
                    continueToNextStep();
                  } else {
                    formRef.current?.requestSubmit();
                  }
                }}
              >
                {currentStep < steps.length - 1
                  ? <>Continue <ArrowRight size={15} /></>
                  : <><Plus size={16} /> {isSubmitting ? "Saving shipment…" : "Create shipment"}</>}
              </button>
            </div>
          </div>
        </form>
        {isSubmitting && (
          <div className="shipment-submission-overlay" role="status" aria-live="polite">
            <div className="shipment-submission-message">
              <span className="shipment-submission-spinner" aria-hidden="true" />
              <strong>Creating shipment</strong>
              <span>Saving details and assigning the waybill. Please wait.</span>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
