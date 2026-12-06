'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { LotteryConfig, LotteryResult } from '@/types';
import * as XLSX from 'xlsx';
import { awards, awardKeys, formatNumber, STAGE_STATE_KEY, STAGE_VIEW_KEY } from '@/lib/lotteryStage';
import { isTicketRange, MAX_TICKET_NUMBER } from '@/public/wujiandao/tickets.mjs';
import InlineConfirmButton from '@/components/InlineConfirmButton';

function TicketBound({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return <label className="block text-sm font-medium text-gray-700 drop-shadow-lg">
    {label}
    <input type="text" inputMode="numeric" value={draft ?? (Number.isSafeInteger(value) ? formatNumber(value) : '')}
      onFocus={e => e.currentTarget.select()}
      onChange={e => {
        const text = e.currentTarget.value;
        setDraft(text);
        onChange(/^\d+$/.test(text) ? Number(text) : NaN);
      }}
      onBlur={() => setDraft(null)}
      className="mt-2 w-full px-4 py-2 backdrop-blur-sm bg-white/50 border border-white/30 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-400 text-gray-800 font-mono tabular-nums" />
  </label>;
}

export default function LotteryConfigPage() {
  const [config, setConfig] = useState<LotteryConfig>({
    minNumber: 1,
    maxNumber: 2000,
    count: 5,
    title: '一等奖',
  });
  const [history, setHistory] = useState<LotteryResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [clearingHistory, setClearingHistory] = useState(false);
  const [historyActionMessage, setHistoryActionMessage] = useState('');
  const [historyActionError, setHistoryActionError] = useState('');
  const router = useRouter();

  useEffect(() => {
    const token = localStorage.getItem('adminToken');
    if (!token) {
      router.push('/admin');
      return;
    }
    fetchConfig();
    fetchHistory();
  }, [router]);

  const fetchConfig = async () => {
    const token = localStorage.getItem('adminToken');
    if (!token) return;

    try {
      const response = await fetch('/api/lottery/config', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await response.json();
      setConfig(data.config);
    } catch (error) {
      console.error('获取抽奖配置失败:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchHistory = async () => {
    const token = localStorage.getItem('adminToken');
    if (!token) return;

    try {
      const response = await fetch('/api/lottery/history', {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await response.json();
      setHistory(data.history || []);
    } catch (error) {
      console.error('获取抽奖历史失败:', error);
    }
  };

  const updateConfig = async () => {
    const token = localStorage.getItem('adminToken');
    if (!token) return;
    if (!isTicketRange(config.minNumber, config.maxNumber)) {
      alert(`票号范围须在 0000 至 ${MAX_TICKET_NUMBER} 之间，最小号码须小于或等于最大号码。`);
      return;
    }

    try {
      const response = await fetch('/api/lottery/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ ...config, count: Math.min(config.count, config.maxNumber - config.minNumber + 1) }),
      });

      if (response.ok) {
        alert('配置已更新！');
      } else {
        const data = await response.json();
        alert(data.error || '更新配置失败');
      }
    } catch (error) {
      console.error('更新配置失败:', error);
    }
  };

  const clearAllHistory = async () => {
    const token = localStorage.getItem('adminToken');
    if (!token) return;

    setClearingHistory(true);
    setHistoryActionMessage('');
    setHistoryActionError('');
    try {
      const response = await fetch('/api/lottery/history', {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (!response.ok) throw new Error('清空抽奖历史失败');
      localStorage.removeItem(STAGE_STATE_KEY);
      localStorage.removeItem(STAGE_VIEW_KEY);
      setHistory([]);
      setHistoryActionMessage('抽奖历史已清空，已打开的导播台会回到开场待命画面。');
    } catch (error) {
      console.error('清空历史失败:', error);
      setHistoryActionError('清空历史失败，请检查登录状态后重试。');
    } finally {
      setClearingHistory(false);
    }
  };

  const exportToExcel = () => {
    if (history.length === 0) {
      alert('暂无抽奖历史数据可导出');
      return;
    }

    try {
      // 准备Excel数据
      const excelData = history.map((result) => {
        const row: any = {
          '奖项': result.title,
          '时间': new Date(result.timestamp).toLocaleString('zh-CN'),
          '数目': result.numbers.length,
          '状态': result.invalidatedAt ? '已作废' : '有效',
          '作废原因': result.invalidReason || '',
          '替补票号': result.replacementNumber == null ? '' : formatNumber(result.replacementNumber),
          '补抽时间': result.replacedAt == null ? '' : new Date(result.replacedAt).toLocaleString('zh-CN'),
        };

        result.numbers.forEach((number, index) => {
          row[`序号${index + 1}`] = formatNumber(number);
        });

        return row;
      });

      // 创建工作簿
      const worksheet = XLSX.utils.json_to_sheet(excelData);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, '抽奖历史');
      
      // 设置表头样式
      const headerRange = XLSX.utils.decode_range(worksheet['!ref'] || 'A1');
      for (let col = headerRange.s.c; col <= headerRange.e.c; col++) {
        const cellAddress = XLSX.utils.encode_cell({ r: 0, c: col });
        if (worksheet[cellAddress]) {
          worksheet[cellAddress].s = {
            font: { bold: true },
            alignment: { horizontal: 'center' }
          };
        }
      }

      // 设置列宽
      const colWidths = [
        { wch: 12 }, // 奖项
        { wch: 20 }, // 时间
        { wch: 8 },  // 数目
        { wch: 10 }, // 状态
        { wch: 32 }, // 作废原因
        { wch: 12 }, // 替补票号
        { wch: 20 }, // 补抽时间
      ];
      
      // 为中奖序号列添加宽度
      const maxNumbers = Math.max(...history.map(h => h.numbers.length));
      for (let i = 0; i < maxNumbers; i++) {
        colWidths.push({ wch: 12 }); // 中奖序号列
      }
      
      worksheet['!cols'] = colWidths;

      // 生成文件名
      const now = new Date();
      const dateStr = now.toISOString().slice(0, 10);
      const timeStr = now.toTimeString().slice(0, 5).replace(':', '');
      const fileName = `抽奖历史_${dateStr}_${timeStr}.xlsx`;

      // 下载文件
      XLSX.writeFile(workbook, fileName);
      
      // 显示成功提示
      alert(`Excel文件已下载: ${fileName}`);
    } catch (error) {
      console.error('导出Excel失败:', error);
      alert('导出Excel文件失败，请重试');
    }
  };

  if (loading) {
    return (
      <div 
        className="festival-backdrop min-h-screen flex items-center justify-center bg-cover bg-center bg-no-repeat"
      >
        <div className="text-xl text-[#f1e4d8]">加载中...</div>
      </div>
    );
  }

  return (
    <div 
      className="festival-backdrop min-h-screen p-4 bg-cover bg-center bg-no-repeat"
    >
      <div className="max-w-6xl mx-auto">
        <div className="festival-panel rounded-2xl p-4 text-gray-900 sm:p-6">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-bold text-gray-800 drop-shadow-lg">抽奖设置</h1>
            <div className="flex flex-wrap gap-2 sm:gap-3">
              <Link
                href="/admin/lottery/display"
                className="px-6 py-2 backdrop-blur-md bg-white/20 border border-white/30 text-gray-800 rounded-xl hover:bg-white/30 transition-all"
              >
                打开抽奖导播台
              </Link>
              <Link
                href="/admin/dashboard"
                className="px-6 py-2 backdrop-blur-md bg-white/20 border border-white/30 text-gray-800 rounded-xl hover:bg-white/30 transition-all"
              >
                返回控制台
              </Link>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 左侧：配置区域 */}
            <div className="space-y-6">
              {/* 抽奖参数配置 */}
              <div className="backdrop-blur-md bg-white/20 border border-white/30 rounded-xl p-6">
                <h2 className="text-xl font-bold text-gray-800 mb-4 drop-shadow-lg">
                  抽奖参数
                </h2>
                <div className="space-y-4">
                  <TicketBound label="最小号码" value={config.minNumber} onChange={minNumber => setConfig({ ...config, minNumber })} />
                  <TicketBound label="最大号码" value={config.maxNumber} onChange={maxNumber => setConfig({ ...config, maxNumber })} />
                  <div className="grid grid-cols-2 gap-3">
                    {awardKeys.map(key => <label key={key} className="text-sm font-medium text-gray-700">
                      {awards[key].title}名额
                      <input type="number" min="1" max="100" value={config.awardCounts?.[key] ?? awards[key].count}
                        onChange={e => setConfig({ ...config, awardCounts: { ...config.awardCounts, [key]: Number(e.target.value) } })}
                        className="mt-2 w-full rounded-lg border border-white/30 bg-white/50 px-4 py-2 text-gray-800" />
                    </label>)}
                  </div>
                  <button
                    onClick={updateConfig}
                    className="w-full py-3 backdrop-blur-md bg-white/20 border border-white/30 text-gray-800 rounded-xl font-semibold hover:bg-white/30 transition-all"
                  >
                    保存配置
                  </button>
                </div>
              </div>

            </div>

            {/* 右侧：抽奖历史 */}
            <div className="backdrop-blur-md bg-white/20 border border-white/30 rounded-xl p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-bold text-gray-800 drop-shadow-lg">抽奖历史</h2>
                <div className="flex gap-2">
                  <button
                    onClick={exportToExcel}
                    className="px-4 py-2 backdrop-blur-md bg-white/20 border border-white/30 text-gray-800 text-sm rounded-lg hover:bg-white/30 transition-all"
                  >
                    导出Excel
                  </button>
                  <InlineConfirmButton onConfirm={clearAllHistory} disabled={clearingHistory}
                    confirmLabel="确认清空并重置号码池" className="rounded-lg border border-white/30 bg-white/20 px-4 py-2 text-sm text-gray-800 transition-all hover:bg-white/30"
                    confirmClassName="rounded-lg border border-red-800 bg-red-700 px-4 py-2 text-sm font-semibold text-white transition-all hover:bg-red-800 disabled:opacity-50">
                    清空历史
                  </InlineConfirmButton>
                </div>
              </div>

              <p className="mb-3 text-xs text-gray-600">清空后历史记录会删除，已用号码将重新加入可抽号码池。</p>
              {historyActionMessage && <p role="status" className="mb-3 text-sm text-emerald-800">{historyActionMessage}</p>}
              {historyActionError && <p role="alert" className="mb-3 text-sm text-red-800">{historyActionError}</p>}

              {history.length === 0 ? (
                <div className="text-center py-12">
                  <div className="text-6xl mb-4 text-gray-500">暂无历史</div>
                  <p className="text-gray-600">暂无抽奖记录</p>
                </div>
              ) : (
                <div className="space-y-3 max-h-[600px] overflow-y-auto">
                  {history.map((result) => (
                    <div
                      key={result.id}
                      className="backdrop-blur-sm bg-white/10 border border-white/20 rounded-lg p-4 hover:bg-white/20 transition-all"
                    >
                      <div className="flex items-start justify-between mb-2">
                        <span className="px-3 py-1 backdrop-blur-md bg-white/30 border border-white/30 text-gray-800 text-sm font-bold rounded-full">
                          {result.title}
                        </span>
                        {result.invalidatedAt && <span className="text-red-700 font-bold">已作废：{result.invalidReason}</span>}
                        {result.replacementNumber != null && <span>替补票号 {formatNumber(result.replacementNumber)}</span>}

                      </div>
                      <div className="flex flex-wrap gap-2 mb-2">
                        {result.numbers.map((num, idx) => (
                          <div
                            key={idx}
                             className="min-w-[4.5rem] px-2 h-11 flex items-center justify-center backdrop-blur-md bg-white/20 border border-white/30 text-gray-800 font-mono text-xl font-bold tabular-nums rounded-lg shadow-lg"
                          >
                            {formatNumber(num)}
                          </div>
                        ))}
                      </div>
                      <p className="text-xs text-gray-600 drop-shadow-lg">
                        {new Date(result.timestamp).toLocaleString('zh-CN')}
                      </p>
                    </div>
                  ))}
                </div>
              )}
              
              {history.length > 0 && (
                <div className="mt-4 pt-4 border-t border-white/20">
                  <p className="text-xs text-gray-600 drop-shadow-md">
                    导出包含中奖状态、作废原因及补零后的号码。
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
