import { A } from '@solidjs/router'
import { Heart, House, Settings, type LucideProps } from 'lucide-solid'
import { For, type Component } from 'solid-js'
import { Dynamic } from 'solid-js/web'

type NavItem = {
  href: string
  label: string
  icon: Component<LucideProps>
  /** Точное совпадение пути — нужно только корню, иначе он подсвечен везде. */
  exact: boolean
}

const NAV_ITEMS: readonly NavItem[] = [
  { href: '/', label: 'Главная', icon: House, exact: true },
  { href: '/settings', label: 'Настройки', icon: Settings, exact: false },
  { href: '/favorites', label: 'Избранные', icon: Heart, exact: true },
]

/** Нижняя навигация: 4 вкладки, активная — токеном accent, с учётом safe-area. */
export function BottomNav() {
  return (
    <nav
      aria-label="Основная навигация"
      class="w-full overflow-hidden rounded-[2rem] bg-background/70 backdrop-blur-xl"
    >
      <ul class="mx-auto flex h-nav w-full max-w-3xl items-stretch p-1.5">
        <For each={NAV_ITEMS}>
          {(item) => (
            <li class="flex min-w-0 flex-1">
              <A
                href={item.href}
                end={item.exact}
                class="flex min-h-11 w-full flex-col items-center justify-center gap-1 px-1 no-highlight transition-[color,transform] duration-150 active:scale-95"
                activeClass="text-accent bg-foreground/10 rounded-full"
                inactiveClass="text-muted"
              >
                <Dynamic component={item.icon} size={22} aria-hidden="true" />
                <span class="w-full truncate text-center text-[11px] leading-none font-medium">
                  {item.label}
                </span>
              </A>
            </li>
          )}
        </For>
      </ul>
    </nav>
  )
}
