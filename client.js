/**
 * dsh-ease-of-use-mod — model navigator for the composer.
 *
 * Adds a tree-shaped model navigator beside the composer's model seat, with the
 * recently used models pinned at the top of its panel. Everything reads and
 * writes the SAME per-session `ModelDirectory` the shipped model menu uses, so a
 * switch made here and a switch made in the native menu stay in sync in both
 * directions, and every provider registered by any LLM plugin (Doubao, free
 * models, …) appears automatically because it comes from the one shared
 * Host catalog.
 */
window.__ModuleLoader__.load({
  id: 'dsh-ease-of-use-mod',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useRef, useEffect, useCallback, useMemo, useSyncExternalStore, useId } = React

    const NS = 'easeNav'
    const RECENT_KEY = 'dsh-ease-mod/recent-models'
    const MAX_RECENT = 5
    const PANE_KEY = 'ease-model-nav'
    const PANEL_WIDTH = 320

    /** Dictionaries registered for this plugin's namespace. */
    const ZH = {
      trigger: '模型导航',
      search: '搜索模型…',
      recent: '最近使用',
      loading: '正在读取模型列表…',
      noMatch: '没有匹配的模型',
      hint: '点击即切换 · 与原生菜单同步',
    }
    const EN = {
      trigger: 'Model navigator',
      search: 'Search models…',
      recent: 'Recently used',
      loading: 'Reading the model list…',
      noMatch: 'No matching model',
      hint: 'Click to switch · synced with the native menu',
    }

    /** localStorage-backed recent-model list, newest first. */
    const recentStore = {
      read() {
        try {
          const raw = window.localStorage.getItem(RECENT_KEY)
          if (raw === null) return []
          const parsed = JSON.parse(raw)
          if (!Array.isArray(parsed)) return []
          return parsed.filter((entry) => entry !== null && typeof entry === 'object'
            && typeof entry.provider === 'string' && typeof entry.model === 'string').slice(0, MAX_RECENT)
        } catch (error) {
          return []
        }
      },
      remember(provider, model) {
        const current = recentStore.read()
        const head = current[0]
        if (head !== undefined && head.provider === provider && head.model === model) return current
        const next = [
          { provider, model, time: Date.now() },
          ...current.filter((entry) => !(entry.provider === provider && entry.model === model)),
        ].slice(0, MAX_RECENT)
        try {
          window.localStorage.setItem(RECENT_KEY, JSON.stringify(next))
        } catch (error) {
          /* storage blocked: the in-memory list still works for this page */
        }
        return next
      },
    }

    /** Resolve a model display name, falling back to its id when it left the catalog. */
    function labelOf(groups, provider, model) {
      for (const group of groups) {
        if (group.id !== provider) continue
        for (const entry of group.models) {
          if (entry.id === model) return entry.name
        }
      }
      return model
    }

    /** Whether a recorded model still exists in the live catalog. */
    function inCatalog(groups, provider, model) {
      return groups.some((group) => group.id === provider
        && group.models.some((entry) => entry.id === model))
    }

    /**
     * Filter provider groups by a case-insensitive substring over model name/id.
     * @param groups - catalog provider groups.
     * @param query - raw search text.
     * @returns groups holding only matching models; a blank query returns all.
     */
    function filterGroups(groups, query) {
      const needle = query.trim().toLowerCase()
      if (needle === '') return groups
      const result = []
      for (const group of groups) {
        const models = group.models.filter((entry) => entry.name.toLowerCase().includes(needle)
          || entry.id.toLowerCase().includes(needle))
        if (models.length > 0) result.push({ ...group, models })
      }
      return result
    }

    /** Inline styles; theme tokens only, so light and dark both follow the host. */
    const css = {
      trigger: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        height: '28px',
        padding: '0 10px',
        borderRadius: '7px',
        border: '1px solid var(--dsw-alias-border-l1)',
        background: 'transparent',
        color: 'var(--dsw-alias-label-primary)',
        font: 'inherit',
        fontSize: '12px',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      },
      triggerOpen: {
        borderColor: 'var(--dsw-alias-brand-primary)',
        color: 'var(--dsw-alias-brand-primary)',
      },
      panel: {
        width: `${PANEL_WIDTH}px`,
        maxHeight: '360px',
        overflowY: 'auto',
        padding: '8px',
        borderRadius: '12px',
        border: '1px solid var(--dsw-alias-border-l2)',
        background: 'var(--dsw-alias-bg-overlay)',
        color: 'var(--dsw-alias-label-primary)',
        boxShadow: '0 8px 28px rgba(0,0,0,0.28)',
        fontSize: '12px',
        textAlign: 'left',
      },
      sectionTitle: {
        padding: '2px 6px 6px',
        color: 'var(--dsw-alias-label-secondary)',
        fontSize: '11px',
        fontWeight: 600,
      },
      search: {
        width: '100%',
        height: '28px',
        marginBottom: '8px',
        padding: '0 8px',
        borderRadius: '7px',
        border: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-layer-1)',
        color: 'var(--dsw-alias-label-primary)',
        font: 'inherit',
        fontSize: '12px',
        boxSizing: 'border-box',
      },
      row: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        width: '100%',
        minHeight: '26px',
        padding: '2px 6px',
        borderRadius: '6px',
        border: 'none',
        background: 'transparent',
        color: 'var(--dsw-alias-label-primary)',
        font: 'inherit',
        fontSize: '12px',
        textAlign: 'left',
        cursor: 'pointer',
      },
      rowSelected: {
        background: 'color-mix(in srgb, var(--dsw-alias-brand-primary) 18%, transparent)',
        color: 'var(--dsw-alias-brand-primary)',
      },
      rowDisabled: { cursor: 'default', opacity: 0.55 },
      name: { flex: '1 1 auto', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      count: { flex: '0 0 auto', color: 'var(--dsw-alias-label-secondary)', fontSize: '10px' },
      groupRow: { fontWeight: 600 },
      childRow: { paddingLeft: '22px', fontWeight: 400 },
      divider: { height: '1px', margin: '8px 0', background: 'var(--dsw-alias-border-l1)' },
      footer: { padding: '6px', color: 'var(--dsw-alias-label-secondary)', fontSize: '10px' },
      error: {
        padding: '6px',
        marginBottom: '6px',
        borderRadius: '6px',
        color: 'var(--dsw-alias-state-error-primary)',
        fontSize: '11px',
      },
    }

    /** Small tree glyph, inheriting currentColor. */
    function TreeIcon() {
      return h('svg', { width: 13, height: 13, viewBox: '0 0 16 16', 'aria-hidden': true, style: { flex: '0 0 auto' } },
        h('path', { d: 'M4 2v12M4 4h3M4 8h3M4 12h3', stroke: 'currentColor', strokeWidth: 1.4, fill: 'none', strokeLinecap: 'round' }),
        h('circle', { cx: 9, cy: 4, r: 1.4, fill: 'currentColor' }),
        h('circle', { cx: 9, cy: 8, r: 1.4, fill: 'currentColor' }),
        h('circle', { cx: 9, cy: 12, r: 1.4, fill: 'currentColor' }),
      )
    }

    /** Chevron showing whether a provider row is expanded. */
    function Caret({ open }) {
      return h('svg', { width: 10, height: 10, viewBox: '0 0 10 10', 'aria-hidden': true, style: { flex: '0 0 auto' } },
        h('path', {
          d: open ? 'M2 3.5L5 6.5L8 3.5' : 'M3.5 2L6.5 5L3.5 8',
          stroke: 'currentColor', strokeWidth: 1.3, fill: 'none',
          strokeLinecap: 'round', strokeLinejoin: 'round',
        }))
    }

    /** Clock glyph for recent entries. */
    function ClockIcon() {
      return h('svg', { width: 11, height: 11, viewBox: '0 0 12 12', 'aria-hidden': true, style: { flex: '0 0 auto', opacity: 0.7 } },
        h('circle', { cx: 6, cy: 6, r: 4.6, stroke: 'currentColor', strokeWidth: 1.2, fill: 'none' }),
        h('path', { d: 'M6 3.6V6l1.8 1.1', stroke: 'currentColor', strokeWidth: 1.2, fill: 'none', strokeLinecap: 'round' }))
    }

    /** Check glyph for the selected entry. */
    function Check() {
      return h('svg', { width: 12, height: 12, viewBox: '0 0 12 12', 'aria-hidden': true, style: { flex: '0 0 auto' } },
        h('path', { d: 'M2.5 6.2L4.8 8.5L9.5 3.8', stroke: 'currentColor', strokeWidth: 1.6, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' }))
    }

    return {
      inject: ['slots', 'modelDirectories', 'locale'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, 'zh', ZH), 'dsh-ease-of-use-mod: zh dictionary')
        ctx.effect(() => ctx.locale.register(NS, 'en', EN), 'dsh-ease-of-use-mod: en dictionary')

        // Reads the active locale at call time, so a locale switch needs no re-register.
        const t = ctx.locale.bind(NS)

        /**
         * Build the shared navigator face for one session.
         * @param sessionId - the composer's session.
         * @returns the shared directory plus store/load/select verbs.
         */
        function connect(sessionId) {
          const directory = ctx.modelDirectories.directoryFor(sessionId)
          return {
            subscribe: (listener) => directory.store.subscribe(listener),
            snapshot: () => directory.store.getSnapshot(),
            load: () => { directory.load().catch(() => { /* surfaced on the store */ }) },
            select: (selection) => directory.select(selection),
          }
        }

        /**
         * Subscribe to the session directory and keep the recent list current.
         * Recording lives here rather than in the panel so a switch made through
         * the NATIVE menu is recorded too, even while the panel is closed.
         * @param conn - session face.
         * @returns catalog state and the recent list.
         */
        function useDirectory(conn) {
          const state = useSyncExternalStore(conn.subscribe, conn.snapshot)
          const [recent, setRecent] = useState(() => recentStore.read())
          const provider = state.current === null ? null : state.current.provider
          const model = state.current === null ? null : state.current.model

          useEffect(() => { conn.load() }, [conn])
          useEffect(() => {
            if (provider === null || model === null) return
            setRecent(recentStore.remember(provider, model))
          }, [provider, model])

          return { state, recent }
        }

        /**
         * Select one model, reporting failure through the supplied sinks.
         * @param conn - session face.
         * @param provider - provider id.
         * @param model - model id.
         * @param reportFailure - optional host toast sink.
         * @param setError - local error sink.
         * @returns whether the selection succeeded.
         */
        async function choose(conn, provider, model, reportFailure, setError) {
          setError(null)
          const result = await conn.select({ provider, model })
          if (result !== undefined && result.ok === false) {
            setError(`${result.error.code}: ${result.error.message}`)
            if (typeof reportFailure === 'function') reportFailure(`${result.error.code}: ${result.error.message}`)
            return false
          }
          return true
        }

        /** Navigator body shared by the floating panel and the in-menu pane. */
        function Navigator({ props, onPick, inline }) {
          const { sessionId, reportFailure } = props
          const conn = useMemo(() => connect(sessionId), [sessionId])
          const { state, recent } = useDirectory(conn)
          const [query, setQuery] = useState('')
          const [error, setError] = useState(null)
          const [expanded, setExpanded] = useState(null)

          const groups = state.groups
          const currentProvider = state.current === null ? null : state.current.provider
          const currentModel = state.current === null ? null : state.current.model
          const busy = state.pending !== null
          const selecting = query.trim() !== ''
          const activeProvider = expanded ?? currentProvider
          const shown = filterGroups(groups, query)
          // Deleted models (or uninstalled model plugins) leave the shared catalog;
          // keep them out of the recent list instead of showing a dead entry.
          const visibleRecent = recent.filter((entry) => inCatalog(groups, entry.provider, entry.model))

          const pick = useCallback(async (provider, model) => {
            if (busy) return
            const ok = await choose(conn, provider, model, reportFailure, setError)
            if (ok && typeof onPick === 'function') onPick()
          }, [busy, conn, reportFailure, onPick])

          const body = []

          if (state.status === 'loading' && groups.length === 0) {
            body.push(h('div', { key: 'loading', style: css.footer }, t('loading')))
          }
          if (error !== null) body.push(h('div', { key: 'error', style: css.error }, error))
          else if (state.error !== null) body.push(h('div', { key: 'store-error', style: css.error }, state.error))

          if (visibleRecent.length > 0 && !selecting) {
            body.push(h('div', { key: 'recent-title', style: css.sectionTitle }, t('recent')))
            for (const entry of visibleRecent) {
              const selected = entry.provider === currentProvider && entry.model === currentModel
              const name = labelOf(groups, entry.provider, entry.model)
              body.push(h('button', {
                key: `recent:${entry.provider}/${entry.model}`,
                type: 'button',
                role: 'menuitemradio',
                'aria-checked': selected,
                disabled: busy,
                title: name,
                style: { ...css.row, ...(selected ? css.rowSelected : {}), ...(busy ? css.rowDisabled : {}) },
                onClick: () => { void pick(entry.provider, entry.model) },
              },
              h(ClockIcon),
              h('span', { style: css.name }, name),
              selected ? h(Check) : null,
              ))
            }
            body.push(h('div', { key: 'divider', style: css.divider }))
          }

          for (const group of shown) {
            const isOpen = selecting || group.id === activeProvider
            body.push(h('button', {
              key: `group:${group.id}`,
              type: 'button',
              'aria-expanded': isOpen,
              style: { ...css.row, ...css.groupRow },
              onClick: () => { setExpanded(isOpen && !selecting ? null : group.id) },
            },
            h(Caret, { open: isOpen }),
            h('span', { style: css.name }, group.name),
            h('span', { style: css.count }, String(group.models.length)),
            ))

            if (!isOpen) continue
            for (const entry of group.models) {
              const selected = group.id === currentProvider && entry.id === currentModel
              body.push(h('button', {
                key: `model:${group.id}/${entry.id}`,
                type: 'button',
                role: 'menuitemradio',
                'aria-checked': selected,
                disabled: busy,
                title: entry.name,
                style: { ...css.row, ...css.childRow, ...(selected ? css.rowSelected : {}), ...(busy ? css.rowDisabled : {}) },
                onClick: () => { void pick(group.id, entry.id) },
              },
              h('span', { style: css.name }, entry.name),
              selected ? h(Check) : null,
              ))
            }
          }

          if (groups.length > 0 && shown.length === 0) {
            body.push(h('div', { key: 'no-match', style: css.footer }, t('noMatch')))
          }
          if (!inline) body.push(h('div', { key: 'hint', style: css.footer }, t('hint')))

          return h('div', null,
            h('input', {
              type: 'search',
              value: query,
              placeholder: t('search'),
              'aria-label': t('search'),
              style: css.search,
              onChange: (event) => { setQuery(event.currentTarget.value) },
            }),
            body)
        }

        /** Surface 1: the trigger beside the model seat. */
        function NavTrigger(props) {
          const { sessionId, useDocumentPortal } = props
          const conn = useMemo(() => connect(sessionId), [sessionId])
          // Mount the directory subscription here so recent entries are recorded
          // even when the panel has never been opened.
          useDirectory(conn)
          const [open, setOpen] = useState(false)
          const [anchor, setAnchor] = useState({ left: 0, bottom: 0 })
          const triggerRef = useRef(null)
          const panelRef = useRef(null)
          const id = useId()
          const Portal = typeof useDocumentPortal === 'function' ? useDocumentPortal() : null

          const place = useCallback(() => {
            const node = triggerRef.current
            if (node === null) return
            const rect = node.getBoundingClientRect()
            const maxLeft = Math.max(8, window.innerWidth - PANEL_WIDTH - 8)
            setAnchor({
              left: Math.min(Math.max(8, rect.left), maxLeft),
              bottom: Math.max(8, window.innerHeight - rect.top + 8),
            })
          }, [])

          useEffect(() => {
            if (!open) return undefined
            place()
            const onPointer = (event) => {
              const target = event.target
              if (triggerRef.current?.contains(target) === true) return
              if (panelRef.current?.contains(target) === true) return
              setOpen(false)
            }
            const onKey = (event) => {
              if (event.key !== 'Escape') return
              setOpen(false)
              triggerRef.current?.focus()
            }
            window.addEventListener('resize', place)
            window.addEventListener('scroll', place, true)
            document.addEventListener('pointerdown', onPointer, true)
            document.addEventListener('keydown', onKey)
            return () => {
              window.removeEventListener('resize', place)
              window.removeEventListener('scroll', place, true)
              document.removeEventListener('pointerdown', onPointer, true)
              document.removeEventListener('keydown', onKey)
            }
          }, [open, place])

          const panel = open
            ? h('div', {
              id,
              ref: panelRef,
              role: 'dialog',
              'aria-label': t('trigger'),
              style: {
                ...css.panel,
                position: 'fixed',
                left: `${anchor.left}px`,
                bottom: `${anchor.bottom}px`,
                zIndex: 2147483000,
              },
            }, h(Navigator, { props, onPick: () => { setOpen(false) } }))
            : null

          return h(React.Fragment, null,
            h('button', {
              ref: triggerRef,
              type: 'button',
              'aria-haspopup': 'dialog',
              'aria-expanded': open,
              'aria-controls': open ? id : undefined,
              title: t('trigger'),
              style: { ...css.trigger, ...(open ? css.triggerOpen : {}) },
              onClick: () => { setOpen((value) => !value) },
            },
            h(TreeIcon),
            h('span', null, t('trigger'))),
            // The docked composer clips fixed overlays, so the panel portals to the body.
            panel !== null && Portal !== null ? h(Portal, null, panel) : panel)
        }

        /** Surface 2: an entry inside the native model menu that opens the pane. */
        function MenuEntry(props) {
          const { openPane, locked } = props
          return h('button', {
            type: 'button',
            role: 'menuitem',
            'data-model-menu-pane': PANE_KEY,
            disabled: locked === true,
            style: { ...css.row, ...(locked === true ? css.rowDisabled : {}) },
            onClick: () => {
              // Drills into the pane inside the same menu; do not dismiss first.
              if (typeof openPane === 'function') openPane({ key: PANE_KEY, title: t('trigger') })
            },
          },
          h(TreeIcon),
          h('span', { style: css.name }, t('trigger')))
        }

        /** Surface 3: the detail pane inside the native model menu. */
        function NavPane(props) {
          const { dismiss } = props
          return h('div', null,
            h(Navigator, {
              props,
              inline: true,
              onPick: () => { if (typeof dismiss === 'function') dismiss() },
            }))
        }

        ctx.slots.inject('conversation.input.left', () => ctx.slots.register({
          name: 'conversation.input.left',
          id: 'dsh-ease-of-use-mod',
          order: 10,
        }, NavTrigger))

        ctx.slots.inject('conversation.input.model.options', () => ctx.slots.register({
          name: 'conversation.input.model.options',
          id: 'dsh-ease-of-use-mod',
          order: 10,
          label: () => t('trigger'),
        }, MenuEntry))

        ctx.slots.inject('conversation.input.model.pane', () => ctx.slots.register({
          name: 'conversation.input.model.pane',
          key: PANE_KEY,
        }, NavPane))
      },
    }
  },
})
