import { Boxes, Grid3x3, Package, RadioTower, ReceiptText, RotateCcw, Store } from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router'
import { dispatch } from '../client/warehouseClient'
import { Logo, useSurface } from '../ui/common'

const NAV = [
  { to: '/admin', label: 'Monitor IoT', icon: RadioTower, end: true },
  { to: '/admin/vendas', label: 'Vendas', icon: ReceiptText, end: false },
  { to: '/admin/estoque', label: 'Estoque', icon: Boxes, end: false },
  { to: '/admin/produtos', label: 'Produtos', icon: Package, end: false },
  { to: '/admin/nichos', label: 'Nichos', icon: Grid3x3, end: false },
]

function ResetDemo() {
  const [confirming, setConfirming] = useState(false)
  if (!confirming) {
    return (
      <button
        type="button"
        className="btn w-full justify-start border-transparent px-2.5 text-muted"
        onClick={() => setConfirming(true)}
      >
        <RotateCcw className="size-4" aria-hidden="true" />
        Restaurar dados
      </button>
    )
  }
  return (
    <div className="flex flex-col gap-2 rounded-[3px] border border-line p-2">
      <p className="text-sm">Apagar pedidos e alterações feitas até agora?</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn" onClick={() => setConfirming(false)}>
          Manter
        </button>
        <button
          type="button"
          className="btn btn-danger"
          onClick={() => {
            void dispatch({ type: 'demo/reset' })
            setConfirming(false)
          }}
        >
          Restaurar
        </button>
      </div>
    </div>
  )
}

export function AdminLayout() {
  useSurface('admin', 'SmartStock | Painel do vendedor')
  return (
    <div className="flex min-h-dvh flex-col lg:flex-row">
      <aside className="flex flex-none flex-col gap-4 border-b border-line bg-surface p-3 lg:sticky lg:top-0 lg:h-dvh lg:w-56 lg:border-b-0 lg:border-r">
        <div className="px-1">
          <Logo />
          <p className="mt-0.5 text-sm text-muted">Painel do vendedor</p>
        </div>
        <nav aria-label="Painel" className="flex gap-1 overflow-x-auto lg:flex-col">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex min-h-10 flex-none items-center gap-2.5 rounded-[3px] px-2.5 text-[0.9375rem] font-medium transition-colors duration-150 ${
                  isActive ? 'bg-raised text-ink' : 'text-muted hover:bg-raised hover:text-ink'
                }`
              }
            >
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto hidden flex-col gap-1 lg:flex">
          <Link to="/" target="_blank" className="btn w-full justify-start border-transparent px-2.5 text-muted">
            <Store className="size-4" aria-hidden="true" />
            Abrir a loja
          </Link>
          <ResetDemo />
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-4 lg:p-6">
        <Outlet />
      </main>
    </div>
  )
}
