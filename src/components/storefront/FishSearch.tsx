'use client'

import { Search, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'

export const searchPlaceholder = 'Search for fresh fish...'

type Props = {
  value: string
  onChange: (value: string) => void
  suggestions?: { id: string; name: string; bn?: string }[]
  onSubmit?: (value: string) => void
  onOpen?: () => void
  onBack?: () => void
}

export function FishSearch({ value, onChange, suggestions = [], onSubmit, onOpen, onBack }: Props) {
  const field = useRef<HTMLInputElement>(null)
  const root = useRef<HTMLFormElement>(null)
  const list = useId()
  const [open, setOpen] = useState(false)
  const [index, setIndex] = useState(-1)
  const options = suggestions.slice(0, 5)
  const expanded = open && !!value.trim() && options.length > 0
  const selected = expanded ? options[index] : undefined

  useEffect(() => {
    if (!open) return
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  function show() {
    setOpen(true)
    setIndex(-1)
  }

  function submit(term: string) {
    setOpen(false)
    setIndex(-1)
    if (term !== value) onChange(term)
    onSubmit?.(term)
    field.current?.blur()
  }

  return (
    <form className="fish-search" role="search" ref={root}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false) }}
      onSubmit={event => {
        event.preventDefault()
        if (onOpen) onOpen()
        else submit(selected?.name ?? value.trim())
      }}>
      <div className="fish-search-box">
        {onOpen ? (
          <button className="find-field" type="button" aria-label="Search fish" onClick={onOpen}>
            <Search size={20} aria-hidden="true" />
            <span>{value || searchPlaceholder}</span>
          </button>
        ) : (
          <div className="find-field">
            <Search size={20} aria-hidden="true" onClick={() => field.current?.focus()} />
            <input className="fish-search-input" id="fish-query" ref={field} type="search"
              autoFocus={!!onBack} autoComplete="off" enterKeyHint="search"
              aria-label="Search fish by name" placeholder={searchPlaceholder} value={value}
              role="combobox" aria-autocomplete="list" aria-expanded={expanded}
              aria-controls={expanded ? list : undefined}
              aria-activedescendant={selected ? list + '-' + index : undefined}
              onFocus={show} onClick={show}
              onChange={event => { onChange(event.target.value); show() }}
              onKeyDown={event => {
                if (event.nativeEvent.isComposing) return
                if (event.key === 'Enter' && selected) {
                  event.preventDefault()
                  submit(selected.name)
                }
                if (event.key === 'Escape') {
                  event.preventDefault()
                  if (expanded) setOpen(false)
                  else onBack?.()
                }
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  if (expanded) {
                    event.preventDefault()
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
          </div>
        )}
        <button className="fish-submit" type="submit">Search</button>
      </div>
      {expanded && (
        <ul className="fish-options" role="listbox" aria-label="Matching fish" id={list}>
          {options.map((product, i) => (
            <li role="option" key={product.id} id={list + '-' + i} aria-selected={selected === product}
              onMouseDown={event => event.preventDefault()} onClick={() => submit(product.name)}>
              {product.name} {product.bn && <span lang="bn">{product.bn}</span>}
            </li>
          ))}
        </ul>
      )}
    </form>
  )
}
