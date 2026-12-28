import Image from "next/image";
import {
  CREST, DEFAULT_TERMS_BODY, DEFAULT_TERMS_TITLE,
  amountInWords, parseDeliverables, parseTerms,
} from "@/lib/invoice-crest";
import { LAWFIC, type PremiumTemplate } from "@/lib/invoice-templates";
import { inr, type Customer, type Invoice } from "@/lib/types";
import { PrintFit } from "./print-fit";

/**
 * Premium crest-family documents — one data shape, seven skins, all with
 * the original LAWFIC crest on top + a large faint crest watermark embedded
 * in the background, Page 1 (quotation/invoice) + editable T&C Page 2:
 * - crest: Saksham's reference quotation (cream, gold corners/circles).
 * - royal-ink: ink-black, gold foil, glowing watermark.
 * - ivory-arch: cream Mughal arch frame, gold arch behind the total.
 * - emerald-seal: deep green side band, rotating gold seal stamp.
 * - minimal-crest: white hairlines, huge serif numerals, cropped watermark.
 * - sapphire-court: sapphire navy, platinum pinstripes, crest medallion.
 * - champagne-monogram: champagne editorial, oversized LAWFIC monogram.
 * Same component = live-editor preview = print A4 = public share page.
 */

type DocCustomer = Pick<Customer, "name" | "brand" | "phone" | "email"> | null;

