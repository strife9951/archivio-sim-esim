import { neon } from '@neondatabase/serverless';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!connectionString) {
    return res.status(500).json({ error: 'DATABASE_URL not configured' });
  }

  const sql = neon(connectionString);
  const { action, data } = req.body || {};

  try {
    await sql`CREATE TABLE IF NOT EXISTS sim_archive (
      id TEXT PRIMARY KEY DEFAULT 'main',
      data JSONB NOT NULL,
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )`;

    if (action === 'load') {
      const rows = await sql`SELECT data FROM sim_archive WHERE id = 'main'`;
      return res.status(200).json({ data: rows[0]?.data || [] });
    }

    if (action === 'save') {
      if (!data) return res.status(400).json({ error: 'No data' });
      await sql`INSERT INTO sim_archive (id, data, updated_at)
        VALUES ('main', ${JSON.stringify(data)}::jsonb, NOW())
        ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = NOW()`;
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: 'Unknown action' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: err.message });
  }
}
