import { useMemo, useState } from 'react'
import { useListMenuItemsQuery } from '../restaurantApi'
import { useUpdateMenuItemRecipeMutation } from '../restaurantWorkflowApi'
import { useListInventoryItemsQuery } from '../../inventory/inventoryApi'

const unitsFor = (item) => {
  const nativeUnit = item?.unit
  const density = Number(item?.densityGramsPerMl?.$numberDecimal || item?.densityGramsPerMl || 0)
  if (['G', 'KG'].includes(nativeUnit)) return density > 0 ? ['G', 'KG', 'ML', 'LITER', 'TEASPOON', 'TABLESPOON', 'CUP'] : ['G', 'KG']
  if (['ML', 'LITER'].includes(nativeUnit)) return density > 0 ? ['ML', 'LITER', 'G', 'KG'] : ['ML', 'LITER']
  if (['PIECE', 'DOZEN'].includes(nativeUnit)) return ['PIECE', 'DOZEN']
  return nativeUnit ? [nativeUnit] : []
}

const recipeValue = (value) => value?.$numberDecimal || value || ''

export default function RecipeManagementPage() {
  const { data: menuData, isLoading: menusLoading } = useListMenuItemsQuery()
  const { data: inventoryData, isLoading: inventoryLoading } = useListInventoryItemsQuery({ page: 1, limit: 100, isActive: true })
  const [update, state] = useUpdateMenuItemRecipeMutation()
  const [menuId, setMenuId] = useState('')
  const [recipe, setRecipe] = useState([])
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const menus = menuData?.data?.menuItems || []
  const ingredients = useMemo(() => inventoryData?.data?.items || [], [inventoryData])
  const ingredientMap = useMemo(() => new Map(ingredients.map((item) => [String(item._id), item])), [ingredients])

  const selectMenu = (id) => {
    setMenuId(id); setMessage(''); setError('')
    const item = menus.find((entry) => entry._id === id)
    setRecipe((item?.recipe || []).map((line) => {
      const inventoryItem = line.inventoryItem?._id || line.inventoryItem
      const inventory = ingredientMap.get(String(inventoryItem))
      const supported = unitsFor(inventory)
      return { ...line, inventoryItem, quantity: recipeValue(line.quantity), unit: supported.includes(line.unit) ? line.unit : supported[0] || line.unit }
    }))
  }

  const changeIngredient = (index, inventoryItem) => setRecipe((current) => current.map((line, lineIndex) => {
    if (lineIndex !== index) return line
    const supported = unitsFor(ingredientMap.get(String(inventoryItem)))
    return { ...line, inventoryItem, unit: supported[0] || '' }
  }))

  const add = () => {
    const first = ingredients[0]
    setRecipe((current) => [...current, { inventoryItem: first?._id || '', quantity: '', unit: first ? unitsFor(first)[0] : '', wasteFactor: 0 }])
  }

  const save = async () => {
    setMessage(''); setError('')
    try {
      await update({ id: menuId, recipe: recipe.map(({ inventoryItem, quantity, unit, wasteFactor }) => ({ inventoryItem, quantity: Number(quantity), unit, wasteFactor: Number(wasteFactor || 0) })) }).unwrap()
      setMessage('Recipe saved successfully.')
    } catch (requestError) {
      setError(requestError?.data?.message || 'The recipe could not be saved. Check the ingredient units and quantities.')
    }
  }

  return <section className="space-y-6"><header><p className="text-xs font-bold uppercase tracking-[0.18em] text-brand">Restaurant operations</p><h2 className="mt-2 font-heading text-3xl font-bold text-text">Recipe management</h2><p className="mt-1 text-text-muted">Define ingredient quantities per serving. Recipe units may be selected from compatible units without changing inventory’s native unit.</p></header><select value={menuId} onChange={(event) => selectMenu(event.target.value)} disabled={menusLoading} className="w-full max-w-xl rounded-control border border-border bg-white px-3 py-2"><option value="">{menusLoading ? 'Loading menu items…' : 'Select a menu item'}</option>{menus.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}</select>{menuId && <section className="max-w-4xl rounded-card border border-border bg-white p-5"><div className="space-y-3">{recipe.length === 0 && <p className="rounded-control bg-surface-muted p-3 text-sm text-text-muted">No ingredients configured yet.</p>}{recipe.map((line, index) => { const inventory = ingredientMap.get(String(line.inventoryItem)); const supportedUnits = unitsFor(inventory || { unit: line.unit }); return <div key={`${line.inventoryItem}-${index}`} className="grid gap-2 sm:grid-cols-[1fr_130px_120px_auto]"><select value={line.inventoryItem} onChange={(event) => changeIngredient(index, event.target.value)} disabled={inventoryLoading} className="rounded-control border border-border px-2 py-2 text-sm"><option value="">Ingredient</option>{ingredients.map((item) => <option key={item._id} value={item._id}>{item.name} ({item.unit})</option>)}</select><input type="number" min="0.001" step="0.001" value={line.quantity} onChange={(event) => setRecipe((current) => current.map((item, lineIndex) => lineIndex === index ? { ...item, quantity: event.target.value } : item))} placeholder="Quantity" className="rounded-control border border-border px-2 py-2 text-sm" /><select value={line.unit} onChange={(event) => setRecipe((current) => current.map((item, lineIndex) => lineIndex === index ? { ...item, unit: event.target.value } : item))} disabled={!inventory || !supportedUnits.length} aria-label="Recipe measurement unit" className="rounded-control border border-border bg-white px-2 py-2 text-sm">{supportedUnits.map((unit) => <option key={unit} value={unit}>{unit}</option>)}</select><button type="button" onClick={() => setRecipe((current) => current.filter((_, lineIndex) => lineIndex !== index))} className="text-sm font-semibold text-red-700">Remove</button></div> })}</div>{message && <p className="mt-4 rounded-control bg-success-soft px-3 py-2 text-sm text-success-dark" role="status">{message}</p>}{error && <p className="mt-4 rounded-control bg-danger-soft px-3 py-2 text-sm text-danger" role="alert">{error}</p>}<div className="mt-5 flex flex-wrap gap-3"><button type="button" onClick={add} disabled={inventoryLoading || !ingredients.length} className="rounded-control border border-border px-4 py-2 text-sm font-semibold disabled:opacity-50">Add ingredient</button><button type="button" disabled={state.isLoading || !recipe.length || !recipe.every((line) => line.inventoryItem && Number(line.quantity) > 0 && line.unit)} onClick={save} className="rounded-control bg-brand px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{state.isLoading ? 'Saving…' : 'Save recipe'}</button></div></section>}</section>
}
