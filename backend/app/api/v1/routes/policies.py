"""Versioned policy content and private, account-owned suggestions (not checkout rules)."""
import json
import uuid
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from .auth import database, current_user, origin_guard

router = APIRouter(prefix='/policies', tags=['Policies'])
SEEDS = [
    ('terms', 'Điều khoản sử dụng', 'Phạm vi và trách nhiệm khi sử dụng PREORA.',
     'PREORA là bản prototype phục vụ học tập và thử nghiệm.\n\nKhách hàng cần đọc giá, MOQ và thời hạn chiến dịch trước khi đặt trước. Checkout và thanh toán hiện là mô phỏng, không thu tiền thật. Không nhập số thẻ hoặc thông tin ngân hàng thật.\n\nNgười bán quản lý sản phẩm và chiến dịch thuộc mình; đối tác chỉ cập nhật lệnh được phân công. Quản trị viên giám sát nền tảng. Dự báo AI chỉ hỗ trợ quyết định; dữ liệu mô phỏng phải được ghi nhãn.', 'general'),
    ('privacy', 'Chính sách quyền riêng tư', 'Dữ liệu tài khoản, mua sắm và quyền truy cập.',
     'Backend lưu tài khoản, mật khẩu đã băm, phiên đăng nhập và thông tin xác thực 2FA khi được bật.\n\nHồ sơ, địa chỉ nhận hàng, giỏ hàng, đơn hàng và tài liệu xác minh được kiểm soát theo tài khoản và vai trò. Nội dung hồ sơ công khai tách khỏi thông tin riêng tư. Cài đặt giao diện có thể được lưu trên trình duyệt.\n\nKhông gửi mật khẩu, OTP hoặc dữ liệu tài chính trong góp ý và hội thoại. Góp ý chính sách chỉ người gửi và quản trị viên xem được. Bản Render Free có lưu trữ tạm và có thể mất dữ liệu sau restart/redeploy.', 'privacy'),
    ('preorder', 'Đặt trước, sản xuất và hoàn tiền', 'Cách theo dõi chiến dịch và giao dịch mô phỏng.',
     'Chỉ đặt trước khi chiến dịch còn nhận đơn. Số lượng hợp lệ được tổng hợp để đối chiếu MOQ.\n\nKhi chiến dịch kết thúc thành công, người bán tạo phương án/lệnh sản xuất và giao đối tác. Tiến độ cùng thời điểm cập nhật được ghi nhận trong hệ thống.\n\nNếu chiến dịch không đạt MOQ, đơn đi qua quy trình hoàn tiền mô phỏng; không có giao dịch tiền thật. Thay đổi kế hoạch cần được thông báo cho khách hàng bị ảnh hưởng.\n\nGóp ý trước sản xuất được giữ lại khi hoàn tất sản xuất. Đánh giá sao sau nhận hàng là loại dữ liệu riêng. Nội dung chính sách không tự thay đổi điều kiện xử lý giao dịch trong code.', 'preorder'),
]


def now():
    return datetime.now(timezone.utc).isoformat()


def init(db):
    # Keep auth.database()'s BEGIN IMMEDIATE; executescript would commit it early.
    schema = '''
    CREATE TABLE IF NOT EXISTS policies (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, summary TEXT NOT NULL, body TEXT NOT NULL,
      category TEXT NOT NULL, status TEXT NOT NULL, version INTEGER NOT NULL,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT);
    CREATE TABLE IF NOT EXISTS policy_revisions (
      id INTEGER PRIMARY KEY AUTOINCREMENT, policy_id TEXT NOT NULL REFERENCES policies(id),
      version INTEGER NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL, at TEXT NOT NULL,
      snapshot TEXT NOT NULL, UNIQUE(policy_id,version));
    CREATE TABLE IF NOT EXISTS policy_suggestions (
      id TEXT PRIMARY KEY, policy_id TEXT NOT NULL REFERENCES policies(id), author TEXT NOT NULL REFERENCES accounts(id),
      policy_version INTEGER NOT NULL, kind TEXT NOT NULL, content TEXT NOT NULL, status TEXT NOT NULL,
      reply TEXT NOT NULL DEFAULT '', reviewer TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS policy_suggestions_lookup ON policy_suggestions(policy_id,created_at);
    '''
    for statement in schema.split(';'):
        if statement.strip():
            db.execute(statement)
    for pid, title, summary, body, category in SEEDS:
        at = now()
        inserted = db.execute('INSERT OR IGNORE INTO policies VALUES(?,?,?,?,?,?,?,?,?,NULL)',
                             (pid, title, summary, body, category, 'published', 1, at, at)).rowcount
        if inserted:
            audit(db, pid, 'system', 'seed')


