from collections.abc import Iterator
from datetime import datetime, date, timezone, timedelta
import os, hashlib, asyncio, subprocess, tempfile
from pathlib import Path
from io import BytesIO
import secrets, shutil, json
from typing import Annotated
from fastapi import Depends, FastAPI, UploadFile, File, Form, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import Response
from pydantic import BaseModel
from PIL import Image, ImageOps, UnidentifiedImageError
from pillow_heif import register_heif_opener
from sqlalchemy import create_engine, String, Integer, DateTime, Date, Text, ForeignKey, Float, func, text
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker
from sqlalchemy.pool import NullPool

register_heif_opener(thumbnails=False)

# Diary dates use Beijing time even when the hosting server uses UTC.
DIARY_TIMEZONE = timezone(timedelta(hours=8))
def diary_day(now: datetime | None = None) -> date:
    return (now or datetime.now(timezone.utc)).astimezone(DIARY_TIMEZONE).date()

def utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)

def utc_timestamp(value: datetime) -> str:
    # Historical SQLite rows are naive UTC; do not reinterpret them as server local time.
    aware = value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value
    return aware.astimezone(timezone.utc).isoformat().replace('+00:00', 'Z')

ROOT = Path(os.environ.get('PLOG_DATA_DIR', str(Path(__file__).resolve().parent)))
ROOT.mkdir(parents=True, exist_ok=True)
UPLOADS = ROOT / "uploads"
UPLOADS.mkdir(exist_ok=True)
engine = create_engine(f"sqlite:///{ROOT / 'plog.db'}", connect_args={"check_same_thread": False, "timeout": 5}, poolclass=NullPool)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


def get_db() -> Iterator[Session]:
    with SessionLocal() as session:
        yield session


DatabaseSession = Annotated[Session, Depends(get_db)]

class Base(DeclarativeBase): pass
class Group(Base):
    __tablename__ = 'groups'
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    invite_code: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    collection_time: Mapped[str] = mapped_column(String(5), default='00:00')
    owner_member_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)
class Member(Base):
    __tablename__ = 'members'
    id: Mapped[int] = mapped_column(primary_key=True)
    group_id: Mapped[int] = mapped_column(ForeignKey('groups.id'))
    user_id: Mapped[int | None] = mapped_column(ForeignKey('users.id'), nullable=True, default=None, index=True)
    nickname: Mapped[str] = mapped_column(String(80))
    avatar: Mapped[str | None] = mapped_column(Text, nullable=True, default=None)
    recovery_hash: Mapped[str | None] = mapped_column(String(64), nullable=True, default=None)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)
class User(Base):
    __tablename__ = 'users'
    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(Text)
    avatar: Mapped[str | None] = mapped_column(Text, nullable=True, default=None)
    recovery_question: Mapped[str] = mapped_column(Text)
    recovery_answer_hash: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)


class AuthSession(Base):
    __tablename__ = 'auth_sessions'
    token: Mapped[str] = mapped_column(String(80), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey('users.id'), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)


class Archive(Base):
    __tablename__ = 'archives'
    id: Mapped[str] = mapped_column(String(100), primary_key=True)
    group_id: Mapped[int] = mapped_column(ForeignKey('groups.id'))
    date: Mapped[str] = mapped_column(String(20))
    payload: Mapped[str] = mapped_column(Text)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)

class Moment(Base):
    __tablename__ = 'moments'
    id: Mapped[int] = mapped_column(primary_key=True)
    group_id: Mapped[int] = mapped_column(ForeignKey('groups.id'))
    member_id: Mapped[int] = mapped_column(ForeignKey('members.id'))
    kind: Mapped[str] = mapped_column(String(10))
    media_url: Mapped[str] = mapped_column(String(300))
    caption: Mapped[str] = mapped_column(Text, default='')
    duration: Mapped[int | None] = mapped_column(Integer, nullable=True)
    trim_start: Mapped[float] = mapped_column(Float, default=0.0)
    day: Mapped[date] = mapped_column(Date, default=diary_day)
    withdrawn: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utc_now)

