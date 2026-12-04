import type { Theme } from 'vitepress'
import DefaultTheme from 'vitepress/theme'
import type { Component } from 'vue'
import Layout from './Layout.vue'
import './custom.css'

// Every component is registered globally under its file name so markdown pages can use it
// without an import.
const components = import.meta.glob<Component>('@/components/**/*.vue', {
  eager: true,
  import: 'default',
})

export default {
  extends: DefaultTheme,
  Layout,
  enhanceApp({ app }) {
    for (const [path, component] of Object.entries(components)) {
      app.component(path.slice(path.lastIndexOf('/') + 1, -'.vue'.length), component)
    }
  },
} satisfies Theme
