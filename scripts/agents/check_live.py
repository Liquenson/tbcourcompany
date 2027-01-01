"""Authenticated loopback and private Serve smoke test. Never log credentials."""
import base64, http.client, json, re, urllib.parse
from registry import BASE, PLUG

config=json.loads((PLUG/'config.json').read_text())
operator=json.loads((BASE/'operator.json').read_text())


def auth(user,password):
    return {'Authorization':'Basic '+base64.b64encode((user+':'+password).encode()).decode()}


def check(connection,origin,run=False):
    def request(path,headers,code,body=None):
        connection.request('GET' if body is None else 'POST',path,body=body,headers=headers)
        response=connection.getresponse()
        text=response.read().decode(errors='replace')
        assert response.status==code,(path,response.status)
        return text
    read=auth('tbc',config['password'])
    admin=auth('operator',operator['password'])
    request('/',{},200)
    request('/library',{},401)
    for path in ['/library','/library/copyright']:
        page=request(path,read,200)
        assert page.count('href="https://www.instagram.com/cheosmoke/"')>0
        assert '@cheosmoke' in page
    request('/agents',{},401)
    request('/agents/manage',read,401)
    request('/creative/media',{},401)
    page=request('/agents',read,200)
    assert '<form' not in page and page.count('<article ')==32
    page=request('/agents/manage',admin,200)
    assert page.count('<article ')==32 and page.count('<form ')==37
    if run:
        section=page.split('id="a29"')[1].split('</article>')[0]
        data=dict(re.findall('type="hidden" name="(.*?)" value="(.*?)"',section))
        assert data['target']=='a29'
        data['action']='run'
        headers={**admin,'Content-Type':'application/x-www-form-urlencoded','Origin':origin}
        request('/agents/control',{**headers,'Origin':'https://example.invalid'},403,urllib.parse.urlencode(data))
        request('/agents/control',headers,303,urllib.parse.urlencode(data))
        request('/agents/control',headers,403,urllib.parse.urlencode(data))
    page=request('/creative/media',read,200)
    assert 'derivados privados listos' in page and 'Cheo Smoke Signature Look' in page
    assert config['source'] not in page
    videos=re.findall(r'<video[^>]+src="(/creative/media/[a-f0-9]{64}/edited)"',page)
    assert videos
    for asset in videos:
        request(asset,{**read,'Range':'bytes=0-63'},206)
    read_only=request('/creative/media',read,200)
    assert 'Aprobar editorialmente' not in read_only
    admin_page=request('/creative/media',admin,200)
    assert admin_page.count('data-card=')==30 and 'Aprobar editorialmente seleccionadas' in admin_page
    assert 'Seleccionar todas' in admin_page and 'Limpiar selección' in admin_page
    assert 'Derechos pending · Editorial pending' in admin_page
    invalid=json.dumps({'csrf':'invalid','decision':'approved','items':[]})
    request('/creative/review',{**read,'Origin':origin,'Content-Type':'application/json'},403,invalid)
    request('/creative/review',{**admin,'Origin':'https://example.invalid','Content-Type':'application/json'},403,invalid)
    request('/creative/review',{**admin,'Origin':origin,'Content-Type':'application/json'},403,invalid)
    signature=re.search(r'src="(/creative/media/[a-f0-9]{64}/signature)"',admin_page)
    if signature:request(signature.group(1),admin,200)
    marked_photo=re.search(r'<img[^>]+src="(/creative/media/[a-f0-9]{64}/marked-natural)"',admin_page)
    if marked_photo:request(marked_photo.group(1),admin,200)
    marked_video=re.search(r'<video[^>]+src="(/creative/media/[a-f0-9]{64}/marked-natural)"',admin_page)
    if marked_video:request(marked_video.group(1),{**admin,'Range':'bytes=0-63'},206)
    connection.close()
    print(type(connection).__name__,'OK')


if __name__=='__main__':
    import sys
    check(http.client.HTTPConnection('127.0.0.1',4783,timeout=10),'http://127.0.0.1:4783')
    check(http.client.HTTPSConnection(config['host'],timeout=15),'https://'+config['host'],sys.argv[1:]==['--run-security'])
