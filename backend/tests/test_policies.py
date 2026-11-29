import json
import pytest
from test_auth import client

def login(c, role):
    r=c.post('/api/auth/login',json={'email':role+'@preora.demo','password':'Demo123!'})
    assert r.status_code==200,r.text

def payload(**extra):
    return {'title':'Chính sách thử nghiệm','summary':'Tóm tắt dành cho môi trường thử nghiệm.',
            'body':'Nội dung chính sách để kiểm thử chức năng quản lý và góp ý.', 'category':'general','status':'published',**extra}

def test_public_seed_admin_crud_history_and_no_reseed(client):
    initial=client.get('/api/policies').json()['items']
    assert {p['id'] for p in initial}=={'terms','privacy','preorder'}
    assert client.get('/api/policies?manage=true').status_code==401
    assert client.post('/api/policies',json=payload()).status_code==401
    login(client,'admin')
    p=client.post('/api/policies',json=payload()).json();pid=p['id']
    r=client.put('/api/policies/'+pid,json=payload(expectedVersion=1,body='<script>test</script> Chính sách sửa, hiển thị dưới dạng văn bản.'))
    assert r.status_code==200 and r.json()['version']==2
    assert client.put('/api/policies/'+pid,json=payload(expectedVersion=1)).status_code==409
    assert client.request('DELETE','/api/policies/'+pid,json={'expectedVersion':1}).status_code==409
    assert client.request('DELETE','/api/policies/'+pid,json={'expectedVersion':2}).status_code==200
    history=client.get('/api/policies/'+pid+'/history').json()['items']
    assert [r['action'] for r in history]==['delete','update','create']
    assert history[1]['snapshot']['body'].startswith('<script>')
    # Deleting a seeded policy must never recreate it during subsequent initialization.
    assert client.request('DELETE','/api/policies/terms',json={'expectedVersion':1}).status_code==200
    client.post('/api/auth/logout',json={})
    for _ in range(2):
        assert not {pid,'terms'} & {p['id'] for p in client.get('/api/policies').json()['items']}
    assert client.get('/api/policies/'+pid+'/history').status_code==401

@pytest.mark.parametrize('role',['customer','seller','partner'])
def test_role_guards_and_private_drafts(client,role):
    login(client,'admin');p=client.post('/api/policies',json=payload(status='draft')).json()
    login(client,role)
    assert p['id'] not in [p['id'] for p in client.get('/api/policies').json()['items']]
    assert client.get('/api/policies?manage=true').status_code==403
    assert client.post('/api/policies',json=payload()).status_code==403
    assert client.put('/api/policies/terms',json=payload(expectedVersion=1)).status_code==403
    assert client.request('DELETE','/api/policies/terms',json={'expectedVersion':1}).status_code==403
    assert client.get('/api/policies/terms/history').status_code==403
    assert client.post('/api/policies/'+p['id']+'/suggestions',json={'policyVersion':1,'content':'Góp ý hợp lệ cho bản nháp.'}).status_code==(403 if role=='partner' else 404)

def test_contributions_persist_are_private_paginated_and_admin_replies(client,monkeypatch):
    login(client,'customer')
    a=client.post('/api/policies/terms/suggestions',json={'policyVersion':1,'kind':'question','content':'Xin làm rõ quy trình xử lý thay đổi chính sách.'})
    assert a.status_code==201;sid=a.json()['id']
    assert client.post('/api/policies/terms/suggestions',json={'policyVersion':1,'content':'   '}).status_code==422
    assert client.post('/api/policies/terms/suggestions',json={'policyVersion':1,'content':'Góp ý giả mạo người gửi.','author':'admin-demo'}).status_code==422
    login(client,'seller')
    assert client.get('/api/policies/terms/suggestions').json()['total']==0
    assert client.put('/api/policies/terms/suggestions/'+sid,json={'status':'resolved','reply':'Giả mạo phản hồi'}).status_code==403
    assert client.post('/api/policies/terms/suggestions',json={'policyVersion':1,'content':'Đề xuất bổ sung ví dụ cho người bán.'}).status_code==201
    login(client,'admin')
    d=client.get('/api/policies/terms/suggestions?pageSize=1').json()
    assert d['total']==2 and len(d['items'])==1
    serialized=json.dumps(d)
    assert 'email' not in serialized and 'author' not in serialized and 'password' not in serialized
    assert client.get('/api/policies/terms/suggestions?page=2&pageSize=1').json()['items']
    assert client.get('/api/policies/terms/suggestions?pageSize=100').status_code==422
    assert client.put('/api/policies/privacy/suggestions/'+sid,json={'status':'resolved','reply':'Không đúng chính sách'}).status_code==404
    assert client.put('/api/policies/terms/suggestions/'+sid,json={'status':'resolved','reply':'Cảm ơn, chúng tôi đã ghi nhận và giải thích quy trình.'}).status_code==200
    assert client.put('/api/policies/terms',json=payload(expectedVersion=1)).status_code==200
    login(client,'customer')
    d=client.get('/api/policies/terms/suggestions').json()
    assert d['total']==1 and d['items'][0]['policy_version']==1 and d['items'][0]['reply']
    assert client.post('/api/policies/terms/suggestions',json={'policyVersion':1,'content':'Ý kiến trên phiên bản cũ.'}).status_code==409
    assert client.post('/api/policies/terms/suggestions',json={'policyVersion':2,'content':'Ý kiến trên phiên bản mới.'},headers={'Origin':'https://evil.example'}).status_code==403
    # A second SQLite connection sees persisted content; this is not browser-local state.
    from app.api.v1.routes.auth import database
    with database() as db:
        assert db.execute('SELECT COUNT(*) FROM policy_suggestions').fetchone()[0]==2
        assert db.execute('SELECT version FROM policies WHERE id="terms"').fetchone()[0]==2