Base.metadata.create_all(engine)
try:
    with engine.begin() as conn:
        cols=[row[1] for row in conn.execute(text('PRAGMA table_info(members)'))]
        if 'avatar' not in cols: conn.execute(text('ALTER TABLE members ADD COLUMN avatar TEXT'))
        if 'recovery_hash' not in cols: conn.execute(text('ALTER TABLE members ADD COLUMN recovery_hash VARCHAR(64)'))
        if 'user_id' not in cols: conn.execute(text('ALTER TABLE members ADD COLUMN user_id INTEGER'))
        mcols=[row[1] for row in conn.execute(text('PRAGMA table_info(moments)'))]
        if 'trim_start' not in mcols: conn.execute(text('ALTER TABLE moments ADD COLUMN trim_start FLOAT DEFAULT 0'))
except Exception:
    pass
with engine.begin() as conn:
    try: conn.execute(text('ALTER TABLE groups ADD COLUMN owner_member_id INTEGER'))
    except Exception: pass
    try: conn.execute(text('UPDATE groups SET owner_member_id=(SELECT MIN(id) FROM members WHERE members.group_id=groups.id) WHERE owner_member_id IS NULL'))
    except Exception: pass
app = FastAPI(title='一页共同日记 API')
@app.middleware('http')
async def fresh_application(request, call_next):
    response = await call_next(request)
    if request.url.path in ('/', '/index.html', '/sw.js') or request.url.path.startswith('/api/'):
        response.headers['Cache-Control'] = 'no-store'
    return response
app.add_middleware(CORSMiddleware, allow_origins=['*'], allow_methods=['*'], allow_headers=['*'])
app.mount('/uploads', StaticFiles(directory=UPLOADS), name='uploads')

class GroupCreate(BaseModel): name: str; nickname: str | None = None
class MemberCreate(BaseModel):
    nickname: str
    recovery_code: str | None = None
class MemberUpdate(BaseModel): nickname: str | None = None; avatar: str | None = None

class RegisterPayload(BaseModel):
    username: str
    password: str
    recovery_question: str
    recovery_answer: str
    avatar: str | None = None

class LoginPayload(BaseModel):
    username: str
    password: str

class RecoverQuestionPayload(BaseModel):
    username: str

class RecoverResetPayload(BaseModel):
    username: str
    recovery_answer: str
    new_password: str

class ClaimPayload(BaseModel):
    member_id: int

class ProfilePayload(BaseModel):
    username: str | None = None
    avatar: str | None = None
class SettingsUpdate(BaseModel): collection_time: str
class DeleteAccountPayload(BaseModel):
    password: str


PBKDF2_ROUNDS = 200_000


