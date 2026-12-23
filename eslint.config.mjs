import nextConfig from 'eslint-config-next/core-web-vitals'

const config = [
  ...nextConfig,
  {
    ignores: ['.next/**', 'dist/**', 'node_modules/**', 'public/**', 'test-results/**'],
  },
]

export default config
