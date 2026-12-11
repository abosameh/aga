import { defineConfig, loadEnv } from 'vite';
import { resolve } from 'path';
import { readFileSync, existsSync } from 'fs';

export default defineConfig(({ mode }) => {
  // Load .env file for this mode
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const isProd = mode === 'production';

  return {
    root: '.',
    publicDir: 'public',
    build: {
      outDir: 'dist',
      assetsDir: 'assets',
      minify: isProd ? 'terser' : false,
      terserOptions: isProd ? {
        compress: {
          drop_console: true,
          drop_debugger: true,
          pure_funcs: ['console.log', 'console.info', 'console.debug'],
          passes: 2
        },
        mangle: { safari10: true },
        format: { comments: false }
      } : undefined,
      cssCodeSplit: true,
      cssMinify: isProd,
      lib: {
        entry: resolve(__dirname, 'src/js/main.js'),
        name: 'AGA',
        fileName: 'aga',
        formats: ['es']
      },
      rollupOptions: {
        external: ['firebase/app', 'firebase/auth', 'firebase/firestore'],
        output: {
          globals: {
            'firebase/app': 'firebase',
            'firebase/auth': 'firebase.auth',
            'firebase/firestore': 'firebase.firestore'
          },
          entryFileNames: 'assets/[name]-[hash].js',
          chunkFileNames: 'assets/[name]-[hash].js',
          assetFileNames: (assetInfo) => {
            const info = assetInfo.name.split('.');
            const ext = info[info.length - 1];
            if (/\.(png|jpe?g|gif|svg|woff2?)$/.test(assetInfo.name)) {
              return `assets/[name]-[hash].${ext}`;
            }
            if (ext === 'css') return `assets/[name]-[hash].${ext}`;
            return `assets/[name]-[hash].${ext}`;
          }
        }
      },
      manifest: true,
      sourcemap: isProd ? 'hidden' : true,
      reportCompressedSize: true,
      chunkSizeWarningLimit: 500
    },
    server: {
      port: 3000,
      open: true,
      cors: true
    },
    plugins: [
      {
        name: 'copy-html-and-assets',
        apply: 'build',
        generateBundle() {
          // Copy HTML files to dist
          const htmlFiles = [
            'index.html', 'auth.html', 'admin.html', 'workers.html',
            'page1.html', 'page2.html', 'page3.html', 'page4.html',
            'page5.html', 'page6.html', 'page7.html'
          ];
          htmlFiles.forEach(file => {
            if (existsSync(file)) {
              this.emitFile({
                type: 'asset',
                fileName: file,
                source: readFileSync(file, 'utf-8')
              });
            }
          });

          // Copy logo
          if (existsSync('logo.png')) {
            this.emitFile({
              type: 'asset',
              fileName: 'logo.png',
              source: readFileSync('logo.png')
            });
          }

          // Copy _headers
          if (existsSync('_headers')) {
            this.emitFile({
              type: 'asset',
              fileName: '_headers',
              source: readFileSync('_headers', 'utf-8')
            });
          }

          // Copy public assets (sw.js)
          if (existsSync('public/sw.js')) {
            this.emitFile({
              type: 'asset',
              fileName: 'sw.js',
              source: readFileSync('public/sw.js', 'utf-8')
            });
          }
        },
        closeBundle() {
          // Inline critical CSS into HTML files (production only)
          if (isProd && existsSync(resolve(__dirname, 'src/css/shared.css'))) {
            const css = readFileSync(resolve(__dirname, 'src/css/shared.css'), 'utf-8');
            const styleTag = `<style>${css}</style>`;
            const cspMeta = '<meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\' \'unsafe-inline\' https://www.gstatic.com; style-src \'self\' \'unsafe-inline\' https://fonts.googleapis.com; font-src \'self\' https://fonts.gstatic.com; img-src \'self\' data:; connect-src \'self\' https://*.firebaseio.com https://*.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com; frame-ancestors \'none\';">';

            const htmlFiles = [
              'index.html', 'auth.html', 'admin.html', 'workers.html',
              'page1.html', 'page2.html', 'page3.html', 'page4.html',
              'page5.html', 'page6.html', 'page7.html'
            ];

            htmlFiles.forEach(file => {
              const dest = resolve(__dirname, 'dist', file);
              if (existsSync(dest)) {
                let html = readFileSync(dest, 'utf-8');
                // Inject CSS before </head>
                html = html.replace('</head>', `${styleTag}</head>`);
                // Add CSP meta tag if not present
                if (!html.includes('Content-Security-Policy')) {
                  html = html.replace('</head>', `${cspMeta}</head>`);
                }
                // Write back
                import('fs').then(fs => fs.writeFileSync(dest, html));
              }
            });
          }
        }
      }
    ],
    css: {
      devSourcemap: true
    },
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src'),
        '@css': resolve(__dirname, 'src/css'),
        '@js': resolve(__dirname, 'src/js')
      }
    },
    optimizeDeps: {
      include: [],
      exclude: ['firebase/app', 'firebase/auth', 'firebase/firestore']
    },
    define: {
      'import.meta.env.APP_VERSION': JSON.stringify(process.env.npm_package_version),
      'import.meta.env.BUILD_TIME': JSON.stringify(new Date().toISOString()),
      // Firebase config from .env (loaded via loadEnv)
      'import.meta.env.VITE_FIREBASE_API_KEY': JSON.stringify(env.VITE_FIREBASE_API_KEY || ''),
      'import.meta.env.VITE_FIREBASE_AUTH_DOMAIN': JSON.stringify(env.VITE_FIREBASE_AUTH_DOMAIN || ''),
      'import.meta.env.VITE_FIREBASE_PROJECT_ID': JSON.stringify(env.VITE_FIREBASE_PROJECT_ID || ''),
      'import.meta.env.VITE_FIREBASE_STORAGE_BUCKET': JSON.stringify(env.VITE_FIREBASE_STORAGE_BUCKET || ''),
      'import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID': JSON.stringify(env.VITE_FIREBASE_MESSAGING_SENDER_ID || ''),
      'import.meta.env.VITE_FIREBASE_APP_ID': JSON.stringify(env.VITE_FIREBASE_APP_ID || ''),
      'import.meta.env.VITE_FIREBASE_MEASUREMENT_ID': JSON.stringify(env.VITE_FIREBASE_MEASUREMENT_ID || '')
    }
  };
});