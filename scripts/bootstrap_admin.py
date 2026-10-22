"""Run once against an empty live database; write a private activation link."""
import argparse
import json
import os
import sys
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
parser=argparse.ArgumentParser()
parser.add_argument('--email',required=True)
parser.add_argument('--name',required=True)
parser.add_argument('--output',required=True,help='Private ignored output file, never commit it')
args=parser.parse_args()
os.environ['DEMO_MODE']='false'
from backend.main import init_db,ics
init_db()
result=ics.accounts.bootstrap(args.email,args.name)
target=Path(args.output)
target.parent.mkdir(parents=True,exist_ok=True)
with target.open('x',encoding='utf-8') as out:
    json.dump(result,out,ensure_ascii=False,indent=2)
print('Created the administrator invitation; private link saved to the specified file.')
