'use client'

import * as React from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Moon, Sun, Monitor, Menu, Database, KeyRound, UserRoundCog } from 'lucide-react'
import { useTheme } from 'next-themes'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/store/useAuthStore'
import { useUIStore } from '@/store/useUIStore'
import { LoginDialog } from '@/components/LoginDialog'

const navItems: { name: string; href: string; standalone?: boolean }[] = [
  { name: '首页', href: '/' },
  { name: '博客', href: '/blog' },
  { name: '大模型学习', href: '/llm-learning/', standalone: true },
  { name: '游戏', href: '/games' },
  { name: '简历', href: '/resume' },
]

interface HeaderProps {
  initialAuthState?: {
    user: { id: number; username: string } | null;
    isAuthenticated: boolean;
  };
}

export function Header({ initialAuthState }: HeaderProps) {
  const pathname = usePathname()
  const { theme, setTheme } = useTheme()
  const [isOpen, setIsOpen] = React.useState(false)
  const [isBackupDialogOpen, setIsBackupDialogOpen] = React.useState(false)
  const [recipientEmail, setRecipientEmail] = React.useState('')
  const [isBackingUp, setIsBackingUp] = React.useState(false)
  const [accountAction, setAccountAction] = React.useState<'username' | 'password' | null>(null)
  const [accountUsername, setAccountUsername] = React.useState('')
  const [currentPassword, setCurrentPassword] = React.useState('')
  const [newPassword, setNewPassword] = React.useState('')
  const [isUpdatingAccount, setIsUpdatingAccount] = React.useState(false)
  const { user, isAuthenticated, logout, checkAuth, setUser } = useAuthStore()
  const { showConfirm, showToast } = useUIStore()
  const [isMounted, setIsMounted] = React.useState(false)

  // 组件挂载后，完全使用 store 状态（实时更新）
  // 首次渲染时使用 initialAuthState 确保 SSR 和客户端一致
  const displayUser = isMounted ? user : (initialAuthState?.user || user)
  const displayIsAuthenticated = isMounted ? isAuthenticated : (initialAuthState?.isAuthenticated ?? isAuthenticated)
  // Keep the first client render identical to the server. next-themes restores
  // the saved preference before hydration, so reading it too early causes a
  // hydration mismatch on the theme controls.
  const activeTheme = isMounted ? (theme || 'dark') : 'dark'

  // 组件挂载后标记为已挂载，之后完全使用 store 状态
  React.useEffect(() => {
    const frame = requestAnimationFrame(() => setIsMounted(true))
    return () => cancelAnimationFrame(frame)
  }, [])

  // 同步服务端状态到 store（仅在首次加载时）
  React.useLayoutEffect(() => {
    if (initialAuthState && !isMounted) {
      setUser(initialAuthState.user)
    }
  }, [initialAuthState, setUser, isMounted])

  React.useEffect(() => {
    // Keep an active authenticated session alive with a periodic server-side refresh.
    if (!isAuthenticated) return
    void checkAuth()
    const refreshInterval = window.setInterval(() => {
      if (!document.hidden) void checkAuth()
    }, 30 * 60 * 1000)
    return () => window.clearInterval(refreshInterval)
  }, [checkAuth, isAuthenticated])

  const handleBackup = async () => {
    if (!recipientEmail) {
      showToast('请输入接收邮箱地址', 'error')
      return
    }

    // 简单的邮箱格式验证
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(recipientEmail)) {
      showToast('请输入有效的邮箱地址', 'error')
      return
    }

    setIsBackingUp(true)
    try {
      const response = await fetch('/api/backup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          recipientEmail,
        }),
      })

      const data = await response.json()

      if (response.ok) {
        showToast(`数据库已发送${data.fileSize ? ` · ${data.fileSize}` : ''}`, 'success')
        setIsBackupDialogOpen(false)
        setRecipientEmail('')
      } else {
        showToast(data.message || '备份失败', 'error')
      }
    } catch (error) {
      console.error('备份错误:', error)
      showToast(`备份失败: ${error instanceof Error ? error.message : '网络错误'}`, 'error')
    } finally {
      setIsBackingUp(false)
    }
  }

  const confirmDatabaseEmail = () => {
    showConfirm({
      title: '发送数据库到邮箱？',
      message: `将把当前的 db.sqlite3 数据库文件作为附件发送到 ${recipientEmail}。发送后请妥善保管该文件。`,
      onConfirm: () => void handleBackup(),
    })
  }

  const openAccountDialog = (action: 'username' | 'password') => {
    setAccountAction(action)
    setAccountUsername(displayUser?.username || '')
    setCurrentPassword('')
    setNewPassword('')
  }

  const updateAccount = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!accountAction) return
    setIsUpdatingAccount(true)
    try {
      const response = await fetch('/api/auth/account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: accountAction,
          currentPassword,
          ...(accountAction === 'username' ? { username: accountUsername } : { newPassword }),
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        showToast(data.message || '更新失败', 'error')
        return
      }
      if (data.user) setUser(data.user)
      await checkAuth()
      showToast(data.message, 'success')
      setAccountAction(null)
    } catch {
      showToast('网络错误，请稍后重试', 'error')
    } finally {
      setIsUpdatingAccount(false)
    }
  }

  return (
    <header className="site-header sticky top-0 z-50 w-full">
      <div className="site-header__inner flex h-16 items-center justify-between">
        {/* Mobile Menu & Logo */}
        <div className="flex items-center gap-4">
          <Sheet open={isOpen} onOpenChange={setIsOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="md:hidden">
                <Menu className="h-5 w-5" />
                <span className="sr-only">打开菜单</span>
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-[240px] sm:w-[300px]">
              <SheetHeader>
                <SheetTitle className="text-left text-primary font-bold">AWEI 导航</SheetTitle>
              </SheetHeader>
              <nav className="flex flex-col gap-4 mt-8">
                {navItems.map((item) => {
                  const NavLink = item.standalone ? 'a' : Link
                  return <NavLink
                    key={item.href}
                    href={item.href}
                    onClick={() => setIsOpen(false)}
                    className={cn(
                      'text-lg font-medium transition-colors hover:text-primary p-2 rounded-md',
                      (item.href === '/' ? pathname === '/' : pathname.startsWith(item.href)) ? 'bg-primary/10 text-primary' : 'text-muted-foreground'
                    )}
                  >
                    {item.name}
                  </NavLink>
                })}
              </nav>
            </SheetContent>
          </Sheet>
          
          <Link href="/" className="site-header__brand flex items-center space-x-2">
            <span><Image src="/favicon.svg" alt="AWEI" width={29} height={29} /></span><b>AWEI<i> / DIGITAL LAB</i></b>
          </Link>

          {/* Desktop Nav */}
          <nav className="hidden md:flex items-center space-x-4 lg:space-x-6 text-sm font-medium ml-3 lg:ml-4">
            {navItems.map((item) => {
              const NavLink = item.standalone ? 'a' : Link
              return <NavLink
                key={item.href}
                href={item.href}
                className={cn(
                  'site-header__link transition-colors relative py-1 whitespace-nowrap',
                  (item.href === '/' ? pathname === '/' : pathname.startsWith(item.href)) 
                    ? 'text-foreground after:absolute after:bottom-0 after:left-0 after:h-0.5 after:w-full after:bg-primary' 
                    : 'text-muted-foreground'
                )}
              >
                {item.name}
              </NavLink>
            })}
          </nav>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-2 sm:gap-4">
          <div className="theme-switch" data-theme={activeTheme} role="radiogroup" aria-label="主题选择">
            <button type="button" role="radio" aria-checked={activeTheme === 'dark'} title="深色" onClick={() => setTheme('dark')}>
              <Moon className="h-3.5 w-3.5" /><span className="sr-only">深色</span>
            </button>
            <button type="button" role="radio" aria-checked={activeTheme === 'system'} title="自动" onClick={() => setTheme('system')}>
              <Monitor className="h-3.5 w-3.5" /><span className="sr-only">自动跟随系统</span>
            </button>
            <button type="button" role="radio" aria-checked={activeTheme === 'light'} title="浅色" onClick={() => setTheme('light')}>
              <Sun className="h-3.5 w-3.5" /><span className="sr-only">浅色</span>
            </button>
          </div>

          {/* User Avatar & Login Dialog */}
          {displayIsAuthenticated ? (
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" className="header-identity" aria-label="打开用户菜单">
                  <Avatar className="header-identity__avatar">
                    <AvatarFallback className="header-identity__fallback">
                      <span>{displayUser?.username?.slice(0, 2).toUpperCase() || 'AW'}</span>
                    </AvatarFallback>
                  </Avatar>
                  <span className="header-identity__copy">
                    <strong>{displayUser?.username || 'Awei'}</strong>
                    <small>WORKSPACE</small>
                  </span>
                  <i className="header-identity__status" aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <div className="flex items-center justify-start gap-2 p-2">
                  <div className="flex flex-col space-y-1 leading-none">
                    <p className="font-medium">{displayUser?.username}</p>
                    <p className="text-sm text-muted-foreground">管理员</p>
                  </div>
                </div>
                <DropdownMenuItem onSelect={(event) => { event.preventDefault(); openAccountDialog('username') }}>
                  <UserRoundCog className="mr-2 h-4 w-4" />
                  <span>修改用户名</span>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={(event) => { event.preventDefault(); openAccountDialog('password') }}>
                  <KeyRound className="mr-2 h-4 w-4" />
                  <span>修改密码</span>
                </DropdownMenuItem>
                <Dialog open={isBackupDialogOpen} onOpenChange={setIsBackupDialogOpen}>
                  <DialogTrigger asChild>
                    <DropdownMenuItem onSelect={(e) => {
                      e.preventDefault()
                      setIsBackupDialogOpen(true)
                    }}>
                      <Database className="mr-2 h-4 w-4" />
                      <span>发送数据库到邮箱</span>
                    </DropdownMenuItem>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>发送数据库</DialogTitle>
                      <DialogDescription>
                        系统将把当前的 SQLite 数据库文件作为附件发送到指定邮箱。
                      </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                      <div className="space-y-2">
                        <Label htmlFor="recipient-email">接收邮箱 *</Label>
                        <Input
                          id="recipient-email"
                          type="email"
                          placeholder="your-email@example.com"
                          value={recipientEmail}
                          onChange={(e) => setRecipientEmail(e.target.value)}
                          disabled={isBackingUp}
                        />
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button
                        variant="outline"
                        onClick={() => {
                          setIsBackupDialogOpen(false)
                          setRecipientEmail('')
                        }}
                        disabled={isBackingUp}
                      >
                        取消
                      </Button>
                      <Button
                        onClick={confirmDatabaseEmail}
                        disabled={isBackingUp || !recipientEmail}
                      >
                        {isBackingUp ? '发送中...' : '发送数据库'}
                      </Button>
                    </div>
                  </DialogContent>
                </Dialog>
                <Dialog open={accountAction !== null} onOpenChange={(open) => !open && setAccountAction(null)}>
                  <DialogContent className="sm:max-w-[425px]">
                    <DialogHeader>
                      <DialogTitle>{accountAction === 'username' ? '修改用户名' : '修改密码'}</DialogTitle>
                      <DialogDescription>为保障账户安全，请先验证当前密码。</DialogDescription>
                    </DialogHeader>
                    <form className="grid gap-4 py-2" onSubmit={updateAccount}>
                      {accountAction === 'username' ? (
                        <div className="grid gap-2">
                          <Label htmlFor="account-username">新用户名</Label>
                          <Input id="account-username" value={accountUsername} onChange={(event) => setAccountUsername(event.target.value)} autoComplete="username" required disabled={isUpdatingAccount} />
                          <p className="text-xs text-muted-foreground">3–32 位，可使用字母、数字、点、横线和下划线。</p>
                        </div>
                      ) : (
                        <div className="grid gap-2">
                          <Label htmlFor="new-password">新密码</Label>
                          <Input id="new-password" type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} autoComplete="new-password" minLength={8} required disabled={isUpdatingAccount} />
                          <p className="text-xs text-muted-foreground">请设置至少 8 位的新密码。</p>
                        </div>
                      )}
                      <div className="grid gap-2">
                        <Label htmlFor="current-password">当前密码</Label>
                        <Input id="current-password" type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} autoComplete="current-password" required disabled={isUpdatingAccount} />
                      </div>
                      <div className="flex justify-end gap-2 pt-2">
                        <Button type="button" variant="outline" onClick={() => setAccountAction(null)} disabled={isUpdatingAccount}>取消</Button>
                        <Button type="submit" disabled={isUpdatingAccount}>{isUpdatingAccount ? '保存中...' : '保存修改'}</Button>
                      </div>
                    </form>
                  </DialogContent>
                </Dialog>
                <DropdownMenuItem onClick={() => logout()} className="text-red-500 focus:text-red-500">
                  退出登录
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <LoginDialog />
          )}
        </div>
      </div>
    </header>
  )
}
