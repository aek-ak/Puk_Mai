"""Local SQLite and managed PostgreSQL share the application's SQL contract."""
import os
import sqlite3


class PostgresConnection:
    def __init__(self, url):
        import psycopg
        # Transaction poolers must not reuse session-bound prepared statements.
        self.connection = psycopg.connect(url, connect_timeout=15, prepare_threshold=None)

    def execute(self, sql, parameters=()):
        if sql.strip().upper() == 'BEGIN IMMEDIATE':
            # Preserve SQLite's serialized writer semantics across serverless
            # instances, including idempotency, allocations and version checks.
            return self.connection.execute('SELECT pg_advisory_xact_lock(516934211)')
        if sql.lstrip().upper().startswith('INSERT OR IGNORE INTO '):
            sql = sql.replace('INSERT OR IGNORE INTO ', 'INSERT INTO ', 1).rstrip(';') + ' ON CONFLICT DO NOTHING'
        return self.connection.execute(sql.replace('?', '%s'), parameters or None)

    def executescript(self, sql):
        for statement in sql.split(';'):
            if statement.strip():
                self.execute(statement)

    def commit(self):
        self.connection.commit()

    def rollback(self):
        self.connection.rollback()

    def close(self):
        self.connection.close()

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return self.connection.__exit__(*args)


def connect(local_path):
    url = os.getenv('DATABASE_URL')
    if url:
        if not url.startswith(('postgres://', 'postgresql://')):
            raise RuntimeError('DATABASE_URL must be a PostgreSQL connection URL')
        return PostgresConnection(url)
    if os.getenv('VERCEL'):
        raise RuntimeError('Configure persistent DATABASE_URL before deploying to Vercel')
    local_path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(local_path, timeout=15)
    connection.execute('PRAGMA journal_mode=WAL')
    return connection
