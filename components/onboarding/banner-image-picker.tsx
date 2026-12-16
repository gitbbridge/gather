'use client';
/* eslint-disable @next/next/no-img-element -- Remote organizer-selected images must be previewed before publication. */

import { useEffect, useState } from 'react';
import { Check, ExternalLink, Image as ImageIcon, Link2, LoaderCircle, Search, Upload, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export type BannerAsset = { url: string; alt: string; credit: string; creditUrl: string; sourceUrl?: string };
type SearchImage = BannerAsset & { id: string; thumbnailUrl: string };

const causes = ['Community', 'Children & youth', 'Education', 'Animals', 'Environment', 'Food security', 'Healthcare', 'Housing', 'Arts & culture', 'Seniors', 'Veterans', 'Disaster relief'];

export function BannerImagePicker({ asset, onChange }: { asset: BannerAsset; onChange: (asset: BannerAsset) => void }) {
  const [query, setQuery] = useState('Community');
  const [images, setImages] = useState<SearchImage[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true); setError('');
      try {
        const response = await fetch(`/api/banner-images?q=${encodeURIComponent(query)}`, { signal: controller.signal });
        const body = await response.json() as { images?: SearchImage[]; configured?: boolean; error?: string };
        if (!response.ok) throw new Error(body.error || 'Unable to load images.');
        setConfigured(body.configured !== false); setImages(body.images || []);
      } catch (reason) {
        if ((reason as Error).name !== 'AbortError') setError((reason as Error).message);
      } finally { if (!controller.signal.aborted) setLoading(false); }
    }, 300);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query]);

  const upload = async (file: File) => {
    setUploading(true); setError('');
    try {
      const form = new FormData(); form.set('image', file);
      const response = await fetch('/api/banner-images/upload', { method: 'POST', body: form });
      const body = await response.json() as { url?: string; error?: string };
      if (!response.ok || !body.url) throw new Error(body.error || 'Unable to upload image.');
      onChange({ url: body.url, alt: asset.alt, credit: '', creditUrl: '' });
    } catch (reason) { setError((reason as Error).message); }
    finally { setUploading(false); }
  };

  return <section className="mt-5 overflow-hidden rounded-2xl border bg-[#fbfcfb]">
    <div className="border-b p-5"><div className="flex items-start gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#e8f2ec] text-[#175b47]"><ImageIcon size={20}/></span><div><h2 className="font-semibold">Auction-page banner</h2><p className="mt-1 text-sm leading-6 text-muted-foreground">Choose a cause-related photo, upload your own, or paste an image URL.</p></div></div></div>
    {asset.url && <div className="p-5 pb-0"><div className="group relative overflow-hidden rounded-xl bg-[#e7efea]"><img src={asset.url} alt={asset.alt || 'Selected auction banner preview'} className="aspect-[2.4/1] w-full object-cover"/><button type="button" onClick={() => onChange({ url: '', alt: '', credit: '', creditUrl: '' })} aria-label="Remove banner image" className="absolute right-3 top-3 grid size-9 place-items-center rounded-full bg-white/95 text-[#173f34] shadow"><X size={17}/></button></div>{asset.credit && <p className="mt-2 text-xs text-muted-foreground">Photo by <a href={asset.creditUrl || asset.sourceUrl} target="_blank" rel="noreferrer" className="font-medium text-[#175b47] underline">{asset.credit}</a> via Pexels</p>}</div>}
    <div className="p-5"><div className="flex flex-wrap gap-2" aria-label="Cause categories">{causes.map(cause => <button type="button" key={cause} onClick={() => setQuery(cause)} aria-pressed={query === cause} className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${query === cause ? 'border-[#175b47] bg-[#175b47] text-white' : 'bg-white hover:border-[#8eaa9a]'}`}>{cause}</button>)}</div>
      <label className="relative mt-4 block"><Search className="absolute left-3 top-3.5 text-muted-foreground" size={17}/><Input className="h-11 bg-white pl-10" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search causes, people, or activities" aria-label="Search banner images"/></label>
      {!configured && <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><strong>Curated search needs a Pexels API key.</strong><p className="mt-1 leading-6">Upload an image or paste a URL now. Once <code>PEXELS_API_KEY</code> is configured, this picker searches hundreds of free cause-related photos.</p></div>}
      {loading ? <div className="grid min-h-40 place-items-center text-sm text-muted-foreground"><LoaderCircle className="animate-spin"/></div> : images.length > 0 && <div className="mt-4 grid max-h-[28rem] grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-3">{images.map(image => <button type="button" key={image.id} onClick={() => onChange(image)} className={`group relative overflow-hidden rounded-xl border bg-[#edf2ef] text-left transition hover:-translate-y-0.5 hover:shadow-md ${asset.url === image.url ? 'ring-2 ring-[#175b47] ring-offset-2' : ''}`}><img src={image.thumbnailUrl} alt={image.alt} loading="lazy" className="aspect-[1.45] w-full object-cover transition group-hover:scale-[1.03]"/><span className="block truncate bg-white px-2.5 py-2 text-[11px] text-muted-foreground">{image.credit}</span>{asset.url === image.url && <span className="absolute right-2 top-2 grid size-7 place-items-center rounded-full bg-[#175b47] text-white"><Check size={15}/></span>}</button>)}</div>}
      {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <div className="mt-5 grid gap-3 border-t pt-5 sm:grid-cols-2"><label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border bg-white px-4 text-sm font-semibold hover:bg-[#f5f8f6]">{uploading ? <LoaderCircle className="animate-spin" size={17}/> : <Upload size={17}/>} {uploading ? 'Uploading…' : 'Upload your image'}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={uploading} onChange={event => { const file = event.target.files?.[0]; if (file) void upload(file); event.target.value = ''; }}/></label><Button type="button" variant="outline" className="min-h-12 rounded-xl" onClick={() => document.getElementById('banner-url-field')?.focus()}><Link2 size={17}/>Use an image URL</Button></div>
      <label className="mt-4 block text-sm font-medium">Image URL<Input id="banner-url-field" className="mt-2 h-11 bg-white" type="url" value={asset.url} onChange={event => onChange({ ...asset, url: event.target.value, credit: '', creditUrl: '' })} placeholder="https://…"/></label>
      <label className="mt-4 block text-sm font-medium">Image description <span className="font-normal text-muted-foreground">(for accessibility)</span><Input className="mt-2 h-11 bg-white" value={asset.alt} onChange={event => onChange({ ...asset, alt: event.target.value })} maxLength={240} placeholder="Volunteers packing food boxes together"/></label>
      {asset.sourceUrl && <a href={asset.sourceUrl} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-[#175b47]">View original on Pexels <ExternalLink size={12}/></a>}
    </div>
  </section>;
}
