"use client";
import { useId } from "react";
import { drawSvg } from "@/lib/art";
import { colourName } from "@/lib/data";
import type { Drawing } from "@/lib/types";

type Props = {
  drawing: Drawing;
  colour: string;
  name: string;
  label?: string;
  photo?: string | null;
  techPack?: boolean;
};

/** A product photo when there is one, otherwise the drawn stand-in. */
export function Art({ drawing, colour, name, label, photo, techPack }: Props) {
  const id = useId();
  if (photo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={photo} alt={label ?? name} loading="lazy" decoding="async" />;
  }
  const svg = drawSvg(drawing, colour, {
    id,
    techPack,
    label: label ?? `${name}, ${colourName(colour)}, drawing`,
  });
  return <span className="svgwrap" dangerouslySetInnerHTML={{ __html: svg }} />;
}
