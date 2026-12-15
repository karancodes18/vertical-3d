import { useStore } from 'zustand'
import { changeOption, findVariant, formatMoney, type Catalog } from '../../domain/api'
import type { OptionDefinition, OptionSelection, ProductDefinition } from '../../domain/product'
import { products } from '../../products/registry'
import { useActions, useEditor, useRuntime } from '../../runtimeContext'

/** Price difference of choosing a value, taken from the store's catalog. */
function priceDelta(
  product: ProductDefinition,
  catalog: Catalog,
  options: OptionSelection,
  option: OptionDefinition,
  valueId: string,
): number | null {
  if (option.kind === 'addon') {
    const price = (id: string) =>
      catalog.addOns.find((a) => a.optionId === option.id && a.valueId === id)?.unitAmount ?? 0
    return price(valueId) - price(options[option.id])
  }
  const current = findVariant(product, catalog.variants, options)
  const next = findVariant(
    product,
    catalog.variants,
    changeOption(product, catalog.variants, options, option.id, valueId),
  )
  return current && next ? next.price - current.price : null
}

export function ProductPanel({
  onSwitchProduct,
}: {
  onSwitchProduct?: (productId: string) => void
}) {
  const { product, catalog: catalogStore } = useRuntime()
  const catalog = useStore(catalogStore, (s) => s.data)
  const options = useEditor((s) => s.doc.options)
  const { setOptions } = useActions()
  const sizes = products.filter((p) => p.family.id === product.family.id)
  const largest = Math.max(...sizes.map((p) => p.family.width))

  return (
    <>
      {onSwitchProduct && sizes.length > 1 && (
        <fieldset className="field">
          <legend>Size in feet</legend>
          <div className="sizes">
            {sizes.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={p === product}
                onClick={() => onSwitchProduct(p.id)}
              >
                <span
                  className="footprint"
                  style={{ width: 34 * (p.family.width / largest) }}
                  aria-hidden
                />
                {p.family.size}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      {product.options.map((option) => (
        <fieldset key={option.id} className="field">
          <legend>{option.label}</legend>
          <div className="choices">
            {option.values.map((value) => {
              const checked = options[option.id] === value.id
              const delta =
                catalog && !checked && priceDelta(product, catalog, options, option, value.id)
              return (
                <label key={value.id} className="choice">
                  <input
                    type="radio"
                    name={option.id}
                    checked={checked}
                    onChange={() =>
                      setOptions(
                        option.kind === 'addon'
                          ? { ...options, [option.id]: value.id }
                          : changeOption(
                              product,
                              catalog?.variants ?? [],
                              options,
                              option.id,
                              value.id,
                            ),
                      )
                    }
                  />
                  <span className="choice-label">
                    {value.label}
                    {value.hint && <small>{value.hint}</small>}
                  </span>
                  {delta ? (
                    <span className="choice-price">
                      {delta > 0 ? '+' : '−'}
                      {formatMoney(Math.abs(delta), catalog!.currency)}
                    </span>
                  ) : null}
                </label>
              )
            })}
          </div>
        </fieldset>
      ))}
    </>
  )
}
