import { readFileSync } from 'fs';
import pkg from 'pg';
const { Pool } = pkg;

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function main() {
  const client = await pool.connect();
  console.log('Connexion DB OK');

  await client.query('CREATE EXTENSION IF NOT EXISTS vector');
  console.log('Extension pgvector OK');

  await client.query(`
    CREATE TABLE IF NOT EXISTS cgi_articles (
      id SERIAL PRIMARY KEY,
      article_number TEXT,
      titre TEXT,
      contenu TEXT,
      livre TEXT,
      partie TEXT,
      embedding vector(1536),
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
  console.log('Table cgi_articles OK');

  const articles = JSON.parse(readFileSync('./data/cgi_2026_articles.json', 'utf-8'));
  console.log(`${articles.length} articles à ingérer`);

  let count = 0;
  for (const art of articles) {
    const res = await fetch('https://api.openai.com/v1/embeddings', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.OPENAI_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'text-embedding-3-small',
        input: (art.embedding_text ?? art.corps_clean ?? '').slice(0, 8000)
      })
    });

    const json = await res.json();

    if (!json.data?.[0]?.embedding) {
      console.error(`ERREUR Art. ${art.id}:`, json);
      continue;
    }

    await client.query(
      `INSERT INTO cgi_articles (article_number, titre, contenu, livre, partie, embedding)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT DO NOTHING`,
      [
        art.id ?? '',
        art.article?.titre ?? '',
        art.corps_clean ?? '',
        art.hierarchy?.livre ?? '',
        art.hierarchy?.partie ?? '',
        JSON.stringify(json.data[0].embedding)
      ]
    );

    count++;
    process.stdout.write(`\r[${count}/${articles.length}] Art. ${art.id} OK`);
    await new Promise(r => setTimeout(r, 200));
  }

  console.log(`\nIngestion terminée — ${count} articles insérés ✓`);
  client.release();
  await pool.end();
}

main().catch(err => {
  console.error('ERREUR FATALE:', err);
  process.exit(1);
});
