'use client'
import { useState } from 'react'
import { Minus, Plus, Truck } from 'lucide-react'
import { dateLabel, defaultWindow } from '@/store'

export function AnnouncementMarquee({ messages }: { messages: string[] }) {
  const [paused, setPaused] = useState(false)
  return (
    <div className="announcement-marquee" data-paused={paused}>
      <div className="announcement-marquee-viewport" aria-label={messages.join('. ')}>
        <div className="announcement-marquee-track">
          {[0, 1].map((copy) => (
            <div className="announcement-marquee-group" aria-hidden={copy === 1} key={copy}>
              {messages.map((message, index) => (
                <span key={`${copy}-${index}`}>
                  {message}
                  <i aria-hidden="true" />
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
      <button
        type="button"
        className="announcement-pause"
        onClick={() => setPaused(!paused)}
        aria-label={paused ? 'Play announcements' : 'Pause announcements'}
      >
        {paused ? 'Play' : 'Pause'}
      </button>
    </div>
  )
}

export function DeliveryNote({ date, window = defaultWindow }: { date: string; window?: string }) {
  return (
    <div className="delivery-note">
      <Truck size={19} />
      <div>
        <strong>{dateLabel(date)}</strong>
        <small>{window}</small>
      </div>
    </div>
  )
}

export function Counter({
  value,
  set,
  max = 99,
  name = 'Quantity',
}: {
  value: number
  set: (n: number) => void
  max?: number
  name?: string
}) {
  return (
    <div className="counter">
      <button aria-label={'Decrease ' + name} disabled={value <= 1} onClick={() => set(value - 1)}>
        <Minus size={14} />
      </button>
      <output>{value}</output>
      <button aria-label={'Increase ' + name} disabled={value >= max} onClick={() => set(value + 1)}>
        <Plus size={14} />
      </button>
    </div>
  )
}
