"""Create a consistent SQLite database backup, including uncheckpointed WAL data."""
import os
import sqlite3
from datetime import datetime
from pathlib import Path
from dotenv import load_dotenv

root=Path(__file__).resolve().parents[1]
load_dotenv(root/'.env')
source=Path(os.getenv('DATABASE_PATH',str(root/'data/pukmai.sqlite3')))
if not source.is_absolute():source=root/source
if not source.is_file():raise SystemExit('Database not found; start the web service first.')
folder=root/'data/backups';folder.mkdir(parents=True,exist_ok=True)
target=folder/('pukmai-'+datetime.now().strftime('%Y%m%d-%H%M%S-%f')+'.sqlite3')
with sqlite3.connect(source) as connection, sqlite3.connect(target) as destination:connection.backup(destination)
print('Database backup saved:',target)
print('Back up the evidence directory separately while web writes are stopped.')
