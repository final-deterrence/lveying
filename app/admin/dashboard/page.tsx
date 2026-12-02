'use client';

import SiteFooter from '@/components/SiteFooter';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

const cardClass = 'festival-panel rounded-2xl p-5 transition-colors hover:bg-[#fff7ef] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#f1e6dc] sm:p-7';

export default function AdminDashboard() {
  const [authenticated, setAuthenticated] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const token = localStorage.getItem('adminToken');
    if (!token) {
      router.push('/admin');
    } else {
      setAuthenticated(true);
    }
  }, [router]);

  const handleLogout = () => {
    localStorage.removeItem('adminToken');
    router.push('/admin');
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
      <div className="mx-auto max-w-6xl text-gray-900">
        <div className="festival-panel mb-6 rounded-2xl p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-bold sm:text-3xl">
              管理员控制台
            </h1>
            <button
              onClick={handleLogout}
              className="rounded-xl border border-stone-400 px-4 py-2 hover:bg-white/60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              退出登录
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5">
          <Link href="/admin/homepage"
            className={cardClass}>
            <h2 className="mb-2 text-xl font-semibold sm:text-2xl">首页内容</h2>
            <p className="text-gray-700 drop-shadow-md">发布 B 站宣传片和公众号文章</p>
          </Link>
          <Link
            href="/admin/programs"
            className={cardClass}
          >
            <h2 className="mb-2 text-xl font-semibold sm:text-2xl">节目管理</h2>
            <p className="text-gray-700 drop-shadow-md">管理节目单和节目进度</p>
          </Link>

          <Link
            href="/admin/danmaku"
            className={cardClass}
          >
            <h2 className="mb-2 text-xl font-semibold sm:text-2xl">弹幕管理</h2>
            <p className="text-gray-700 drop-shadow-md">查看和管理用户弹幕</p>
          </Link>

          <Link
            href="/admin/lottery/config"
            className={cardClass}
          >
            <h2 className="mb-2 text-xl font-semibold sm:text-2xl">抽奖设置</h2>
            <p className="text-gray-700 drop-shadow-md">配置抽奖参数和查看历史</p>
          </Link>

          <Link
            href="/admin/change-password"
            className={cardClass}
          >
            <h2 className="mb-2 text-xl font-semibold sm:text-2xl">修改密码</h2>
            <p className="text-gray-700 drop-shadow-md">更改管理员登录密码</p>
          </Link>

          <a
            href="/admin/lottery/display"
            target="_blank"
            rel="noopener noreferrer"
            className={cardClass}
          >
            <h2 className="mb-2 text-xl font-semibold sm:text-2xl">抽奖大屏</h2>
            <p className="text-gray-700 drop-shadow-md">全屏抽奖界面（新窗口）</p>
          </a>

          <a
            href="/display/programs"
            target="_blank"
            rel="noopener noreferrer"
            className={cardClass}
          >
            <h2 className="mb-2 text-xl font-semibold sm:text-2xl">左屏节目单</h2>
            <p className="text-gray-700 drop-shadow-md">显示已发布节目单和当前进度</p>
          </a>

          <a
            href="/display"
            target="_blank"
            rel="noopener noreferrer"
            className={cardClass}
          >
            <h2 className="mb-2 text-xl font-semibold sm:text-2xl">右屏实时弹幕</h2>
            <p className="text-gray-700 drop-shadow-md">全屏显示已通过审核的弹幕</p>
          </a>

          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className={cardClass}
          >
            <h2 className="mb-2 text-xl font-semibold sm:text-2xl">预览观众端</h2>
            <p className="text-gray-700 drop-shadow-md">查看用户看到的页面</p>
          </a>
        </div>
        
        <SiteFooter className="mt-8 text-[#f1e4d8] drop-shadow-md" />
      </div>
    </div>
  );
}
