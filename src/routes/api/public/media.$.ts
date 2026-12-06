import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/api/public/media/$')({
  server: { handlers: { GET: async ({ params }) => {
    const path = params._splat ?? '';
    const { publishedMedia } = await import('@/lib/media-access.server');
    if (!(await publishedMedia(path))) return new Response('Not found', { status: 404 });
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { data, error } = await supabaseAdmin.storage.from('content-media').download(path);
    if (error || !data) return new Response('Not found', { status: 404 });
    return new Response(data, { headers: {
      'Content-Type': data.type || 'application/octet-stream',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    } });
  } } },
});