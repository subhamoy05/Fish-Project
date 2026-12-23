'use client'
import { Text as LocalizedText } from '@/lib/i18n'
import { StoreImage } from '@/components/shared/StoreImage'
import { useState, useEffect, useRef, type FormEvent } from 'react'
import { Star } from 'lucide-react'
import { supabaseBrowser } from '@/lib/supabase-browser'
import { resolveProductImageSrc } from '@/lib/platform-defaults'
import { reviewTags } from '@/lib/review-tags'
import './reviews.css'

type Item = {
  id: string
  quantity: number
  grossGrams: number
  preparation: { label?: string; code?: string }
  product: { slug?: string; name: { en: string }; image_path?: string }
}
type Photo = { url: string; path?: string; approved?: boolean; file?: File }
type Review = {
  id: string
  revision: number
  order_item_id: string
  item?: Item
  product?: string
  name: string
  rating: number
  freshness?: number
  cutting?: number
  packaging?: number
  body: string
  tags: string[]
  images: Photo[]
  status?: string
  reason?: string
  reply?: string
  created_at: string
  review_reports?: { reason: string }[]
  logs?: { actor: string; created_at: string; action: string; reason: string; details: { photos: string[] } }[]
}
type Stats = { product: string; total: number; points: number; pending: number; published: number; rejected: number }
type Data = {
  reviews: Review[]
  items?: Item[]
  analytics?: Stats[]
  summary?: { total: number; average: number; written: number; distribution: number[] }
  more: boolean
}
type Done = (message: string) => void

async function api(query: string, body?: FormData): Promise<Data> {
  const token = query.startsWith('product=')
    ? null
    : (await supabaseBrowser()?.auth.getSession())?.data.session?.access_token
  const res = await fetch('/api/reviews?' + query, {
    method: body ? 'POST' : 'GET',
    body,
    headers: { 'x-review': '1', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    cache: 'no-store',
  })
  const result = await res.json().catch(() => null)
  if (!res.ok || !result) throw Error(result?.error || 'Please retry. For large uploads, try smaller photos.')
  return result
}

export function RatingBadge({ rating }: { rating?: number }) {
  return rating ? (
    <span className="rf-rating" aria-label={rating + ' out of 5'}>
      ★ {Number(rating).toFixed(1)}
    </span>
  ) : null
}

function Stars({ name, label, value = 0 }: { name: string; label: string; value?: number }) {
  const [score, set] = useState(value)
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="rf-row">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="rf-star">
            <input
              type="radio"
              name={name}
              value={n}
              checked={score === n}
              onChange={() => set(n)}
              required={name === 'rating'}
              aria-label={n + ' out of 5'}
            />
            <Star fill={score >= n ? 'currentColor' : 'none'} size={26} />
          </label>
        ))}
        {score > 0 && name !== 'rating' && (
          <button type="button" onClick={() => set(0)}>
            {<LocalizedText>{"Clear"}</LocalizedText>}
          </button>
        )}
      </div>
    </fieldset>
  )
}

function Card({ r }: { r: Review }) {
  return (
    <article className="rf-card">
      <div className="rf-row">
        <RatingBadge rating={r.rating} />
        <strong>{r.name || r.product}</strong>
        {r.status && <b>{r.status}</b>}
        {(!r.status || r.order_item_id) && <small>✓ Verified Purchase</small>}
        <time>{new Date(r.created_at).toLocaleDateString('en-IN')}</time>
      </div>
      {r.body && <p>{r.body}</p>}
      {r.tags.length > 0 && <p>{r.tags.join(' · ')}</p>}
      <div className="rf-row">
        {r.freshness && <span>Freshness {r.freshness}/5</span>}
        {r.cutting && <span>Cutting {r.cutting}/5</span>}
        {r.packaging && <span>Packaging {r.packaging}/5</span>}
      </div>
      <div className="rf-row">
        {r.images.map((img, i) => (
          <a href={img.url} key={i} target="_blank" rel="noreferrer">
            <StoreImage width={720} height={540} src={img.url} alt={'Review photo ' + (i + 1)} />
            {r.status && <small>{img.approved ? 'Approved' : r.status === 'pending' ? 'Pending' : 'Hidden'}</small>}
          </a>
        ))}
      </div>
      {r.status === 'rejected' && <p>{r.reason}</p>}
      {r.reply && (
        <blockquote>
          <b>RojFresh</b>
          <p>{r.reply}</p>
        </blockquote>
      )}
    </article>
  )
}

