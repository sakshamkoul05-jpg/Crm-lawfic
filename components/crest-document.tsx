import Image from "next/image";
import {
  CREST, DEFAULT_TERMS_BODY, DEFAULT_TERMS_TITLE,
  amountInWords, parseDeliverables, parseTerms,
} from "@/lib/invoice-crest";
import { LAWFIC } from "@/lib/invoice-templates";
import { inr, type Customer, type Invoice } from "@/lib/types";

/**
 * "LAWFIC Crest" — exact recreation of Saksham's reference quotation
 * (Savitri Electricals, LAW/DEL/QUT/DEC26_9867): cream page, thin gold
 * border, geometric gold corners, concentric circles behind the header,
 * original crest top-centre in a ring AND a large faint crest watermark
 * embedded in the background behind the total, serif display type,
 * particulars card with diamond-bullet deliverables, subtotal / discount /
 * total, black payment-terms band, dashed renewal box, contact row,
 * head + branch office addresses, date | document-number footer.
 * Page 2 (optional) is the editable Terms & Conditions in the same frame.
 */

type DocCustomer = Pick<Customer, "name" | "brand" | "phone" | "email"> | null;

const exact = { printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" } as const;
const serif = "Georgia, 'Times New Roman', 'Nimbus Roman', serif";
const GOLD = "#b8912f";
const GOLD_SOFT = "#d9bd7a";
const INK = "#1a1710";
const MUTED = "#6f6450";

function Corners() {
  const corner = (transform: string, pos: React.CSSProperties) => (
    <svg aria-hidden width="86" height="86" viewBox="0 0 86 86"
      style={{ position: "absolute", ...pos, transform, pointerEvents: "none" }}>
      <g fill="none" stroke={GOLD} strokeWidth="1">
        <path d="M2 84 V26 L26 2 H84" />
        <path d="M10 84 V34 L34 10 H84" opacity=".65" />
        <path d="M2 58 L28 32 L58 2" opacity=".45" />
        <rect x="24" y="24" width="9" height="9" transform="rotate(45 28.5 28.5)" />
        <circle cx="28.5" cy="28.5" r="2.2" fill={GOLD} stroke="none" />
      </g>
    </svg>
  );
  return (
    <>
      {corner("none", { top: 6, left: 6 })}
      {corner("scaleX(-1)", { top: 6, right: 6 })}
      {corner("scaleY(-1)", { bottom: 6, left: 6 })}
      {corner("scale(-1,-1)", { bottom: 6, right: 6 })}
    </>
  );
}

function Frame({ children, page, pages }: { children: React.ReactNode; page: number; pages: number }) {
  return (
    <article
      className="print-card crest-page"
      style={{
        ...exact, position: "relative", overflow: "hidden", background: "#fdf8ec",
        border: `1.5px solid ${GOLD}`, outline: `1px solid ${GOLD_SOFT}`, outlineOffset: -7,
        color: INK, fontFamily: serif, padding: "34px 44px 26px", minHeight: 1020,
        display: "flex", flexDirection: "column",
      }}
    >
      <Corners />
      {/* Large faint crest watermark embedded in the background */}
      <div aria-hidden style={{
        position: "absolute", left: "50%", top: "46%", transform: "translate(-50%,-50%)",
        width: 520, height: 520, opacity: 0.09, pointerEvents: "none",
      }}>
        <Image src={LAWFIC.logoUrl} alt="" width={520} height={520}
          style={{ width: "100%", height: "100%", objectFit: "contain" }} />
      </div>
      <div style={{ position: "relative", flex: 1, display: "flex", flexDirection: "column" }}>
        {children}
      </div>
      <p style={{ position: "relative", textAlign: "right", fontSize: 10.5, color: MUTED, margin: "10px 0 0", letterSpacing: ".08em" }}>
        Page {page} of {pages}
      </p>
    </article>
  );
}

function Header({ label }: { label: string }) {
  return (
    <header style={{ textAlign: "center", position: "relative" }}>
      {/* Concentric gold circles behind header */}
      <svg aria-hidden width="340" height="190" viewBox="0 0 340 190"
        style={{ position: "absolute", left: "50%", top: -58, transform: "translateX(-50%)", pointerEvents: "none" }}>
        <g fill="none" stroke={GOLD}>
          <circle cx="170" cy="95" r="62" opacity=".55" />
          <circle cx="170" cy="95" r="80" opacity=".35" />
          <circle cx="170" cy="95" r="98" opacity=".2" />
        </g>
      </svg>
      <div style={{
        position: "relative", width: 104, height: 104, margin: "0 auto", borderRadius: "50%",
        border: `1.5px solid ${GOLD}`, outline: `1px solid ${GOLD_SOFT}`, outlineOffset: 4,
        overflow: "hidden", background: "#fffdf6",
      }}>
        <Image src={LAWFIC.logoUrl} alt="LAWFIC crest" width={104} height={104}
          style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      </div>
      <p style={{ margin: "16px 0 0", fontSize: 21, letterSpacing: ".34em", textIndent: ".34em", fontWeight: 600 }}>
        LAWFIC <span style={{ color: GOLD }}>◆</span> {label.toUpperCase()}
      </p>
      <div aria-hidden style={{ display: "flex", alignItems: "center", gap: 10, maxWidth: 340, margin: "12px auto 0" }}>
        <span style={{ flex: 1, height: 1, background: GOLD_SOFT }} />
        <span style={{ color: GOLD, fontSize: 9 }}>◆</span>
        <span style={{ flex: 1, height: 1, background: GOLD_SOFT }} />
      </div>
    </header>
  );
}

function ContactBlock() {
  const cell = (label: string, value: string) => (
    <div style={{ textAlign: "center", padding: "0 8px" }}>
      <p style={{ margin: 0, fontSize: 9.5, letterSpacing: ".22em", color: GOLD, fontWeight: 700 }}>{label}</p>
      <p style={{ margin: "4px 0 0", fontSize: 12.5, fontWeight: 600, wordBreak: "break-word" }}>{value}</p>
    </div>
  );
  return (
    <section style={{ marginTop: 22 }}>
      <div style={{
        display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 10,
        borderTop: `1px solid ${GOLD_SOFT}`, borderBottom: `1px solid ${GOLD_SOFT}`, padding: "13px 0",
      }}>
        {cell("CALL", CREST.call)}
        {cell("SPECIAL EMAIL", CREST.specialEmail)}
        {cell("CUSTOMER SUPPORT", CREST.supportEmail)}
        {cell("WEBSITES", CREST.website)}
      </div>
      <p style={{ textAlign: "center", margin: "14px 0 0", fontSize: 12, letterSpacing: ".18em", color: MUTED }}>
        issued by <span style={{ color: INK, fontWeight: 700, letterSpacing: ".3em" }}>LAWFIC</span>
      </p>
      <p style={{ textAlign: "center", margin: "8px auto 0", fontSize: 11.5, lineHeight: 1.65, color: MUTED, maxWidth: 640 }}>
        {CREST.headOffice}<br />{CREST.branchOffice}
      </p>
    </section>
  );
}

function docDate(inv: Invoice): string {
  const raw = inv.doc_date ?? inv.created_at;
  const d = new Date(raw.length <= 10 ? `${raw}T00:00:00Z` : raw);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  }).toUpperCase();
}

