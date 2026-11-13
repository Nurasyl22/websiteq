window.__ModuleLoader__.load({
  id: '@local/dsh-theme-studio',
  factory(require) {
    const PACKAGE = '@local/dsh-theme-studio';

    /**
     * Appearance settings. Edit these values to change the theme, or ask your
     * assistant to set them for you.
     *
     * Көрініс баптаулары. Тақырыпты өзгерту үшін осы мәндерді өңдеңіз немесе
     * ассистенттен орнатуды сұраңыз.
     */
    const CONFIG = {
      enabled: true,

      // Акцент — түймелер, сілтемелер, фокус шеңбері.
      accent: '#6C5CE7',

      // Негізгі фон (негізгі аймақ).
      backgroundLight: '#F6F5FB',
      backgroundDark: '#14121F',

      // Негізгі фонға сурет (URL). Бос жол — түсті фон қалады.
      backgroundImage: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQrL_JGFA6YP6b19scGINzXLFjTb2W_dZ-9xf6bn-CP2A&s',
      // Суретті қаралату деңгейі: 0 — ашық, 1 — толық қараңғы.
      backgroundDim: 0.25,

      // Бүйір панель (сол жақ).
      sidebarLight: '#EDEBF6',
      sidebarDark: '#191724',

      // Көтеріңкі беттер (карточкалар, панельдер, хабар аймағы).
      surfaceLight: '#FFFFFF',
      surfaceDark: '#1D1B29',
    };

    function normalize(value, fallback) {
      return typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback;
    }

    function normalizeDim(value) {
      const n = typeof value === 'number' ? value : Number(value);
      if (!Number.isFinite(n)) return 0.25;
      return Math.max(0, Math.min(1, n));
    }

    /**
     * Map the settings to the alias-token override dictionary expected by
     * ctx.theme.overrideTokens: token name -> { light, dark } pair.
     */
    function buildTokens(cfg) {
      const accent = normalize(cfg.accent, '#6C5CE7');
      const bgLight = normalize(cfg.backgroundLight, '#F6F5FB');
      const bgDark = normalize(cfg.backgroundDark, '#14121F');
      const sidebarLight = normalize(cfg.sidebarLight, '#EDEBF6');
      const sidebarDark = normalize(cfg.sidebarDark, '#191724');
      const surfaceLight = normalize(cfg.surfaceLight, '#FFFFFF');
      const surfaceDark = normalize(cfg.surfaceDark, '#1D1B29');
      const hasImage = typeof cfg.backgroundImage === 'string' && cfg.backgroundImage.trim() !== '';

      return {
        // Негізгі фон. Сурет қойылса, негізгі бетті мөлдір етеміз.
        '--dsw-alias-bg-base': { light: hasImage ? 'transparent' : bgLight, dark: hasImage ? 'transparent' : bgDark },
        // Бүйір панель.
        '--dsw-specific-sidebar-fill': { light: sidebarLight, dark: sidebarDark },
        // Көтеріңкі беттер.
        '--dsw-alias-bg-layer-1': { light: surfaceLight, dark: surfaceDark },
        // Екпін түсі (түймелер, сілтемелер).
        '--dsw-alias-brand-primary': { light: accent, dark: accent },
        // Фокус шеңбері мен негізгі әрекеттер.
        '--dsw-alias-state-business-primary': { light: accent, dark: accent },
      };
    }

    /** CSS for the optional background photo, dimmed so text stays readable. */
    function backgroundCss(cfg) {
      const image = typeof cfg.backgroundImage === 'string' ? cfg.backgroundImage.trim() : '';
      if (image === '') return '';
      const dim = normalizeDim(cfg.backgroundDim);
      return 'body{'
        + 'background-image:linear-gradient(rgba(0,0,0,' + dim + '),rgba(0,0,0,' + dim + ')),url("' + image + '")!important;'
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
