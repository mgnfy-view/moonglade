import http from 'node:http'
import { handleGateway } from './gateway.mjs'

const port = Number(process.env.PORT || 8787)
http.createServer(handleGateway).listen(port, process.env.HOST || '0.0.0.0', () => {
  console.log(`[gateway] Moonglade demo RPC + Faucet listening on :${port}`)
})
