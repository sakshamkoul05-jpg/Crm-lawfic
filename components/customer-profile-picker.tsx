"use client";

/**
 * Blueprint I — Customer Profile / Cover Photo picker.
 * Target toggle (Profile | Cover) × the blueprint's 4 options:
 * upload from device, system photo, solid background, avatar/cartoon.
 * Uploads are resized in-browser to a capped JPEG data-URL.
 */
import { useRef, useState } from "react";
import {
  AVATARS, PROFILE_KINDS, SOLID_BACKGROUNDS, SYSTEM_PHOTOS,
  initialsOf, type ProfileChoice, type ProfileKind,
} from "@/lib/customer-profile";

export type ProfileTarget = "profile" | "cover";

/** Render any stored choice (also used for list avatars). */
export function ProfileArt({
  choice, name, className, style,
}: {
  choice: ProfileChoice | null;
  name: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const base: React.CSSProperties = {
    display: "flex", alignItems: "center", justifyContent: "center",
    overflow: "hidden", flex: "none", ...style,
  };
  if (!choice) {
    return (
      <span className={className} style={{ ...base, background: "#a5792e", color: "#fffaf0", fontWeight: 650 }} aria-hidden>
        {initialsOf(name)}
      </span>
    );
  }
  if (choice.kind === "upload") {
    return (
      <span className={className} style={base} aria-hidden>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={choice.value} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      </span>
    );
  }
  if (choice.kind === "solid") {
    const s = SOLID_BACKGROUNDS.find((x) => x.id === choice.value) ?? SOLID_BACKGROUNDS[1];
    return (
      <span className={className} style={{ ...base, background: s.color, color: s.ink, fontWeight: 650 }} aria-hidden>
        {initialsOf(name)}
      </span>
    );
  }
  if (choice.kind === "avatar") {
    const a = AVATARS.find((x) => x.id === choice.value) ?? AVATARS[0];
    return (
      <span className={className} style={{ ...base, background: a.bg }} aria-hidden>
        <AvatarSvg id={a.id} />
      </span>
    );
  }
  const p = SYSTEM_PHOTOS.find((x) => x.id === choice.value) ?? SYSTEM_PHOTOS[0];
  return (
    <span className={className} style={base} aria-hidden>
      <SystemPhotoSvg id={p.id} />
    </span>
  );
}

function SystemPhotoSvg({ id }: { id: string }) {
  const p = SYSTEM_PHOTOS.find((x) => x.id === id) ?? SYSTEM_PHOTOS[0];
  const gid = `sys-${p.id}`;
  return (
    <svg viewBox="0 0 400 200" preserveAspectRatio="xMidYMid slice" style={{ width: "100%", height: "100%", display: "block" }} aria-hidden>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={p.from} />
          <stop offset="100%" stopColor={p.to} />
        </linearGradient>
      </defs>
      <rect width="400" height="200" fill={`url(#${gid})`} />
      <g stroke={p.accent} fill="none" strokeWidth="3" strokeLinecap="round">
        {p.scene === "columns" && (
          <>
            <path d="M70 62 L200 30 L330 62" />
            {[95, 150, 200, 250, 305].map((x) => <path key={x} d={`M${x} 74 V150`} />)}
            <path d="M60 162 H340 M60 74 H340" />
          </>
        )}
        {p.scene === "scales" && (
          <>
            <path d="M200 34 V150 M150 168 H250 M110 58 H290" />
            <path d="M110 58 L82 108 M110 58 L138 108 M78 108 a32 14 0 0 0 64 0" />
            <path d="M290 58 L262 108 M290 58 L318 108 M258 108 a32 14 0 0 0 64 0" />
            <circle cx="200" cy="46" r="8" fill={p.accent} stroke="none" />
          </>
        )}
        {p.scene === "laurel" && (
          <>
            <path d="M150 168 C104 138 96 84 128 40" />
            <path d="M250 168 C296 138 304 84 272 40" />
            {[0, 1, 2, 3, 4].map((i) => (
              <g key={i}>
                <ellipse cx={118 + i * 6} cy={132 - i * 24} rx="17" ry="8" transform={`rotate(-38 ${118 + i * 6} ${132 - i * 24})`} />
                <ellipse cx={282 - i * 6} cy={132 - i * 24} rx="17" ry="8" transform={`rotate(38 ${282 - i * 6} ${132 - i * 24})`} />
              </g>
            ))}
            <circle cx="200" cy="104" r="26" />
            <path d="M200 88 L206 100 L219 101 L209 109 L212 122 L200 114 L188 122 L191 109 L181 101 L194 100 Z" fill={p.accent} stroke="none" />
          </>
        )}
        {p.scene === "arch" && (
          <>
            <path d="M140 176 V96 a60 60 0 0 1 120 0 V176" />
            <path d="M164 176 V104 a36 36 0 0 1 72 0 V176" opacity=".55" />
            <path d="M104 176 H296" />
            <circle cx="200" cy="66" r="7" fill={p.accent} stroke="none" />
          </>
        )}
        {p.scene === "sunrise" && (
          <>
            <path d="M128 150 a72 72 0 0 1 144 0" />
            {[0, 1, 2, 3, 4, 5, 6].map((i) => {
              const a = Math.PI * (i / 6);
              return <path key={i} d={`M${200 + Math.cos(a) * 88} ${150 - Math.sin(a) * 88} L${200 + Math.cos(a) * 108} ${150 - Math.sin(a) * 108}`} />;
            })}
            <path d="M56 164 H344 M92 180 H308" />
          </>
        )}
        {p.scene === "waves" && (
          <>
            {[52, 88, 124, 160].map((y, i) => (
              <path key={y} d={`M-10 ${y} C 70 ${y - 30}, 130 ${y + 30}, 210 ${y} S 350 ${y - 30}, 410 ${y}`} opacity={1 - i * 0.18} />
            ))}
          </>
        )}
        {p.scene === "crest" && (
          <>
            <path d="M200 26 L262 48 V104 C262 142 236 164 200 178 C164 164 138 142 138 104 V48 Z" />
            <path d="M200 44 L244 60 V102 C244 130 226 148 200 158 C174 148 156 130 156 102 V60 Z" opacity=".5" />
            <text x="200" y="118" textAnchor="middle" fontSize="44" fontWeight="700" fill={p.accent} stroke="none" fontFamily="Georgia, serif">L</text>
          </>
        )}
        {p.scene === "skyline" && (
          <>
            <path d="M40 176 V104 H84 V176 M84 176 V70 H128 V176 M128 176 V120 H168 V176 M232 176 V84 H276 V176 M276 176 V116 H320 V176 M320 176 V92 H362 V176" />
            <path d="M168 176 V46 H232 V176 M200 46 V26" />
            {[92, 116, 140].map((y) => <path key={y} d={`M186 ${y} h10 M208 ${y} h10`} strokeWidth="5" />)}
          </>
        )}
      </g>
    </svg>
  );
}

function AvatarSvg({ id, fit = "slice" }: { id: string; fit?: "slice" | "meet" }) {
  const a = AVATARS.find((x) => x.id === id) ?? AVATARS[0];
  return (
    <svg viewBox="0 0 200 200" preserveAspectRatio={`xMidYMid ${fit}`} style={{ width: "100%", height: "100%", display: "block" }} aria-hidden>
      <rect width="200" height="200" fill={a.bg} />
      {/* outfit / shoulders */}
      <path d="M100 138 C58 138 34 162 28 200 H172 C166 162 142 138 100 138 Z" fill={a.outfit} />
      <path d="M84 140 L100 168 L116 140 L106 136 H94 Z" fill="#fffdf8" opacity=".92" />
      {/* long hair behind face */}
      {a.hairStyle === "long" && <path d="M52 62 C48 118 54 146 66 158 H134 C146 146 152 118 148 62 C140 34 60 34 52 62 Z" fill={a.hair} />}
      {/* face */}
      <ellipse cx="100" cy="92" rx="38" ry="42" fill={a.skin} />
      {/* hair */}
      {a.hairStyle === "short" && <path d="M62 88 C60 52 78 42 100 42 C124 42 140 54 138 88 C130 64 116 58 100 58 C82 58 68 66 62 88 Z" fill={a.hair} />}
      {a.hairStyle === "curly" && (
        <g fill={a.hair}>
          {[68, 84, 100, 116, 132].map((x) => <circle key={x} cx={x} cy={56 - Math.abs(100 - x) / 6} r="15" />)}
          <circle cx="62" cy="74" r="12" /><circle cx="138" cy="74" r="12" />
        </g>
      )}
      {a.hairStyle === "bun" && (
        <>
          <circle cx="100" cy="38" r="15" fill={a.hair} />
          <path d="M62 90 C60 54 78 44 100 44 C122 44 140 56 138 90 C128 66 72 66 62 90 Z" fill={a.hair} />
        </>
      )}
      {a.hairStyle === "long" && <path d="M60 92 C58 52 78 40 100 40 C124 40 142 54 140 92 C132 64 118 56 100 56 C80 56 66 66 60 92 Z" fill={a.hair} />}
      {a.hairStyle === "turban" && (
        <>
          <path d="M58 84 C54 44 76 30 100 30 C126 30 146 46 142 84 C124 66 76 66 58 84 Z" fill={a.outfit} />
          <path d="M62 66 C84 50 118 50 138 66" stroke="#f6f3ec" strokeWidth="5" fill="none" opacity=".55" />
          <circle cx="100" cy="52" r="7" fill="#c49a4a" />
        </>
      )}
      {/* beard */}
      {a.beard && <path d="M68 102 C70 132 84 146 100 146 C116 146 130 132 132 102 C122 122 78 122 68 102 Z" fill={a.hair} />}
      {/* eyes / brows / nose / smile */}
      <circle cx="85" cy="94" r="3.6" fill="#241a12" />
      <circle cx="115" cy="94" r="3.6" fill="#241a12" />
      <path d="M76 82 q9 -5 18 0 M106 82 q9 -5 18 0" stroke="#241a12" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M100 98 v10 q-3 4 3 5" stroke="#00000033" strokeWidth="3" fill="none" strokeLinecap="round" />
      {!a.beard && <path d="M86 120 q14 10 28 0" stroke="#8a4b3a" strokeWidth="3.5" fill="none" strokeLinecap="round" />}
      {a.glasses && (
        <g stroke="#171410" strokeWidth="3.5" fill="none">
          <rect x="68" y="82" width="30" height="24" rx="7" />
          <rect x="102" y="82" width="30" height="24" rx="7" />
          <path d="M98 90 h4 M68 88 l-8 -4 M132 88 l8 -4" />
        </g>
      )}
    </svg>
  );
}

/** Resize an uploaded image to a capped JPEG data-URL (cover keeps width). */
async function fileToDataUrl(file: File, target: ProfileTarget): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("That file could not be read as an image."));
      el.src = url;
    });
    const maxW = target === "cover" ? 960 : 384;
    const maxH = target === "cover" ? 420 : 384;
    const scale = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Image processing is not available in this browser.");
    ctx.fillStyle = "#fffdf8";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    let quality = 0.85;
    let out = canvas.toDataURL("image/jpeg", quality);
    while (out.length > 380_000 && quality > 0.4) {
      quality -= 0.12;
      out = canvas.toDataURL("image/jpeg", quality);
    }
    if (out.length > 400_000) throw new Error("That photo is still too large after resizing — try a smaller image.");
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function CustomerProfilePicker({
  profile, cover, name, onChange,
}: {
  profile: ProfileChoice;
  cover: ProfileChoice;
  name: string;
  onChange: (target: ProfileTarget, choice: ProfileChoice) => void;
}) {
  const [target, setTarget] = useState<ProfileTarget>("profile");
  const [mode, setMode] = useState<ProfileKind>(profile.kind);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const current = target === "profile" ? profile : cover;

  const pickTarget = (t: ProfileTarget) => {
    setTarget(t);
    setMode((t === "profile" ? profile : cover).kind);
    setError(null);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const dataUrl = await fileToDataUrl(file, target);
      onChange(target, { kind: "upload", value: dataUrl });
      setMode("upload");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const tile = (selected: boolean): React.CSSProperties => ({
    border: `2px solid ${selected ? "var(--brass)" : "var(--line-strong)"}`,
    borderRadius: 12, padding: 0, overflow: "hidden", background: "#fffdf8",
    boxShadow: selected ? "0 0 0 3px rgba(165,121,46,.18)" : "none",
    cursor: "pointer", textAlign: "center",
  });

  return (
    <div>
      {/* Preview: cover banner + profile medallion, exactly as saved */}
      <div style={{ position: "relative", marginBottom: 34 }}>
        <ProfileArt choice={cover} name={name} style={{ width: "100%", height: 118, borderRadius: 14, border: "1px solid var(--line-strong)", fontSize: 30 }} />
        <ProfileArt
          choice={profile} name={name}
          style={{
            width: 84, height: 84, borderRadius: "50%", fontSize: 26,
            border: "3px solid #fffdf8", boxShadow: "0 10px 24px -10px rgba(23,20,16,.45)",
            position: "absolute", left: 18, bottom: -30,
          }}
        />
        <span className="badge badge-brass" style={{ position: "absolute", right: 12, bottom: -26 }}>
          {name.trim() || "Customer name"}
        </span>
      </div>

      {/* Profile | Cover target */}
      <div className="flex gap-2 mb-3" role="tablist" aria-label="Profile or cover">
        {(["profile", "cover"] as ProfileTarget[]).map((t) => (
          <button
            key={t} type="button" role="tab" aria-selected={target === t}
            className={`btn btn-sm ${target === t ? "" : "btn-ghost"}`}
            onClick={() => pickTarget(t)}
          >
            {t === "profile" ? "Profile Photo" : "Cover Photo"}
          </button>
        ))}
        <span className="muted text-[12.5px] self-center">
          Choosing for: <strong>{target === "profile" ? "Profile" : "Cover"}</strong>
        </span>
      </div>

      {/* The blueprint's 4 options */}
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Photo options">
        {PROFILE_KINDS.map((k, i) => (
          <button
            key={k.kind} type="button" role="radio" aria-checked={mode === k.kind}
            onClick={() => { setMode(k.kind); setError(null); }}
            style={{
              textAlign: "left", borderRadius: 10, padding: "9px 12px", cursor: "pointer",
              border: `1.5px solid ${mode === k.kind ? "var(--brass)" : "var(--line-strong)"}`,
              background: mode === k.kind ? "rgba(165,121,46,.1)" : "rgba(255,254,250,.6)",
              fontSize: 13, fontWeight: mode === k.kind ? 620 : 500,
            }}
          >
            <span className="faint" style={{ marginRight: 7 }}>{i + 1}.</span>{k.label}
            {current.kind === k.kind ? <span className="badge badge-brass" style={{ marginLeft: 8 }}>Selected</span> : null}
          </button>
        ))}
      </div>

      <div className="mt-3">
        {mode === "upload" && (
          <div>
            <input
              ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp"
              className="hidden" aria-label="Upload profile photo from device"
              onChange={(e) => void onFile(e.target.files?.[0])}
            />
            <button type="button" className="btn btn-brass" disabled={busy} onClick={() => fileRef.current?.click()}>
              {busy ? "Resizing photo…" : `Upload ${target === "profile" ? "Profile" : "Cover"} Photo from Device`}
            </button>
            <p className="muted text-[12.5px] mt-2">
              JPG, PNG or WebP. The photo is resized automatically before saving, so large phone photos are fine.
              {current.kind === "upload" ? " A photo is selected — upload again to replace it." : ""}
            </p>
          </div>
        )}

        {mode === "system" && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {SYSTEM_PHOTOS.map((p) => (
              <button key={p.id} type="button" style={tile(current.kind === "system" && current.value === p.id)}
                onClick={() => onChange(target, { kind: "system", value: p.id })} aria-label={p.label}>
                <span style={{ display: "block", height: 72 }}><SystemPhotoSvg id={p.id} /></span>
                <span className="block text-[11.5px] py-1 px-1">{p.label}</span>
              </button>
            ))}
          </div>
        )}

        {mode === "solid" && (
          <div className="grid grid-cols-5 gap-2">
            {SOLID_BACKGROUNDS.map((s) => (
              <button key={s.id} type="button" style={tile(current.kind === "solid" && current.value === s.id)}
                onClick={() => onChange(target, { kind: "solid", value: s.id })} aria-label={`${s.label} background`}>
                <span style={{ display: "flex", height: 44, background: s.color, color: s.ink, alignItems: "center", justifyContent: "center", fontWeight: 650 }}>
                  {initialsOf(name)}
                </span>
                <span className="block text-[11.5px] py-1 px-1">{s.label}</span>
              </button>
            ))}
          </div>
        )}

        {mode === "avatar" && (
          <div className="grid grid-cols-4 gap-2">
            {AVATARS.map((a) => (
              <button key={a.id} type="button" style={tile(current.kind === "avatar" && current.value === a.id)}
                onClick={() => onChange(target, { kind: "avatar", value: a.id })} aria-label={a.label}>
                <span style={{ display: "block", height: 92, background: a.bg }}><AvatarSvg id={a.id} fit="meet" /></span>
                <span className="block text-[11.5px] py-1 px-1">{a.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {error ? <p className="field-error mt-3">{error}</p> : null}
    </div>
  );
}
