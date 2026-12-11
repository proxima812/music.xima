import { useLocation, useNavigate } from '@solidjs/router'
import { FolderPlus, Heart, Shuffle } from 'lucide-solid'
import { createEffect, createMemo, createResource, createSignal, Match, onCleanup, Show, Switch } from 'solid-js'

import { useSettings } from '@/app/providers'
import {
  ensureLibrarySubscription,
  librarySort,
  libraryVersion,
  setLibrarySort,
  tracksList,
  TRACK_FORMS,
  watchScrollBottom,
} from '@/features/library/model/library-store'
import { ErrorState, ListSkeleton } from '@/features/library/ui/LibraryStates'
import { SortMenu } from '@/features/library/ui/SortMenu'
import { usePlayer } from '@/features/player/model/player-store'
import { TrackMenu } from '@/features/player/ui/TrackMenu'
import { favoriteList, type Track } from '@/shared/ipc'
import { isFavorite, toggleFavorite } from '@/features/player/model/favorites'
import { formatPlural } from '@/shared/lib'
import {
  Button,
  EmptyState,
  IconButton,
  Screen,
  Spinner,
  TopBar,
  TrackRow,
  TRACK_ROW_HEIGHT,
  VirtualList,
} from '@/shared/ui'

/**
 * Главная открывается на избранном. Все песни доступны во втором разделе.
 */
export function HomeScreen() {
  const navigate = useNavigate()
  const location = useLocation()
  const [section, setSection] = createSignal<'favorites' | 'all'>('favorites')
  createEffect(() => {
    location.pathname
    setSection('favorites')
  })
  const [favorites, { refetch: refetchFavorites }] = createResource(libraryVersion, favoriteList)
  const items = createMemo(() => {
    if (section() === 'all') return tracksList.items()
    const known = new Map(
      [...(favorites() ?? []), ...tracksList.items()].map((track) => [track.id, track]),
    )
    return [...known.values()].filter(isFavorite)
  })
  const player = usePlayer()
  const settings = useSettings()

  const [scroller, setScroller] = createSignal<HTMLDivElement | null>(null)
  const [menuTrack, setMenuTrack] = createSignal<Track | null>(null)

  // Порядок списка хранится в настройках, стор только следует за ней —
  // так главная и вкладка «Песни» показывают одно и то же.
  createEffect(() => {
    setLibrarySort(settings.value().librarySort)
  })

  createEffect(() => {
    librarySort()
    libraryVersion()
    ensureLibrarySubscription()
    tracksList.load()
  })

  createEffect(() => {
    const element = scroller()
    if (element === null) return
    onCleanup(
      watchScrollBottom(element, () => {
        tracksList.load()
      }),
    )
  })

  const playFrom = (index: number | undefined): void => {
    const queue = items()
    if (queue.length === 0) return
    player.setShuffle(false)
    // Главная — это список, а не витрина плеера: трек уходит играть, но экран
    // остаётся на месте, чтобы можно было листать дальше.
    player.playTracks(
      queue.map((track) => track.id),
      index ?? 0,
      { openFull: false },
    )
  }

  const shuffleAll = (): void => {
    const queue = items()
    if (queue.length === 0) return
    player.setShuffle(true)
    player.playTracks(
      queue.map((track) => track.id),
      Math.floor(Math.random() * queue.length),
      { openFull: false },
    )
  }

  const isCurrent = (track: Track): boolean => player.state.trackId === track.id

  return (
    <Screen scrollable={false}>
      <TopBar title="xima.music" />
      <div class="flex shrink-0 gap-2 px-4 pb-4" role="group" aria-label="Песни">
        <Button variant={section() === 'favorites' ? 'secondary' : 'ghost'} aria-pressed={section() === 'favorites'} onClick={() => setSection('favorites')}>Избранные</Button>
        <Button variant={section() === 'all' ? 'secondary' : 'ghost'} aria-pressed={section() === 'all'} onClick={() => setSection('all')}>Все песни</Button>
      </div>

      <Switch>
        <Match when={tracksList.items().length === 0 && tracksList.error() !== null || section() === 'favorites' && favorites.error !== undefined}>
          <ErrorState
            message={tracksList.error() ?? String(favorites.error ?? '')}
            onRetry={() => {
              tracksList.retry()
              void refetchFavorites()
            }}
          />
        </Match>

        <Match when={!tracksList.loaded() || (section() === 'favorites' && favorites.loading)}>
          <ListSkeleton />
        </Match>

        <Match when={section() === 'favorites' && items().length === 0}>
          <EmptyState icon={<Heart aria-hidden="true" />} title="Избранных песен пока нет" description="Добавьте песни для постоянного прослушивания из раздела «Все песни»." action={<Button onClick={() => setSection('all')}>Добавить песни</Button>} />
        </Match>
        <Match when={tracksList.items().length === 0}>
          <EmptyState
            class="min-h-[60vh]"
            icon={<FolderPlus aria-hidden="true" />}
            title="Библиотека пуста"
            description="Добавьте папку с музыкой — приложение просканирует её и соберёт библиотеку."
            action={
              <Button
                variant="primary"
                onClick={() => {
                  navigate('/settings')
                }}
              >
                Добавить папку
              </Button>
            }
          />
        </Match>

        <Match when={items().length > 0}>
          <div class="flex min-h-11 shrink-0 items-center justify-between gap-3 px-4 pb-2">
            <span class="truncate text-xs text-muted tabular-nums">
              {formatPlural(section() === 'all' ? tracksList.total() : items().length, TRACK_FORMS)}
            </span>
            <div class="flex shrink-0 items-center gap-1">
              <Button size="sm" variant="tertiary" onClick={shuffleAll}>
                <Shuffle size={16} aria-hidden="true" />
                Перемешать
              </Button>
              <SortMenu
                value={settings.value().librarySort}
                onChange={(sort) => {
                  settings.set('librarySort', sort)
                }}
              />
            </div>
          </div>

          <div ref={setScroller} class="relative min-h-0 flex-1">
            <VirtualList
              items={items()}
              estimateSize={TRACK_ROW_HEIGHT}
              contentClass="pb-player-stack"
            >
              {(track, index) => (
                <div class="flex items-center">
                  <div class="min-w-0 flex-1">
                    <TrackRow
                      track={track}
                      index={index}
                      active={isCurrent(track)}
                      onPlay={(_track, position) => {
                        playFrom(position)
                      }}
                      onMenu={(selected) => {
                        setMenuTrack(selected)
                      }}
                    />
                  </div>
                  <IconButton label={isFavorite(track) ? `Убрать из избранного: ${track.title}` : `В избранное: ${track.title}`} class="mr-3 shrink-0" onClick={() => toggleFavorite(track)}>
                    <Heart size={20} fill={isFavorite(track) ? 'currentColor' : 'none'} aria-hidden="true" />
                  </IconButton>
                </div>
              )}
            </VirtualList>

            <Show when={tracksList.loading()}>
              <div class="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center pb-2">
                <Spinner size="sm" color="accent" />
              </div>
            </Show>
          </div>
        </Match>
      </Switch>

      <TrackMenu
        track={menuTrack()}
        open={menuTrack() !== null}
        onOpenChange={(open) => {
          if (!open) setMenuTrack(null)
        }}
      />
    </Screen>
  )
}
