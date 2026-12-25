"use client";
import { useState } from "react";
import { Art } from "./Art";
import { colourName } from "@/lib/data";
import type { Drawing } from "@/lib/types";

function Row({ colours, cur, set, label }: { colours: string[]; cur: string; set: (c: string) => void; label: string }) {
  return (
    <div className="swrow" role="group" aria-label={label}>
      <span className="l">{label === "Try a colour" ? label : colourName(cur)}</span>
      {colours.map((c) => (
        <button key={c} type="button" className="sw" aria-pressed={c === cur} aria-label={colourName(c)} title={colourName(c)} onClick={() => set(c)}>
          <i style={{ background: c }} />
        </button>
      ))}
    </div>
  );
}

const HERO_COLOURS = ["#e9e4da", "#151515", "#8e9196", "#2f4a3a", "#7a2e22", "#f1f1ee"];

export function HeroArt({ drawing, name }: { drawing: Drawing; name: string }) {
  const [c, setC] = useState(HERO_COLOURS[0]);
  return (
    <>
      <div className="hart">
        <Art drawing={drawing} colour={c} name={name} label={`${name} drawing with callouts for label, drawcords, print and rib`} />
        <span className="pin" style={{ left: "49%", top: "22.5%" }}>Your woven neck label</span>
        <span className="pin" style={{ left: "46.5%", top: "35%" }}>Drawcords and tips</span>
        <span className="pin" style={{ left: "36%", top: "50%" }}>Print or embroidery</span>
        <span className="pin" style={{ left: "58%", top: "83%" }}>Rib cuffs and hem</span>
      </div>
      <Row colours={HERO_COLOURS} cur={c} set={setC} label="Try a colour" />
    </>
  );
}

export function ProductStage({ drawing, name, colours, photos }: { drawing: Drawing; name: string; colours: string[]; photos: string[] }) {
  const [c, setC] = useState(colours[0]);
  const [photo, setPhoto] = useState(photos[0] ?? null);
  return (
    <div className="stage">
      <div className="big"><Art drawing={drawing} colour={c} name={name} photo={photo} /></div>
      {photos.length > 1 && (
        <div className="swrow" role="group" aria-label="Photos">
          {photos.map((p, i) => (
            <button key={p} type="button" className="sw ph-thumb" aria-pressed={p === photo} aria-label={`Photo ${i + 1}`} onClick={() => setPhoto(p)}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p} alt="" />
            </button>
          ))}
        </div>
      )}
      {!photos.length && colours.length > 1 && <Row colours={colours} cur={c} set={setC} label="Colour" />}
      {!photos.length && <p className="note mute">Drawn preview. Product photos replace it.</p>}
    </div>
  );
}
