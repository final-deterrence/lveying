'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Program } from '@/types';
import MarkdownRenderer from '@/components/MarkdownRenderer';
import ProgramPerformersDisplay from '@/components/ProgramPerformersDisplay';
import PerformersEditor from '@/components/PerformersEditor-v3';
import InlineConfirmButton from '@/components/InlineConfirmButton';
import season28Programs from '@/lib/season28-programs.json';

export default function AdminProgramsPage() {
  const [programs, setPrograms] = useState<Program[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [published, setPublished] = useState(false);
  const [currentEnabled, setCurrentEnabled] = useState(true);
  const [savingPublication, setSavingPublication] = useState(false);
  const [savingCurrentMode, setSavingCurrentMode] = useState(false);
  const [publicationError, setPublicationError] = useState('');
  const [importingSchedule, setImportingSchedule] = useState(false);
  const [importNotice, setImportNotice] = useState('');
  const [programActionError, setProgramActionError] = useState('');
  
  // 编辑状态
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editOrder, setEditOrder] = useState(0);
  const [editPerformers, setEditPerformers] = useState<[string | null, string[]][] | null>(null);
  const [editBandName, setEditBandName] = useState<string | null>(null);
  const [editParentId, setEditParentId] = useState('');
  const [editSubOrder, setEditSubOrder] = useState(1);
  
  // 添加新节目状态
  const [showAddForm, setShowAddForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newOrder, setNewOrder] = useState(0);
  const [newPerformers, setNewPerformers] = useState<[string | null, string[]][] | null>(null);
  const [newBandName, setNewBandName] = useState<string | null>(null);
  const [newParentId, setNewParentId] = useState('');
  const [newSubOrder, setNewSubOrder] = useState(1);
  
  const router = useRouter();

  useEffect(() => {
    const token = localStorage.getItem('adminToken');
    if (!token) {
      router.push('/admin');
      return;
    }
    async function fetchPrograms() {
      try {
        const response = await fetch('/api/programs', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (!response.ok) throw new Error('获取节目单失败');
        const data = await response.json();
        if (typeof data.published !== 'boolean') {
          router.replace('/admin');
          return;
        }
        setPrograms(data.programs);
        setPublished(data.published);
        setCurrentEnabled(data.currentEnabled !== false);
      } catch (error) {
        console.error('获取节目单失败:', error);
        setLoadError(true);
      } finally {
        setLoading(false);
      }
    }

    fetchPrograms();
  }, [router]);

  const updatePublication = async () => {
    const token = localStorage.getItem('adminToken');
    if (!token) {
      router.replace('/admin');
      return;
    }

    setSavingPublication(true);
    setPublicationError('');
    try {
      const response = await fetch('/api/admin/programs/publication', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ published: !published }),
      });
      const data = await response.json();
      if (!response.ok) {
        setPublicationError(data.error || '更新发布状态失败，请重试');
        return;
      }
      setPublished(data.published);
    } catch (error) {
      console.error('更新节目单发布状态失败:', error);
      setPublicationError('更新发布状态失败，请重试');
    } finally {
      setSavingPublication(false);
    }
  };

  const updateCurrentMode = async () => {
    const token = localStorage.getItem('adminToken');
    if (!token) { router.replace('/admin'); return; }

    setSavingCurrentMode(true);
    setPublicationError('');
    try {
      const response = await fetch('/api/programs', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ currentEnabled: !currentEnabled }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '更新播出状态失败');
      setCurrentEnabled(data.currentEnabled);
    } catch (error) {
      setPublicationError(error instanceof Error ? error.message : '更新播出状态失败，请重试');
    } finally {
      setSavingCurrentMode(false);
    }
  };

  const importSeason28Programs = async () => {
    const token = localStorage.getItem('adminToken');
    if (!token) { router.replace('/admin'); return; }
    setImportingSchedule(true);
    setImportNotice('');
    setPublicationError('');
    try {
      const response = await fetch('/api/programs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ programs: season28Programs }),
      });
      const data = await response.json();
      if (response.status === 401) { router.replace('/admin'); return; }
      if (!response.ok) throw new Error(data.error || '导入失败');
      setPrograms(data.programs);
      setEditingId(null);
      setShowAddForm(false);
      setImportNotice('已载入本届 ' + data.programs.length + ' 项节目，节目发布状态未更改。');
    } catch (error) {
      setPublicationError(error instanceof Error ? error.message : '导入失败，请重试');
    } finally {
      setImportingSchedule(false);
    }
  };

  // 切换节目完成状态
  const toggleProgramStatus = async (id: string, completed: boolean) => {
    const token = localStorage.getItem('adminToken');
    if (!token) return;

    try {
      const response = await fetch('/api/programs', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ id, completed }),
      });

      if (response.ok) {
        setPrograms(programs.map((p) => (p.id === id ? { ...p, completed } : p)));
      }
    } catch (error) {
      console.error('更新节目状态失败:', error);
    }
  };

  // 开始编辑节目
  const startEdit = (program: Program) => {
    setEditingId(program.id);
    setEditTitle(program.title);
    setEditOrder(program.order);
    setEditPerformers(program.performers || null);
    setEditBandName(program.band_name || null);
    setEditParentId(program.parentId || '');
    setEditSubOrder(program.subOrder || 1);
  };

  // 保存编辑
  const saveEdit = async () => {
    const token = localStorage.getItem('adminToken');
    if (!token || !editingId) return;

    if (!editTitle.trim()) {
      alert('标题不能为空！');
      return;
    }

    setSaving(true);
    try {
      const response = await fetch('/api/programs', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          id: editingId,
          title: editTitle,
          order: editOrder,
          performers: editPerformers,
          band_name: editBandName,
          parentId: editParentId || undefined,
          subOrder: editParentId ? editSubOrder : undefined,
        }),
      });

      if (response.ok) {
        setPrograms(
          programs.map((p) =>
            p.id === editingId
              ? {
                  ...p,
                  title: editTitle,
                  order: editOrder,
                  performers: editPerformers,
                  band_name: editBandName,
                  parentId: editParentId || undefined,
                  subOrder: editParentId ? editSubOrder : undefined,
                }
              : p
          )
        );
        cancelEdit();
        alert('节目已更新！');
      }
    } catch (error) {
      console.error('更新节目失败:', error);
      alert('更新失败，请重试');
    } finally {
      setSaving(false);
    }
  };

  // 取消编辑
  const cancelEdit = () => {
    setEditingId(null);
    setEditTitle('');
    setEditOrder(0);
    setEditPerformers(null);
    setEditBandName(null);
    setEditParentId('');
    setEditSubOrder(1);
  };

  // 添加新节目
  const addProgram = async () => {
    const token = localStorage.getItem('adminToken');
    if (!token) return;

    if (!newTitle.trim()) {
      alert('标题不能为空！');
      return;
    }

    setSaving(true);
    try {
      const response = await fetch('/api/programs/add', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: newTitle,
          order: newOrder,
          performers: newPerformers,
          band_name: newBandName,
          parentId: newParentId || undefined,
          subOrder: newParentId ? newSubOrder : undefined,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        setPrograms([...programs, data.program]);
        cancelAdd();
        alert('节目已添加！');
      }
    } catch (error) {
      console.error('添加节目失败:', error);
      alert('添加失败，请重试');
    } finally {
      setSaving(false);
    }
  };

  // 取消添加
  const cancelAdd = () => {
    setShowAddForm(false);
    setNewTitle('');
    setNewOrder(programs.length + 1);
    setNewPerformers(null);
    setNewBandName(null);
    setNewParentId('');
    setNewSubOrder(1);
  };

  // 删除节目
  const deleteProgram = async (id: string) => {
    const token = localStorage.getItem('adminToken');
    if (!token) return;

    setProgramActionError('');
    try {
      const response = await fetch(`/api/programs?id=${id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.ok) {
        setPrograms(programs.filter((p) => p.id !== id));
      } else throw new Error('删除节目失败，请重试');
    } catch (error) {
      console.error('删除节目失败:', error);
      setProgramActionError(error instanceof Error ? error.message : '删除节目失败，请重试');
    }
  };

  // 获取主节目列表
  const getMainPrograms = () => {
    return programs.filter(p => !p.parentId);
  };

  // 判断节目是否有可展示的演职信息（乐队名或至少一条含姓名的职位）
  const hasPerformerContent = (program: Program) => {
    // Only treat as content when there are performers with non-empty names
    if (!program.performers || program.performers.length === 0) return false;
    return program.performers.some(([_, names]) => Array.isArray(names) && names.some(n => n && n.toString().trim().length > 0));
  };

  const getCleanNames = (program: Program) => {
    if (!program.performers) return [] as string[];
    return program.performers.flatMap(([, names]) => names).filter(name => name && name.toString().trim().length > 0);
  };

  // 获取节目编号
  const getProgramNumber = (program: Program) => {
    if (program.parentId) {
      const parentIndex = programs.findIndex(p => p.id === program.parentId && !p.parentId);
      const mainProgramNumber = parentIndex + 1;
      return `${mainProgramNumber}.${program.subOrder || 1}`;
    } else {
      const mainPrograms = programs.filter(p => !p.parentId);
      const mainIndex = mainPrograms.findIndex(p => p.id === program.id);
      return (mainIndex + 1).toString();
    }
  };

  // 格式化演职人员简短显示
  const formatPerformersShort = (performers?: [string | null, string[]][] | null, band_name?: string | null) => {
    const parts = [];
    
    if (band_name) {
      parts.push(band_name);
    }
    
    if (performers && performers.length > 0) {
      const allNames = performers.flatMap(([, names]) => names).filter(name => name && name.toString().trim().length > 0);
      if (allNames.length > 0) {
        parts.push(allNames.slice(0, 2).join(' ') + (allNames.length > 2 ? '等' : ''));
      }
    }
    
    return parts.join(' - ') || '无';
  };

  const completedCount = programs.filter((p) => p.completed).length;
  const progress = programs.length > 0 ? (completedCount / programs.length) * 100 : 0;

  if (loading) {
    return (
      <div className="festival-backdrop min-h-screen p-6">
        <div className="max-w-6xl mx-auto">
          <div className="text-center py-12">
            <div className="inline-block animate-spin rounded-full h-12 w-12 border-4 border-green-500 border-t-transparent"></div>
            <p className="mt-4 text-[#f1e4d8]">加载节目列表...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="festival-backdrop min-h-screen p-6">
      <div className="max-w-6xl mx-auto">
        {/* 标题和进度 */}
        <div className="mb-8">
          <div className="flex items-center justify-between">
            <h1 className="text-3xl font-bold text-[#f1e4d8]">节目管理</h1>
            <button
              onClick={() => router.push('/admin/dashboard')}
              className="px-4 py-2 bg-gray-500 text-white rounded-lg hover:bg-gray-600 transition-colors"
            >
              返回管理面板
            </button>
          </div>

          {loadError ? (
            <p role="alert" className="mt-4 rounded-xl bg-white p-4 text-red-700">节目单加载失败，请刷新重试。</p>
          ) : (
            <section aria-labelledby="program-publication" className="mt-4 rounded-xl bg-white p-4 shadow-lg sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 id="program-publication" className="text-lg font-semibold text-gray-800">节目单发布</h2>
                  <p role="status" className="mt-1 text-sm text-gray-600">
                    {published ? '已发布，观众可以查看节目单。' : '未发布，观众页面显示「敬请期待」。'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={updatePublication}
                  disabled={savingPublication || saving || (!published && !programs.some(program => !program.parentId))}
                  className={`rounded-lg px-4 py-2 font-medium text-white disabled:opacity-50 ${
                    published ? 'bg-gray-600 hover:bg-gray-700' : 'bg-[#743a43] hover:bg-[#633139]'
                  }`}
                >
                  {savingPublication ? '提交中…' : published ? '撤回节目单' : '发布节目单'}
                </button>
              </div>
              {publicationError && <p role="alert" className="mt-2 text-sm text-red-700">{publicationError}</p>}
            </section>
          )}

          {!loadError && (
            <section aria-labelledby="program-current-mode" className="mt-4 rounded-xl bg-white p-4 shadow-lg sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 id="program-current-mode" className="text-lg font-semibold text-gray-800">当前播出状态</h2>
                  <p role="status" className="mt-1 text-sm text-gray-600">
                    {currentEnabled ? '自动高亮下一项未完成节目。' : '暂无节目正在播出，观众节目单和左侧大屏都不会高亮节目。'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={updateCurrentMode}
                  disabled={savingCurrentMode || saving || savingPublication}
                  className={`rounded-lg px-4 py-2 font-medium text-white disabled:opacity-50 ${
                    currentEnabled ? 'bg-gray-600 hover:bg-gray-700' : 'bg-[#743a43] hover:bg-[#633139]'
                  }`}
                >
                  {savingCurrentMode ? '切换中…' : currentEnabled ? '暂无节目播出' : '恢复自动高亮'}
                </button>
              </div>
            </section>
          )}

          <div className="mt-4 bg-white rounded-xl shadow-lg p-6">
            <div className="flex justify-between items-center mb-4">
              <span className="text-lg font-semibold text-gray-800">
                节目完成进度：{completedCount}/{programs.length}
              </span>
              <span className="text-lg font-bold text-green-600">
                {progress.toFixed(0)}%
              </span>
            </div>
            <div className="w-full bg-gray-200 rounded-full h-3">
              <div
                className="bg-gradient-to-r from-green-500 to-green-600 h-3 rounded-full transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        </div>

        {importNotice && <p role="status" className="mb-4 rounded-xl bg-white p-4 text-green-800 shadow">{importNotice}</p>}
        {programActionError && <p role="alert" className="mb-4 rounded-xl bg-white p-4 text-red-800 shadow">{programActionError}</p>}

        {/* 添加节目按钮 */}
        <div className="mb-6 flex flex-wrap gap-3">
          <button
            onClick={() => {
              setShowAddForm(!showAddForm);
              if (!showAddForm) {
                setNewOrder(programs.length + 1);
              }
            }}
            className="px-6 py-3 bg-green-500 text-white rounded-lg hover:bg-green-600 transition-colors font-semibold shadow-md"
          >
            {showAddForm ? '取消添加' : '+ 添加新节目'}
          </button>
          <InlineConfirmButton onConfirm={importSeason28Programs} disabled={saving || importingSchedule}
            confirmLabel="确认替换并重置进度"
            className="rounded-lg border border-[#f1e6dc] bg-[#f1e6dc] px-5 py-3 font-semibold text-[#34232b] transition-colors hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
            confirmClassName="rounded-lg border border-red-800 bg-red-700 px-5 py-3 font-semibold text-white transition-colors hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50">
            {importingSchedule ? '载入中…' : '批量载入第二十八届节目单'}
          </InlineConfirmButton>
          <p className="self-center text-sm text-gray-100 drop-shadow">导入会替换当前节目单并重置完成状态{published ? '，已发布的观众页面也会立即更新' : ''}。</p>
        </div>

        {/* 添加节目表单 */}
        {showAddForm && (
          <div className="mb-8 bg-white rounded-xl shadow-lg p-6">
            <h2 className="text-xl font-bold text-gray-800 mb-4">添加新节目</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  节目标题 *
                </label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-500 text-gray-800"
                  placeholder="请输入节目标题"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  顺序 *
                </label>
                <input
                  type="number"
                  value={newOrder}
                  onChange={(e) => setNewOrder(parseInt(e.target.value) || 0)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-500 text-gray-800"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  父节目（可选）
                </label>
                <select
                  value={newParentId}
                  onChange={(e) => setNewParentId(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-500 text-gray-800"
                >
                  <option value="">无（主节目）</option>
                  {getMainPrograms().map((program) => (
                    <option key={program.id} value={program.id}>
                      {getProgramNumber(program)}. {program.title}
                    </option>
                  ))}
                </select>
              </div>
              {newParentId && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    子节目序号
                  </label>
                  <input
                    type="number"
                    value={newSubOrder}
                    onChange={(e) => setNewSubOrder(parseInt(e.target.value) || 1)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-green-500 text-gray-800"
                  />
                </div>
              )}
            </div>
            
            <PerformersEditor
              performers={newPerformers}
              band_name={newBandName}
              onUpdate={(performers, band_name) => {
                setNewPerformers(performers);
                setNewBandName(band_name);
              }}
              className="mb-4"
            />
            
            <div className="flex space-x-4">
              <button
                onClick={addProgram}
                disabled={saving}
                className="px-6 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600 transition-colors disabled:opacity-50"
              >
                {saving ? '添加中...' : '确认添加'}
              </button>
              <button
                onClick={cancelAdd}
                className="px-6 py-2 bg-gray-500 text-white rounded-lg hover:bg-gray-600 transition-colors"
              >
                取消
              </button>
            </div>
          </div>
        )}

        {/* 节目列表 */}
        <div className="space-y-4">
          {programs.map((program) => {
            const isSubProgram = !!program.parentId;
            const programNumber = getProgramNumber(program);
            const isEditing = editingId === program.id;
            
            return (
              <div
                key={program.id}
                className={`rounded-xl p-4 transition-all border-2 ${
                  isSubProgram ? 'ml-10 bg-blue-50 border-blue-200' : ''
                } ${
                  program.completed
                    ? 'bg-green-50 border-green-300'
                    : isSubProgram ? 'bg-blue-50 border-blue-200' : 'bg-white border-gray-200'
                }`}
              >
                <div className="flex items-start">
                  {!isSubProgram && (
                    <div className="flex-shrink-0 mr-4">
                      <button
                        onClick={() => toggleProgramStatus(program.id, !program.completed)}
                        className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-lg transition-all ${
                          program.completed
                            ? 'bg-green-500 text-white hover:bg-green-600'
                            : 'bg-gray-300 text-gray-700 hover:bg-gray-400'
                        }`}
                      >
                        {program.completed ? '✓' : programNumber}
                      </button>
                    </div>
                  )}

                  <div className="flex-1 min-w-0">
                    {isEditing ? (
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <input
                            type="text"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-800"
                            placeholder="节目标题"
                          />
                          <input
                            type="number"
                            value={editOrder}
                            onChange={(e) => setEditOrder(parseInt(e.target.value) || 0)}
                            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-800"
                            placeholder="顺序"
                          />
                        </div>
                        <PerformersEditor
                          performers={editPerformers}
                          band_name={editBandName}
                          onUpdate={(performers, band_name) => {
                            setEditPerformers(performers);
                            setEditBandName(band_name);
                          }}
                        />
                      </div>
                    ) : (
                      <>
                        <div className={`text-lg font-semibold ${program.completed ? 'text-green-700' : 'text-gray-800'} min-w-0`}>
                            <MarkdownRenderer content={program.title} className="break-all whitespace-normal" />
                        </div>
                        <p className="text-sm text-gray-600 mt-1">
                          演职人员：{formatPerformersShort(program.performers, program.band_name)} | 顺序：{program.order}
                          {program.parentId && (
                            <span className="ml-2 text-blue-600">
                              (子节目 {program.subOrder})
                            </span>
                          )}
                        </p>
                        
                        {/* 演职人员详细信息 */}
                        {hasPerformerContent(program) && (
                          <div className="mt-3 p-3 bg-gray-50 rounded-lg">
                            <ProgramPerformersDisplay 
                              performers={program.performers} 
                              band_name={program.band_name}
                              className="text-sm"
                            />
                          </div>
                        )}
                      </>
                    )}
                  </div>
                  
                  <div className="flex items-center space-x-2 ml-4">
                    {isSubProgram && (
                      <button
                        onClick={() => toggleProgramStatus(program.id, !program.completed)}
                        className="px-3 py-2 bg-white/70 border border-gray-300 text-gray-800 text-xs rounded-lg hover:bg-white transition-all"
                      >
                        {program.completed ? '✓ 已完成' : '○ 标记完成'}
                      </button>
                    )}
                    
                    {isEditing ? (
                      <>
                        <button
                          onClick={saveEdit}
                          disabled={saving}
                          className="px-4 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600 transition-colors disabled:opacity-50"
                        >
                          {saving ? '保存中...' : '保存'}
                        </button>
                        <button
                          onClick={cancelEdit}
                          className="px-4 py-2 bg-gray-500 text-white rounded-lg hover:bg-gray-600 transition-colors"
                        >
                          取消
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => startEdit(program)}
                          className="px-3 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 transition-colors"
                        >
                          编辑
                        </button>
                        <InlineConfirmButton onConfirm={() => deleteProgram(program.id)}
                          confirmLabel={`确认删除“${program.title}”`}
                          className="rounded-lg bg-red-500 px-3 py-2 text-white transition-colors hover:bg-red-600"
                          confirmClassName="rounded-lg bg-red-800 px-3 py-2 font-semibold text-white transition-colors hover:bg-red-900">
                          删除
                        </InlineConfirmButton>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {programs.length === 0 && (
          <div className="text-center py-12 bg-white rounded-xl shadow-lg">
            <p className="text-gray-600 text-lg">暂无节目，点击上方按钮添加第一个节目吧！</p>
          </div>
        )}
      </div>
    </div>
  );
}
