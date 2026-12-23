'use client'

import { Search, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useId, useRef, useState } from 'react'
import type { StorefrontProduct } from '@/features/products/hooks/useStorefrontData'
import { portions } from '@/features/storefront/product-options'
import { StoreImage } from '@/components/shared/StoreImage'
import { money } from '@/store'
import { AnimatedSearchPlaceholder } from './AnimatedSearchPlaceholder'
import { localized, useLanguage } from '@/lib/i18n'

type Props = {
  value: string
  onChange: (value: string) => void
  suggestions: StorefrontProduct[]
  onSubmit: (value: string) => void
  onBack?: () => void
  loading: boolean
  owner?: string
  categories?: {slug: string; nameEn: string; nameBn?: string; nameHi?: string}[]
  category?: string
  onCategory?: (slug: string) => void
  placeholderItems?: string[]
}

export function FishSearch({ value, onChange, suggestions, onSubmit, onBack, loading, owner, categories, category, onCategory, placeholderItems }: Props) {
  const { t, language } = useLanguage()
  const router = useRouter()
  const field = useRef<HTMLInputElement>(null)
  const list = useId()
  const [open, setOpen] = useState(false)
  const [index, setIndex] = useState(-1)
  const [recent, setRecent] = useState<string[]>([])
  const historyKey = 'rojfresh:searches:' + owner
  const options = value.trim() ? suggestions.slice(0, 5) : recent
  const expanded = open && !loading && options.length > 0
  const selected = expanded ? options[index] : undefined

  useEffect(() => {
    if (onBack) return
    function shortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        field.current?.focus()
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [onBack])

  useEffect(() => {
    if (selected) document.getElementById(list + '-' + index)?.scrollIntoView({ block: 'nearest' })
  }, [selected, index, list])

  function show() {
    setOpen(true)
    setIndex(-1)
  }

  function submit(option?: StorefrontProduct | string) {
    const term = typeof option === 'string' ? option : option?.name ?? value.trim()
    setOpen(false)
    field.current?.blur()
    if (owner && term) {
      const items = [term.slice(0,80), ...recent.filter(q => q.toLowerCase() !== term.toLowerCase())].slice(0,6)
      try { localStorage.setItem(historyKey, JSON.stringify(items)) } catch {}
    }
    if (option && typeof option !== 'string') router.push('/product/' + option.slug)
    else {
      if (term !== value) onChange(term)
      onSubmit(term)
    }
  }

  return (
    <form className="fish-search" role="search"
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false) }}
      onSubmit={event => { event.preventDefault(); submit(selected) }}>
      <div className="fish-search-box">
        <div className="find-field relative">
          <Search className="search-leading" size={20} aria-hidden="true" />
          <AnimatedSearchPlaceholder active={!value} items={placeholderItems} />
          <input className="fish-search-input" id="fish-query" ref={field} type="search"
            autoFocus={!!onBack} autoComplete="off" enterKeyHint="search"
            aria-label={t('Search fish by name')} placeholder="" value={value}
            role="combobox" aria-autocomplete="list" aria-expanded={expanded}
            aria-controls={expanded ? list : undefined}
            aria-activedescendant={selected ? list + '-' + index : undefined}
            onFocus={() => {
              if (owner) {
                try {
                  const items = JSON.parse(localStorage.getItem(historyKey) || '[]')
                  setRecent(Array.isArray(items) ? items.filter(q => typeof q === 'string').slice(0,6) : [])
                } catch { setRecent([]) }
              }
              show()
            }} onClick={show}
            onChange={event => { onChange(event.target.value); show() }}
            onKeyDown={event => {
              if (event.nativeEvent.isComposing) return
              if (event.key === 'Escape') {
                event.preventDefault()
                if (open && (expanded || value.trim())) setOpen(false)
                else onBack?.()
              }
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                if (options.length) {
                  event.preventDefault()
                  setOpen(true)
                  setIndex(event.key === 'ArrowDown' ? (index + 1) % options.length :
                    index <= 0 ? options.length - 1 : index - 1)
                } else if (onBack && event.key === 'ArrowDown') {
                  document.querySelector<HTMLElement>('.catch-photo a')?.focus()
                }
              }
            }} />
          {value && <button type="button" className="fish-clear" aria-label="Clear search"
            onClick={() => { onChange(''); field.current?.focus(); setOpen(false) }}>
            <X size={18} aria-hidden="true" />
          </button>}
          {!value && !onBack && <kbd className="header-search-shortcut" aria-hidden="true">Ctrl + K</kbd>}
        </div>
        {categories && <select aria-label="Search category" value={category} onChange={event => {
          onCategory?.(event.target.value)
          setIndex(-1)
        }}>
          <option value="">All</option>
          {categories.map(c => <option key={c.slug} value={c.slug}>{localized(language, { en: c.nameEn, hi: c.nameHi, bn: c.nameBn })}</option>)}
        </select>}
      </div>
      {open && !!value.trim() && !expanded && (
        <div className="fish-options" role="status">{loading ? t('Loading fish…') : t('No matches. Try another name or clear filters.')}</div>
      )}
      {expanded && (
        <ul className="fish-options" role="listbox" aria-label={value.trim() ? 'Matching fish' : 'Recent searches'} id={list}>
          {options.map((option, i) => (
            <li role="option" key={typeof option === 'string' ? option : option.id} id={list + '-' + i} aria-selected={index === i}
              onMouseDown={event => event.preventDefault()} onClick={() => submit(option)}>
              {typeof option === 'string' ? <>Recent · {option}</> : <>
                {option.imagePath && <StoreImage src={option.imagePath} alt="" width={44} height={44}/>}
                <div>{localized(language, { en: option.name, hi: option.hi, bn: option.bn })}
                  <small>{option.price > 0 && money(option.price) + '/kg · '}{portions(option).length ? 'In stock' : 'Unavailable'}</small>
                </div>
              </>}
            </li>
          ))}
        </ul>
      )}
    </form>
  )
}
