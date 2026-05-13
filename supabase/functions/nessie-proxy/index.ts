const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const API_KEY = '06945916a91232f568226b93d18512fd';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    let resource: string | undefined;
    if (req.method === 'POST') {
      const body = await req.json().catch(() => ({}));
      resource = body?.resource;
    } else {
      const url = new URL(req.url);
      resource = url.searchParams.get('resource') ?? undefined;
    }

    if (resource !== 'atms' && resource !== 'branches') {
      return new Response(JSON.stringify({ error: 'resource must be "atms" or "branches"' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const upstream = await fetch(`http://api.nessieisreal.com/${resource}?key=${API_KEY}`);
    const text = await upstream.text();

    return new Response(text, {
      status: upstream.status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
