"use client";
import { useState } from "react";

export default function ItemPhotoInput({ initialUrl }: { initialUrl: string }) {
  const [url, setUrl] = useState(initialUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return <div className="space-y-3"><input name="image" aria-label="Item image URL" className="h-12 w-full rounded-md border px-3 text-base" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://…" />
    <label className="block text-sm">Or upload a JPEG, PNG or WebP image (up to 8 MB)<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} className="mt-2 block w-full rounded-lg border p-3" onChange={async e => {
      const file = e.target.files?.[0]; if (!file) return; setError("");
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024 || !file.size) { setError("Choose a JPEG, PNG or WebP image up to 8 MB."); return; }
      setBusy(true);
      try { const form = new FormData(); form.set("image", file); const response = await fetch("/api/banner-images/upload", { method: "POST", body: form }); const body = await response.json() as { url?: string; error?: string }; if (!response.ok || !body.url) throw Error(body.error || "Upload failed."); setUrl(body.url); }
      catch (reason) { setError(reason instanceof Error ? reason.message : "Upload failed."); } finally { setBusy(false); }
    }} /></label>{busy && <p role="status">Uploading photo. Wait for the preview before saving.</p>}{error && <p role="alert" className="text-red-800">{error}</p>}{url && /^https:\/\//.test(url) && <img src={url} alt="Item photo preview" className="h-36 w-36 rounded-lg object-contain" />}
  </div>;
}
