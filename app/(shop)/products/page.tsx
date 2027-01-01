import Link from 'next/link'
import { groupsOf, priceLine } from '../../../lib/catalog.ts'
import { database } from '../../../lib/db.ts'
import { getDraft } from '../../../lib/shop.ts'
import { useSampleShop } from '../../shop-actions.ts'
import { Icon } from '../../ui/icons.tsx'
import { ProductEditor } from './editor.tsx'

type SearchParams = Promise<{ id?: string; new?: string; saved?: string }>

export default async function ProductsPage({ searchParams }: { searchParams: SearchParams }) {
  const query = await searchParams
  const { products, priceClosing } = getDraft(database())
  const groups = groupsOf(products)
  const selected = products.find((product) => product.id === query.id)
  const editing = selected !== undefined || query.new !== undefined

  return (
    <div className={editing ? 'split editing' : 'split'}>
      <section className="list" aria-label="รายการสินค้า">
        <header>
          <h1>สินค้า</h1>
          <Link className="button" href="/products?new=1"><Icon name="plus" size={18} />เพิ่มสินค้า</Link>
        </header>
        {products.length === 0 && (
          <div className="blank">
            <p>เพิ่มสินค้าชิ้นแรก แล้วบอทจะจัดเป็นการ์ดให้ลูกค้าปัดดูในแชท</p>
            <form action={useSampleShop}><button>ลองด้วยร้านคุกกี้ตัวอย่าง</button></form>
          </div>
        )}
        {groups.map(([group, items]) => (
          <div className="group" key={group}>
            <h2>{group || 'ไม่มีหมวด'} <small>{items.length}</small></h2>
            <ul>
              {items.map((product) => (
                <li key={product.id}>
                  <Link className="row" href={`/products?id=${product.id}`} aria-current={product.id === selected?.id ? 'true' : undefined}>
                    {product.image ? <img src={`/media/${product.image}`} alt="" /> : <span className="no-image"><Icon name="image" size={18} /></span>}
                    <span>
                      <strong>{product.name}</strong>
                      <small>{priceLine(product)}</small>
                    </span>
                    {!product.onSale && <em>ปิดขาย</em>}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </section>
      {editing ? (
        <ProductEditor
          key={selected?.id ?? 'new'}
          product={selected ?? null}
          groups={groups.map(([group]) => group).filter(Boolean)}
          priceClosing={priceClosing}
          saved={query.saved === '1'}
        />
      ) : (
        <p className="pick">เลือกสินค้าทางซ้ายเพื่อแก้ไข</p>
      )}
    </div>
  )
}
