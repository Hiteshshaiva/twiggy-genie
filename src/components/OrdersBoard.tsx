'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import {
  CheckCircle2,
  ChefHat,
  CircleSlash,
  Loader2,
  PackageCheck,
  Radio,
  Truck,
  Wifi,
  WifiOff,
} from 'lucide-react'
import { action, ui } from '@/lib/ui'

type Order = {
  order_id: string
  status: string
  total?: number
  grand_total?: number
  delivery_fee?: number
  taxes?: number
  items?: { name: string; quantity: number; price: number }[]
}

const STAGES = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'] as const
const STAGE_LABEL: Record<string, string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Confirmed',
  PREPARING: 'Preparing',
  OUT_FOR_DELIVERY: 'Picked up',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
}
const STAGE_ICON = [CheckCircle2, PackageCheck, ChefHat, Truck, CheckCircle2]
const cancellable = (status: string) => ['PLACED', 'ACCEPTED', 'PREPARING'].includes(status)

export function OrdersBoard() {
  const [orders, setOrders] = useState<Order[]>([])
  const [live, setLive] = useState<'connecting' | 'live' | 'polling'>('connecting')
  const [signedIn, setSignedIn] = useState<boolean | null>(null)
  const [busy, setBusy] = useState('')

  useEffect(() => {
    void action<{ user?: unknown; orders?: Order[] }>({ action: 'session' })
      .then((result) => setSignedIn(Boolean(result.user)))
      .catch(() => setSignedIn(false))
    void action<{ orders?: Order[] }>({ action: 'orders' })
      .then((result) => setOrders(result.orders ?? []))
      .catch(() => {})
  }, [])

  // G3: pushed status. EventSource reconnects by itself; polling covers the
  // case where the stream cannot be established at all.
  useEffect(() => {
    if (!signedIn || typeof EventSource === 'undefined') return
    const source = new EventSource('/api/orders/stream')
    source.addEventListener('ready', () => setLive('live'))
    source.addEventListener('order', (event) => {
      const data = JSON.parse((event as MessageEvent).data) as Order
      setOrders((list) => {
        const existing = list.find((o) => o.order_id === data.order_id)
        return [{ ...existing, ...data }, ...list.filter((o) => o.order_id !== data.order_id)]
      })
    })
    source.onerror = () => setLive((current) => (current === 'live' ? 'connecting' : 'polling'))
    return () => source.close()
  }, [signedIn])

  useEffect(() => {
    if (!signedIn || live === 'live') return
    const timer = setInterval(() => {
      void action<{ orders?: Order[] }>({ action: 'orders' })
        .then((result) => result.orders && setOrders(result.orders))
        .catch(() => {})
    }, 5000)
    return () => clearInterval(timer)
  }, [signedIn, live])

  async function cancel(id: string) {
    setBusy(id)
    const result = await action<{ error?: string; status?: string }>({
      action: 'cancel_order',
      order_id: id,
    })
    setBusy('')
    if (result.status) {
      setOrders((list) =>
        list.map((o) => (o.order_id === id ? { ...o, status: result.status! } : o)),
      )
    }
  }

  if (signedIn === false) {
    return (
      <div className={`${ui.card} grid gap-3 p-8 text-center`}>
        <p className="font-bold">Sign in to see your orders</p>
        <p className={`${ui.muted} text-sm`}>
          Orders, carts and preferences are private to each account.
        </p>
        <Link href="/signin" className={`${ui.primary} mx-auto mt-1`}>
          Sign in
        </Link>
      </div>
    )
  }

  return (
    <div className="grid gap-4">
      <p className={`${ui.muted} flex items-center gap-2 text-sm`}>
        {live === 'live' ? (
          <>
            <Wifi size={16} className="text-[#1F8A4C]" aria-hidden /> Live updates streaming
          </>
        ) : live === 'polling' ? (
          <>
            <WifiOff size={16} aria-hidden /> Live stream unavailable — polling every 5s
          </>
        ) : (
          <>
            <Radio size={16} aria-hidden /> Connecting to live updates…
          </>
        )}
      </p>

      {orders.length === 0 && (
        <div className={`${ui.card} grid gap-3 p-8 text-center`}>
          <p className="font-bold">No orders yet</p>
          <Link href="/chat" className={`${ui.primary} mx-auto`}>
            Order something
          </Link>
        </div>
      )}

      {orders.map((order) => {
        const index = STAGES.indexOf(order.status as (typeof STAGES)[number])
        const cancelled = order.status === 'CANCELLED'
        return (
          <article key={order.order_id} className={`${ui.card} grid gap-4 p-5`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-lg font-black tracking-tight">
                  {STAGE_LABEL[order.status] ?? order.status.replaceAll('_', ' ')}
                </p>
                <p className={`${ui.muted} break-all text-xs`}>Order {order.order_id}</p>
              </div>
              <div className="text-right">
                <p className="font-bold">₹{order.grand_total ?? order.total ?? 0}</p>
                {order.total != null &&
                  order.grand_total != null &&
                  order.grand_total !== order.total && (
                    <p className={`${ui.muted} text-xs`}>
                      ₹{order.total} food + ₹{order.delivery_fee ?? 0} delivery + ₹
                      {order.taxes ?? 0} tax
                    </p>
                  )}
              </div>
            </div>

            {cancelled ? (
              <p className={`${ui.danger} flex items-center gap-2`}>
                <CircleSlash size={16} aria-hidden /> This order was cancelled.
              </p>
            ) : (
              <ol className="grid grid-cols-5 gap-1" aria-label="Order progress">
                {STAGES.map((stage, position) => {
                  const Icon = STAGE_ICON[position]
                  const done = position <= index
                  return (
                    <li key={stage} className="grid justify-items-center gap-1.5 text-center">
                      <span
                        className={`grid size-8 place-items-center rounded-full ${done ? 'bg-[#1F8A4C] text-white' : 'bg-[#F1ECE1] text-[#9AA39C]'}`}
                      >
                        <Icon size={16} aria-hidden />
                      </span>
                      <span
                        className={`text-[11px] font-semibold ${done ? 'text-[#166B3B]' : 'text-[#9AA39C]'}`}
                      >
                        {STAGE_LABEL[stage]}
                      </span>
                    </li>
                  )
                })}
              </ol>
            )}

            {order.items && order.items.length > 0 && (
              <ul className={`${ui.muted} grid gap-1 border-t border-[#EFE9DD] pt-3 text-sm`}>
                {order.items.map((item, position) => (
                  <li key={`${item.name}-${position}`} className="flex justify-between gap-3">
                    <span>
                      {item.quantity} × {item.name}
                    </span>
                    <span>₹{item.price * item.quantity}</span>
                  </li>
                ))}
              </ul>
            )}

            {cancellable(order.status) && (
              <button
                onClick={() => cancel(order.order_id)}
                disabled={busy === order.order_id}
                className={`${ui.secondary} !min-h-10 w-fit text-sm`}
              >
                {busy === order.order_id && (
                  <Loader2 size={15} className="animate-spin" aria-hidden />
                )}
                Cancel order
              </button>
            )}
          </article>
        )
      })}
    </div>
  )
}
