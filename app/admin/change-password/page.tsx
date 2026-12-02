'use client';

import SiteFooter from '@/components/SiteFooter';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

export default function ChangePasswordPage() {
  const [authenticated, setAuthenticated] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const token = localStorage.getItem('adminToken');
    if (!token) {
      router.push('/admin');
    } else {
      setAuthenticated(true);
    }
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');

    // 验证输入
    if (!currentPassword || !newPassword || !confirmPassword) {
      setError('请填写所有字段');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('新密码和确认密码不匹配');
      return;
    }

    if (newPassword.length < 6) {
      setError('新密码至少需要6个字符');
      return;
    }

    setLoading(true);

    try {
      const token = localStorage.getItem('adminToken');
      const response = await fetch('/api/admin/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });

      const data = await response.json();

      if (response.ok) {
        setMessage('密码修改成功！');
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        
        // 3秒后返回控制台
        setTimeout(() => {
          router.push('/admin/dashboard');
        }, 3000);
      } else {
        setError(data.error || '密码修改失败');
      }
    } catch (error) {
      setError('网络错误，请重试');
    } finally {
      setLoading(false);
    }
  };

  if (!authenticated) {
    return (
      <div 
        className="festival-backdrop min-h-screen flex items-center justify-center"
      >
        <div className="festival-panel rounded-2xl p-8 text-xl font-semibold text-gray-900">
          验证中...
        </div>
      </div>
    );
  }

  return (
    <div 
      className="festival-backdrop min-h-screen p-4"
    >
      <div className="max-w-2xl mx-auto pt-8">
        <div className="festival-panel rounded-2xl p-5 text-gray-900 sm:p-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-bold sm:text-3xl">修改密码</h1>
            <Link
              href="/admin/dashboard"
              className="rounded-xl border border-stone-400 px-4 py-2 hover:bg-white/60"
            >
              返回控制台
            </Link>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <label htmlFor="current-password" className="mb-2 block text-sm font-medium text-gray-700">
                当前密码
              </label>
              <input
                id="current-password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-gray-900"
                placeholder="请输入当前密码"
                disabled={loading}
              />
            </div>

            <div>
              <label htmlFor="new-password" className="mb-2 block text-sm font-medium text-gray-700">
                新密码
              </label>
              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-gray-900"
                placeholder="至少6个字符"
                disabled={loading}
              />
            </div>

            <div>
              <label htmlFor="confirm-password" className="mb-2 block text-sm font-medium text-gray-700">
                确认新密码
              </label>
              <input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full px-4 py-3 border border-gray-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-gray-900"
                placeholder="再次输入新密码"
                disabled={loading}
              />
            </div>

            {error && (
              <p role="alert" className="text-sm font-medium text-red-800">
                {error}
              </p>
            )}

            {message && (
              <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-xl">
                {message}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#743a43] py-3 font-semibold text-white hover:bg-[#633139] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#743a43] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? '修改中...' : '确认修改'}
            </button>
          </form>
        </div>

        <SiteFooter className="mt-8 text-[#f1e4d8]" />
      </div>
    </div>
  );
}
