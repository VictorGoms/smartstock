import { Pencil, Plus, Trash2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { dispatch, useWarehouse } from '../client/warehouseClient'
import { centsToInput, formatBRL, parsePriceToCents } from '../domain/format'
import { DEFAULT_MIN_STOCK } from '../domain/seed'
import { availableQty, CATEGORIES, nicheLabel } from '../domain/types'
import type { Category, Product, WarehouseState } from '../domain/types'
import { ProductImage } from '../ui/common'
import { imageFileToDataUrl } from './imageUpload'

interface FormValues {
  title: string
  sku: string
  description: string
  category: Category
  price: string
  listPrice: string
  stock: string
  minStock: string
  binId: string
  image: string
}

const toForm = (product: Product | null): FormValues => ({
  title: product?.title ?? '',
  sku: product?.sku ?? '',
  description: product?.description ?? '',
  category: product?.category ?? CATEGORIES[0],
  price: product ? centsToInput(product.priceCents) : '',
  listPrice: product?.listPriceCents ? centsToInput(product.listPriceCents) : '',
  stock: product ? String(product.stock) : '0',
  minStock: String(product?.minStock ?? DEFAULT_MIN_STOCK),
  binId: product?.binId ?? '',
  image: product?.image ?? '',
})

interface FormProps {
  product: Product | null
  state: WarehouseState
  onClose: () => void
}

function ProductForm({ product, state, onClose }: FormProps) {
  const [values, setValues] = useState(() => toForm(product))
  const [priceError, setPriceError] = useState<string | null>(null)
  const [listPriceError, setListPriceError] = useState<string | null>(null)
  const [stockError, setStockError] = useState<string | null>(null)
  const [minStockError, setMinStockError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) =>
    setValues((previous) => ({ ...previous, [key]: value }))

  const freeBins = state.bins.filter((bin) => {
    const occupant = state.products.find((candidate) => candidate.binId === bin.id)
    return !occupant || occupant.id === product?.id
  })

  async function onImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      set('image', await imageFileToDataUrl(file))
      setFormError(null)
    } catch {
      setFormError('Não foi possível ler essa imagem. Tente um arquivo JPG, PNG ou WEBP.')
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    const priceCents = parsePriceToCents(values.price)
    const listPriceCents = values.listPrice.trim() ? parsePriceToCents(values.listPrice) : null
    const listPriceInvalid = values.listPrice.trim() !== '' && listPriceCents === null
    const stock = /^\d+$/.test(values.stock.trim()) ? Number(values.stock) : null
    const minStock = /^\d+$/.test(values.minStock.trim()) ? Number(values.minStock) : null
    setPriceError(priceCents ? null : 'Use um valor maior que zero, como 54,90.')
    setListPriceError(listPriceInvalid ? 'Use um valor como 79,90 ou deixe em branco.' : null)
    setStockError(stock === null ? 'Use um número inteiro, zero ou maior.' : null)
    setMinStockError(minStock === null ? 'Use um número inteiro, zero ou maior.' : null)
    setFormError(null)
    if (!priceCents || listPriceInvalid || stock === null || minStock === null) return

    setSaving(true)
    const result = await dispatch({
      type: 'product/save',
      product: {
        id: product?.id,
        title: values.title,
        sku: values.sku,
        description: values.description,
        category: values.category,
        priceCents,
        listPriceCents,
        stock,
        minStock,
        binId: values.binId || null,
        image: values.image,
      },
    })
    setSaving(false)
    if (result.ok) onClose()
    else setFormError(result.error)
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 border border-line bg-surface p-4" noValidate>
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-label text-xl font-semibold">{product ? 'Editar produto' : 'Novo produto'}</h2>
        <button type="button" className="btn size-9 min-h-0 p-0" aria-label="Fechar formulário" onClick={onClose}>
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>

      <div className="flex items-center gap-3">
        <ProductImage src={values.image} alt="Foto do produto" className="size-20 flex-none rounded-[3px]" />
        <div className="min-w-0">
          <label className="label" htmlFor="foto">Foto do produto</label>
          <input id="foto" type="file" accept="image/*" className="w-full text-sm" onChange={(event) => void onImage(event)} />
        </div>
      </div>

      <div>
        <label className="label" htmlFor="nome">Nome</label>
        <input id="nome" className="field" value={values.title} onChange={(e) => set('title', e.target.value)} autoFocus />
      </div>

      <div className="grid grid-cols-[2fr_3fr] gap-3">
        <div>
          <label className="label" htmlFor="sku">SKU</label>
          <input id="sku" className="field uppercase" value={values.sku} onChange={(e) => set('sku', e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="categoria">Categoria</label>
          <select id="categoria" className="field" value={values.category} onChange={(e) => set('category', e.target.value as Category)}>
            {CATEGORIES.map((category) => (
              <option key={category}>{category}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="preco">Preço (R$)</label>
          <input
            id="preco"
            className="field"
            inputMode="decimal"
            value={values.price}
            aria-invalid={Boolean(priceError)}
            aria-describedby={priceError ? 'preco-erro' : undefined}
            onChange={(e) => set('price', e.target.value)}
          />
          {priceError && <p id="preco-erro" className="mt-1 text-sm text-danger">{priceError}</p>}
        </div>
        <div>
          <label className="label" htmlFor="preco-anterior">Preço anterior (opcional)</label>
          <input
            id="preco-anterior"
            className="field"
            inputMode="decimal"
            value={values.listPrice}
            aria-invalid={Boolean(listPriceError)}
            aria-describedby={listPriceError ? 'preco-anterior-erro' : undefined}
            onChange={(e) => set('listPrice', e.target.value)}
          />
          {listPriceError && <p id="preco-anterior-erro" className="mt-1 text-sm text-danger">{listPriceError}</p>}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="estoque">Estoque</label>
          <input
            id="estoque"
            className="field"
            inputMode="numeric"
            value={values.stock}
            aria-invalid={Boolean(stockError)}
            aria-describedby={stockError ? 'estoque-erro' : undefined}
            onChange={(e) => set('stock', e.target.value)}
          />
          {stockError && <p id="estoque-erro" className="mt-1 text-sm text-danger">{stockError}</p>}
        </div>
        <div>
          <label className="label" htmlFor="estoque-minimo">Estoque mínimo</label>
          <input
            id="estoque-minimo"
            className="field"
            inputMode="numeric"
            value={values.minStock}
            aria-invalid={Boolean(minStockError)}
            aria-describedby={minStockError ? 'estoque-minimo-erro' : 'estoque-minimo-ajuda'}
            onChange={(e) => set('minStock', e.target.value)}
          />
          {minStockError ? (
            <p id="estoque-minimo-erro" className="mt-1 text-sm text-danger">{minStockError}</p>
          ) : (
            <p id="estoque-minimo-ajuda" className="mt-1 text-sm text-muted">Nele ou abaixo, o LED fica azul.</p>
          )}
        </div>
      </div>

      <div>
        <label className="label" htmlFor="nicho">Nicho</label>
        <select id="nicho" className="field" value={values.binId} onChange={(e) => set('binId', e.target.value)}>
          <option value="">Fora da estante</option>
          {freeBins.map((bin) => (
            <option key={bin.id} value={bin.id}>{nicheLabel(bin)}</option>
          ))}
        </select>
      </div>

      <div>
        <label className="label" htmlFor="descricao">Descrição</label>
        <textarea
          id="descricao"
          className="field"
          rows={3}
          value={values.description}
          onChange={(e) => set('description', e.target.value)}
        />
      </div>

      {!values.binId && (
        <p className="text-sm text-warn">Fora da estante, a compra não acende LED e a separação é manual.</p>
      )}
      {formError && <p className="text-sm text-danger" role="alert">{formError}</p>}

      <button type="submit" className="btn btn-primary" disabled={saving}>
        {saving ? 'Salvando…' : product ? 'Salvar alterações' : 'Criar produto'}
      </button>
    </form>
  )
}

function DeleteAction({ product, onError }: { product: Product; onError: (message: string | null) => void }) {
  const [confirming, setConfirming] = useState(false)

  async function remove() {
    const result = await dispatch({ type: 'product/delete', id: product.id })
    setConfirming(false)
    onError(result.ok ? null : result.error)
  }

  if (confirming) {
    return (
      <span className="inline-flex gap-1">
        <button type="button" className="btn btn-danger min-h-9" onClick={() => void remove()}>Excluir</button>
        <button type="button" className="btn min-h-9" onClick={() => setConfirming(false)}>Manter</button>
      </span>
    )
  }
  return (
    <button
      type="button"
      className="btn size-9 min-h-0 p-0"
      aria-label={`Excluir ${product.title}`}
      onClick={() => setConfirming(true)}
    >
      <Trash2 className="size-4" aria-hidden="true" />
    </button>
  )
}

type Editing = { mode: 'closed' } | { mode: 'new' } | { mode: 'edit'; id: string }

export function ProductsPage() {
  const state = useWarehouse()
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<Editing>({ mode: 'closed' })
  const [listError, setListError] = useState<string | null>(null)

  const rows = useMemo(() => {
    const term = query.trim().toLowerCase()
    return state.products
      .filter((product) => !term || `${product.title} ${product.sku}`.toLowerCase().includes(term))
      .sort((a, b) => (a.binId ?? '~').localeCompare(b.binId ?? '~') || a.title.localeCompare(b.title, 'pt-BR'))
  }, [state.products, query])

  const editedProduct = editing.mode === 'edit' ? (state.products.find((product) => product.id === editing.id) ?? null) : null
  const formKey = editing.mode === 'edit' ? editing.id : editing.mode

  return (
    <div className="mx-auto flex max-w-[96rem] flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-label text-3xl font-semibold tracking-tight">Produtos</h1>
        <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
          <input
            type="search"
            name="busca-produtos"
            className="field max-w-xs"
            placeholder="Buscar por nome ou SKU"
            aria-label="Buscar produtos"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <button type="button" className="btn btn-primary" onClick={() => setEditing({ mode: 'new' })}>
            <Plus className="size-4" aria-hidden="true" />
            Novo produto
          </button>
        </div>
      </div>

      {listError && <p className="border border-danger p-3 text-sm" role="alert">{listError}</p>}

      <div className={`grid items-start gap-4 ${editing.mode === 'closed' ? '' : 'xl:grid-cols-[minmax(0,1fr)_24rem]'}`}>
        <div className="overflow-x-auto border border-line bg-surface">
          <table className="w-full min-w-[48rem] text-left text-[0.9375rem]">
            <thead className="border-b border-line text-sm text-muted">
              <tr>
                <th scope="col" className="px-3 py-2.5 font-medium">Nicho</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Produto</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Categoria</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Preço</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Estoque</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Disponível</th>
                <th scope="col" className="px-3 py-2.5 text-right font-medium">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((product) => {
                const bin = state.bins.find((candidate) => candidate.id === product.binId)
                const available = availableQty(product, state.orders)
                return (
                  <tr key={product.id} className={editedProduct?.id === product.id ? 'bg-raised' : ''}>
                    <td className="code px-3 py-2 text-base">{bin ? nicheLabel(bin) : <span className="font-sans text-sm font-normal text-muted">Fora da estante</span>}</td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-3">
                        <ProductImage src={product.image} alt="" className="size-11 flex-none" />
                        <div className="min-w-0">
                          <p className="font-medium leading-tight">{product.title}</p>
                          <p className="text-sm text-muted">{product.sku}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2 text-muted">{product.category}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatBRL(product.priceCents)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{product.stock}</td>
                    <td
                      className={`px-3 py-2 text-right font-medium tabular-nums ${
                        available === 0 ? 'text-danger' : available <= product.minStock ? 'text-warn' : ''
                      }`}
                    >
                      {available}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          className="btn size-9 min-h-0 p-0"
                          aria-label={`Editar ${product.title}`}
                          onClick={() => setEditing({ mode: 'edit', id: product.id })}
                        >
                          <Pencil className="size-4" aria-hidden="true" />
                        </button>
                        <DeleteAction product={product} onError={setListError} />
                      </div>
                    </td>
                  </tr>
                )
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-muted">
                    {state.products.length === 0 ? 'Nenhum produto cadastrado. Crie o primeiro.' : 'Nenhum produto com essa busca.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {editing.mode !== 'closed' && (
          <div className="xl:sticky xl:top-4">
            <ProductForm key={formKey} product={editedProduct} state={state} onClose={() => setEditing({ mode: 'closed' })} />
          </div>
        )}
      </div>
    </div>
  )
}