function useAction(r: Review | undefined, done: Done) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  async function send(op: string, form = new FormData()) {
    if (busy) return
    setBusy(true)
    setError('')
    form.set('op', op)
    if (r) {
      form.set('id', r.id)
      form.set('revision', String(r.revision))
    }
    try {
      await api('', form)
      window.dispatchEvent(new Event('reviews-changed'))
      done(
        op === 'delete'
          ? 'Review deleted.'
          : op === 'report'
            ? 'Report received.'
            : op === 'create' || op === 'edit'
              ? 'Thank you! Your review is pending moderation.'
              : 'Saved.',
      )
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return {
    send,
    busy,
    feedback: (
      <>
        {busy && <p role="status">Saving…</p>}
        {error && <p role="alert">{error}</p>}
      </>
    ),
  }
}

function Purchase({ item, r, done }: { item: Item; r?: Review; done: Done }) {
  const modal = useRef<HTMLDialogElement>(null)
  const [mode, setMode] = useState('')
  const [photos, setPhotos] = useState<Photo[]>([])
  const urls = useRef(new Set<string>())
  useEffect(() => {
    const list = urls.current
    return () => list.forEach((url) => URL.revokeObjectURL(url))
  }, [])
  const [warning, warn] = useState('')
  const { busy, feedback, send } = useAction(r, (msg) => {
    modal.current?.close()
    done(msg)
  })
  function open(action: string) {
    setPhotos(r?.images || [])
    warn('')
    setMode(action)
    modal.current?.showModal()
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    data.set('item', item.id)
    photos.forEach((p) => {
      if (p.file) data.append('file', p.file)
      else if (p.path) data.append('photos', p.path)
    })
    void send(r ? 'edit' : 'create', data)
  }
  const name = item.product.name.en
  return (
    <div className="rf-row rf-purchase">
      <span>
        {name} · {item.grossGrams} g × {item.quantity} · {item.preparation.label || item.preparation.code}
      </span>
      {r ? (
        <>
          <button onClick={() => open('View Review')}>View Review</button>
          <button onClick={() => open('Edit Review')}>Edit Review</button>
        </>
      ) : (
        <button onClick={() => open('Rate & Review')}>Rate & Review</button>
      )}
      <dialog
        ref={modal}
        aria-label={mode || 'Review'}
        onCancel={(e) => {
          if (busy) e.preventDefault()
        }}
        onClose={() => {
          setMode('')
          urls.current.forEach((url) => URL.revokeObjectURL(url))
          urls.current.clear()
        }}
      >
        <div className="rf-row">
          <h2>{mode}</h2>
          <button disabled={busy} onClick={() => modal.current?.close()}>
            {<LocalizedText>{"Close"}</LocalizedText>}
          </button>
        </div>
        <div className="rf-row">
          <StoreImage alt={name} src={resolveProductImageSrc(item.product.image_path, item.product.slug || '')} />
          <div>
            <strong>{name}</strong>
            <p>
              {item.quantity} × {item.grossGrams} g · {item.preparation.label || item.preparation.code}
            </p>
            <small>✓ Verified Purchase</small>
          </div>
        </div>
        {mode === 'View Review' && r ? (
          <Card r={r} />
        ) : (
          mode && (
            <form onSubmit={submit}>
              <Stars name="rating" label="Overall rating (required)" value={r?.rating} />
              <details>
                <summary>Rate freshness, cutting and packaging (optional)</summary>
                <Stars name="freshness" label="Fish freshness and quality" value={r?.freshness} />
                <Stars name="cutting" label="Cleaning and cutting" value={r?.cutting} />
                <Stars name="packaging" label="Packaging quality" value={r?.packaging} />
              </details>
              <fieldset>
                <legend>Quick feedback</legend>
                <div className="rf-row">
                  {reviewTags.map((t) => (
                    <label key={t}>
                      <input type="checkbox" name="tags" value={t} defaultChecked={r?.tags.includes(t)} /> {t}
                    </label>
                  ))}
                </div>
              </fieldset>
              <label>
                Written review (optional)
                <textarea name="body" maxLength={2000} defaultValue={r?.body} placeholder="How was your purchase?" />
              </label>
              <label>
                Photos (optional) · Up to 3, 5 MB each
                <input
                  type="file"
                  multiple
                  disabled={photos.length >= 3}
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    const files = Array.from(e.target.files || [])
                    e.target.value = ''
                    if (
                      files.length + photos.length > 3 ||
                      files.some((f) => f.size > 5242880 || !['image/jpeg', 'image/png', 'image/webp'].includes(f.type))
                    )
                      return warn('Select up to three JPEG, PNG or WebP images, 5 MB each.')
                    warn('')
                    setPhotos([
                      ...photos,
                      ...files.map((file) => {
                        const url = URL.createObjectURL(file)
                        urls.current.add(url)
                        return { file, url }
                      }),
                    ])
                  }}
                />
              </label>
              {warning && <p role="alert">{warning}</p>}
              <div className="rf-row">
                {photos.map((p, i) => (
                  <div key={p.url}>
                    <StoreImage alt={'Preview ' + (i + 1)} src={p.url} />
                    <button
                      type="button"
                      onClick={() => {
                        setPhotos(photos.filter((v) => v !== p))
                        warn('')
                      }}
                    >
                      {<LocalizedText>{"Remove"}</LocalizedText>}
                    </button>
                  </div>
                ))}
              </div>
              {r && <p>Edits return your review to moderation.</p>}
              {feedback}
              <button className="rf-primary" disabled={busy}>
                {busy ? 'Submitting…' : 'Submit review'}
              </button>
            </form>
          )
        )}
      </dialog>
    </div>
  )
}