def record(db, pid):
    row = db.execute('SELECT * FROM policies WHERE id=?', (pid,)).fetchone()
    if row is None:
        raise HTTPException(404, 'Không tìm thấy chính sách.')
    return dict(row)


def audit(db, pid, actor, action):
    p = record(db, pid)
    db.execute('INSERT INTO policy_revisions(policy_id,version,actor,action,at,snapshot) VALUES(?,?,?,?,?,?)',
               (pid, p['version'], actor, action, now(), json.dumps(p, ensure_ascii=False)))


def admin(db, request):
    user = current_user(db, request)
    if user['role'] != 'admin':
        raise HTTPException(403, 'Chỉ quản trị viên được quản lý chính sách.')
    return user


def visible(p):
    return p['status'] == 'published' and p['deleted_at'] is None


def public(p):
    return {k: p[k] for k in ('id', 'title', 'summary', 'body', 'category', 'status', 'version', 'created_at', 'updated_at', 'deleted_at')}


class PolicyBody(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra='forbid')
    title: str = Field(min_length=3, max_length=180)
    summary: str = Field(min_length=3, max_length=500)
    body: str = Field(min_length=20, max_length=30000)
    category: Literal['general', 'privacy', 'preorder', 'production', 'payment', 'community'] = 'general'
    status: Literal['draft', 'published'] = 'published'


class PolicyEdit(PolicyBody):
    expectedVersion: int = Field(ge=1)


class ExpectedVersion(BaseModel):
    model_config = ConfigDict(extra='forbid')
    expectedVersion: int = Field(ge=1)


class Suggestion(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra='forbid')
    content: str = Field(min_length=10, max_length=3000)
    kind: Literal['suggestion', 'question'] = 'suggestion'
    policyVersion: int = Field(ge=1)


class Review(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra='forbid')
    status: Literal['reviewing', 'resolved', 'rejected']
    reply: str = Field(min_length=3, max_length=3000)


@router.get('')
def listing(request: Request, response: Response, manage: bool = False):
    response.headers['Cache-Control'] = 'no-store'
    with database() as db:
        if manage:
            admin(db, request)
        init(db)
        rows = db.execute('SELECT * FROM policies ORDER BY updated_at DESC,id').fetchall()
        return {'items': [public(dict(p)) for p in rows if manage or visible(p)]}


@router.post('', status_code=201, dependencies=[Depends(origin_guard)])
def create(body: PolicyBody, request: Request):
    with database() as db:
        user = admin(db, request)
        init(db)
        pid, at = uuid.uuid4().hex, now()
        db.execute('INSERT INTO policies VALUES(?,?,?,?,?,?,?,?,?,NULL)',
                   (pid, body.title, body.summary, body.body, body.category, body.status, 1, at, at))
        audit(db, pid, user['id'], 'create')
        return public(record(db, pid))


@router.put('/{pid}', dependencies=[Depends(origin_guard)])
def update(pid: str, body: PolicyEdit, request: Request):
    with database() as db:
        user = admin(db, request)
        init(db)
        p = record(db, pid)
        if p['deleted_at'] or p['version'] != body.expectedVersion:
            raise HTTPException(409, 'Chính sách đã thay đổi hoặc bị xóa. Tải lại trước khi chỉnh sửa.')
        db.execute('UPDATE policies SET title=?,summary=?,body=?,category=?,status=?,version=version+1,updated_at=? WHERE id=?',
                   (body.title, body.summary, body.body, body.category, body.status, now(), pid))
        audit(db, pid, user['id'], 'update')
        return public(record(db, pid))


