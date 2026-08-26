exports.handler = async function(event) {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' }
  }

  const ALLOWED_ORIGINS = [
    'https://golden-beignet-66f3fb.netlify.app',  // remplace par ton URL Netlify
    'http://localhost:8080',                       // pour tests locaux
  ]

  const origin = event.headers.origin || ''
  const isAllowed = ALLOWED_ORIGINS.some(o => origin.startsWith(o))

  const corsHeaders = {
    'Access-Control-Allow-Origin':  isAllowed ? origin : ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  }

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: corsHeaders, body: '' }
  }

  try {
    const { messages, system, max_tokens } = JSON.parse(event.body)

    // Validation minimale
    if (!messages || !Array.isArray(messages)) {
      return { statusCode: 400, headers: corsHeaders, body: JSON.stringify({ error: 'messages requis' }) }
    }

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type':            'application/json',
        'x-api-key':               process.env.ANTHROPIC_API_KEY,  // clé sécurisée ici
        'anthropic-version':       '2023-06-01',
      },
      body: JSON.stringify({
        model:      'claude-sonnet-4-20250514',
        max_tokens: max_tokens || 1500,
        system:     system || '',
        messages,
      }),
    })

    const data = await response.json()

    if (!response.ok) {
      return {
        statusCode: response.status,
        headers: corsHeaders,
        body: JSON.stringify({ error: data.error?.message || 'Erreur API' }),
      }
    }

    return {
      statusCode: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }

  } catch (err) {
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ error: 'Erreur serveur: ' + err.message }),
    }
  }
}
