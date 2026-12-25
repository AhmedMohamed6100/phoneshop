import { useEffect, useMemo, useRef, useState } from 'react';
import type { SellableItem, User } from '../../../shared/types';
import { api, dateOnly, money, PAYMENT_LABELS } from '../lib/api';
import { Empty, Field, Modal, Select, TextInput, useToast } from '../components/ui';
import Icon from '../components/Icon';

type CartLine = {
  kind: 'product' | 'part';
  id: number;
  code: string;
  name: string;
  category: string | null;
  price: number;
  stock: number;
  count: number;
};

const METHODS: { key: string; label: string }[] = [
  { key: 'cash', label: 'كاش' },
  { key: 'visa', label: 'فيزا' },
  { key: 'wallet', label: 'محفظة' },
  { key: 'instapay', label: 'إنستاباي' },
];

export default function Pos({ user }: { user: User }) {
  const toast = useToast();
  const searchRef = useRef<HTMLInputElement | null>(null);
  const [term, setTerm] = useState('');
  const [results, setResults] = useState<SellableItem[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discount, setDiscount] = useState('');
  const [method, setMethod] = useState('cash');
  const [customer, setCustomer] = useState({ name: '', phone: '' });
  const [showCustomer, setShowCustomer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<any | null>(null);
  const [shop, setShop] = useState<any>({});

  useEffect(() => { api.settings.get().then(setShop).catch(() => {}); }, []);
  useEffect(() => { searchRef.current?.focus(); }, [receipt]);

  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      api.pos.lookup(term)
        .then((r: SellableItem[]) => { if (alive) setResults(r); })
        .catch((e: any) => { if (alive) toast.push('err', e.message); });
    }, 120);
    return () => { alive = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term]);

  const subtotal = useMemo(() => cart.reduce((s, l) => s + l.count * l.price, 0), [cart]);
  const disc = Math.min(Number(discount || 0), subtotal);
  const total = Math.max(0, subtotal - disc);
  const units = cart.reduce((s, l) => s + l.count, 0);

  const add = (item: SellableItem) => {
    if (Number(item.qty) <= 0) {
      toast.push('err', `"${item.name}" خلص من المخزن`);
      return;
    }
    const stock = Number(item.qty);
    setCart((prev) => {
      const idx = prev.findIndex((l) => l.kind === item.kind && l.id === item.id);
      if (idx === -1) {
        return [...prev, {
          kind: item.kind, id: item.id, code: item.code, name: item.name,
          category: item.category ?? null, price: Number(item.price), stock, count: 1,
        }];
      }
      const next = [...prev];
      const line = next[idx];
      if (line.count >= stock) {
        toast.push('err', `المتاح من "${item.name}" ${stock} بس`);
        return prev;
      }
      next[idx] = { ...line, stock, count: line.count + 1 };
      return next;
    });
  };

  const setCount = (line: CartLine, count: number) => {
    if (count <= 0) {
      setCart((prev) => prev.filter((l) => !(l.kind === line.kind && l.id === line.id)));
      return;
    }
    if (count > line.stock) toast.push('err', `المتاح من "${line.name}" ${line.stock} بس`);
    setCart((prev) => prev.map((l) => (
      l.kind === line.kind && l.id === line.id ? { ...l, count: Math.min(count, line.stock) } : l
    )));
  };

  const onScan = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const code = term.trim().toLowerCase();
    if (!code) return;
    const exact = results.find((r) => String(r.code || '').toLowerCase() === code);
    const pick = exact || results[0];
    if (!pick) {
      toast.push('err', 'مفيش صنف بالكود أو الاسم ده');
      return;
    }
    add(pick);
    setTerm('');
    searchRef.current?.focus();
  };

  const sell = async () => {
    if (!cart.length) {
      toast.push('err', 'السلة فاضية');
      return;
    }
    setBusy(true);
    try {
      const res = await api.pos.sell({
        items: cart.map((l) => ({ kind: l.kind, id: l.id, qty: l.count })),
        discount: disc,
        method,
        customer: customer.name || customer.phone ? customer : undefined,
      });
      setReceipt(res);
      setCart([]);
      setDiscount('');
      setCustomer({ name: '', phone: '' });
      setShowCustomer(false);
      toast.push('ok', 'الفاتورة اتعملت والمخزون اتخصم');
      api.pos.lookup('').then(setResults).catch(() => {});
    } catch (e: any) {
      toast.push('err', e?.message || 'تعذر إتمام البيع');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <div className="pos-grid">
        {/* ---------- search + catalogue ---------- */}
        <div className="card">
          <div className="card-head">
            <h3>ابحث أو امسح الباركود</h3>
            <span className="spacer" />
            <span className="small muted">{results.length} نتيجة</span>
          </div>
          <div style={{ padding: '12px 14px 0' }}>
            <div className="search">
              <input
                ref={searchRef}
                className="input pos-scan"
                placeholder="امسح الباركود أو اكتب اسم المنتج / الكود ثم Enter"
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                onKeyDown={onScan}
                autoFocus
              />
            </div>
          </div>
          <div className="pos-results">
            {results.map((r) => (
              <button
                key={`${r.kind}-${r.id}`}
                className={`pos-item ${Number(r.qty) <= 0 ? 'out' : ''}`}
                onClick={() => add(r)}
                title={`${r.name} — متاح ${r.qty}`}
              >
                <div className="pi-name">{r.name}</div>
                <div className="pi-meta">
                  <span className="mono">{r.code}</span>
                  <span className={`pi-tag ${r.kind === 'part' ? 'part' : ''}`}>{r.kind === 'part' ? 'قطعة غيار' : 'منتج'}</span>
                </div>
                <div className="pi-meta">
                  <span className="pi-price">{money(Number(r.price))}</span>
                  <span className={Number(r.qty) <= 0 ? 'muted' : ''}>متاح {r.qty}</span>
                </div>
              </button>
            ))}
            {results.length === 0 ? <Empty text="مفيش نتايج للبحث ده" /> : null}
          </div>
        </div>

        {/* ---------- cart ---------- */}
        <div className="card pos-cart">
          <div className="card-head">
            <h3>الفاتورة</h3>
            <span className="spacer" />
            <span className="small muted">{units} قطعة</span>
            {cart.length > 0 ? (
              <button className="btn btn-ghost btn-sm" onClick={() => setCart([])}>تفريغ</button>
            ) : null}
          </div>

          <div className="pos-lines">
            {cart.length === 0 ? (
              <div className="empty" style={{ padding: '26px 10px' }}>
                <div className="big"><Icon name="receipt" size={28} /></div>
                <div className="small">السلة فاضية — امسح باركود أو دوس على صنف</div>
              </div>
            ) : cart.map((l) => (
              <div className="pos-line" key={`${l.kind}-${l.id}`}>
                <div>
                  <div className="strong small">{l.name}</div>
                  <div className="small muted mono">{l.code} • {money(l.price)}</div>
                </div>
                <div className="qty-box">
                  <button onClick={() => setCount(l, l.count - 1)}>−</button>
                  <input value={l.count} onChange={(e) => setCount(l, Number(e.target.value) || 0)} />
                  <button onClick={() => setCount(l, l.count + 1)}>+</button>
                </div>
                <div className="num strong" style={{ minWidth: 74, textAlign: 'left' }}>{money(l.count * l.price)}</div>
                <button className="btn btn-ghost btn-sm" onClick={() => setCount(l, 0)}>✕</button>
              </div>
            ))}
          </div>

          <div className="pos-foot">
            <div className="row" style={{ gap: 8 }}>
              <div style={{ flex: 1 }}>
                <Field label="خصم"><TextInput type="number" placeholder="0" value={discount} onChange={(e) => setDiscount(e.target.value)} /></Field>
              </div>
              <div style={{ flex: 1 }}>
                <Field label="طريقة الدفع">
                  <Select value={method} onChange={(e) => setMethod(e.target.value)}>
                    {METHODS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
                  </Select>
                </Field>
              </div>
            </div>

            {showCustomer ? (
              <div className="row" style={{ gap: 8 }}>
                <div style={{ flex: 1 }}><Field label="اسم العميل"><TextInput value={customer.name} onChange={(e) => setCustomer({ ...customer, name: e.target.value })} placeholder="اختياري" /></Field></div>
                <div style={{ flex: 1 }}><Field label="الموبايل"><TextInput value={customer.phone} onChange={(e) => setCustomer({ ...customer, phone: e.target.value })} placeholder="اختياري" /></Field></div>
              </div>
            ) : (
              <button className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => setShowCustomer(true)}>
                + إضافة بيانات عميل (اختياري)
              </button>
            )}

            <div className="pos-sum">
              <div className="pos-total"><span>المجموع</span><span className="num">{money(subtotal)}</span></div>
              <div className="pos-total"><span>الخصم</span><span className="num">{money(disc)}</span></div>
              <div className="pos-total grand"><span>الإجمالي</span><span className="num">{money(total)}</span></div>
            </div>

            <button className="btn btn-primary btn-pay" disabled={busy || cart.length === 0} onClick={sell}>
              <Icon name="check" size={18} /> {busy ? 'بيتسجل...' : `إتمام البيع — ${money(total)}`}
            </button>
            <div className="small muted" style={{ textAlign: 'center' }}>
              الدفع {PAYMENT_LABELS[method] || method} • البيع بيسجل فاتورة ويخصم من المخزون
            </div>
          </div>
        </div>
      </div>

      {receipt ? (
        <Modal
          title={`فاتورة ${receipt.invoice.invoice_no}`}
          onClose={() => setReceipt(null)}
          size="wide"
          footer={
            <>
              <button className="btn btn-primary no-print" onClick={() => window.print()}>طباعة الإيصال</button>
              <button className="btn no-print" onClick={() => setReceipt(null)}>بيع جديد</button>
            </>
          }
        >
          <div className="invoice-print">
            <div className="ip-head">
              <div>
                <div className="ip-shop">{shop.shop_name}</div>
                <div className="small muted">{shop.shop_address}</div>
                <div className="small muted">{shop.shop_phone}</div>
              </div>
              <div style={{ textAlign: 'left' }}>
                <div className="strong">فاتورة بيع مباشر</div>
                <div className="mono">{receipt.invoice.invoice_no}</div>
                <div className="small muted">{dateOnly(receipt.invoice.created_at)}</div>
              </div>
            </div>
            <div className="grid grid-2" style={{ marginTop: 14 }}>
              <div className="small"><b>العميل:</b> {receipt.invoice.customer_name || 'عميل نقدي'}<div><b>الموبايل:</b> {receipt.invoice.customer_phone || '—'}</div></div>
              <div className="small"><b>الكاشير:</b> {user.full_name}<div><b>طريقة الدفع:</b> {PAYMENT_LABELS[method] || method}</div></div>
            </div>
            <table>
              <thead><tr><th>البند</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead>
              <tbody>
                {receipt.items.map((it: any) => (
                  <tr key={it.id}>
                    <td>{it.description} <span className="small muted">({it.kind === 'product' ? 'منتج' : 'قطعة غيار'})</span></td>
                    <td className="num">{it.qty}</td>
                    <td className="num">{money(Number(it.unit_price))}</td>
                    <td className="num">{money(Number(it.total))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="ip-total">
              <table>
                <tbody>
                  <tr><td>المجموع</td><td className="num">{money(Number(receipt.invoice.subtotal))}</td></tr>
                  <tr><td>الخصم</td><td className="num">{money(Number(receipt.invoice.discount))}</td></tr>
                  <tr><td className="strong">الإجمالي</td><td className="num strong">{money(Number(receipt.invoice.total))}</td></tr>
                  <tr><td>المدفوع</td><td className="num">{money(Number(receipt.invoice.paid))}</td></tr>
                </tbody>
              </table>
            </div>
            <div className="small muted" style={{ marginTop: 14 }}>{shop.invoice_footer}</div>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
