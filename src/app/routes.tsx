import { Navigate, type RouteDefinition } from '@solidjs/router'
import { lazy } from 'solid-js'

/**
 * Экраны грузятся лениво: стартовый бандл держим маленьким, WebView на телефоне
 * не любит большие чанки. Имя экспорта = имени файла (см. договорённости).
 */

const HomeScreen = lazy(async () => ({
  default: (await import('@/features/home/ui/HomeScreen')).HomeScreen,
}))

const SettingsScreen = lazy(async () => ({
  default: (await import('@/features/settings/ui/SettingsScreen')).SettingsScreen,
}))

const HiddenTracksScreen = lazy(async () => ({
  default: (await import('@/features/settings/ui/HiddenTracksScreen')).HiddenTracksScreen,
}))

export const routes: RouteDefinition[] = [
  { path: '/', component: HomeScreen },
  { path: '/favorites', component: HomeScreen },
  { path: '/settings', component: SettingsScreen },
  { path: '/settings/hidden-tracks', component: HiddenTracksScreen },
  { path: '*', component: () => <Navigate href="/" /> },
]