function Manage({ r, admin, mine, done }: { r: Review; admin: boolean; mine: boolean; done: Done }) {
  const { send, busy, feedback } = useAction(r, done)
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const action = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement).value
    void send(action, new FormData(e.currentTarget))
  }
  return (
    <div className="rf-entry">
      {admin && <h3>{r.product}</h3>}
      <Card r={r} />
      {mine ? (
        <>
          {r.item && <Purchase item={r.item} r={r} done={done} />}
          <details>
            <summary>Delete review</summary>
            <button disabled={busy} onClick={() => send('delete')}>
              Permanently delete review
            </button>
          </details>
        </>
      ) : admin ? (
        <div>
          {!r.item && <p>Legacy review without a matched purchase. Publication blocked.</p>}
          <form onSubmit={submit}>
            <p>Moderate for policy violations only. Low ratings alone are never a reason to reject.</p>
            <div className="rf-row">
              {r.images.map((img, i) => (
                <label key={i}>
                  <input type="checkbox" name="photos" value={img.path} defaultChecked={img.approved} /> Approve photo{' '}
                  {i + 1}
                </label>
              ))}
            </div>
            <textarea
              required
              name="reason"
              aria-label="Decision reason"
              maxLength={1000}
              placeholder="Record a reason, including any hidden photos"
            />
            <div className="rf-row">
              <button disabled={busy || !r.item} value="publish">
                Approve & publish
              </button>
              <button disabled={busy} value="reject">
                Reject
              </button>
            </div>
          </form>
          <form onSubmit={submit}>
            <textarea
              name="reason"
              required
              maxLength={1000}
              aria-label="Admin reply"
              defaultValue={r.reply || ''}
              placeholder="Reply to customer"
            />
            <button disabled={busy} value="reply">
              Save reply
            </button>
          </form>
          {!!r.review_reports?.length && (
            <form onSubmit={submit}>
              <h4>Reports</h4>
              {r.review_reports.map((report, i) => (
                <p key={i}>{report.reason}</p>
              ))}
              <input required name="reason" aria-label="Resolution" placeholder="Resolution" maxLength={500} />
              <button value="resolve" disabled={busy}>
                Resolve reports
              </button>
            </form>
          )}
          <details>
            <summary>Moderation audit log</summary>
            {r.logs?.length
              ? r.logs.map((log, i) => (
                  <p key={i}>
                    {new Date(log.created_at).toLocaleString()} · {log.actor} · {log.action} — {log.reason}{' '}
                    {log.action === 'publish' && ' · Approved photos ' + log.details.photos.length}
                  </p>
                ))
              : 'No actions yet.'}
          </details>
        </div>
      ) : (
        <details>
          <summary>Report review</summary>
          <form onSubmit={submit}>
            <input
              name="reason"
              aria-label="Report reason"
              required
              maxLength={500}
              placeholder="Why are you reporting this?"
            />
            <button value="report" disabled={busy}>
              Send report
            </button>
          </form>
        </details>
      )}
      {feedback}
    </div>
  )
}

function Analytics({ rows }: { rows: Stats[] }) {
  const total = rows.reduce((a, b) => a + b.total, 0)
  if (!total) return null
  return (
    <>
      <h3>
        {total} reviews · {(rows.reduce((a, b) => a + b.points, 0) / total).toFixed(1)} / 5
      </h3>
      <div className="rf-row">
        {(['pending', 'published', 'rejected'] as const).map((k) => (
          <b key={k}>
            {rows.reduce((a, b) => a + b[k], 0)} {k}
          </b>
        ))}
      </div>
      <details>
        <summary>Product ratings · all submissions</summary>
        {rows.map((row, i) => (
          <p key={i}>
            {row.product} · {(row.points / row.total).toFixed(1)} / 5 · {row.total} ratings · {row.published} published
          </p>
        ))}
      </details>
    </>
  )
}

