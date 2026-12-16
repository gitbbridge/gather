import { getAppUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

type PexelsPhoto = {
  id: number;
  alt: string;
  photographer: string;
  photographer_url: string;
  url: string;
  src: { landscape: string; large2x: string };
};

export async function GET(request: Request) {
  const user = await getAppUser();
  if (!user) return Response.json({ error: 'Sign in to browse banner images.' }, { status: 401 });

  const key = process.env.PEXELS_API_KEY?.trim();
  if (!key) return Response.json({ images: [], configured: false });

  const value = new URL(request.url).searchParams.get('q')?.trim().slice(0, 80) || 'nonprofit community';
  const query = /nonprofit|charity|volunteer|community/i.test(value) ? value : `${value} nonprofit community`;
  const url = new URL('https://api.pexels.com/v1/search');
  url.searchParams.set('query', query);
  url.searchParams.set('orientation', 'landscape');
  url.searchParams.set('size', 'large');
  url.searchParams.set('per_page', '30');

  try {
    const response = await fetch(url, { headers: { Authorization: key }, signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error(`Pexels returned ${response.status}`);
    const body = await response.json() as { photos?: PexelsPhoto[] };
    const images = (body.photos || []).map(photo => ({
      id: String(photo.id),
      url: photo.src.large2x || photo.src.landscape,
      thumbnailUrl: photo.src.landscape,
      alt: photo.alt || `${value} nonprofit banner`,
      credit: photo.photographer,
      creditUrl: photo.photographer_url,
      sourceUrl: photo.url,
    }));
    return Response.json({ images, configured: true }, { headers: { 'Cache-Control': 'private, max-age=300' } });
  } catch (error) {
    console.error('Unable to search Pexels banner images:', error);
    return Response.json({ error: 'The image library is temporarily unavailable.' }, { status: 502 });
  }
}