export function CrestDocument({ inv, customer }: { inv: Invoice; customer: DocCustomer }) {
  const isQuotation = inv.doc_type === "quotation";
  const label = isQuotation ? "Quotation" : "Invoice";
  const number = inv.display_number?.trim() || inv.number;
  const business = customer?.brand?.trim() || customer?.name || inv.customer?.brand || inv.customer?.name || "Customer";
  const contactLine = [customer?.phone, customer?.email].filter(Boolean).join(" · ");
  const subtotal = inv.govt_total_paise + inv.professional_total_paise;
  const discount = Math.min(inv.discount_amount_paise ?? 0, subtotal);
  const gstLabel = inv.gst_amount_paise > 0
    ? `INCLUDING GST @ ${inv.gst_rate_bp / 100}%`
    : "EXCLUDING GST";
  const payPercent = inv.payment_percent ?? 100;
  const advance = Math.round((inv.total_paise * payPercent) / 100);
  const includeTerms = inv.include_terms !== false;
  const pages = includeTerms ? 2 : 1;
  const termsBlocks = parseTerms(inv.terms_body?.trim() ? inv.terms_body : DEFAULT_TERMS_BODY);

  const totalRow = (l: string, v: string, strong = false, color = INK) => (
    <div style={{
      display: "flex", justifyContent: "space-between", gap: 16, padding: strong ? "8px 0 2px" : "4px 0",
      borderTop: strong ? `1px solid ${GOLD_SOFT}` : undefined,
      fontSize: strong ? 17 : 14.5, fontWeight: strong ? 700 : 500, color,
    }}>
      <span>{l}</span><span className="tnum">{v}</span>
    </div>
  );

  return (
    <div className="crest-doc" style={{ display: "grid", gap: 18 }}>
      <Frame page={1} pages={pages}>
        <Header label={label} />

        <section style={{ textAlign: "center", marginTop: 26 }}>
          <h1 style={{ margin: 0, fontSize: "clamp(30px,5.4vw,46px)", lineHeight: 1.12, fontWeight: 700 }}>
            {business}
          </h1>
          {inv.contact_person ? (
            <p style={{ margin: "10px 0 0", fontSize: 19 }}>{inv.contact_person}</p>
          ) : null}
          {contactLine ? <p style={{ margin: "6px 0 0", fontSize: 13.5, color: MUTED }}>{contactLine}</p> : null}
          {inv.client_address ? (
            <p style={{ margin: "4px auto 0", fontSize: 13.5, color: MUTED, maxWidth: 520, whiteSpace: "pre-wrap" }}>
              {inv.client_address}
            </p>
          ) : null}
        </section>

        <section style={{ textAlign: "center", marginTop: 30, position: "relative" }}>
          <p style={{ margin: 0, fontSize: 12, letterSpacing: ".34em", textIndent: ".34em", color: MUTED, fontWeight: 700 }}>
            TOTAL AMOUNT
          </p>
          <p className="tnum" style={{ margin: "6px 0 0", fontSize: "clamp(44px,8vw,68px)", lineHeight: 1.05, fontWeight: 700 }}>
            {inr(inv.total_paise)}
          </p>
          <p style={{ margin: "8px 0 0", fontSize: 15.5, fontStyle: "italic", color: "#4c4433" }}>
            {amountInWords(inv.total_paise)}
          </p>
          <span style={{
            ...exact, display: "inline-block", marginTop: 14, background: INK, color: "#f5ead0",
            borderRadius: 999, padding: "6px 20px", fontSize: 11.5, letterSpacing: ".24em", fontWeight: 700,
          }}>
            {gstLabel}
          </span>
        </section>

        <section style={{
          ...exact, marginTop: 30, background: "rgba(255,253,246,.88)",
          border: `1px solid ${GOLD_SOFT}`, borderRadius: 14, padding: "20px 24px",
        }}>
          <p style={{ margin: 0, fontSize: 11.5, letterSpacing: ".34em", color: GOLD, fontWeight: 700 }}>PARTICULARS</p>
          {(inv.lines?.length ? inv.lines : [{ description: "Professional services", govt_fee_paise: inv.govt_total_paise, professional_fee_paise: inv.professional_total_paise }]).map((l, i) => {
            const bullets = parseDeliverables(l.deliverables);
            const qty = l.qty && l.qty > 0 ? l.qty : 1;
            const rate = l.govt_fee_paise + l.professional_fee_paise;
            return (
              <div key={l.id ?? i} style={{ marginTop: i ? 20 : 14, borderTop: i ? `1px solid ${GOLD_SOFT}` : undefined, paddingTop: i ? 16 : 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 16, alignItems: "baseline" }}>
                  <p style={{ margin: 0, fontSize: 19, fontWeight: 700 }}>{l.description}</p>
                  <p className="tnum" style={{ margin: 0, fontSize: 16, fontWeight: 700, whiteSpace: "nowrap" }}>
                    {qty} × {inr(rate)}
                  </p>
                </div>
                {bullets.length ? (
                  <ul style={{
                    listStyle: "none", margin: "14px 0 0", padding: 0, display: "grid",
                    gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: "8px 18px",
                    fontSize: 13, color: "#4c4433",
                  }}>
                    {bullets.map((b, j) => (
                      <li key={j} style={{ display: "flex", gap: 8 }}>
                        <span aria-hidden style={{ color: GOLD, fontSize: 9, marginTop: 4 }}>◆</span>
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            );
          })}
          <div style={{ marginTop: 20, borderTop: `1px solid ${GOLD_SOFT}`, paddingTop: 12 }}>
            {totalRow("Sub total", inr(subtotal))}
            {discount > 0 ? totalRow(
              inv.discount_mode === "percent" && inv.discount_value
                ? `Discount (${inv.discount_value / 100}%)` : "Discount",
              `− ${inr(discount)}`, false, "#8a5a12",
            ) : null}
            {inv.gst_amount_paise > 0 ? totalRow(`GST @ ${inv.gst_rate_bp / 100}%`, inr(inv.gst_amount_paise)) : null}
            {totalRow("Total", inr(inv.total_paise), true)}
          </div>
        </section>

        <section style={{
          ...exact, marginTop: 20, background: INK, color: "#f5ead0", borderRadius: 12,
          padding: "18px 24px", display: "flex", flexWrap: "wrap", gap: 14,
          justifyContent: "space-between", alignItems: "center",
        }}>
          <div>
            <p style={{ margin: 0, fontSize: 11, letterSpacing: ".3em", color: GOLD_SOFT, fontWeight: 700 }}>PAYMENT TERMS</p>
            <p style={{ margin: "6px 0 0", fontSize: 22, fontWeight: 700 }}>
              {payPercent}% · {payPercent >= 100 ? "ADVANCE" : "ADVANCE PAYMENT"}
            </p>
            {inv.payment_note ? (
              <p style={{ margin: "5px 0 0", fontSize: 13, color: "#d8cba6", whiteSpace: "pre-wrap" }}>{inv.payment_note}</p>
            ) : null}
          </div>
          <p className="tnum" style={{ margin: 0, fontSize: 30, fontWeight: 700 }}>{inr(advance)}</p>
        </section>

        {inv.renewal_text?.trim() ? (
          <section style={{
            marginTop: 18, border: `1.5px dashed ${GOLD}`, borderRadius: 12,
            padding: "16px 22px", background: "rgba(255,253,246,.7)",
          }}>
            <p style={{ margin: 0, fontSize: 11, letterSpacing: ".3em", color: GOLD, fontWeight: 700 }}>RENEWAL</p>
            <p style={{ margin: "8px 0 0", fontSize: 14, lineHeight: 1.65, whiteSpace: "pre-wrap" }}>{inv.renewal_text}</p>
          </section>
        ) : null}

        {inv.notes ? (
          <p style={{ margin: "16px 0 0", fontSize: 13, color: MUTED, whiteSpace: "pre-wrap" }}>{inv.notes}</p>
        ) : null}

        <div style={{ marginTop: "auto" }}>
          <ContactBlock />
          <footer style={{
            marginTop: 16, borderTop: `1px solid ${GOLD_SOFT}`, paddingTop: 12,
            display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8,
            fontSize: 12, letterSpacing: ".14em", color: MUTED, fontWeight: 600,
          }}>
            <span>{docDate(inv)}</span>
            <span>{label.toUpperCase()} NO: {number}</span>
          </footer>
        </div>
      </Frame>

      {includeTerms ? (
        <Frame page={2} pages={pages}>
          <Header label={inv.terms_title?.trim() || DEFAULT_TERMS_TITLE} />
          <p style={{ textAlign: "center", margin: "18px 0 0", fontSize: 13, color: MUTED }}>
            {business} · {label} No: {number} · {docDate(inv)}
          </p>
          <section style={{ marginTop: 26, maxWidth: 680, width: "100%", marginInline: "auto" }}>
            {termsBlocks.map((b, i) =>
              b.kind === "heading" ? (
                <h2 key={i} style={{
                  margin: i ? "24px 0 8px" : "0 0 8px", fontSize: 16.5, letterSpacing: ".06em",
                  color: INK, display: "flex", alignItems: "center", gap: 10,
                }}>
                  <span aria-hidden style={{ color: GOLD, fontSize: 10 }}>◆</span>{b.text}
                </h2>
              ) : b.kind === "bullet" ? (
                <p key={i} style={{ margin: "0 0 7px", paddingLeft: 22, position: "relative", fontSize: 13.5, lineHeight: 1.7, color: "#3d3728" }}>
                  <span aria-hidden style={{ position: "absolute", left: 4, color: GOLD, fontSize: 8, top: 6 }}>◆</span>
                  {b.text}
                </p>
              ) : (
                <p key={i} style={{ margin: "0 0 9px", fontSize: 13.5, lineHeight: 1.7, color: "#3d3728" }}>{b.text}</p>
              ),
            )}
          </section>
          <div style={{ marginTop: "auto" }}>
            <ContactBlock />
            <footer style={{
              marginTop: 16, borderTop: `1px solid ${GOLD_SOFT}`, paddingTop: 12,
              display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8,
              fontSize: 12, letterSpacing: ".14em", color: MUTED, fontWeight: 600,
            }}>
              <span>{docDate(inv)}</span>
              <span>{label.toUpperCase()} NO: {number}</span>
            </footer>
          </div>
        </Frame>
      ) : null}
    </div>
  );
}