function Feed({
  query,
  admin = false,
  mine = false,
  order = false,
}: {
  query: string
  admin?: boolean
  mine?: boolean
  order?: boolean
}) {
  const [data, set] = useState<Data>(),
    [error, fail] = useState(''),
    [busy, loading] = useState(true),
    [message, notify] = useState('')
  const [version, refresh] = useState(0)
  useEffect(() => {
    let live = true
    api(query)
      .then((d) => {
        if (live) set(d)
      })
      .catch((e) => {
        if (live) fail(e.message)
      })
      .finally(() => {
        if (live) loading(false)
      })
    return () => {
      live = false
    }
  }, [query, version])
  function done(msg: string) {
    notify(msg)
    fail('')
    loading(true)
    refresh((n) => n + 1)
  }
  async function more() {
    if (!data) return
    loading(true)
    try {
      const next = await api(query + '&offset=' + data.reviews.length)
      set({ ...next, reviews: [...data.reviews, ...next.reviews] })
    } catch (e) {
      fail((e as Error).message)
    } finally {
      loading(false)
    }
  }
  const stats = data?.summary
  return (
    <>
      {message && <p role="status">{message}</p>}
      {error ? (
        <p role="alert">
          {error} <button onClick={() => done('')}>{<LocalizedText>{"Retry"}</LocalizedText>}</button>
        </p>
      ) : busy && !data ? (
        <div role="status" className="rf-skeleton">
          Loading reviews…
        </div>
      ) : (
        data && (
          <>
            {data.analytics && <Analytics rows={data.analytics} />}
            {stats && (
              <div className="rf-summary">
                <div>
                  <h3>★ {Number(stats.average).toFixed(1)} / 5</h3>
                  {stats.total} ratings · {stats.written} written reviews
                </div>
                <div>
                  {[5, 4, 3, 2, 1].map((n) => (
                    <div key={n}>
                      {n} ★ <progress aria-label={n + ' stars'} max={stats.total} value={stats.distribution[n - 1]} />{' '}
                      {stats.distribution[n - 1]}
                    </div>
                  ))}
                </div>
              </div>
            )}
            {order ? (
              data.items?.map((item) => (
                <Purchase
                  key={item.id}
                  item={item}
                  r={data.reviews.find((r) => r.order_item_id === item.id)}
                  done={done}
                />
              ))
            ) : data.reviews.length ? (
              data.reviews.map((r) => (
                <Manage key={r.id + ':' + r.revision + ':' + version} r={r} admin={admin} mine={mine} done={done} />
              ))
            ) : (
              <p>
                {mine
                  ? 'No reviews yet. Rate a product from a delivered order.'
                  : stats || admin
                    ? 'No matching reviews.'
                    : 'No published ratings yet.'}
              </p>
            )}
            {data.more && (
              <button onClick={more} disabled={busy}>
                {busy ? 'Loading…' : 'Load more'}
              </button>
            )}
          </>
        )
      )}
    </>
  )
}

export function OrderReviews({ order }: { order: string }) {
  return (
    <div className="rf-reviews">
      <Feed order key={order} query={'order=' + order} />
    </div>
  )
}
export function MyReviews() {
  return (
    <section className="rf-reviews">
      <h2>My Reviews</h2>
      <Feed mine query="scope=mine" />
    </section>
  )
}
function Browser({ product }: { product?: string }) {
  const [filters, set] = useState('')
  const query = (product ? 'product=' + product : 'scope=admin') + '&' + filters
  return (
    <section className="rf-reviews rf-panel">
      <h2>{product ? 'Customer Ratings & Reviews' : 'Reviews & Ratings'}</h2>
      <form
        className="rf-row"
        onSubmit={(e) => {
          e.preventDefault()
          set(new URLSearchParams(new FormData(e.currentTarget) as unknown as Record<string, string>).toString())
        }}
        onChange={(e) => {
          if (e.target.name !== 'q' || !(e.target as unknown as HTMLInputElement).value) e.currentTarget.requestSubmit()
        }}
      >
        {!product && (
          <>
            <input type="search" name="q" aria-label="Search reviews" placeholder="Product or review text" />
            <select aria-label="Status" name="status">
              <option value="">{<LocalizedText>{"All statuses"}</LocalizedText>}</option>
              {['pending', 'published', 'rejected', 'reported'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </>
        )}
        <select name="stars" aria-label="Filter by rating">
          <option value="">All ratings</option>
          {[5, 4, 3, 2, 1].map((n) => (
            <option key={n} value={n}>
              {n} stars
            </option>
          ))}
        </select>
        <select name="sort" aria-label="Sort reviews">
          <option value="newest">Newest</option>
          <option value="highest">Highest rating</option>
          <option value="lowest">Lowest rating</option>
        </select>
        {product ? (
          <label>
            <input type="checkbox" name="photos" value="yes" /> With photos
          </label>
        ) : (
          <button>{<LocalizedText>{"Search"}</LocalizedText>}</button>
        )}
      </form>
      <Feed key={query} query={query} admin={!product} />
    </section>
  )
}
export function ProductReviews({ product }: { product: string }) {
  return <Browser product={product} />
}
export function ReviewAdmin() {
  return <Browser />
}
