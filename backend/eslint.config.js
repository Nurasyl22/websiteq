// ESLint 9 flat config. Минималды, қатаң емес конфиг:
// тек нақты қателерді ұстайды, стиль туралы пікір айтпайды.
export default [
  {
    ignores: [
      'node_modules/**',
      'backups/**',
      'data/**',
      'tests/fixtures/**'
    ]
  },
  {
    files: ['**/*.js', '**/*.mjs'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: {
        process: 'readonly',
        console: 'readonly',
        Buffer: 'readonly',
        URL: 'readonly',
        URLSearchParams: 'readonly',
        AbortSignal: 'readonly',
        AbortController: 'readonly',
        TextDecoder: 'readonly',
        TextEncoder: 'readonly',
        fetch: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        globalThis: 'readonly'
      }
    },
    rules: {
      // Нақты қателер.
      'no-undef': 'error',
      'no-unused-vars': ['warn', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      'no-dupe-keys': 'error',
      'no-duplicate-case': 'error',
      'no-unreachable': 'error',
      'no-cond-assign': ['error', 'except-parens'],
      'no-constant-condition': ['error', { checkLoops: false }],
      'no-control-regex': 'off',
      'no-empty': ['warn', { allowEmptyCatch: true }],
      'no-self-assign': 'error',
      'no-useless-catch': 'warn',
      'require-atomic-updates': 'off',
      // Қауіпсіздікке қатысты минималды ескертулер.
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-script-url': 'error'
    }
  },
  {
    // Фронтенд браузерде жұмыс істейді — терезе глобалдарын қосамыз.
    files: ['../frontend/scripts/**/*.js', '../frontend/sw.js'],
    languageOptions: {
      globals: {
        window: 'readonly',
        document: 'readonly',
        location: 'readonly',
        localStorage: 'readonly',
        navigator: 'readonly',
        fetch: 'readonly',
        caches: 'readonly',
        self: 'readonly',
        crypto: 'readonly',
        CustomEvent: 'readonly',
        Audio: 'readonly',
        AudioContext: 'readonly',
        Image: 'readonly',
        FormData: 'readonly',
        Blob: 'readonly',
        FileReader: 'readonly',
        HTMLElement: 'readonly',
        Event: 'readonly',
        requestAnimationFrame: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
        speechSynthesis: 'readonly',
        SpeechSynthesisUtterance: 'readonly',
        matchMedia: 'readonly',
        getComputedStyle: 'readonly',
        MediaRecorder: 'readonly',
        IntersectionObserver: 'readonly',
        ResizeObserver: 'readonly',
        CanvasRenderingContext2D: 'readonly',
        DOMParser: 'readonly',
        alert: 'readonly',
        confirm: 'readonly',
        prompt: 'readonly'
      }
    }
  }
];
