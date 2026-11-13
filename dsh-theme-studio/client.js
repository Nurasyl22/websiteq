window.__ModuleLoader__.load({
  id: '@local/dsh-theme-studio',
  factory(require) {
    const PACKAGE = '@local/dsh-theme-studio';

    /**
     * Appearance settings. Edit these values to change the theme, or ask your
     * assistant to set them for you.
     */
    const CONFIG = {
      enabled: true,
      // Accent color for buttons, links, and focus rings (both palettes).
      accent: '#6C5CE7',
      // Page background while the light palette is active.
      backgroundLight: '#F6F5FB',
      // Page background while the dark palette is active.
      backgroundDark: '#14121F',
      // Optional background photo URL ('' keeps a solid color).
      backgroundImage: '',
    };

    function normalize(value, fallback) {
      return typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback;
    }

    /**
     * Map the settings to the alias-token override dictionary expected by
     * ctx.theme.overrideTokens: token name -> { light, dark } pair.
     */
    function buildTokens(cfg) {
      const accent = normalize(cfg.accent, '#6C5CE7');
      const light = normalize(cfg.backgroundLight, '#F6F5FB');
      const dark = normalize(cfg.backgroundDark, '#14121F');
      const hasImage = typeof cfg.backgroundImage === 'string' && cfg.backgroundImage.trim() !== '';

      return {
        // Page background. With a photo set, make the base canvas clear so the
        // photo shows through; otherwise use the configured color.
        '--dsw-alias-bg-base': { light: hasImage ? 'transparent' : light, dark: hasImage ? 'transparent' : dark },
        // Primary brand accent (buttons, links).
        '--dsw-alias-brand-primary': { light: accent, dark: accent },
        // Business/primary state accent (focus rings, primary actions).
        '--dsw-alias-state-business-primary': { light: accent, dark: accent },
      };
    }

    /** CSS for the optional background photo, dimmed so text stays readable. */
    function backgroundCss(cfg) {
      const image = typeof cfg.backgroundImage === 'string' ? cfg.backgroundImage.trim() : '';
      if (image === '') return '';
      return 'body{'
        + 'background-image:linear-gradient(rgba(0,0,0,.25),rgba(0,0,0,.25)),url("' + image + '");'
        + 'background-size:cover;background-position:center;background-repeat:no-repeat;background-attachment:fixed;'
        + '}';
    }

    return {
      inject: ['theme'],
      apply(ctx) {
        if (CONFIG.enabled === false) return;

        ctx.effect(() => {
          const disposeTokens = ctx.theme.overrideTokens(PACKAGE, buildTokens(CONFIG));
          let styleEl = null;
          const css = backgroundCss(CONFIG);
          if (css !== '') {
            styleEl = document.createElement('style');
            styleEl.dataset.plugin = PACKAGE;
            styleEl.dataset.pluginCss = PACKAGE + '/background';
            styleEl.textContent = css;
            document.head.appendChild(styleEl);
          }
          return () => {
            disposeTokens();
            if (styleEl !== null) styleEl.remove();
          };
        }, PACKAGE + ': appearance overrides');
      },
    };
  },
});
