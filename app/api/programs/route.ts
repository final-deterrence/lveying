import { NextResponse } from 'next/server';
import { verifyToken, getTokenFromRequest } from '@/lib/auth';
import { dataStore } from '@/lib/dataStore';

export const dynamic = 'force-dynamic';

// 验证管理员权限的中间件
function verifyAdmin(request: Request) {
  const token = getTokenFromRequest(request);
  if (!token) {
    return null;
  }
  return verifyToken(token);
}

// GET - 获取节目单
export async function GET(request: Request) {
  try {
    const isAdmin = verifyAdmin(request)?.role === 'admin';
    const programs = dataStore.getHierarchicalPrograms(!isAdmin);
    const currentEnabled = dataStore.isProgramCurrentEnabled();
    const currentProgramId = currentEnabled ? programs.find(program => !program.completed)?.id ?? null : null;
    return NextResponse.json(
      isAdmin ? {
        programs,
        published: dataStore.isProgramSchedulePublished(),
        currentProgramId,
        currentEnabled,
      } : programs.length > 0 ? { programs, currentProgramId, currentEnabled } : { programs },
      { headers: { 'Cache-Control': 'no-store', Vary: 'Authorization' } },
    );
  } catch (error) {
    return NextResponse.json(
      { error: '获取节目单失败' },
      { status: 500 }
    );
  }
}

// POST - 更新节目单（需要管理员权限）
export async function POST(request: Request) {
  try {
    const user = verifyAdmin(request);
    if (!user) {
      return NextResponse.json(
        { error: '未授权' },
        { status: 401 }
      );
    }

    const { programs } = await request.json();
    dataStore.updatePrograms(programs);

    return NextResponse.json({ success: true, programs });
  } catch (error) {
    return NextResponse.json(
      { error: '更新节目单失败' },
      { status: 500 }
    );
  }
}

// PATCH - 更新完成状态或当前节目显示（需要管理员权限）
export async function PATCH(request: Request) {
  try {
    if (verifyAdmin(request)?.role !== 'admin') {
      return NextResponse.json(
        { error: '未授权' },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return NextResponse.json({ error: '节目状态参数错误' }, { status: 400 });
    }
    if (typeof body.currentEnabled === 'boolean') {
      dataStore.setProgramCurrentEnabled(body.currentEnabled);
      return NextResponse.json({
        success: true,
        currentEnabled: body.currentEnabled,
      }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (typeof body.id !== 'string' || !body.id || typeof body.completed !== 'boolean') {
      return NextResponse.json({ error: '节目状态参数错误' }, { status: 400 });
    }
    dataStore.updateProgramStatus(body.id, body.completed);

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: '更新节目状态失败' },
      { status: 500 }
    );
  }
}

// PUT - 更新节目信息（需要管理员权限）
export async function PUT(request: Request) {
  try {
    const user = verifyAdmin(request);
    if (!user) {
      return NextResponse.json(
        { error: '未授权' },
        { status: 401 }
      );
    }

    const { id, title, performers, band_name, order, parentId, subOrder } = await request.json();
    
    if (!id) {
      return NextResponse.json(
        { error: '节目ID不能为空' },
        { status: 400 }
      );
    }

    // 如果提供了基本信息，更新基本信息
    if (title !== undefined && order !== undefined) {
      dataStore.updateProgramDetails(id, title, order, performers, band_name, parentId, subOrder);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: '更新节目信息失败' },
      { status: 500 }
    );
  }
}

// DELETE - 删除节目（需要管理员权限）
export async function DELETE(request: Request) {
  try {
    const user = verifyAdmin(request);
    if (!user) {
      return NextResponse.json(
        { error: '未授权' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    
    if (!id) {
      return NextResponse.json(
        { error: '节目ID不能为空' },
        { status: 400 }
      );
    }

    dataStore.deleteProgram(id);

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json(
      { error: '删除节目失败' },
      { status: 500 }
    );
  }
}
