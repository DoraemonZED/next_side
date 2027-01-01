import { NextRequest, NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { getResumeContent, saveResumeContent, ResumeConflictError } from '@/lib/resumeContent'

export const dynamic = 'force-dynamic'
const headers = { 'Cache-Control': 'private, no-store' }

export async function GET() {
  if (!(await getSession())) return NextResponse.json({ message: '未授权' }, { status: 401, headers })
  return NextResponse.json(getResumeContent(), { headers })
}

export async function PUT(request: NextRequest) {
  if (!(await getSession())) return NextResponse.json({ message: '未授权' }, { status: 401, headers })
  if (!request.headers.get('content-type')?.includes('application/json')) {
    return NextResponse.json({ message: '请发送结构化表单数据' }, { status: 415, headers })
  }
  try {
    const { content, revision } = await request.json() as { content?: unknown; revision?: unknown }
    return NextResponse.json(saveResumeContent(content, revision), { headers })
  } catch (error) {
    if (error instanceof ResumeConflictError) return NextResponse.json({ message: error.message }, { status: 409, headers })
    // Never echo a database/JSON exception containing private values.
    return NextResponse.json({ message: '无法保存，请检查字段格式或稍后重试' }, { status: 400, headers })
  }
}
