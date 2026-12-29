"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { VoucherCard } from "@/components/gift-voucher/VoucherCard";
import {
  formatRs,
  GIFT_VOUCHER_MESSAGE_MAX,
  GIFT_VOUCHER_NAME_MAX,
  GIFT_VOUCHER_PATH,
  GIFT_VOUCHER_PRESETS_MUR,
  parseAmount,
  validateVoucherForm,
  type VoucherForm,
  type VoucherFormErrors,
} from "@/lib/gift-voucher";
import { requestVoucher, voucherErrorMessage } from "@/lib/gift-voucher-client";

const START_AMOUNT = 1000;
/** Top to bottom, so the first mistake gets the focus. */
const FIELD_ORDER = [
  "amount",
  "recipient_name",
  "sender_name",
  "message",
  "buyer_name",
  "buyer_phone",
  "buyer_email",
] as const;

const INPUT =
  "w-full rounded-md border-[1.5px] bg-white px-3.5 py-3 font-sans text-[16px] text-ink outline-none transition-colors placeholder:text-ink-muted/70 focus:border-coral-500";

export function VoucherRequestForm() {
  const [form, setForm] = useState<VoucherForm>({
    amount: START_AMOUNT,
    recipient_name: "",
    sender_name: "",
    message: "",
    buyer_name: "",
    buyer_phone: "",
    buyer_email: "",
  });
  const [other, setOther] = useState<string | null>(null);
  const [errors, setErrors] = useState<VoucherFormErrors>({});
  const [failed, setFailed] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  function set<K extends keyof VoucherForm>(key: K, value: VoucherForm[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    // A corrected field stops complaining at once; new mistakes wait for the button.
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (sending) return;
    setFailed(null);
    const found = validateVoucherForm(form);
    setErrors(found);
    const first = FIELD_ORDER.find((k) => found[k]);
    if (first) {
      formRef.current?.querySelector<HTMLElement>(`[data-field="${first}"]`)?.focus();
      return;
    }
    setSending(true);
    try {
      const { token } = await requestVoucher(form);
      // A full page load, not router.push: the private page must open as its own
      // document so no analytics tag that is already running sees its address.
      window.location.assign(`${GIFT_VOUCHER_PATH}/${token}?buyer=1`);
    } catch (err) {
      setFailed(voucherErrorMessage(err, "We couldn't save your voucher. Please try again."));
      setSending(false);
    }
  }

  const preview = (
    <VoucherCard
      amount={form.amount}
      recipient={form.recipient_name.trim() || "someone special"}
      sender={form.sender_name.trim() || "you"}
      message={form.message.trim()}
      stub={
        <p className="font-sans text-[14px] text-ink-soft">
          The code appears here once we receive your payment.
        </p>
      }
    />
  );

  return (
    <div className="mx-auto grid max-w-[1100px] gap-10 px-5 md:px-8 lg:grid-cols-[1fr_440px] lg:gap-16">
      <div className="lg:order-2">
        <div className="lg:sticky lg:top-28">{preview}</div>
      </div>

      <form ref={formRef} onSubmit={submit} noValidate className="space-y-10 lg:order-1">
        <fieldset>
          <legend className="font-display text-[22px] font-semibold text-ink">Amount</legend>
          <div className="mt-4 grid grid-cols-3 gap-2.5">
            {GIFT_VOUCHER_PRESETS_MUR.map((amount, i) => (
              <AmountChoice
                key={amount}
                label={formatRs(amount)}
                checked={other === null && form.amount === amount}
                focusTarget={i === 0 && other === null}
                onChoose={() => {
                  setOther(null);
                  set("amount", amount);
                }}
              />
            ))}
            <AmountChoice
              label="Other"
              checked={other !== null}
              onChoose={() => {
                setOther("");
                set("amount", null);
              }}
            />
          </div>
          {other !== null ? (
            <div className="mt-4">
              <Field label="Your amount, in rupees" error={errors.amount}>
                {(a11y) => (
                  <input
                    {...a11y}
                    data-field="amount"
                    inputMode="numeric"
                    autoFocus
                    autoComplete="off"
                    maxLength={9}
                    value={other}
                    onChange={(e) => {
                      setOther(e.target.value);
                      set("amount", parseAmount(e.target.value));
                    }}
                    className={`${INPUT} max-w-[220px] ${errors.amount ? "border-coral-500" : "border-blush-400"}`}
                  />
                )}
              </Field>
            </div>
          ) : null}
        </fieldset>

        <fieldset className="space-y-5">
          <legend className="font-display text-[22px] font-semibold text-ink">On the voucher</legend>
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField
              name="recipient_name"
              label="Who is it for?"
              value={form.recipient_name}
              error={errors.recipient_name}
              maxLength={GIFT_VOUCHER_NAME_MAX}
              autoComplete="off"
              onChange={(v) => set("recipient_name", v)}
            />
            <TextField
              name="sender_name"
              label="Who is it from?"
              value={form.sender_name}
              error={errors.sender_name}
              maxLength={GIFT_VOUCHER_NAME_MAX}
              autoComplete="off"
              onChange={(v) => set("sender_name", v)}
            />
          </div>
          <Field
            label="Your message (optional)"
            hint={`${form.message.length} of ${GIFT_VOUCHER_MESSAGE_MAX}`}
            error={errors.message}
          >
            {(a11y) => (
              <textarea
                {...a11y}
                data-field="message"
                rows={3}
                maxLength={GIFT_VOUCHER_MESSAGE_MAX}
                value={form.message}
                onChange={(e) => set("message", e.target.value)}
                className={`${INPUT} resize-y border-blush-400`}
              />
            )}
          </Field>
        </fieldset>

        <fieldset className="space-y-5">
          <legend className="font-display text-[22px] font-semibold text-ink">Your details</legend>
          <p className="font-sans text-[15px] leading-relaxed text-ink-soft">
            We send the voucher to you, so you choose the moment to give it. These don&apos;t appear on it.
          </p>
          <TextField
            name="buyer_name"
            label="Your name"
            value={form.buyer_name}
            error={errors.buyer_name}
            maxLength={GIFT_VOUCHER_NAME_MAX}
            autoComplete="name"
            onChange={(v) => set("buyer_name", v)}
          />
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField
              name="buyer_phone"
              label="WhatsApp number"
              type="tel"
              value={form.buyer_phone}
              error={errors.buyer_phone}
              maxLength={24}
              autoComplete="tel"
              onChange={(v) => set("buyer_phone", v)}
            />
            <TextField
              name="buyer_email"
              label="Email"
              type="email"
              value={form.buyer_email}
              error={errors.buyer_email}
              maxLength={200}
              autoComplete="email"
              onChange={(v) => set("buyer_email", v)}
            />
          </div>
        </fieldset>

        <div>
          {failed ? (
            <p role="alert" className="mb-4 rounded-md border border-coral-500 bg-white px-4 py-3 font-sans text-[15px] text-coral-700">
              {failed}
            </p>
          ) : null}
          <button
            type="submit"
            disabled={sending}
            className="flex min-h-[52px] w-full items-center justify-center rounded-md bg-ink px-6 font-sans text-[16px] font-semibold text-white transition-colors hover:bg-ink-soft disabled:opacity-60 sm:w-auto sm:min-w-[280px]"
          >
            {sending
              ? "Saving your voucher…"
              : form.amount
                ? `Continue to payment · ${formatRs(form.amount)}`
                : "Continue to payment"}
          </button>
          <p className="mt-3 font-sans text-[14px] text-ink-muted">
            By Juice or bank transfer. The voucher works once we see your payment.
          </p>
        </div>
      </form>
    </div>
  );
}

function AmountChoice({
  label,
  checked,
  focusTarget = false,
  onChoose,
}: {
  label: string;
  checked: boolean;
  focusTarget?: boolean;
  onChoose: () => void;
}) {
  return (
    <label className="cursor-pointer">
      <input
        type="radio"
        name="voucher-amount"
        checked={checked}
        onChange={onChoose}
        data-field={focusTarget ? "amount" : undefined}
        className="peer sr-only"
      />
      <span className="flex min-h-[52px] items-center justify-center rounded-md border-[1.5px] border-blush-400 bg-white px-1 font-sans text-[16px] font-medium text-ink transition-colors hover:border-champagne-gold peer-checked:border-champagne-bronze peer-checked:bg-champagne-50 peer-checked:font-semibold peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-coral-500">
        {label}
      </span>
    </label>
  );
}

type A11y = { id: string; "aria-invalid"?: true; "aria-describedby"?: string };

function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: (a11y: A11y) => React.ReactNode;
}) {
  const id = useId();
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="font-sans text-[14px] font-semibold text-ink">
          {label}
        </label>
        {hint ? <span className="font-sans text-[13px] text-ink-muted">{hint}</span> : null}
      </div>
      {children({
        id,
        ...(error ? { "aria-invalid": true as const, "aria-describedby": `${id}-error` } : {}),
      })}
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 font-sans text-[14px] text-coral-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function TextField({
  name,
  label,
  value,
  error,
  type = "text",
  maxLength,
  autoComplete,
  onChange,
}: {
  name: keyof VoucherForm;
  label: string;
  value: string;
  error?: string;
  type?: string;
  maxLength: number;
  autoComplete: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label} error={error}>
      {(a11y) => (
        <input
          {...a11y}
          data-field={name}
          name={name}
          type={type}
          value={value}
          maxLength={maxLength}
          autoComplete={autoComplete}
          onChange={(e) => onChange(e.target.value)}
          className={`${INPUT} ${error ? "border-coral-500" : "border-blush-400"}`}
        />
      )}
    </Field>
  );
}
