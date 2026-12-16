import { getAppUser } from '@/lib/auth';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

const allowed = new Map([['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp']]);

export async function POST(request: Request) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin)
      return Response.json({ error: 'Invalid request origin.' }, { status: 403 });
    const user = await getAppUser();
    if (!user) return Response.json({ error: 'Sign in to upload an image.' }, { status: 401 });
    const form = await request.formData();
    const file = form.get('image');
    if (!(file instanceof File) || !allowed.has(file.type) || file.size <= 0 || file.size > 8 * 1024 * 1024)
      return Response.json({ error: 'Upload a JPEG, PNG, or WebP image under 8 MB.' }, { status: 400 });

    const path = `${user.userId}/onboarding/${crypto.randomUUID()}.${allowed.get(file.type)}`;
    const client = createSupabaseAdminClient();
    const { error } = await client.storage.from('auction-images').upload(path, file, { contentType: file.type, cacheControl: '31536000', upsert: false });
    if (error) throw error;
    const { data } = client.storage.from('auction-images').getPublicUrl(path);
    return Response.json({ url: data.publicUrl });
  } catch (error) {
    console.error('Unable to upload onboarding banner:', error);
    return Response.json({ error: 'Unable to upload this banner image.' }, { status: 500 });
  }
}
