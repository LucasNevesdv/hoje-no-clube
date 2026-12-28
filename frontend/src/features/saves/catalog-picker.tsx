import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { countryFlagPath } from "./country-flags.js";

export interface CatalogPickerOption {
  id: string;
  name: string;
}

interface CatalogPickerProps {
  id: string;
  label: string;
  placeholder: string;
  options: CatalogPickerOption[];
  selectedId: string;
  disabled: boolean;
  showFlags?: boolean;
  onChange(value: string): void;
}

function searchKey(value: string): string {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");
}

export function CatalogPicker({
  id,
  label,
  placeholder,
  options,
  selectedId,
  disabled,
  showFlags = false,
  onChange
}: CatalogPickerProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const activeRef = useRef<HTMLLIElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const selected = options.find((option) => option.id === selectedId) ?? null;
  const selectedFlag = showFlags && selected ? countryFlagPath(selected.id) : null;
  const selectedIndex = options.findIndex((option) => option.id === selectedId);
  const filteredOptions = useMemo(() => {
    const needle = searchKey(query.trim());
    return needle
      ? options.filter((option) => searchKey(option.name).includes(needle))
      : options;
  }, [options, query]);
  const activeOption = filteredOptions[activeIndex] ?? null;
  const listboxId = `${id}-options`;

  useLayoutEffect(() => {
    const list = listRef.current;
    const item = activeRef.current;
    if (!open || !list || !item) return;
    const position = item.getBoundingClientRect();
    const top = list.getBoundingClientRect().top + list.clientTop;
    const bottom = top + list.clientHeight;
    if (position.top < top) list.scrollTop += position.top - top;
    else if (position.bottom > bottom) list.scrollTop += position.bottom - bottom;
  }, [open, activeOption?.id]);

  const showOptions = () => {
    if (disabled) return;
    setOpen(true);
    setQuery("");
    setActiveIndex(Math.max(0, selectedIndex));
  };

  const choose = (option: CatalogPickerOption) => {
    onChange(option.id);
    setOpen(false);
    setQuery("");
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!open) showOptions();
      else setActiveIndex((index) => Math.max(0, Math.min(index + 1, filteredOptions.length - 1)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) showOptions();
      else setActiveIndex((index) => Math.max(0, index - 1));
    } else if (event.key === "Home" && open) {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === "End" && open) {
      event.preventDefault();
      setActiveIndex(Math.max(0, filteredOptions.length - 1));
    } else if (event.key === "Enter" && open && activeOption) {
      event.preventDefault();
      choose(activeOption);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      setQuery("");
    }
  };

  return (
    <div className="form-field catalog-picker-field">
      <label htmlFor={id}>{label}</label>
      <div
        className={`catalog-picker${open ? " is-open" : ""}`}
        ref={wrapperRef}
        onBlur={() => {
          window.setTimeout(() => {
            if (!wrapperRef.current?.contains(document.activeElement)) {
              setOpen(false);
              setQuery("");
            }
          }, 0);
        }}
      >
        <div className="catalog-picker-control">
          {selectedFlag && (
            <img className="catalog-picker-flag" src={selectedFlag} alt="" aria-hidden="true" />
          )}
          <input
            id={id}
            ref={inputRef}
            type="text"
            role="combobox"
            autoComplete="off"
            spellCheck={false}
            value={open ? query : selected?.name ?? ""}
            placeholder={placeholder}
            disabled={disabled}
            aria-expanded={open}
            aria-controls={listboxId}
            aria-haspopup="listbox"
            aria-autocomplete="list"
            aria-activedescendant={open && activeOption ? `${listboxId}-${activeOption.id}` : undefined}
            onFocus={showOptions}
            onChange={(event) => {
              setQuery(event.currentTarget.value);
              setOpen(true);
              setActiveIndex(0);
            }}
            onKeyDown={handleKeyDown}
          />
          <button
            className="catalog-picker-toggle"
            type="button"
            tabIndex={0}
            aria-label={`${open ? "Fechar" : "Abrir"} lista de ${label.toLocaleLowerCase("pt-BR")}`}
            aria-expanded={open}
            disabled={disabled}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              if (open) {
                setOpen(false);
                setQuery("");
              } else {
                showOptions();
                inputRef.current?.focus();
              }
            }}
          >
            <span aria-hidden="true">{open ? "⌃" : "⌄"}</span>
          </button>
        </div>
        {open && (
          <ul ref={listRef} className="catalog-picker-options" id={listboxId} role="listbox" aria-label={label}>
            {filteredOptions.map((option, index) => {
              const flag = showFlags ? countryFlagPath(option.id) : null;
              return (
                <li
                  className={`catalog-picker-option${index === activeIndex ? " is-active" : ""}`}
                  key={option.id}
                  ref={index === activeIndex ? activeRef : undefined}
                  id={`${listboxId}-${option.id}`}
                  role="option"
                  aria-selected={option.id === selectedId}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => choose(option)}
                >
                  {showFlags && <img className="catalog-picker-flag" src={flag ?? undefined} alt="" aria-hidden="true" />}
                  <span>{option.name}</span>
                </li>
              );
            })}
            {filteredOptions.length === 0 && <li className="catalog-picker-empty" role="status">Nenhum resultado</li>}
          </ul>
        )}
      </div>
    </div>
  );
}
