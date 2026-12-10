import { useRef, useState } from 'react';
import './auth.css';

export type AuthUser = {
  id: number;
  username: string;
  avatar?: string | null;
  recovery_question?: string;
};

const API = (import.meta.env.VITE_API_BASE_URL || ((location.hostname === 'localhost' || location.hostname === '127.0.0.1') ? (location.port === '3002' ? location.protocol + '//' + location.hostname + ':8000/api' : '/api') : '/api')).replace(/\/$/, '');

type Mode = 'login' | 'register' | 'recover';

async function request(path: string, body: unknown) {
  const res = await fetch(API + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || '操作失败，请稍后再试');
  return data;
}

/** 把用户选的头像压成 256×256 的 JPEG data URL，避免上传过大 */
function fileToAvatar(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('当前浏览器不支持图片处理');
        const scale = Math.max(size / img.width, size / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      } catch (e) {
        reject(e);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('头像读取失败，请换一张图片'));
    };
    img.src = url;
  });
}

export function AuthScreen({ onAuthed }: { onAuthed: (user: AuthUser, token: string) => void }) {
  const [mode, setMode] = useState<Mode>('login');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // 注册
  const [avatar, setAvatar] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');

  // 找回密码
  const [recoverStep, setRecoverStep] = useState<'ask' | 'reset'>('ask');
  const [recoveredQuestion, setRecoveredQuestion] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newConfirm, setNewConfirm] = useState('');

  const fileRef = useRef<HTMLInputElement>(null);

  const switchMode = (next: Mode) => {
    setMode(next);
    setError('');
    setRecoverStep('ask');
    setRecoveredQuestion('');
  };

  const finish = (data: { token: string; user: AuthUser }) => {
    localStorage.setItem('resonance-auth-token', data.token);
    onAuthed(data.user, data.token);
  };

  const onPickAvatar = async (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('请选择图片文件作为头像');
      return;
    }
    try {
      setAvatar(await fileToAvatar(file));
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : '头像处理失败');
    }
  };

  const submitLogin = async () => {
    setBusy(true);
    setError('');
    try {
      finish(await request('/auth/login', { username: username.trim(), password }));
    } catch (e) {
      setError(e instanceof Error ? e.message : '登录失败');
    } finally {
      setBusy(false);
    }
  };

  const submitRegister = async () => {
    if (username.trim().length < 2) return setError('用户名至少 2 个字符');
    if (!avatar) return setError('请先上传一张头像');
    if (password.length < 6) return setError('密码至少 6 位');
    if (password !== confirm) return setError('两次输入的密码不一致');
    if (!question.trim() || !answer.trim()) return setError('请填写找回密码的问题和答案');
    setBusy(true);
    setError('');
    try {
      finish(await request('/auth/register', {
        username: username.trim(),
        password,
        recovery_question: question.trim(),
        recovery_answer: answer.trim(),
        avatar,
      }));
    } catch (e) {
      setError(e instanceof Error ? e.message : '注册失败');
    } finally {
      setBusy(false);
    }
  };

  const askQuestion = async () => {
    if (!username.trim()) return setError('请先输入用户名');
    setBusy(true);
    setError('');
    try {
      const data = await request('/auth/recover/question', { username: username.trim() });
      setRecoveredQuestion(data.recovery_question);
      setRecoverStep('reset');
    } catch (e) {
      setError(e instanceof Error ? e.message : '没有找到这个用户名');
    } finally {
      setBusy(false);
    }
  };

  const resetPassword = async () => {
    if (!answer.trim()) return setError('请填写答案');
    if (newPassword.length < 6) return setError('新密码至少 6 位');
    if (newPassword !== newConfirm) return setError('两次输入的新密码不一致');
    setBusy(true);
    setError('');
    try {
      await request('/auth/recover/reset', {
        username: username.trim(),
        recovery_answer: answer.trim(),
        new_password: newPassword,
      });
      const data = await request('/auth/login', { username: username.trim(), password: newPassword });
      finish(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : '重置失败');
    } finally {
      setBusy(false);
    }
  };

  const isRegister = mode === 'register';
  const isRecover = mode === 'recover';

  return (
    <main className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          <b>resonance</b>
          <span>共鸣</span>
        </div>
        <p className="auth-sub">和朋友们一起，把每天写成一页日记。</p>

        {!isRecover && (
          <div className="auth-tabs">
            <button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => switchMode('login')}>登录</button>
            <button type="button" className={mode === 'register' ? 'active' : ''} onClick={() => switchMode('register')}>注册</button>
          </div>
        )}

        {isRegister && (
          <>
            <div className="auth-avatar-row">
              <button type="button" className="auth-avatar" onClick={() => fileRef.current?.click()} title="上传头像">
                {avatar ? <img src={avatar} alt="头像预览" /> : <span>＋<br />头像</span>}
              </button>
              <div>
                <b>上传头像</b>
                <p className="auth-hint">点击左侧圆形区域选择图片，会自动裁成正方形。</p>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => { void onPickAvatar(e.target.files?.[0]); e.target.value = ''; }}
              />
            </div>
          </>
        )}

        <label className="auth-field">
          <span>用户名</span>
          <input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="例如：xiaoyu" maxLength={24} autoComplete="username" />
        </label>

        {!isRecover && (
          <label className="auth-field">
            <span>密码</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="至少 6 位" autoComplete={isRegister ? 'new-password' : 'current-password'} />
          </label>
        )}

        {isRegister && (
          <>
            <label className="auth-field">
              <span>再次确认密码</span>
              <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="再输入一次密码" autoComplete="new-password" />
            </label>
            <label className="auth-field">
              <span>找回密码的问题</span>
              <input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="例如：我的第一只宠物叫什么？" maxLength={80} />
            </label>
            <label className="auth-field">
              <span>找回密码的答案</span>
              <input value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="答案不区分大小写" maxLength={80} />
            </label>
          </>
        )}

        {isRecover && recoverStep === 'ask' && (
          <p className="auth-hint auth-recover-hint">输入注册时的用户名，我们会显示你设置的问题。</p>
        )}

        {isRecover && recoverStep === 'reset' && (
          <>
            <div className="auth-question">
              <span>你的问题</span>
              <b>{recoveredQuestion}</b>
            </div>
            <label className="auth-field">
              <span>答案</span>
              <input value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="答案不区分大小写" />
            </label>
            <label className="auth-field">
              <span>新密码</span>
              <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="至少 6 位" autoComplete="new-password" />
            </label>
            <label className="auth-field">
              <span>再次确认新密码</span>
              <input type="password" value={newConfirm} onChange={(e) => setNewConfirm(e.target.value)} placeholder="再输入一次新密码" autoComplete="new-password" />
            </label>
          </>
        )}

        {error && <div className="auth-error">{error}</div>}

        <button
          type="button"
          className="auth-primary"
          disabled={busy}
          onClick={() => {
            if (isRecover) {
              if (recoverStep === 'ask') void askQuestion();
              else void resetPassword();
            } else if (isRegister) void submitRegister();
            else void submitLogin();
          }}
        >
          {busy ? '请稍候…' : isRecover ? (recoverStep === 'ask' ? '下一步' : '重置密码并登录') : isRegister ? '创建账号' : '登录'}
        </button>

        <div className="auth-links">
          {isRecover ? (
            <button type="button" onClick={() => switchMode('login')}>← 返回登录</button>
          ) : (
            <button type="button" onClick={() => switchMode('recover')}>忘记密码？</button>
          )}
        </div>
      </div>
    </main>
  );
}