const exact = { printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" } as const;
const serif = "Georgia, 'Times New Roman', 'Nimbus Roman', serif";

interface Theme {
  bg: string; ink: string; muted: string; body: string;
  accent: string; soft: string; card: string;
  bandBg: string; bandFg: string; bandMuted: string;
  pillBg: string; pillFg: string;
  watermarkOpacity: number; watermarkSize: number; watermarkLeft: string;
  decoration: "corners" | "arch" | "seal" | "hairline" | "columns" | "monogram";
  align: "center" | "left";
  totalScale: number; dark: boolean;
}

const THEMES: Record<PremiumTemplate, Theme> = {
  crest: {
    bg: "#fdf8ec", ink: "#1a1710", muted: "#6f6450", body: "#3d3728",
    accent: "#b8912f", soft: "#d9bd7a", card: "rgba(255,253,246,.88)",
    bandBg: "#1a1710", bandFg: "#f5ead0", bandMuted: "#d8cba6",
    pillBg: "#1a1710", pillFg: "#f5ead0",
    watermarkOpacity: 0.09, watermarkSize: 520, watermarkLeft: "50%",
    decoration: "corners", align: "center", totalScale: 1, dark: false,
  },
  "royal-ink": {
    bg: "#12100c", ink: "#f3e9cf", muted: "#b3a37f", body: "#ddd0ab",
    accent: "#c9a24b", soft: "#6e5a2e", card: "rgba(255,244,214,.05)",
    bandBg: "#c9a24b", bandFg: "#171207", bandMuted: "#4a3a14",
    pillBg: "#c9a24b", pillFg: "#171207",
    watermarkOpacity: 0.17, watermarkSize: 560, watermarkLeft: "50%",
    decoration: "corners", align: "center", totalScale: 1.05, dark: true,
  },
  "ivory-arch": {
    bg: "#fbf5e6", ink: "#241b0e", muted: "#7a6a4c", body: "#453a24",
    accent: "#a87f28", soft: "#dcc084", card: "rgba(255,252,242,.9)",
    bandBg: "#2b2110", bandFg: "#f7ecd2", bandMuted: "#dcc9a0",
    pillBg: "#2b2110", pillFg: "#f7ecd2",
    watermarkOpacity: 0.08, watermarkSize: 500, watermarkLeft: "50%",
    decoration: "arch", align: "center", totalScale: 1, dark: false,
  },
  "emerald-seal": {
    bg: "#f7f3e8", ink: "#14231b", muted: "#5d6f61", body: "#2c3d31",
    accent: "#0f5c40", soft: "#c9a24b", card: "rgba(255,253,246,.92)",
    bandBg: "#0c3d2b", bandFg: "#f2e8cd", bandMuted: "#bcd2c2",
    pillBg: "#0c3d2b", pillFg: "#f2e8cd",
    watermarkOpacity: 0.08, watermarkSize: 520, watermarkLeft: "54%",
    decoration: "seal", align: "center", totalScale: 1, dark: false,
  },
  "minimal-crest": {
    bg: "#ffffff", ink: "#111111", muted: "#6b6b6b", body: "#333333",
    accent: "#9a7b2d", soft: "#e3ddd0", card: "#ffffff",
    bandBg: "#111111", bandFg: "#ffffff", bandMuted: "#c9c9c9",
    pillBg: "#111111", pillFg: "#ffffff",
    watermarkOpacity: 0.055, watermarkSize: 760, watermarkLeft: "78%",
    decoration: "hairline", align: "center", totalScale: 1.28, dark: false,
  },
  "sapphire-court": {
    bg: "#0d1b33", ink: "#e9eef8", muted: "#9fb0cc", body: "#cdd8ec",
    accent: "#c9a24b", soft: "#33507e", card: "rgba(233,238,248,.05)",
    bandBg: "#c9a24b", bandFg: "#131a2a", bandMuted: "#4a3d16",
    pillBg: "#e9eef8", pillFg: "#0d1b33",
    watermarkOpacity: 0.14, watermarkSize: 540, watermarkLeft: "50%",
    decoration: "columns", align: "center", totalScale: 1.05, dark: true,
  },
  "champagne-monogram": {
    bg: "#f3e5cb", ink: "#2a1e0e", muted: "#7d6a45", body: "#4a3a20",
    accent: "#96690f", soft: "#d8bd85", card: "rgba(255,250,238,.82)",
    bandBg: "#2a1e0e", bandFg: "#f6e8c8", bandMuted: "#d8c49a",
    pillBg: "#96690f", pillFg: "#fff8e8",
    watermarkOpacity: 0.1, watermarkSize: 520, watermarkLeft: "72%",
    decoration: "monogram", align: "left", totalScale: 1.12, dark: false,
  },
};

function Corners({ t }: { t: Theme }) {
  const corner = (transform: string, pos: React.CSSProperties) => (
    <svg aria-hidden width="86" height="86" viewBox="0 0 86 86"
      style={{ position: "absolute", ...pos, transform, pointerEvents: "none" }}>
      <g fill="none" stroke={t.accent} strokeWidth="1">
        <path d="M2 84 V26 L26 2 H84" />
        <path d="M10 84 V34 L34 10 H84" opacity=".65" />
        <path d="M2 58 L28 32 L58 2" opacity=".45" />
        <rect x="24" y="24" width="9" height="9" transform="rotate(45 28.5 28.5)" />
        <circle cx="28.5" cy="28.5" r="2.2" fill={t.accent} stroke="none" />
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

function Decoration({ t }: { t: Theme }) {
  if (t.decoration === "corners") return <Corners t={t} />;
  if (t.decoration === "arch") {
    return (
      <svg aria-hidden viewBox="0 0 800 1080" preserveAspectRatio="none"
        style={{ position: "absolute", inset: 14, width: "calc(100% - 28px)", height: "calc(100% - 28px)", pointerEvents: "none" }}>
        <path d="M40 1060 V340 C40 180 200 40 400 40 C600 40 760 180 760 340 V1060"
          fill="none" stroke={t.accent} strokeWidth="1.6" />
        <path d="M62 1060 V348 C62 200 212 66 400 66 C588 66 738 200 738 348 V1060"
          fill="none" stroke={t.soft} strokeWidth="1" />
        <circle cx="400" cy="52" r="5" fill={t.accent} />
      </svg>
    );
  }
  if (t.decoration === "seal") {
    return (
      <>
        <div aria-hidden style={{
          ...exact, position: "absolute", left: 0, top: 0, bottom: 0, width: 46,
          background: "#0c3d2b", color: "#e8d9ae", display: "flex",
          alignItems: "center", justifyContent: "center",
        }}>
          <span style={{ writingMode: "vertical-rl", transform: "rotate(180deg)", letterSpacing: ".55em", fontSize: 13, fontWeight: 700 }}>
            LAWFIC ◆ DHARAMSHALA ◆ DELHI
          </span>
        </div>
        <div aria-hidden className="lawfic-seal" style={{
          position: "absolute", right: 34, top: 30, width: 92, height: 92,
          borderRadius: "50%", border: `2px solid ${t.soft}`, outline: `1px dashed ${t.soft}`,
          outlineOffset: 5, display: "flex", alignItems: "center", justifyContent: "center",
          color: t.accent, fontSize: 10, letterSpacing: ".24em", textAlign: "center",
          fontWeight: 700, pointerEvents: "none", opacity: .9,
        }}>
          LAWFIC<br />◆<br />SEAL
        </div>
      </>
    );
  }
  if (t.decoration === "columns") {
    const col = (side: "left" | "right") => (
      <div aria-hidden key={side} style={{ position: "absolute", [side]: 14, top: 0, bottom: 0, width: 34, pointerEvents: "none" }}>
        {[0, 11, 22].map((x) => (
          <span key={x} style={{ position: "absolute", left: x, top: 0, bottom: 0, width: 1, background: x === 11 ? t.accent : "#d7dee9", opacity: x === 11 ? .8 : .28 }} />
        ))}
        <span style={{ position: "absolute", left: 2, top: 26, width: 28, height: 5, background: t.accent }} />
        <span style={{ position: "absolute", left: 2, bottom: 26, width: 28, height: 5, background: t.accent }} />
      </div>
    );
    return <>{col("left")}{col("right")}</>;
  }
  if (t.decoration === "monogram") {
    return (
      <div aria-hidden style={{
        position: "absolute", right: -30, top: "30%", pointerEvents: "none",
        fontSize: 430, lineHeight: 1, fontWeight: 700, color: t.accent, opacity: .1,
        fontFamily: serif,
      }}>L</div>
    );
  }
  return null; // hairline: frame border only
}

function Frame({ t, children, page, pages }: {
  t: Theme; children: React.ReactNode; page: number; pages: number;
}) {
  const sidePad = t.decoration === "seal" ? "34px 40px 26px 78px" : "34px 44px 26px";
  return (
    <article
      className="print-card crest-page"
      style={{
        ...exact, position: "relative", overflow: "hidden", background: t.bg,
        border: `1.5px solid ${t.accent}`,
        outline: t.decoration === "hairline" ? undefined : `1px solid ${t.soft}`,
        outlineOffset: -7,
        color: t.ink, fontFamily: serif, padding: sidePad, minHeight: 1020,
        display: "flex", flexDirection: "column",
      }}
    >
      <Decoration t={t} />
      {/* Large faint crest watermark embedded in the background */}
      <div aria-hidden style={{
        position: "absolute", left: t.watermarkLeft, top: "46%",
        transform: "translate(-50%,-50%)",
        width: t.watermarkSize, height: t.watermarkSize,
        opacity: t.watermarkOpacity, pointerEvents: "none",
        filter: t.dark ? "drop-shadow(0 0 26px rgba(201,162,75,.55))" : undefined,
      }}>
        <Image src={LAWFIC.logoUrl} alt="" width={t.watermarkSize} height={t.watermarkSize}
          style={{ width: "100%", height: "100%", objectFit: "contain" }} />
      </div>
      <div style={{ position: "relative", flex: 1, display: "flex", flexDirection: "column" }}>
        {children}
      </div>
      <p style={{ position: "relative", textAlign: "right", fontSize: 10.5, color: t.muted, margin: "10px 0 0", letterSpacing: ".08em" }}>
        Page {page} of {pages}
      </p>
    </article>
  );
}

function Header({ t, label, compact = false }: { t: Theme; label: string; compact?: boolean }) {
  const left = t.align === "left";
  return (
    <header style={{ textAlign: left ? "left" : "center", position: "relative" }}>
      <svg aria-hidden width="340" height="190" viewBox="0 0 340 190"
        style={{
          position: "absolute", top: -58, pointerEvents: "none",
          ...(left ? { left: -70 } : { left: "50%", transform: "translateX(-50%)" }),
        }}>
        <g fill="none" stroke={t.accent}>
          <circle cx="170" cy="95" r="62" opacity=".55" />
          <circle cx="170" cy="95" r="80" opacity=".35" />
          <circle cx="170" cy="95" r="98" opacity=".2" />
        </g>
      </svg>
      <div style={{
        position: "relative", width: compact ? 72 : 104, height: compact ? 72 : 104, margin: left ? "0" : "0 auto",
        borderRadius: "50%", border: `1.5px solid ${t.accent}`,
        outline: `1px solid ${t.soft}`, outlineOffset: 4,
        overflow: "hidden", background: "#fffdf6",
        boxShadow: t.dark ? "0 0 34px rgba(201,162,75,.35)" : undefined,
      }}>
        <Image src={LAWFIC.logoUrl} alt="LAWFIC crest" width={104} height={104}
          style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      </div>
      <p style={{ margin: compact ? "10px 0 0" : "16px 0 0", fontSize: compact ? 17 : 21, letterSpacing: ".34em", textIndent: left ? 0 : ".34em", fontWeight: 600 }}>
        LAWFIC <span style={{ color: t.accent }}>◆</span> {label.toUpperCase()}
      </p>
      <div aria-hidden style={{
        display: "flex", alignItems: "center", gap: 10, maxWidth: 340,
        margin: left ? "12px 0 0" : "12px auto 0",
      }}>
        <span style={{ flex: 1, height: 1, background: t.soft }} />
        <span style={{ color: t.accent, fontSize: 9 }}>◆</span>
        <span style={{ flex: 1, height: 1, background: t.soft }} />
      </div>
    </header>
  );
}

function ContactBlock({ t }: { t: Theme }) {
  const cell = (label: string, value: string) => (
    <div style={{ textAlign: "center", padding: "0 8px" }}>
      <p style={{ margin: 0, fontSize: 9.5, letterSpacing: ".22em", color: t.accent, fontWeight: 700 }}>{label}</p>
      <p style={{ margin: "4px 0 0", fontSize: 12.5, fontWeight: 600, wordBreak: "break-word" }}>{value}</p>
    </div>
  );
  return (
    <section style={{ marginTop: 14 }}>
      <div style={{
        display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(130px,1fr))", gap: 10,
        borderTop: `1px solid ${t.soft}`, borderBottom: `1px solid ${t.soft}`, padding: "10px 0",
      }}>
        {cell("CALL", CREST.call)}
        {cell("SPECIAL EMAIL", CREST.specialEmail)}
        {cell("CUSTOMER SUPPORT", CREST.supportEmail)}
        {cell("WEBSITES", CREST.website)}
      </div>
      <p style={{ textAlign: "center", margin: "10px 0 0", fontSize: 12, letterSpacing: ".18em", color: t.muted }}>
        issued by <span style={{ color: t.ink, fontWeight: 700, letterSpacing: ".3em" }}>LAWFIC</span>
      </p>
      <p style={{ textAlign: "center", margin: "6px auto 0", fontSize: 11.5, lineHeight: 1.5, color: t.muted, maxWidth: 640 }}>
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

export function PremiumDocument({
  inv, customer, template,
}: {
  inv: Invoice; customer: DocCustomer; template: PremiumTemplate;
}) {
  const t = THEMES[template];
  const left = t.align === "left";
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

  const totalRow = (l: string, v: string, strong = false, color = t.ink, pulse = false) => (
    <div className={pulse ? "discount-pulse" : undefined} style={{
      display: "flex", justifyContent: "space-between", gap: 16, padding: strong ? "8px 0 2px" : "4px 0",
      borderTop: strong ? `1px solid ${t.soft}` : undefined,
      fontSize: strong ? 17 : 14.5, fontWeight: strong ? 700 : 500, color,
      borderRadius: 6,
    }}>
      <span>{l}</span><span className="tnum">{v}</span>
    </div>
  );

  const footer = (
    <footer style={{
      marginTop: 16, borderTop: `1px solid ${t.soft}`, paddingTop: 12,
      display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8,
      fontSize: 12, letterSpacing: ".14em", color: t.muted, fontWeight: 600,
    }}>
      <span>{docDate(inv)}</span>
      <span>{label.toUpperCase()} NO: {number}</span>
    </footer>
  );

  return (
    <div className="crest-doc" style={{ display: "grid", gap: 18 }}>
      <PrintFit />
      <Frame t={t} page={1} pages={pages}>
        <Header t={t} label={label} />

        <section style={{ textAlign: left ? "left" : "center", marginTop: 20 }}>
          <h1 style={{ margin: 0, fontSize: "clamp(30px,5.4vw,46px)", lineHeight: 1.12, fontWeight: 700 }}>
            {business}
          </h1>
          {inv.contact_person ? (
            <p style={{ margin: "10px 0 0", fontSize: 19 }}>{inv.contact_person}</p>
          ) : null}
          {contactLine ? <p style={{ margin: "6px 0 0", fontSize: 13.5, color: t.muted }}>{contactLine}</p> : null}
          {inv.client_address ? (
            <p style={{
              margin: left ? "4px 0 0" : "4px auto 0", fontSize: 13.5, color: t.muted,
              maxWidth: 520, whiteSpace: "pre-wrap",
            }}>
              {inv.client_address}
            </p>
          ) : null}
        </section>

        <section style={{ textAlign: left ? "left" : "center", marginTop: 22, position: "relative" }}>
          {t.decoration === "arch" ? (
            <svg aria-hidden viewBox="0 0 420 240"
              style={{ position: "absolute", left: "50%", top: -34, transform: "translateX(-50%)", width: 420, maxWidth: "92%", pointerEvents: "none" }}>
              <path d="M30 240 V130 C30 55 110 8 210 8 C310 8 390 55 390 130 V240"
                fill="none" stroke={t.accent} strokeWidth="1.4" opacity=".75" />
              <path d="M52 240 V134 C52 68 122 30 210 30 C298 30 368 68 368 134 V240"
                fill="none" stroke={t.soft} strokeWidth="1" />
            </svg>
          ) : null}
          <p style={{ margin: 0, fontSize: 12, letterSpacing: ".34em", textIndent: left ? 0 : ".34em", color: t.muted, fontWeight: 700, position: "relative" }}>
            TOTAL AMOUNT
          </p>
          <p className="tnum" style={{
            margin: "6px 0 0", lineHeight: 1.05, fontWeight: 700, position: "relative",
            fontSize: `clamp(${Math.round(44 * t.totalScale)}px,${(8 * t.totalScale).toFixed(1)}vw,${Math.round(68 * t.totalScale)}px)`,
          }}>
            {inr(inv.total_paise)}
          </p>
          <p style={{ margin: "8px 0 0", fontSize: 15.5, fontStyle: "italic", color: t.body, position: "relative" }}>
            {amountInWords(inv.total_paise)}
          </p>
          <span style={{
            ...exact, display: "inline-block", marginTop: 14, background: t.pillBg, color: t.pillFg,
            borderRadius: 999, padding: "6px 20px", fontSize: 11.5, letterSpacing: ".24em", fontWeight: 700,
            position: "relative",
          }}>
            {gstLabel}
          </span>
        </section>

        <section style={{
          ...exact, marginTop: 22, background: t.card,
          border: `1px solid ${t.soft}`, borderRadius: 14, padding: "16px 24px",
        }}>
          <p style={{ margin: 0, fontSize: 11.5, letterSpacing: ".34em", color: t.accent, fontWeight: 700 }}>PARTICULARS</p>
          {(inv.lines?.length ? inv.lines : [{ description: "Professional services", govt_fee_paise: inv.govt_total_paise, professional_fee_paise: inv.professional_total_paise }]).map((l, i) => {
            const bullets = parseDeliverables(l.deliverables);
            const qty = l.qty && l.qty > 0 ? l.qty : 1;
            const rate = l.govt_fee_paise + l.professional_fee_paise;
            return (
              <div key={l.id ?? i} style={{ marginTop: i ? 20 : 14, borderTop: i ? `1px solid ${t.soft}` : undefined, paddingTop: i ? 16 : 0 }}>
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
                    fontSize: 13, color: t.body,
                  }}>
                    {bullets.map((b, j) => (
                      <li key={j} style={{ display: "flex", gap: 8 }}>
                        <span aria-hidden style={{ color: t.accent, fontSize: 9, marginTop: 4 }}>◆</span>
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            );
          })}
          <div style={{ marginTop: 20, borderTop: `1px solid ${t.soft}`, paddingTop: 12 }}>
            {totalRow("Sub total", inr(subtotal))}
            {discount > 0 ? totalRow(
              inv.discount_mode === "percent" && inv.discount_value
                ? `Discount (${inv.discount_value / 100}%)` : "Discount",
              `− ${inr(discount)}`, false, t.dark ? "#e8c877" : "#8a5a12", true,
            ) : null}
            {inv.gst_amount_paise > 0 ? totalRow(`GST @ ${inv.gst_rate_bp / 100}%`, inr(inv.gst_amount_paise)) : null}
            {totalRow("Total", inr(inv.total_paise), true)}
          </div>
        </section>

        <section style={{
          ...exact, marginTop: 16, background: t.bandBg, color: t.bandFg, borderRadius: 12,
          padding: "14px 24px", display: "flex", flexWrap: "wrap", gap: 14,
          justifyContent: "space-between", alignItems: "center",
        }}>
          <div>
            <p style={{ margin: 0, fontSize: 11, letterSpacing: ".3em", color: t.bandMuted, fontWeight: 700 }}>PAYMENT TERMS</p>
            <p style={{ margin: "6px 0 0", fontSize: 22, fontWeight: 700 }}>
              {payPercent}% · {payPercent >= 100 ? "ADVANCE" : "ADVANCE PAYMENT"}
            </p>
            {inv.payment_note ? (
              <p style={{ margin: "5px 0 0", fontSize: 13, color: t.bandMuted, whiteSpace: "pre-wrap" }}>{inv.payment_note}</p>
            ) : null}
          </div>
          <p className="tnum" style={{ margin: 0, fontSize: 30, fontWeight: 700 }}>{inr(advance)}</p>
        </section>

        {inv.renewal_text?.trim() ? (
          <section style={{
            marginTop: 18, border: `1.5px dashed ${t.accent}`, borderRadius: 12,
            padding: "16px 22px", background: t.card,
          }}>
            <p style={{ margin: 0, fontSize: 11, letterSpacing: ".3em", color: t.accent, fontWeight: 700 }}>RENEWAL</p>
            <p style={{ margin: "8px 0 0", fontSize: 14, lineHeight: 1.65, whiteSpace: "pre-wrap" }}>{inv.renewal_text}</p>
          </section>
        ) : null}

        {inv.notes ? (
          <p style={{ margin: "16px 0 0", fontSize: 13, color: t.muted, whiteSpace: "pre-wrap" }}>{inv.notes}</p>
        ) : null}

        <div style={{ marginTop: "auto" }}>
          <ContactBlock t={t} />
          {footer}
        </div>
      </Frame>

      {includeTerms ? (
        <Frame t={t} page={2} pages={pages}>
          <Header t={t} compact label={inv.terms_title?.trim() || DEFAULT_TERMS_TITLE} />
          <p style={{ textAlign: left ? "left" : "center", margin: "12px 0 0", fontSize: 12.5, color: t.muted }}>
            {business} · {label} No: {number} · {docDate(inv)}
          </p>
          <section style={{ marginTop: 18, maxWidth: 720, width: "100%", marginInline: left ? 0 : "auto" }}>
            {termsBlocks.map((b, i) =>
              b.kind === "heading" ? (
                <h2 key={i} style={{
                  margin: i ? "15px 0 5px" : "0 0 5px", fontSize: 14, letterSpacing: ".06em",
                  color: t.ink, display: "flex", alignItems: "center", gap: 10,
                }}>
                  <span aria-hidden style={{ color: t.accent, fontSize: 10 }}>◆</span>{b.text}
                </h2>
              ) : b.kind === "bullet" ? (
                <p key={i} style={{ margin: "0 0 4px", paddingLeft: 20, position: "relative", fontSize: 11.5, lineHeight: 1.5, color: t.body }}>
                  <span aria-hidden style={{ position: "absolute", left: 4, color: t.accent, fontSize: 8, top: 6 }}>◆</span>
                  {b.text}
                </p>
              ) : (
                <p key={i} style={{ margin: "0 0 6px", fontSize: 11.5, lineHeight: 1.5, color: t.body }}>{b.text}</p>
              ),
            )}
          </section>
          <div style={{ marginTop: "auto" }}>
            <ContactBlock t={t} />
            {footer}
          </div>
        </Frame>
      ) : null}
    </div>
  );
}

export function CrestDocument({ inv, customer }: { inv: Invoice; customer: DocCustomer }) {
  return <PremiumDocument inv={inv} customer={customer} template="crest" />;
}
