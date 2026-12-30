/* eslint-disable @next/next/no-img-element */
"use client";

// What comes out of the printer: one 4 x 6 inch sheet per person, cut down the
// middle into two 2 x 6 inch strips.
//   Left strip:  the four group photos, with everyone's chosen look applied.
//   Right strip: the reference photo of their look in their color (or a group
//                photo if they skipped the style) and their own QR code, which
//                opens their Style Match cart.

export type SheetData = {
  name: string;
  groupPhotos: string[];
  /** Reference photo of the look in the chosen color. */
  lookPhoto: string | null;
  lookLine: string | null;
  qr: string;
  code: string;
  noStyle: boolean;
};

const CSS = `
.booth-sheet { width: 4in; height: 6in; background: #fff; color: #0a0a0a; display: flex; overflow: hidden;
  font-family: var(--font-space-grotesk), system-ui, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.booth-strip { width: 2in; height: 6in; padding: 0.1in; display: flex; flex-direction: column; }
.booth-strip + .booth-strip { border-left: 1px dashed #bdbdbd; }
.booth-photos { display: flex; flex-direction: column; gap: 0.06in; flex: 1; min-height: 0; }
.booth-photos img { width: 100%; height: 1.27in; object-fit: cover; display: block; }
.booth-foot { height: 0.34in; display: flex; align-items: center; justify-content: center; font-size: 9pt; letter-spacing: 0.04em; }
.booth-look { width: 100%; height: 2.55in; object-fit: cover; object-position: center top; display: block; }
.booth-name { margin-top: 0.08in; font-size: 11pt; font-weight: 700; line-height: 1.15; }
.booth-qr { width: 1.4in; height: 1.4in; margin: 0.08in auto 0; display: block; }
.booth-cta { margin-top: 0.05in; font-size: 8pt; line-height: 1.25; text-align: center; }
.booth-code { margin-top: 0.03in; font-size: 7pt; text-align: center; letter-spacing: 0.14em; color: #555; }
#booth-print-root { position: fixed; left: -99999px; top: 0; }
@page { size: 4in 6in; margin: 0; }
@media print {
  html, body { margin: 0 !important; padding: 0 !important; background: #fff !important; }
  .booth-screen { display: none !important; }
  #booth-print-root { position: static !important; }
  #booth-print-root .booth-sheet { break-after: page; page-break-after: always; }
  #booth-print-root .booth-sheet:last-child { break-after: auto; page-break-after: auto; }
}
`;

export function BoothSheet({ data }: { data: SheetData }) {
  const photos = data.groupPhotos.slice(0, 4);
  const fallback = photos[1] ?? photos[0] ?? "";
  const lead = data.noStyle ? fallback : data.lookPhoto ?? fallback;
  return (
    <div className="booth-sheet">
      <div className="booth-strip">
        <div className="booth-photos">
          {photos.map((p, i) => (
            <img key={i} src={p} alt="" />
          ))}
        </div>
        <div className="booth-foot">qoyl.live</div>
      </div>
      <div className="booth-strip">
        {lead ? (
          <img
            className="booth-look"
            src={lead}
            alt=""
            onError={(e) => {
              // The look photo is not made yet: show a group photo instead of a broken picture.
              if (fallback && e.currentTarget.src !== fallback) e.currentTarget.src = fallback;
            }}
          />
        ) : (
          <div className="booth-look" style={{ background: "#f0f0f0" }} />
        )}
        <div className="booth-name">{data.noStyle ? "Thanks for stopping by" : data.lookLine ?? "Your look"}</div>
        <img className="booth-qr" src={data.qr} alt="QR code" />
        <div className="booth-cta">
          {data.noStyle ? "Scan to save your photo link and meet Qoyl" : "Scan to get the hair and products for this look"}
        </div>
        <div className="booth-code">{data.code}</div>
      </div>
    </div>
  );
}

/** Off-screen copy of every sheet. window.print() prints only this. */
export function BoothPrintRoot({ sheets }: { sheets: SheetData[] }) {
  return (
    <>
      <style>{CSS}</style>
      <div id="booth-print-root" aria-hidden="true">
        {sheets.map((s) => (
          <BoothSheet key={s.code} data={s} />
        ))}
      </div>
    </>
  );
}
