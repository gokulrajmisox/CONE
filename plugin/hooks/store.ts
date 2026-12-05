import { createHmac, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { advance } from './incidents.ts';
import type { Evidence, Workflow } from './incidents.ts';

export type Event = {
  schemaVersion: 1; eventId: string; eventType: string; timestamp: string; sessionId: string;
  toolCallId: string | null; toolName: string | null; actionCategory: string | null;
  decision: 'allow' | 'deny' | null; executionStatus: 'observed' | 'allowed' | 'blocked' | 'executed' | 'failed' | 'pending-approval' | 'unknown';
  policyId: string | null; policyVersion: string | null; severity: string | null; incidentId: string | null;
  sanitizedResource: string | null; reasonCode: string | null; durationMs: number | null;
  hookElapsedMs: number | null; sessionCallCount: number | null; repetitionCount: number | null;
  tokenUsage: { input: number; output: number } | null;
  labTaskId?: string;
};

export function openStore(path: string) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const previous = process.umask(0o077);
  let db: DatabaseSync;
  try { db = new DatabaseSync(path, { timeout: 1500 }); }
  finally { process.umask(previous); }
  try {
    db.exec(`
      PRAGMA max_page_count=16384;
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS delivery (id TEXT PRIMARY KEY, status TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS delivery_counters (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS calls (
        id TEXT PRIMARY KEY, session TEXT NOT NULL, fingerprint TEXT NOT NULL, time INTEGER NOT NULL,
        decision TEXT NOT NULL, rule TEXT, version TEXT NOT NULL, reason TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS calls_session ON calls(session, fingerprint, time);
      CREATE TABLE IF NOT EXISTS incidents (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
    `);
    db.prepare("INSERT OR IGNORE INTO meta VALUES ('key', ?)").run(randomBytes(32).toString('hex'));
    const key = db.prepare("SELECT value FROM meta WHERE key='key'").get()!.value as string;
    return { db, hash: (value: string) => createHmac('sha256', key).update(value).digest('hex') };
  } catch (error) {
    db.close();
    throw error;
  }
}

export function writeEvent(db: DatabaseSync, event: Event, incident?: Record<string, unknown>) {
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('INSERT OR IGNORE INTO events VALUES (?, ?)').run(event.eventId, JSON.stringify(event));
    if (incident && event.incidentId) {
      db.prepare('INSERT OR IGNORE INTO incidents VALUES (?, ?)').run(event.incidentId, JSON.stringify(incident));
      db.exec('DELETE FROM incidents WHERE rowid <= (SELECT max(rowid) - 2000 FROM incidents)');
    }
    db.exec(`
      DELETE FROM events WHERE id IN (
        SELECT events.id FROM events JOIN delivery USING(id) WHERE status='acked'
        ORDER BY events.rowid LIMIT max(0, (SELECT count(*) FROM events) - 10000)
      );
      INSERT INTO delivery_counters VALUES ('dropped', 0) ON CONFLICT DO NOTHING;
      UPDATE delivery_counters SET value=value+(
        SELECT min(count(*), max(0, (SELECT count(*) FROM events) - 10000))
        FROM events WHERE coalesce(json_extract(payload,'$.decision'),'')!='deny'
      ) WHERE key='dropped';
      DELETE FROM events WHERE rowid IN (
        SELECT rowid FROM events WHERE coalesce(json_extract(payload,'$.decision'),'')!='deny'
        ORDER BY rowid LIMIT max(0, (SELECT count(*) FROM events) - 10000)
      );
      DELETE FROM delivery WHERE NOT EXISTS(SELECT 1 FROM events WHERE events.id=delivery.id);
    `);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function advanceIncident(db: DatabaseSync, id: string, evidence: Evidence) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const row = db.prepare('SELECT payload FROM incidents WHERE id = ?').get(id);
    if (!row) throw Error('unknown-incident');
    const incident = JSON.parse(String(row.payload)) as {
      sessionId: string; workflow: Workflow; updatedAt: string;
    };
    incident.workflow = advance(incident.workflow, evidence, entry => {
      const item = db.prepare('SELECT payload FROM events WHERE id = ?').get(entry.eventId);
      if (!item) return false;
      const event = JSON.parse(String(item.payload)) as Event;
      if (event.sessionId !== incident.sessionId) return false;
      if (entry.stage !== 'implement' && entry.stage !== 'test') return true;
      // The operator selects evidence of the actual authorized edit or test.
      return event.eventType === 'PostToolUse' &&
        event.executionStatus === (entry.outcome === 'pass' ? 'executed' : 'failed');
    });
    incident.updatedAt = new Date().toISOString();
    db.prepare('UPDATE incidents SET payload = ? WHERE id = ?').run(JSON.stringify(incident), id);
    db.exec('COMMIT');
    return incident.workflow;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