def hash_secret(value: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac('sha256', value.encode('utf-8'), bytes.fromhex(salt), PBKDF2_ROUNDS).hex()
    return f'pbkdf2${salt}${digest}'


def verify_secret(value: str, stored: str) -> bool:
    try:
        algo, salt, digest = stored.split('$', 2)
        if algo != 'pbkdf2':
            return False
        calc = hashlib.pbkdf2_hmac('sha256', value.encode('utf-8'), bytes.fromhex(salt), PBKDF2_ROUNDS).hex()
        return secrets.compare_digest(calc, digest)
    except Exception:
        return False


def auth_user(db, authorization: str | None):
    if not isinstance(authorization, str) or not authorization:
        return None
    parts = authorization.split(None, 1)
    if len(parts) != 2 or parts[0].lower() != 'bearer':
        return None
    session = db.get(AuthSession, parts[1].strip())
    return db.get(User, session.user_id) if session else None


def user_public(user: User) -> dict:
    return {'id': user.id, 'username': user.username, 'avatar': user.avatar, 'recovery_question': user.recovery_question}


def issue_token(db, user: User) -> str:
    token = secrets.token_urlsafe(32)
    db.add(AuthSession(token=token, user_id=user.id))
    db.commit()
    return token


@app.post('/api/auth/register')
def register(payload: RegisterPayload, db: DatabaseSession):
    username = payload.username.strip()
    if not (2 <= len(username) <= 24):
        raise HTTPException(400, '用户名需要 2～24 个字符')
    if db.query(User).filter(func.lower(User.username) == username.lower()).first():
        raise HTTPException(409, '这个用户名已经被注册了（不区分大小写）')
    if len(payload.password) < 6:
        raise HTTPException(400, '密码至少 6 位')
    question = payload.recovery_question.strip()
    answer = payload.recovery_answer.strip()
    if not question or not answer:
        raise HTTPException(400, '请填写找回密码的问题和答案')
    avatar = payload.avatar or ''
    if avatar and (not avatar.startswith('data:image/') or len(avatar) > 400_000):
        raise HTTPException(400, '头像格式不正确或太大')
    user = User(username=username, password_hash=hash_secret(payload.password),
                avatar=avatar or None, recovery_question=question,
                recovery_answer_hash=hash_secret(answer.lower()))
    db.add(user)
    db.commit()
    db.refresh(user)
    return {'token': issue_token(db, user), 'user': user_public(user)}


@app.post('/api/auth/login')
def login(payload: LoginPayload, db: DatabaseSession):
    user = db.query(User).filter_by(username=payload.username.strip()).first()
    if not user or not verify_secret(payload.password, user.password_hash):
        raise HTTPException(401, '用户名或密码不正确')
    return {'token': issue_token(db, user), 'user': user_public(user)}


@app.get('/api/auth/groups')
def my_groups(db: DatabaseSession, authorization: str | None = Header(None)):
    user = auth_user(db, authorization)
    if not user:
        raise HTTPException(401, '请先登录')
    rows = db.query(Member, Group).join(Group, Member.group_id == Group.id).filter(Member.user_id == user.id).all()
    result = []
    for member, group in rows:
        last = db.query(func.max(Moment.created_at)).filter(Moment.group_id == group.id, Moment.withdrawn == 0).scalar()
        count = db.query(func.count(Member.id)).filter(Member.group_id == group.id).scalar()
        result.append({
            'id': group.id,
            'name': group.name,
            'invite_code': group.invite_code,
            'collection_time': group.collection_time,
            'owner_member_id': group.owner_member_id,
            'member_id': member.id,
            'nickname': member.nickname,
            'member_count': count,
            'last_at': last.isoformat() if last else None,
        })
    result.sort(key=lambda item: item['last_at'] or '', reverse=True)
    return result


@app.get('/api/auth/me')
def me(db: DatabaseSession, authorization: str | None = Header(None)):
    user = auth_user(db, authorization)
    if not user:
        raise HTTPException(401, '请先登录')
    return user_public(user)


@app.post('/api/auth/recover/question')
def recover_question(payload: RecoverQuestionPayload, db: DatabaseSession):
    user = db.query(User).filter_by(username=payload.username.strip()).first()
    if not user:
        raise HTTPException(404, '没有找到这个用户名')
    return {'username': user.username, 'recovery_question': user.recovery_question}


@app.post('/api/auth/recover/reset')
def recover_reset(payload: RecoverResetPayload, db: DatabaseSession):
    user = db.query(User).filter_by(username=payload.username.strip()).first()
    if not user:
        raise HTTPException(404, '没有找到这个用户名')
    if not verify_secret(payload.recovery_answer.strip().lower(), user.recovery_answer_hash):
        raise HTTPException(403, '答案不正确')
    if len(payload.new_password) < 6:
        raise HTTPException(400, '新密码至少 6 位')
    user.password_hash = hash_secret(payload.new_password)
    db.query(AuthSession).filter_by(user_id=user.id).delete()
    db.commit()
    return {'ok': True}


@app.post('/api/auth/claim')
def claim_member(payload: ClaimPayload, db: DatabaseSession, authorization: str | None = Header(None)):
    user = auth_user(db, authorization)
    if not user:
        raise HTTPException(401, '请先登录')
    member = db.get(Member, payload.member_id)
    if not member:
        raise HTTPException(404, '成员不存在')
    if member.user_id and member.user_id != user.id:
        raise HTTPException(409, '这个成员已属于其他账号')
    member.user_id = user.id
    member.nickname = user.username
    member.avatar = user.avatar
    db.commit()
    return {'id': member.id, 'nickname': member.nickname, 'avatar': member.avatar}


@app.patch('/api/auth/profile')
def update_profile(payload: ProfilePayload, db: DatabaseSession, authorization: str | None = Header(None)):
    user = auth_user(db, authorization)
    if not user:
        raise HTTPException(401, '请先登录')
    if payload.username is not None:
        username = payload.username.strip()
        if not (2 <= len(username) <= 24):
            raise HTTPException(400, '用户名需要 2～24 个字符')
        other = db.query(User).filter(func.lower(User.username) == username.lower(), User.id != user.id).first()
        if other:
            raise HTTPException(409, '这个用户名已经被注册了')
        user.username = username
    if payload.avatar is not None:
        avatar = payload.avatar
        if avatar and len(avatar) > 400_000:
            raise HTTPException(400, '头像太大')
        if avatar and not avatar.startswith('data:image/') and len(avatar) > 16:
            raise HTTPException(400, '头像格式不正确')
        user.avatar = avatar or None
    db.query(Member).filter_by(user_id=user.id).update(
        {'nickname': user.username, 'avatar': user.avatar}, synchronize_session=False)
    db.commit()
    db.refresh(user)
    return user_public(user)


@app.post('/api/auth/logout')
def logout(db: DatabaseSession, authorization: str | None = Header(None)):
    if authorization:
        parts = authorization.split(None, 1)
        if len(parts) == 2 and parts[0].lower() == 'bearer':
            db.query(AuthSession).filter_by(token=parts[1].strip()).delete()
            db.commit()
    return {'ok': True}


@app.delete('/api/auth/account')
def delete_account(payload: DeleteAccountPayload, db: DatabaseSession, authorization: str | None = Header(None)):
    user = auth_user(db, authorization)
    if not user:
        raise HTTPException(401, '请先登录')
    if not verify_secret(payload.password, user.password_hash):
        raise HTTPException(401, '密码不正确')
    members = db.query(Member).filter_by(user_id=user.id).all()
    deleted_groups = 0
    anonymized = 0
    media_urls: set[str] = set()
    for m in members:
        group = db.get(Group, m.group_id)
        if not group:
            db.delete(m)
            continue
        others = [x for x in db.query(Member).filter(Member.group_id == group.id, Member.id != m.id).all() if not (x.user_id is None and x.nickname == '已注销用户')]
        if not others:
            # 只有本人参与的小组：整组内容一并删除
            for a in db.query(Archive).filter_by(group_id=group.id).all():
                db.delete(a)
            for mm in db.query(Moment).filter_by(group_id=group.id).all():
                if mm.media_url:
                    media_urls.add(mm.media_url)
                db.delete(mm)
            for gm in db.query(Member).filter_by(group_id=group.id).all():
                db.delete(gm)
            db.delete(group)
            deleted_groups += 1
        else:
            # 还有其他成员：小组保留，组长转交，本人身份匿名化
            if group.owner_member_id == m.id:
                group.owner_member_id = min(others, key=lambda x: x.id).id
            m.user_id = None
            m.nickname = '已注销用户'
            m.avatar = None
            m.recovery_hash = None
            anonymized += 1
    db.query(AuthSession).filter_by(user_id=user.id).delete()
    db.delete(user)
    db.commit()
    for url in media_urls:
        try:
            p = UPLOADS / os.path.basename(url)
            if p.exists():
                p.unlink()
        except OSError:
            pass
    return {'ok': True, 'deleted_groups': deleted_groups, 'anonymized_members': anonymized}


@app.get('/api/groups/{group_id}/archives')
def list_archives(group_id: int, db: DatabaseSession, include_deleted: bool=False):
    q=db.query(Archive).filter_by(group_id=group_id)
    if not include_deleted: q=q.filter(Archive.deleted_at.is_(None))
    return [{'id':a.id,'date':a.date,'payload':json.loads(a.payload),'deleted_at':utc_timestamp(a.deleted_at) if a.deleted_at else None} for a in q.order_by(Archive.created_at.desc()).all()]

@app.post('/api/groups/{group_id}/archives')
def save_archive(group_id: int, payload: dict, db: DatabaseSession):
    g=db.get(Group,group_id)
    if not g: raise HTTPException(404,'小组不存在')
    a=db.get(Archive,payload.get('id')) or Archive(id=payload.get('id'),group_id=group_id,date=payload.get('date',''),payload=json.dumps(payload,ensure_ascii=False))
    a.group_id=group_id; a.date=payload.get('date',''); a.payload=json.dumps(payload,ensure_ascii=False); a.deleted_at=None; db.add(a); db.commit(); return {'ok':True,'id':a.id}

@app.delete('/api/archives/{archive_id}')
def delete_archive(archive_id: str, requester_id: int, db: DatabaseSession):
    a=db.get(Archive,archive_id); g=db.get(Group,a.group_id) if a else None
    if not a: raise HTTPException(404,'归档不存在')
    if not g or requester_id!=g.owner_member_id: raise HTTPException(403,'只有创建者可以删除归档')
    a.deleted_at=utc_now(); db.commit(); return {'ok':True}

@app.patch('/api/archives/{archive_id}/restore')
def restore_archive(archive_id: str, requester_id: int, db: DatabaseSession):
    a=db.get(Archive,archive_id); g=db.get(Group,a.group_id) if a else None
    if not a: raise HTTPException(404,'归档不存在')
    if not g or requester_id!=g.owner_member_id: raise HTTPException(403,'只有创建者可以恢复归档')
    a.deleted_at=None; db.commit(); return {'ok':True}

@app.delete('/api/groups/{group_id}/archives/trash')
def empty_archive_trash(group_id: int, requester_id: int, db: DatabaseSession):
    g=db.get(Group,group_id)
    if not g or requester_id!=g.owner_member_id: raise HTTPException(403,'只有创建者可以清空回收站')
    db.query(Archive).filter_by(group_id=group_id).filter(Archive.deleted_at.is_not(None)).delete(synchronize_session=False); db.commit(); return {'ok':True}

@app.get('/api/health')
def health(): return {'ok': True}

@app.get('/api/lan-invite-origin')
def lan_invite_origin():
    return {'origin': os.environ.get('PLOG_INVITE_ORIGIN')}
@app.post('/api/groups')
def create_group(payload: GroupCreate, db: DatabaseSession, authorization: str | None = Header(None)):
    user = auth_user(db, authorization)
    g=Group(name=payload.name, invite_code=secrets.token_urlsafe(6)[:8].upper()); db.add(g); db.commit(); db.refresh(g)
    nickname = (user.username if user else (payload.nickname or '你')).strip()[:30] or '你'
    m=Member(group_id=g.id,nickname=nickname,avatar=(user.avatar if user else None),user_id=(user.id if user else None)); db.add(m); db.commit(); g.owner_member_id=m.id; db.commit(); return {'id':g.id,'name':g.name,'invite_code':g.invite_code,'collection_time':g.collection_time,'owner_member_id':m.id}
@app.get('/api/groups/by-invite/{code}')
def find_group(code: str, db: DatabaseSession):
    g=db.query(Group).filter_by(invite_code=code.upper()).first()
    if not g: raise HTTPException(404,'小组不存在')
    return {'id':g.id,'name':g.name,'invite_code':g.invite_code,'collection_time':g.collection_time,'owner_member_id':g.owner_member_id}
@app.post('/api/groups/{group_id}/invite')
def create_invite(group_id: int, db: DatabaseSession):
    g=db.get(Group, group_id)
    if not g: raise HTTPException(404,'小组不存在')
    return {'group_id':g.id,'invite_code':g.invite_code}

@app.get('/api/groups/{group_id}/settings')
def get_settings(group_id: int, db: DatabaseSession):
    g=db.get(Group, group_id)
    if not g: raise HTTPException(404,'小组不存在')
    return {'collection_time':g.collection_time}

@app.post('/api/groups/{group_id}/members')
def add_member(group_id: int, payload: MemberCreate, db: DatabaseSession, authorization: str | None = Header(None)):
    if not db.get(Group,group_id): raise HTTPException(404,'小组不存在')
    user = auth_user(db, authorization)
    if user:
        m = db.query(Member).filter_by(group_id=group_id, user_id=user.id).first()
        if not m:
            m = Member(group_id=group_id, nickname=user.username, avatar=user.avatar, user_id=user.id)
            db.add(m)
            db.commit()
            db.refresh(m)
        else:
            m.nickname = user.username
            m.avatar = user.avatar
            db.commit()
        return {'id': m.id, 'nickname': m.nickname, 'avatar': m.avatar}

    if payload.recovery_code:
        digest=hashlib.sha256(payload.recovery_code.strip().upper().encode()).hexdigest()
        m=db.query(Member).filter_by(group_id=group_id,recovery_hash=digest).first()
        if not m: raise HTTPException(403,'识别码不正确或成员已被移除，请勿重复创建成员')
        return {'id':m.id,'nickname':m.nickname,'avatar':m.avatar,'recovery_code':payload.recovery_code.strip().upper()}
    code=secrets.token_hex(12).upper()
    m=Member(group_id=group_id,nickname=payload.nickname,recovery_hash=hashlib.sha256(code.encode()).hexdigest()); db.add(m); db.commit(); db.refresh(m)
    return {'id':m.id,'nickname':m.nickname,'avatar':m.avatar,'recovery_code':code}
@app.post('/api/groups/{group_id}/leave')
def leave_group(group_id: int, db: DatabaseSession, authorization: str | None = Header(None)):
    user = auth_user(db, authorization)
    if not user:
        raise HTTPException(401, '请先登录')
    g = db.get(Group, group_id)
    if not g:
        raise HTTPException(404, '小组不存在')
    members = db.query(Member).filter_by(group_id=group_id, user_id=user.id).all()
    if not members:
        raise HTTPException(404, '你不在这个小组中')
    if any(g.owner_member_id == m.id for m in members):
        raise HTTPException(403, '组长不能退出小组')
    for m in members:
        db.delete(m)
    db.commit()
    return {'ok': True, 'group_id': group_id}

@app.post('/api/video/to-mp4')
async def video_to_mp4(db: DatabaseSession, authorization: str | None = Header(None), file: UploadFile = File(...)):
    user = auth_user(db, authorization)
    if not user:
        raise HTTPException(401, '请先登录')
    data = await file.read()
    if not data:
        raise HTTPException(400, '视频为空')
    if len(data) > 100 * 1024 * 1024:
        raise HTTPException(413, '视频文件过大')
    if (file.content_type or '').split(';')[0].lower() == 'video/mp4' or (file.filename or '').lower().endswith('.mp4'):
        return Response(content=data, media_type='video/mp4', headers={'Cache-Control': 'no-store'})
    with tempfile.TemporaryDirectory() as td:
        src = Path(td) / 'input.webm'
        dst = Path(td) / 'output.mp4'
        src.write_bytes(data)
        try:
            proc = await asyncio.to_thread(
                subprocess.run,
                ['ffmpeg', '-y', '-i', str(src), '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '28',
                 '-pix_fmt', 'yuv420p', '-an', '-threads', '2', '-movflags', '+faststart', str(dst)],
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=180,
            )
        except FileNotFoundError:
            raise HTTPException(503, '服务器缺少视频转换组件，请稍后重试')
        except subprocess.TimeoutExpired:
            raise HTTPException(504, '视频转换超时，请稍后重试')
        if proc.returncode != 0 or not dst.exists() or dst.stat().st_size == 0:
            raise HTTPException(500, '视频转换失败，请稍后重试')
        out = dst.read_bytes()
    return Response(content=out, media_type='video/mp4', headers={'Cache-Control': 'no-store'})

@app.delete('/api/members/{member_id}')
def remove_member(member_id: int, requester_id: int, db: DatabaseSession):
    m=db.get(Member, member_id)
    if not m: raise HTTPException(404,'成员不存在')
    g=db.get(Group, m.group_id)
    if not g or g.owner_member_id != requester_id: raise HTTPException(403,'只有创建者可以移出成员')
    if member_id == g.owner_member_id: raise HTTPException(400,'创建者不能移出自己')
    db.delete(m); db.commit(); return {'ok':True,'member_id':member_id}

@app.patch('/api/members/{member_id}')
def update_member(member_id: int, payload: MemberUpdate, db: DatabaseSession):
    m=db.get(Member, member_id)
    if not m: raise HTTPException(404,'成员不存在')
    if payload.nickname is not None:
        name=payload.nickname.strip()[:30]
        if not name: raise HTTPException(400,'昵称不能为空')
        m.nickname=name
    if payload.avatar is not None: m.avatar=payload.avatar
    db.commit(); return {'id':m.id,'nickname':m.nickname,'avatar':m.avatar}
@app.get('/api/groups/{group_id}')
def group_detail(group_id: int, db: DatabaseSession):
    g=db.get(Group,group_id)
    if not g: raise HTTPException(404,'小组不存在')
    members=db.query(Member).filter_by(group_id=group_id).all(); return {'id':g.id,'name':g.name,'invite_code':g.invite_code,'collection_time':g.collection_time,'owner_member_id':g.owner_member_id,'members':[{'id':m.id,'nickname':m.nickname,'avatar':m.avatar} for m in members]}
@app.patch('/api/groups/{group_id}/settings')
def update_settings(group_id: int, payload: SettingsUpdate, db: DatabaseSession):
    if len(payload.collection_time)!=5 or payload.collection_time[2]!=':': raise HTTPException(400,'时间格式应为 HH:MM')
    g=db.get(Group,group_id)
    if not g: raise HTTPException(404,'小组不存在')
    g.collection_time=payload.collection_time; db.commit(); return {'collection_time':g.collection_time}
@app.post('/api/groups/{group_id}/moments')
def upload_moment(group_id: int, db: DatabaseSession, member_id: int=Form(...), caption: str=Form(''), file: UploadFile=File(...), duration: int|None=Form(None), trim_start: float=Form(0)):
    group=db.get(Group,group_id); member=db.get(Member,member_id)
    if not group or not member or member.group_id != group_id: raise HTTPException(404,'小组或成员不存在')
    is_video=(file.content_type or '').startswith('video/')
    if is_video and (duration is None or duration < 1 or duration > 300): raise HTTPException(400,'视频时长不合法')
    try: _ts=float(trim_start or 0)
    except (TypeError, ValueError): _ts=0.0
    trim_start=max(0.0, min(_ts, max(0.0, float(duration or 5)-0.5)))
    ext = Path(file.filename or '').suffix.lower() or ('.mp4' if is_video else '.jpg')
    image_data = None
    if not is_video and (ext in {'.heic', '.heif'} or file.content_type in {'image/heic', 'image/heif'}):
        if file.size is not None and file.size > 40 * 1024 * 1024:
            raise HTTPException(413, '图片超过 40MB，请选择较小的图片')
        try:
            with Image.open(file.file) as image:
                if image.format != 'HEIF':
                    raise UnidentifiedImageError('Expected a HEIF image')
                image = ImageOps.exif_transpose(image)
                image.thumbnail((1600, 1600))
                with BytesIO() as buffer:
                    image.convert('RGB').save(buffer, format='JPEG', quality=82)
                    image_data = buffer.getvalue()
        except (OSError, ValueError, Image.DecompressionBombError) as error:
            raise HTTPException(422, '无法读取这张 HEIC 照片，请尝试用相册导出为 JPEG') from error
        ext = '.jpg'
    name = f'{secrets.token_hex(12)}{ext}'
    target = UPLOADS / name
    if image_data is not None:
        target.write_bytes(image_data)
    else:
        with target.open('wb') as out:
            shutil.copyfileobj(file.file, out)
    m=Moment(group_id=group_id,member_id=member_id,kind='video' if is_video else 'image',media_url=f'/uploads/{name}',caption=caption,duration=duration,trim_start=trim_start,day=diary_day()); db.add(m); db.commit(); db.refresh(m)
    return {'id':m.id,'kind':m.kind,'media_url':m.media_url,'caption':m.caption,'duration':m.duration,'trim_start':m.trim_start,'day':str(m.day),'created_at':utc_timestamp(m.created_at)}
@app.get('/api/groups/{group_id}/moments')
def list_moments(group_id: int, db: DatabaseSession, day: date|None=None):
    q=db.query(Moment).filter_by(group_id=group_id,withdrawn=0); items=q.filter_by(day=day or diary_day()).order_by(Moment.created_at).all(); return [{'id':m.id,'member_id':m.member_id,'kind':m.kind,'media_url':m.media_url,'caption':m.caption,'duration':m.duration,'trim_start':m.trim_start,'created_at':utc_timestamp(m.created_at)} for m in items]
@app.patch('/api/groups/{group_id}/moments/clear')
def clear_group_moments(group_id: int, requester_id: int, db: DatabaseSession, day: date|None=None):
    g=db.get(Group, group_id)
    if not g: raise HTTPException(404,'小组不存在')
    q=db.query(Moment).filter_by(group_id=group_id, withdrawn=0)
    if day is not None:
        q=q.filter_by(day=day)
    if requester_id != g.owner_member_id:
        q=q.filter_by(member_id=requester_id)
    count=q.update({Moment.withdrawn:1}, synchronize_session=False); db.commit()
    return {'ok':True,'count':count}
@app.patch('/api/moments/{moment_id}/withdraw')
def withdraw(moment_id: int, requester_id: int, db: DatabaseSession):
    m=db.get(Moment,moment_id)
    if not m: raise HTTPException(404,'记录不存在')
    g=db.get(Group,m.group_id)
    if not g or (requester_id != g.owner_member_id and requester_id != m.member_id): raise HTTPException(403,'只能撤回自己的记录，创建者可以撤回全部记录')
    m.withdrawn=1; db.commit(); return {'ok':True}

# 生活拼贴（可选 AI 生成接口，未配置 Key 时前端回退到本地 Canvas）
try:
    from collage_api import router as collage_router
    app.include_router(collage_router)
except Exception:
    pass

# Register after API routes so the built frontend shares the API origin.
FRONTEND = Path(__file__).resolve().parent.parent / 'dist'
if FRONTEND.is_dir():
    app.mount('/', StaticFiles(directory=FRONTEND, html=True), name='resonance-web')
