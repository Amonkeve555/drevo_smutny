"use client";
import { useEffect, useId, useRef, useState } from "react";
import type { MapySuggestion } from "@/domain/mapy";

// Shared across fields: one answer per query, and no more calls once the server says Mapy.com is off.
const cache = new Map<string, MapySuggestion[]>();
let unavailable = false;

type Props = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "role"
> & {
  value: string;
  onValueChange(value: string): void;
};

/**
 * Text input with Mapy.com address suggestions. Typing stays free text; a
 * suggestion only fills the field when the person picks it.
 */
export function AddressInput({ value, onValueChange, ...input }: Props) {
  const listId = useId();
  const [items, setItems] = useState<MapySuggestion[]>([]),
    [open, setOpen] = useState(false),
    [active, setActive] = useState(-1);
  const typed = useRef(false);
  const query = value.trim();
  useEffect(() => {
    if (!typed.current || unavailable || query.length < 3) return;
    const cached = cache.get(query);
    const controller = new AbortController();
    const timer = window.setTimeout(
      async () => {
        let next = cached;
        if (!next) {
          try {
            const response = await fetch("/api/maps/suggest", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ query }),
              signal: controller.signal,
            });
            if (response.status === 503 || response.status === 401) {
              unavailable = true;
              return;
            }
            if (!response.ok) return;
            const data = (await response.json()) as {
              items?: MapySuggestion[];
            };
            next = Array.isArray(data.items) ? data.items : [];
            cache.set(query, next);
          } catch {
            return;
          }
        }
        if (controller.signal.aborted) return;
        setItems(next);
        setActive(-1);
        setOpen(next.length > 0);
      },
      cached ? 0 : 350,
    );
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query]);
  const pick = (item: MapySuggestion) => {
    typed.current = false;
    onValueChange(item.value);
    setOpen(false);
    setItems([]);
  };
  const showing = open && items.length > 0 && query.length >= 3;
  return (
    <span className="address-input">
      <input
        {...input}
        value={value}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showing}
        aria-controls={listId}
        aria-activedescendant={
          showing && active >= 0 ? `${listId}-${active}` : undefined
        }
        autoComplete="off"
        onChange={(event) => {
          typed.current = true;
          onValueChange(event.target.value);
        }}
        onBlur={(event) => {
          setOpen(false);
          input.onBlur?.(event);
        }}
        onKeyDown={(event) => {
          if (showing && event.key === "ArrowDown") {
            event.preventDefault();
            setActive((index) => (index + 1) % items.length);
          } else if (showing && event.key === "ArrowUp") {
            event.preventDefault();
            setActive((index) => (index <= 0 ? items.length - 1 : index - 1));
          } else if (showing && event.key === "Enter" && active >= 0) {
            event.preventDefault();
            pick(items[active]);
          } else if (event.key === "Escape" && showing) {
            event.preventDefault();
            setOpen(false);
          }
          input.onKeyDown?.(event);
        }}
      />
      <ul
        id={listId}
        role="listbox"
        aria-label="Návrhy adres z Mapy.com"
        className="address-suggestions"
        hidden={!showing}
      >
        {showing &&
          items.map((item, index) => (
            <li
              key={`${item.value}-${index}`}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              className={index === active ? "is-active" : ""}
              // Keep focus in the input so blur doesn't close the list first.
              onMouseDown={(event) => {
                event.preventDefault();
                pick(item);
              }}
            >
              <strong>{item.name}</strong>
              {item.location && <small>{item.location}</small>}
            </li>
          ))}
      </ul>
    </span>
  );
}
