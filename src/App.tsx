import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { AdminLayout } from './admin/AdminLayout'
import { MonitorPage } from './admin/MonitorPage'
import { NichesPage } from './admin/NichesPage'
import { ProductsPage } from './admin/ProductsPage'
import { SalesPage } from './admin/SalesPage'
import { StockPage } from './admin/StockPage'
import { CartPage } from './shop/CartPage'
import { CheckoutPage } from './shop/CheckoutPage'
import { HomePage } from './shop/HomePage'
import { OrderPage } from './shop/OrderPage'
import { OrdersPage } from './shop/OrdersPage'
import { ProductPage } from './shop/ProductPage'
import { SearchPage } from './shop/SearchPage'
import { ShopLayout } from './shop/ShopLayout'

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<ShopLayout />}>
          <Route index element={<HomePage />} />
          <Route path="busca" element={<SearchPage />} />
          <Route path="produto/:id" element={<ProductPage />} />
          <Route path="carrinho" element={<CartPage />} />
          <Route path="checkout" element={<CheckoutPage />} />
          <Route path="pedidos" element={<OrdersPage />} />
          <Route path="pedidos/:id" element={<OrderPage />} />
        </Route>
        <Route path="admin" element={<AdminLayout />}>
          <Route index element={<MonitorPage />} />
          <Route path="vendas" element={<SalesPage />} />
          <Route path="estoque" element={<StockPage />} />
          <Route path="produtos" element={<ProductsPage />} />
          <Route path="nichos" element={<NichesPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
