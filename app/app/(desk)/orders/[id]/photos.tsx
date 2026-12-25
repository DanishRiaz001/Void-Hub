"use client";

import Image from "next/image";
import { useId, useState, useTransition } from "react";
import { maxPhotoBytes, photoTypes } from "@/lib/orders/photo-rules";
import type { OrderRef } from "@/lib/orders/change";
import { removePhoto, savePhotos, startPhoto } from "../actions";

export type Photo = { path: string; url: string | null };

type PhotosProps = { orderRef: OrderRef; photos: Photo[]; canChange: boolean };

export function Photos({ orderRef, photos, canChange }: PhotosProps) {
  const id = useId();
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  async function add(files: File[]) {
    const problems: string[] = [];
    const arrived: string[] = [];
    for (const file of files) {
      if (!(file.type in photoTypes)) problems.push(`${file.name}: pick a JPG, PNG or WebP photo.`);
      else if (file.size > maxPhotoBytes) problems.push(`${file.name}: pick a photo of 10 MB or less.`);
      else {
        const place = await startPhoto(orderRef.id, { type: file.type, size: file.size });
        if ("error" in place) {
          problems.push(`${file.name}: ${place.error}`);
          continue;
        }
        const sent = await fetch(place.url, { method: "PUT", headers: { "Content-Type": file.type }, body: file }).catch(() => null);
        if (sent?.ok) arrived.push(place.path);
        else problems.push(`${file.name}: it did not arrive. Try again.`);
      }
    }
    if (arrived.length) {
      const saved = await savePhotos(orderRef.id, arrived);
      if (saved.error) problems.push(saved.error);
    }
    setError(problems.join(" "));
  }

  return (
    <div className="space-y-4">
      {photos.length === 0 ? (
        <p className="text-quiet">No photos yet.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {photos.map(({ path, url }, index) => (
            <li key={path} className="space-y-1">
              {url ? (
                <a href={url} target="_blank" rel="noreferrer" className="block">
                  <Image
                    src={url}
                    alt={`Quality photo ${index + 1}`}
                    width={320}
                    height={240}
                    unoptimized
                    className="aspect-4/3 w-full rounded-button bg-chip object-cover"
                  />
                </a>
              ) : (
                <p className="text-danger">Photo {index + 1} could not be shown.</p>
              )}
              {canChange && (
                <button
                  type="button"
                  disabled={pending}
                  aria-label={`Remove photo ${index + 1}`}
                  onClick={() => start(async () => setError((await removePhoto(orderRef, path)).error ?? ""))}
                  className="min-h-11 cursor-pointer font-semibold text-brand hover:text-brand-dark"
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert" className="font-semibold text-danger">{error}</p>}
      {canChange && (
        <div>
          <label htmlFor={id} className="mb-2 block font-semibold">Add photos</label>
          <input
            id={id}
            type="file"
            multiple
            accept={Object.keys(photoTypes).join(",")}
            disabled={pending}
            className="block min-h-12 w-full rounded-button border-[1.5px] border-field bg-white px-4 py-2.5"
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              event.target.value = "";
              if (files.length) start(() => add(files));
            }}
          />
          <p role="status" className="mt-2 text-note text-quiet">
            {pending ? "Saving photos" : "JPG, PNG or WebP, 10 MB or less each."}
          </p>
        </div>
      )}
    </div>
  );
}
