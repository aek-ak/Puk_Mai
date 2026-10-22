import pytest

from backend.database import connect


def test_cloud_never_falls_back_to_ephemeral_sqlite(tmp_path, monkeypatch):
    monkeypatch.setenv('VERCEL', '1')
    monkeypatch.delenv('DATABASE_URL', raising=False)
    with pytest.raises(RuntimeError, match='persistent DATABASE_URL'):
        connect(tmp_path / 'must-not-be-created.sqlite3')
    assert not list(tmp_path.iterdir())


def test_invalid_cloud_database_url_fails_without_opening_local_data(tmp_path, monkeypatch):
    monkeypatch.setenv('DATABASE_URL', 'sqlite:///tmp/unsafe.sqlite3')
    with pytest.raises(RuntimeError, match='PostgreSQL'):
        connect(tmp_path / 'must-not-be-created.sqlite3')
    assert not list(tmp_path.iterdir())


def test_local_sqlite_transactions_still_rollback(tmp_path, monkeypatch):
    monkeypatch.delenv('DATABASE_URL', raising=False)
    monkeypatch.delenv('VERCEL', raising=False)
    path = tmp_path / 'local.sqlite3'
    with connect(path) as db:
        db.execute('CREATE TABLE example (id INTEGER PRIMARY KEY)')
    with pytest.raises(ValueError):
        with connect(path) as db:
            db.execute('INSERT INTO example VALUES (?)', (1,))
            raise ValueError('cancelled')
    with connect(path) as db:
        assert db.execute('SELECT count(*) FROM example').fetchone()[0] == 0
