"""Local SQLite and managed PostgreSQL share the application's SQL contract."""
import os
import sqlite3
import hashlib
import threading
import atexit

_pools = {}
_pool_guard = threading.Lock()


def connection_pool(url):
    from psycopg_pool import ConnectionPool
    with _pool_guard:
        if url not in _pools:
            _pools[url] = ConnectionPool(url,min_size=0,max_size=3,timeout=8,max_idle=45,max_lifetime=300,
                kwargs={'connect_timeout':8,'prepare_threshold':None},
                check=ConnectionPool.check_connection,open=True)
        return _pools[url]


@atexit.register
def close_pools():
    for pool in list(_pools.values()):pool.close(timeout=1)


def lock_key(value):
    return int.from_bytes(hashlib.sha256(value.encode()).digest()[:8],byteorder='big',signed=True)


class PostgresConnection:
    def __init__(self, url):
        import psycopg
        # Transaction poolers must not reuse session-bound prepared statements.
        self.pool = connection_pool(url) if '-pooler.' in url and os.getenv('DATABASE_POOL','true')!='false' else None
        self.returned = False
        if self.pool:
            from psycopg_pool import PoolTimeout
            try:self.connection=self.pool.getconn()
            except PoolTimeout:
                from fastapi import HTTPException
                raise HTTPException(503,'ระบบกำลังรับงานจำนวนมาก กรุณาลองอีกครั้ง')
        else:self.connection = psycopg.connect(url, connect_timeout=8, prepare_threshold=None)
        try:self.connection.execute("SET LOCAL statement_timeout='15s'; SET LOCAL lock_timeout='5s'")
        except BaseException:
            self.close()
            raise

    def execute(self, sql, parameters=()):
        import psycopg
        try:return self._execute(sql,parameters)
        except (psycopg.errors.LockNotAvailable,psycopg.errors.QueryCanceled):
            from fastapi import HTTPException
            raise HTTPException(503,'มีงานกำลังปรับปรุงข้อมูลนี้ กรุณาลองอีกครั้ง')

    def _execute(self, sql, parameters=()):
        if sql.strip().upper() == 'BEGIN IMMEDIATE':
            from backend.security import request_context
            context=request_context.get()
            user=context.get('principal') if context else None
            path=context.get('path','') if context else ''
            if not context:
                # Operators/migrations remain serialized. Production migrations
                # run before traffic; the runtime uses a role without DDL.
                return self.connection.execute('SELECT pg_advisory_xact_lock(516934211)')
            if path.startswith(('/api/auth/','/api/admin/accounts','/api/admin/areas')) or not user:
                return self.connection.execute('SELECT pg_advisory_xact_lock(%s)',(lock_key('pukmai:accounts'),))
            exclusive=path.startswith(('/api/registry/','/api/settings','/api/input-requests/','/api/admin/registry'))
            configuration_lock='pg_advisory_xact_lock' if exclusive else 'pg_advisory_xact_lock_shared'
            self.connection.execute(f'SELECT {configuration_lock}(%s)',(lock_key('pukmai:configuration'),))
            if path=='/api/evidence':
                self.connection.execute('SELECT pg_advisory_xact_lock(%s)',(lock_key('pukmai:evidence-quota'),))
            # Lock all authorized areas in a deterministic order. Intersecting
            # scopes serialize allocations/version/idempotency checks; disjoint
            # areas can write concurrently. Configuration changes are exclusive.
            result=None
            for area in sorted(set(user.get('areas',[]))):
                result=self.connection.execute('SELECT pg_advisory_xact_lock(%s)',(lock_key('pukmai:area:'+area),))
            return result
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
        if self.returned:return
        self.returned=True
        if self.pool:self.pool.putconn(self.connection)
        else:self.connection.close()

    def __enter__(self):
        return self

    def __exit__(self, *args):
        try:
            if args[0]:self.connection.rollback()
            else:self.connection.commit()
        finally:self.close()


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
