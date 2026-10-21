"""Install an OFL Thai report font from the official Google Fonts repository."""
from io import BytesIO
from pathlib import Path
import httpx
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

folder=Path(__file__).resolve().parents[1]/'backend'/'assets'
folder.mkdir(parents=True,exist_ok=True)
base='https://raw.githubusercontent.com/google/fonts/main/ofl/notosansthai/'
with httpx.Client(timeout=60,follow_redirects=True) as client:
    font=client.get(base+'NotoSansThai%5Bwdth,wght%5D.ttf');font.raise_for_status()
    license=client.get(base+'OFL.txt');license.raise_for_status()
    for weight,name in [(400,'Regular'),(600,'SemiBold')]:
        variable=TTFont(BytesIO(font.content));static=instantiateVariableFont(variable,{'wght':weight,'wdth':100},inplace=False)
        static.save(folder/f'NotoSansThai-{name}.ttf')
    (folder/'OFL-NotoSansThai.txt').write_text(license.text,encoding='utf-8')
print('Installed Thai fonts and OFL license in backend/assets.')
