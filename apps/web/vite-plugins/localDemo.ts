import path from 'node:path'
import type { Plugin } from 'vite'

// Load the same filtered handler as the hosted gateway. Vite invalidates it when
// the handler or one of its dependencies changes, alongside the browser client.
export function localDemo(): Plugin {
  return {
    name: 'moonglade-local-demo',
    apply: 'serve',
    configureServer(server) {
      if (process.env.DEMO_CHAIN_ID !== '31337' || !process.env.MANIFEST_PATH ||
          !/^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.ANVIL_URL ?? '')) return
      const gateway = path.resolve(__dirname, '../../../infra/demo-sandbox/gateway/gateway.mjs')
      server.middlewares.use('/__demo', async (req, res, next) => {
        const { origin, host } = req.headers
        if (!/^((127\.0\.0\.1|localhost)|\[::1\]):\d+$/.test(host ?? '') ||
            (origin && origin !== `http://${host}`)) {
          res.writeHead(403).end()
          return
        }
        try {
          const { handleGateway } = await server.ssrLoadModule(gateway)
          await handleGateway(req, res)
        } catch (error) {
          next(error)
        }
      })
    },
  }
}
