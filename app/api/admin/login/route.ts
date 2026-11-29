import { NextResponse } from 'next/server';
import { generateToken, JwtConfigurationError } from '@/lib/auth';
import { userManager } from '@/lib/userManager';

export async function POST(request: Request) {
  try {
    const { password } = await request.json();

    if (typeof password !== 'string' || !password) {
      return NextResponse.json(
        { error: '请输入密码' },
        { status: 400 }
      );
    }

    // 使用用户管理器验证admin密码
    const isValid = await userManager.verifyPassword('admin', password);
    
    if (!isValid) {
      return NextResponse.json(
        { error: '密码错误' },
        { status: 401 }
      );
    }

    // 生成 JWT token
    const token = generateToken({ 
      username: 'admin', 
      role: 'admin',
      loginTime: new Date().toISOString()
    });

    return NextResponse.json({ 
      success: true, 
      token,
      message: '登录成功'
    });
  } catch (error) {
    if (error instanceof JwtConfigurationError) {
      console.error(error.message);
      return NextResponse.json({ error: '管理员登录暂不可用，请检查服务端配置' }, { status: 503 });
    }
    console.error('管理员登录失败:', error);
    return NextResponse.json(
      { error: '登录失败，请重试' },
      { status: 500 }
    );
  }
}