@router.delete('/{pid}', dependencies=[Depends(origin_guard)])
def delete(pid: str, body: ExpectedVersion, request: Request):
    with database() as db:
        user = admin(db, request)
        init(db)
        p = record(db, pid)
        if p['deleted_at'] or p['version'] != body.expectedVersion:
            raise HTTPException(409, 'Chính sách đã thay đổi hoặc bị xóa. Tải lại trước khi xóa.')
        at = now()
        db.execute('UPDATE policies SET deleted_at=?,updated_at=?,version=version+1 WHERE id=?', (at, at, pid))
        audit(db, pid, user['id'], 'delete')
        return {'deleted': True}


@router.get('/{pid}/history')
def history(pid: str, request: Request):
    with database() as db:
        admin(db, request)
        init(db)
        record(db, pid)
        rows = db.execute('SELECT version,actor,action,at,snapshot FROM policy_revisions WHERE policy_id=? ORDER BY version DESC', (pid,)).fetchall()
        return {'items': [{**dict(r), 'snapshot': json.loads(r['snapshot'])} for r in rows]}


@router.get('/{pid}/suggestions')
def suggestions(pid: str, request: Request, response: Response, page: int = Query(1, ge=1), pageSize: int = Query(10, ge=1, le=30)):
    response.headers['Cache-Control'] = 'no-store'
    with database() as db:
        user = current_user(db, request)
        init(db)
        p = record(db, pid)
        if not visible(p) and user['role'] != 'admin':
            raise HTTPException(404, 'Chính sách chưa công bố hoặc đã bị xóa.')
        where, params = 's.policy_id=?', [pid]
        if user['role'] != 'admin':
            where += ' AND s.author=?'
            params.append(user['id'])
        total = db.execute('SELECT COUNT(*) FROM policy_suggestions s WHERE ' + where, params).fetchone()[0]
        rows = db.execute('SELECT s.*,a.name,a.role FROM policy_suggestions s JOIN accounts a ON a.id=s.author WHERE ' + where + ' ORDER BY s.created_at DESC,s.id LIMIT ? OFFSET ?', [*params, pageSize, (page - 1) * pageSize]).fetchall()
        return {'items': [{k: r[k] for k in ('id', 'policy_version', 'kind', 'content', 'status', 'reply', 'created_at', 'updated_at', 'name', 'role')} for r in rows], 'total': total, 'page': page, 'pageSize': pageSize}


@router.post('/{pid}/suggestions', status_code=201, dependencies=[Depends(origin_guard)])
def contribute(pid: str, body: Suggestion, request: Request):
    with database() as db:
        user = current_user(db, request)
        if user['role'] not in ('customer', 'seller'):
            raise HTTPException(403, 'Khách hàng và người bán được gửi góp ý chính sách.')
        init(db)
        p = record(db, pid)
        if not visible(p):
            raise HTTPException(404, 'Chính sách chưa công bố hoặc đã bị xóa.')
        if p['version'] != body.policyVersion:
            raise HTTPException(409, 'Chính sách vừa thay đổi. Tải lại nội dung trước khi góp ý.')
        sid, at = uuid.uuid4().hex, now()
        db.execute('INSERT INTO policy_suggestions(id,policy_id,author,policy_version,kind,content,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)',
                   (sid, pid, user['id'], p['version'], body.kind, body.content, 'new', at, at))
        return {'id': sid, 'status': 'new'}


@router.put('/{pid}/suggestions/{sid}', dependencies=[Depends(origin_guard)])
def review(pid: str, sid: str, body: Review, request: Request):
    with database() as db:
        user = admin(db, request)
        init(db)
        changed = db.execute('UPDATE policy_suggestions SET status=?,reply=?,reviewer=?,updated_at=? WHERE id=? AND policy_id=?',
                             (body.status, body.reply, user['id'], now(), sid, pid)).rowcount
        if not changed:
            raise HTTPException(404, 'Không tìm thấy góp ý thuộc chính sách này.')
        return {'saved': True}
